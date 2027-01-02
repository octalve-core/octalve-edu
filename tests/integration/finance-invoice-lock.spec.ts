import "../support/env";
import { test, expect } from "@playwright/test";
import { InvoiceStatus, Prisma, Role } from "@prisma/client";
import { addMembership, createTenant, createUser, db, removeCreatedTenants, seedInstance, type TestTenant } from "../support/db";
import { mockPaystack } from "@/lib/finance/mock-paystack";
import { applyInvoiceDiscount, fulfillPayment, getStudentInvoice, initializePayment, recordManualPayment } from "@/lib/finance/service";
import { trustedTenantId } from "@/lib/tenant/verified-tenant";

// One change of an invoice at a time (task 0088). The test plays the other change: it holds the invoice's row, starts the work, waits until the
// database says the work is waiting, makes its own change and commits. The work must then build on what it finds, not on what was there before.

let school: TestTenant;
let other: TestTenant;
let parent: { id: string; email: string };
let admin: { id: string };
let counter = 0;

test.beforeAll(async () => {
  await seedInstance();
  school = await createTenant({ name: "Invoice Lock Academy" });
  other = await createTenant({ name: "Other Lock Academy" });
  parent = await createUser({ name: "Lock Parent" });
  admin = await createUser({ name: "Lock Bursar" });
  await addMembership(parent.id, school.id, Role.PARENT);
  await addMembership(admin.id, school.id, Role.ADMIN);
});
test.afterAll(async () => {
  await removeCreatedTenants();
});

async function invoiceIn(tenant: TestTenant, total = 10000) {
  const session = await db.academicSession.create({
    data: {
      tenantId: tenant.id,
      label: `L${++counter}-${Date.now()}`,
      startDate: new Date("2026-09-01"),
      endDate: new Date("2027-07-20"),
      status: "PLANNED",
    },
  });
  const period = await db.academicPeriod.create({
    data: {
      tenantId: tenant.id,
      sessionId: session.id,
      kind: "TERM",
      ordinal: 1,
      label: "Term 1",
      startDate: new Date("2026-09-01"),
      endDate: new Date("2026-12-15"),
    },
  });
  const student = await db.studentRecord.create({
    data: {
      tenantId: tenant.id,
      firstName: "Lola",
      lastName: "Lock",
      admissionNo: `LK-${Date.now()}-${++counter}`,
      dateOfBirth: new Date("2012-01-01"),
    },
  });
  return db.invoice.create({
    data: {
      tenantId: tenant.id,
      studentId: student.id,
      periodId: period.id,
      invoiceNo: `INV-LK-${Date.now()}-${++counter}`,
      totalAmount: total,
      amountPaid: 0,
      status: InvoiceStatus.UNPAID,
      lineItems: [],
    },
  });
}

/// How many sessions of this database are waiting for a lock.
const waiting = async () =>
  (
    await db.$queryRaw<{ n: number }[]>`
      SELECT count(*)::int AS n FROM pg_stat_activity
      WHERE datname = current_database() AND cardinality(pg_blocking_pids(pid)) > 0`
  )[0].n;

/// Holds the invoice's row, starts each piece of work in turn and waits until it is waiting, makes `change`, commits, and returns what became of each.
async function whileHeld(invoiceId: string, work: (() => Promise<unknown>)[], change?: Prisma.InvoiceUncheckedUpdateInput) {
  let settled: Promise<PromiseSettledResult<unknown>[]> | undefined;
  await db.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Invoice" WHERE "id" = ${invoiceId} FOR UPDATE`;
      const started: Promise<unknown>[] = [];
      for (const start of work) {
        const running = start();
        running.catch(() => {});
        started.push(running);
        await expect.poll(waiting, { timeout: 8_000 }).toBe(started.length);
      }
      settled = Promise.allSettled(started);
      if (change) await tx.invoice.update({ where: { id: invoiceId }, data: change });
    },
    { timeout: 12_000, maxWait: 5_000 },
  );
  return settled!;
}

/// A payment the gateway has taken and the app has not yet fulfilled.
async function taken(invoiceId: string, naira: number) {
  const init = await initializePayment(trustedTenantId(school.id), invoiceId, parent.email, naira);
  mockPaystack.simulatePaymentCompletion(init.reference, "success", naira * 100);
  return init.reference;
}
const fulfil = (reference: string) => () => fulfillPayment(reference, { tenantIdOverride: school.id });
const discount = (invoiceId: string, amount: number) => () =>
  applyInvoiceDiscount(trustedTenantId(school.id), invoiceId, { amount, reason: "Sibling" }, admin.id, "ADMIN");
const record = (tenant: TestTenant, invoiceId: string, amount: number, reference?: string) =>
  recordManualPayment(
    trustedTenantId(tenant.id),
    tenant.code,
    invoiceId,
    { amount, channel: "bank_transfer", reference, note: "Brought in by an uncle" },
    admin.id,
  );
const amounts = async (id: string) => {
  const row = await db.invoice.findUniqueOrThrow({ where: { id } });
  return { total: Number(row.totalAmount), paid: Number(row.amountPaid), status: row.status };
};

test.describe("changes of one invoice follow each other", () => {
  test("a gateway payment is added to what the invoice holds when its turn comes", async () => {
    const invoice = await invoiceIn(school);
    const [result] = await whileHeld(invoice.id, [fulfil(await taken(invoice.id, 4000))], { amountPaid: 3000, status: "PARTIALLY_PAID" });
    expect(result.status).toBe("fulfilled");
    expect(await amounts(invoice.id)).toEqual({ total: 10000, paid: 7000, status: "PARTIALLY_PAID" });
  });

  test("the status is worked out from the total as it is then", async () => {
    const invoice = await invoiceIn(school);
    await whileHeld(invoice.id, [fulfil(await taken(invoice.id, 4000))], { totalAmount: 4000 });
    expect(await amounts(invoice.id)).toEqual({ total: 4000, paid: 4000, status: "PAID" });
  });

  test("a discount comes off the total as it is then", async () => {
    const invoice = await invoiceIn(school);
    await whileHeld(invoice.id, [discount(invoice.id, 1000)], { totalAmount: 9000, amountPaid: 4000, status: "PARTIALLY_PAID" });
    expect(await amounts(invoice.id)).toEqual({ total: 8000, paid: 4000, status: "PARTIALLY_PAID" });
  });

  test("a discount is refused on an invoice that was paid while it waited", async () => {
    const invoice = await invoiceIn(school);
    const [result] = await whileHeld(invoice.id, [discount(invoice.id, 1000)], { amountPaid: 10000, status: "PAID" });
    expect(result).toMatchObject({ status: "rejected", reason: { name: "FinanceRefusal" } });
    expect((await amounts(invoice.id)).total).toBe(10000);
    expect(await db.invoiceDiscount.count({ where: { invoiceId: invoice.id } })).toBe(0);
  });

  test("of two discounts that together exceed the balance, one is refused", async () => {
    const invoice = await invoiceIn(school);
    const results = await whileHeld(invoice.id, [discount(invoice.id, 6000), discount(invoice.id, 6000)]);
    expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect((await amounts(invoice.id)).total).toBe(4000);
    expect(await db.invoiceDiscount.count({ where: { invoiceId: invoice.id } })).toBe(1);
  });

  test("a recorded payment and a gateway payment of one invoice both count", async () => {
    const invoice = await invoiceIn(school);
    const reference = await taken(invoice.id, 4000);
    const results = await whileHeld(invoice.id, [() => record(school, invoice.id, 3000), fulfil(reference)]);
    expect(results.map((result) => result.status)).toEqual(["fulfilled", "fulfilled"]);
    expect(await amounts(invoice.id)).toEqual({ total: 10000, paid: 7000, status: "PARTIALLY_PAID" });
    const receipts = await db.payment.findMany({ where: { invoiceId: invoice.id, status: "SUCCESS" }, select: { receiptNo: true } });
    expect(new Set(receipts.map((row) => row.receiptNo)).size).toBe(2);
  });
});

test.describe("what a discount and a recorded payment leave behind", () => {
  test("discounting the whole of an unpaid invoice waives it; discounting what is left after a payment pays it", async () => {
    const waived = await invoiceIn(school);
    await discount(waived.id, 10000)();
    expect(await amounts(waived.id)).toEqual({ total: 0, paid: 0, status: "WAIVED" });

    const settledUp = await invoiceIn(school);
    await record(school, settledUp.id, 6000);
    await discount(settledUp.id, 4000)();
    expect(await amounts(settledUp.id)).toEqual({ total: 6000, paid: 6000, status: "PAID" });
  });

  test("the bank's reference is kept beside the payment, and two schools may type the same one", async () => {
    for (const tenant of [school, other]) {
      const invoice = await invoiceIn(tenant);
      await record(tenant, invoice.id, 1000, "TRF-000077");
      const payment = await db.payment.findFirstOrThrow({ where: { invoiceId: invoice.id } });
      expect(payment.metadata).toMatchObject({ reference: "TRF-000077" });
      expect(payment.providerRef).not.toBe("TRF-000077");
    }
  });

  test("the payer is not sent the bursary's note or who recorded and discounted", async () => {
    const invoice = await invoiceIn(school);
    const guardian = await db.guardianRecord.create({
      data: { tenantId: school.id, userId: parent.id, firstName: "Lock", lastName: "Parent" },
    });
    await db.guardianLink.create({
      data: { tenantId: school.id, guardianId: guardian.id, studentId: invoice.studentId, relationship: "GUARDIAN", isPrimary: false },
    });
    await record(school, invoice.id, 2000, "TRF-000078");
    await discount(invoice.id, 1000)();

    const tid = trustedTenantId(school.id);
    const read = async (userId: string, role: string) =>
      JSON.stringify(await getStudentInvoice(tid, invoice.id, { userId, roles: [role], permissions: [] }));
    const payer = await read(parent.id, "PARENT");
    expect(payer).not.toContain("Brought in by an uncle");
    expect(payer).not.toContain(admin.id);
    expect(payer).toContain("Sibling");
    const staff = await read(admin.id, "ADMIN");
    expect(staff).toContain("Brought in by an uncle");
    expect(staff).toContain("TRF-000078");
  });
});

test("the gateway is asked with the invoice free, and a gateway that fails leaves no pending payment behind", async () => {
  const invoice = await invoiceIn(school);
  const original = mockPaystack.initializePayment.bind(mockPaystack);
  let free = false;
  mockPaystack.initializePayment = async () => {
    // another change of the same invoice must not have to wait for the gateway
    await db.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL lock_timeout = '2s'`);
      await tx.$queryRaw`SELECT "id" FROM "Invoice" WHERE "id" = ${invoice.id} FOR UPDATE`;
    });
    free = true;
    throw new Error("the gateway is down");
  };
  try {
    await expect(initializePayment(trustedTenantId(school.id), invoice.id, parent.email, 10000)).rejects.toThrow("the gateway is down");
  } finally {
    mockPaystack.initializePayment = original;
  }
  expect(free).toBe(true);
  expect(await db.payment.count({ where: { invoiceId: invoice.id } })).toBe(0);
});
