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

// Discount approval over real HTTP (task 0107). A school that asks for approval: a discount asked for by anybody but its administrator takes nothing off until an administrator approves it, on
// school invoices and on program invoices alike. Families are not shown a discount that is waiting or was refused.

const SAAS = { baseUrl: SAAS_URL };
let a: TestTenant;
let periodId: string;
let programId: string;
let top: string;
const people: Record<string, TestUser> = {};
const cookie: Record<string, string> = {};

const school = () => `/api/v1/schools/${a.code}`;
const finance = () => `${school()}/finance`;
const fees = () => `${school()}/programs/${programId}/fees`;
const as = (who: string) => ({ ...SAAS, cookie: cookie[who] });
const get = (url: string, who: string) => api(url, as(who));
const post = (url: string, who: string, body: object = {}) => api(url, { ...as(who), method: "POST", body });
let counter = 0;
const uniq = (prefix: string) => `${prefix}${Date.now().toString(36)}${++counter}`;

const asks = (required: boolean) =>
  db.schoolSettings.update({
    where: { tenantId: a.id },
    data: { discountWorkflowMode: required ? "APPROVAL_REQUIRED" : "MANUAL_OVERRIDE" },
  });

/// A pupil with an unpaid school invoice of 10 000, and the parent linked to them.
async function invoiced() {
  const student = await db.studentRecord.create({
    data: { tenantId: a.id, firstName: uniq("Pupil"), lastName: "Fees", dateOfBirth: new Date("2012-02-02"), admissionNo: uniq("DA/") },
  });
  const guardian = await db.guardianRecord.upsert({
    where: { id: `guardian-${a.id}` },
    update: {},
    create: { id: `guardian-${a.id}`, tenantId: a.id, firstName: "Pat", lastName: "Parent", userId: people.parent.id },
  });
  await db.guardianLink.create({
    data: { tenantId: a.id, studentId: student.id, guardianId: guardian.id, relationship: "MOTHER", isPrimary: true },
  });
  const invoice = await db.invoice.create({
    data: { tenantId: a.id, studentId: student.id, periodId, invoiceNo: uniq("INV-"), totalAmount: 10000, lineItems: [] },
  });
  return { student, invoice };
}
const ask = (invoiceId: string, who: string, body: object = { amount: 2500, reason: "Second child" }) =>
  post(`${finance()}/invoices/${invoiceId}/discount`, who, body);
const decide = (invoiceId: string, discountId: string, who: string, body: object = { decision: "approve" }) =>
  post(`${finance()}/invoices/${invoiceId}/discounts/${discountId}/decision`, who, body);
const stored = async (invoiceId: string) => {
  const row = await db.invoice.findUniqueOrThrow({ where: { id: invoiceId }, include: { discounts: true } });
  return { total: Number(row.totalAmount), status: row.status, discounts: row.discounts };
};
const shown = async (invoiceId: string, who: string) => (await get(`${finance()}/invoices/${invoiceId}`, who)).json.data.invoice;
const waiting = async (who = "admin") =>
  (await get(`${finance()}/discounts/pending`, who)).json.data.items as { id: string; invoiceId: string; kind: string }[];

test.beforeAll(async () => {
  await seedInstance();
  a = await createTenant({ name: "Discount Approval School" });
  for (const who of ["admin", "bursar", "second", "teacher", "parent", "progAdmin"]) people[who] = await createUser({ name: who });
  await addMembership(people.admin.id, a.id, Role.ADMIN);
  await addMembership(people.bursar.id, a.id, Role.NON_TEACHING_STAFF, null, ["CAN_MANAGE_FINANCE"]);
  await addMembership(people.second.id, a.id, Role.NON_TEACHING_STAFF, null, ["CAN_MANAGE_FINANCE"]);
  await addMembership(people.teacher.id, a.id, Role.TEACHING_STAFF);
  await addMembership(people.parent.id, a.id, Role.PARENT);
  await addMembership(people.progAdmin.id, a.id, Role.TEACHING_STAFF);
  for (const who of Object.keys(people)) cookie[who] = cookieHeader((await loginAs(people[who], SAAS)).token!);

  const session = await db.academicSession.create({
    data: { tenantId: a.id, label: "2043", startDate: new Date("2043-09-01"), endDate: new Date("2044-07-01") },
  });
  periodId = (
    await db.academicPeriod.create({
      data: {
        tenantId: a.id,
        sessionId: session.id,
        kind: "TERM",
        ordinal: 1,
        label: "First term",
        startDate: new Date("2043-09-02"),
        endDate: new Date("2043-12-20"),
      },
    })
  ).id;

  const made = await post(`${school()}/programs`, "admin", {
    name: uniq("Hifz"),
    kind: "ONGOING",
    campusIds: [a.campuses[0].id],
    levelLabels: ["Section"],
  });
  programId = made.json.data.id;
  await post(`${school()}/programs/${programId}/status`, "admin", { action: "activate" });
  top = (await post(`${school()}/programs/${programId}/groups`, "admin", { name: "Juz A" })).json.data.id;
  await post(`${school()}/programs/${programId}/staff`, "admin", { userId: people.progAdmin.id, role: "ADMIN" });
  await db.program.update({ where: { id: programId }, data: { feesEnabled: true } });
});
test.beforeEach(async () => {
  await asks(true);
});
test.afterAll(async () => {
  await removeCreatedTenants();
});

test("a finance officer's discount waits: nothing comes off, the family is not told, and an administrator finds it", async () => {
  const { invoice } = await invoiced();
  const res = await ask(invoice.id, "bursar");
  expect(res.status, res.text).toBe(201);
  expect(res.json.data.discount.status).toBe("PENDING");
  expect(await stored(invoice.id)).toMatchObject({ total: 10000, status: "UNPAID" });

  expect((await shown(invoice.id, "parent")).discounts).toEqual([]);
  expect((await shown(invoice.id, "bursar")).discounts).toMatchObject([{ status: "PENDING", reason: "Second child" }]);
  expect(await waiting()).toContainEqual(expect.objectContaining({ id: res.json.data.discount.id, invoiceId: invoice.id, kind: "school" }));
  expect((await get(`${finance()}/discounts/pending`, "bursar")).status).toBe(403);
});

test("an administrator's own discount applies at once, and so does anybody's where the school does not ask", async () => {
  const first = await invoiced();
  expect((await ask(first.invoice.id, "admin")).json.data.discount.status).toBe("APPLIED");
  expect(await stored(first.invoice.id)).toMatchObject({ total: 7500 });

  await asks(false);
  const second = await invoiced();
  expect((await ask(second.invoice.id, "bursar")).json.data.discount.status).toBe("APPLIED");
  expect(await stored(second.invoice.id)).toMatchObject({ total: 7500 });
});

test("a request may ask to wait where the school does not, and may not ask to skip the wait where it does", async () => {
  await asks(false);
  const careful = await invoiced();
  const res = await ask(careful.invoice.id, "bursar", { amount: 100, reason: "Please check", mode: "APPROVAL_REQUIRED" });
  expect(res.json.data.discount.status).toBe("PENDING");

  await asks(true);
  const hurried = await invoiced();
  const skip = await ask(hurried.invoice.id, "bursar", { amount: 100, reason: "No need", mode: "MANUAL_OVERRIDE" });
  expect(skip.json.data.discount.status).toBe("PENDING");
  expect(await stored(hurried.invoice.id)).toMatchObject({ total: 10000 });
});

test("only an administrator decides; approving takes it off once; the log says who asked and who approved", async () => {
  const { invoice } = await invoiced();
  const id = (await ask(invoice.id, "bursar")).json.data.discount.id as string;
  for (const who of ["bursar", "second", "teacher", "parent"]) expect((await decide(invoice.id, id, who)).status, who).toBe(403);
  expect(await stored(invoice.id)).toMatchObject({ total: 10000 });
  expect((await decide(invoice.id, "nothing-here", "admin")).status).toBe(404);

  const ok = await decide(invoice.id, id, "admin");
  expect(ok.status, ok.text).toBe(200);
  expect(await stored(invoice.id)).toMatchObject({ total: 7500, status: "UNPAID" });
  expect(await db.invoiceDiscount.findUniqueOrThrow({ where: { id } })).toMatchObject({
    status: "APPLIED",
    appliedByUserId: people.bursar.id,
    approvedByUserId: people.admin.id,
    decidedByUserId: people.admin.id,
  });
  expect((await decide(invoice.id, id, "admin")).status, "already decided").toBe(404);
  expect(await stored(invoice.id)).toMatchObject({ total: 7500 });
  expect((await shown(invoice.id, "parent")).discounts).toHaveLength(1);
  expect(await waiting()).not.toContainEqual(expect.objectContaining({ id }));
  const log = await db.auditLog.findMany({ where: { tenantId: a.id, targetId: id }, select: { action: true, actorUserId: true } });
  expect(log).toEqual(
    expect.arrayContaining([
      { action: "invoice.discount.request", actorUserId: people.bursar.id },
      { action: "invoice.discount.approve", actorUserId: people.admin.id },
    ]),
  );
});

test("refusing takes a reason and changes nothing", async () => {
  const { invoice } = await invoiced();
  const id = (await ask(invoice.id, "bursar")).json.data.discount.id as string;
  expect((await decide(invoice.id, id, "admin", { decision: "refuse" })).status).toBe(400);
  const ok = await decide(invoice.id, id, "admin", { decision: "refuse", reason: "Not agreed with the family" });
  expect(ok.status, ok.text).toBe(200);
  expect(await stored(invoice.id)).toMatchObject({ total: 10000, status: "UNPAID" });
  expect(await db.invoiceDiscount.findUniqueOrThrow({ where: { id } })).toMatchObject({
    status: "REJECTED",
    decidedByUserId: people.admin.id,
    decisionNote: "Not agreed with the family",
  });
  expect((await shown(invoice.id, "parent")).discounts).toEqual([]);
  // a new one may be asked for afterwards
  expect((await ask(invoice.id, "bursar")).status).toBe(201);
});

test("one request waits for each invoice", async () => {
  const { invoice } = await invoiced();
  const both = await Promise.all([ask(invoice.id, "bursar"), ask(invoice.id, "second")]);
  expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
  expect((await stored(invoice.id)).discounts).toHaveLength(1);
});

test("approving looks again: a payment made meanwhile can leave no room, and the request stays waiting", async () => {
  const { invoice } = await invoiced();
  const id = (await ask(invoice.id, "bursar", { amount: 9000, reason: "Hardship" })).json.data.discount.id as string;
  const paid = await post(`${finance()}/invoices/${invoice.id}/manual-payment`, "admin", { amount: 5000, channel: "cash" });
  expect(paid.status, paid.text).toBeLessThan(300);
  const late = await decide(invoice.id, id, "admin");
  expect(late.status, late.text).toBe(400);
  expect(await db.invoiceDiscount.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: "PENDING" });
  expect(await stored(invoice.id)).toMatchObject({ total: 10000, status: "PARTIALLY_PAID" });
});

test("somebody made administrator after asking does not approve their own request", async () => {
  const { invoice } = await invoiced();
  const id = (await ask(invoice.id, "second")).json.data.discount.id as string;
  const where = { userId_tenantId: { userId: people.second.id, tenantId: a.id } };
  await db.tenantMembership.update({ where, data: { role: Role.ADMIN, permissions: [] } });
  try {
    const own = await decide(invoice.id, id, "second");
    expect(own.status, own.text).toBe(403);
    expect(await stored(invoice.id)).toMatchObject({ total: 10000 });
  } finally {
    await db.tenantMembership.update({ where, data: { role: Role.NON_TEACHING_STAFF, permissions: ["CAN_MANAGE_FINANCE"] } });
  }
});

test("a program invoice follows the same rule", async () => {
  await post(`${fees()}/items`, "admin", { name: uniq("Fee"), amount: 1000, frequency: "ONCE" });
  const record = await db.studentRecord.create({
    data: { tenantId: a.id, firstName: "Prog", lastName: uniq("Pupil"), dateOfBirth: new Date("2012-02-02"), admissionNo: uniq("DP/") },
  });
  await post(`${school()}/programs/${programId}/people`, "admin", { kind: "STUDENT", studentId: record.id, groupId: top });
  await post(`${fees()}/generate`, "admin", { periodKey: "once", confirm: true });
  const invoice = await db.programInvoice.findFirstOrThrow({ where: { tenantId: a.id, programId } });

  const asked = await post(`${fees()}/invoices/${invoice.id}/discounts`, "progAdmin", { amount: 300, reason: "Second child" });
  expect(asked.status, asked.text).toBe(201);
  expect(asked.json.data).toMatchObject({ total: 1000, pending: true });
  const total = async () => Number((await db.programInvoice.findUniqueOrThrow({ where: { id: invoice.id } })).totalAmount);
  expect(await total()).toBe(1000);

  const row = (await waiting()).find((item) => item.invoiceId === invoice.id)!;
  expect(row.kind).toBe("program");
  const url = `${fees()}/invoices/${invoice.id}/discounts/${row.id}/decision`;
  expect((await post(url, "progAdmin", { decision: "approve" })).status).toBe(403);
  const ok = await post(url, "admin", { decision: "approve" });
  expect(ok.status, ok.text).toBe(200);
  expect(await total()).toBe(700);
});
