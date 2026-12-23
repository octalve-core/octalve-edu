import "../support/env";
import { test, expect } from "@playwright/test";
import { SAAS_URL } from "../support/env";
import {
  Role,
  addMembership,
  createTenant,
  createUser,
  db,
  removeCreatedTenants,
  seedInstance,
  type TestTenant,
  type TestUser,
} from "../support/db";
import { api, cookieHeader, loginAs } from "../support/http";

// What a discount and a recorded payment leave on an invoice, and who reads what of it (task 0088), over real HTTP: a fee taken off in full on an unpaid invoice is waived,
// the bank's own reference is kept with the payment, and the pupil's guardian reads the amounts and receipts without the bursary's working notes.

const SAAS = { baseUrl: SAAS_URL };
let school: TestTenant;
let periodId: string;
let guardianId: string;
const people: Record<string, TestUser> = {};
const cookie: Record<string, string> = {};
let counter = 0;
const uniq = (prefix: string) => `${prefix}${Date.now().toString(36)}${++counter}`;

const as = (who: string) => ({ ...SAAS, cookie: cookie[who] });
const invoiceUrl = (id: string) => `/api/v1/schools/${school.code}/finance/invoices/${id}`;
const discount = (invoiceId: string, amount: number) =>
  api(`${invoiceUrl(invoiceId)}/discount`, { ...as("admin"), method: "POST", body: { amount, reason: "Scholarship" } });
const record = (invoiceId: string, body: Record<string, unknown>) =>
  api(`${invoiceUrl(invoiceId)}/manual-payment`, { ...as("admin"), method: "POST", body });
const read = async (who: string, invoiceId: string) => {
  const res = await api(invoiceUrl(invoiceId), as(who));
  expect(res.status).toBe(200);
  return res.json.data.invoice;
};
const stored = (id: string) => db.invoice.findUniqueOrThrow({ where: { id } });

// A pupil has one invoice a term, so each invoice here is for a pupil of its own, linked to the same guardian.
async function invoiced(total = 10000) {
  const pupil = await db.studentRecord.create({
    data: {
      tenantId: school.id,
      firstName: "Ife",
      lastName: "Changes",
      dateOfBirth: new Date("2033-02-02"),
      admissionNo: uniq("IC/"),
    },
  });
  await db.guardianLink.create({
    data: { tenantId: school.id, studentId: pupil.id, guardianId, relationship: "MOTHER", status: "APPROVED" },
  });
  return db.invoice.create({
    data: { tenantId: school.id, studentId: pupil.id, periodId, invoiceNo: uniq("INV-"), totalAmount: total, lineItems: [] },
  });
}

test.beforeAll(async () => {
  await seedInstance();
  school = await createTenant({ name: "Invoice Changes School" });
  for (const who of ["admin", "parent"]) people[who] = await createUser({ name: who });
  await addMembership(people.admin.id, school.id, Role.ADMIN);
  await addMembership(people.parent.id, school.id, Role.PARENT);
  for (const who of Object.keys(people)) {
    const res = await loginAs(people[who], SAAS);
    expect(res.status).toBe(200);
    cookie[who] = cookieHeader(res.token!);
  }
  const session = await db.academicSession.create({
    data: { tenantId: school.id, label: "2045", startDate: new Date("2045-09-01"), endDate: new Date("2046-07-01") },
  });
  periodId = (
    await db.academicPeriod.create({
      data: {
        tenantId: school.id,
        sessionId: session.id,
        kind: "TERM",
        ordinal: 1,
        label: "First term",
        startDate: new Date("2045-09-02"),
        endDate: new Date("2045-12-15"),
      },
    })
  ).id;
  guardianId = (
    await db.guardianRecord.create({
      data: { tenantId: school.id, userId: people.parent.id, firstName: "Pat", lastName: "Changes" },
    })
  ).id;
});
test.afterAll(async () => {
  await removeCreatedTenants();
});

test("a fee taken off in full on an unpaid invoice is waived; the rest taken off after a payment makes it paid", async () => {
  const untouched = await invoiced();
  expect((await discount(untouched.id, 10000)).status).toBe(201);
  expect(await stored(untouched.id)).toMatchObject({ status: "WAIVED" });

  const partly = await invoiced();
  expect((await record(partly.id, { amount: 4000, channel: "cash" })).status).toBe(201);
  expect((await discount(partly.id, 6000)).status).toBe(201);
  expect(await stored(partly.id)).toMatchObject({ status: "PAID" });
});

test("the bank's reference is kept with the payment and in its audit row, and one that is too long records nothing", async () => {
  const invoice = await invoiced();
  const paid = await record(invoice.id, { amount: 2000, channel: "bank_transfer", reference: "  GTB/TRF/98124012  " });
  expect(paid.status).toBe(201);

  const shown = await read("admin", invoice.id);
  expect(shown.payments).toHaveLength(1);
  expect(shown.payments[0].metadata.reference).toBe("GTB/TRF/98124012");
  const audit = await db.auditLog.findFirstOrThrow({
    where: { tenantId: school.id, action: "payment.manual_record" },
    orderBy: { createdAt: "desc" },
  });
  expect(audit.afterValue).toMatchObject({ reference: "GTB/TRF/98124012" });

  const long = await record(invoice.id, { amount: 1000, channel: "cash", reference: "x".repeat(101) });
  expect(long.status).toBe(400);
  expect(await db.payment.count({ where: { invoiceId: invoice.id } })).toBe(1);
});

test("the guardian reads what was paid and taken off, and not the bursary's note or who did it", async () => {
  const invoice = await invoiced();
  expect((await record(invoice.id, { amount: 3000, channel: "cash", note: "Counted at the desk" })).status).toBe(201);
  expect((await discount(invoice.id, 500)).status).toBe(201);

  const family = await read("parent", invoice.id);
  expect(Object.keys(family.payments[0]).sort()).toEqual(
    ["amount", "channel", "createdAt", "id", "paidAt", "provider", "providerRef", "receiptNo", "status"].sort(),
  );
  expect(Object.keys(family.discounts[0]).sort()).toEqual(["amount", "createdAt", "id", "reason"]);
  expect(JSON.stringify(family)).not.toContain("Counted at the desk");
  expect(JSON.stringify(family)).not.toContain(people.admin.id);

  const staff = await read("admin", invoice.id);
  expect(staff.payments[0].metadata).toMatchObject({ note: "Counted at the desk", recordedByUserId: people.admin.id });
});
