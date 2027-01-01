import { test, expect } from "@playwright/test";
import { balanceOf, openInvoices, type InvoiceRow } from "@/lib/finance/open-invoice";
import { canPayOnline, canRecordPayment } from "@/lib/finance/payment-access";
import { recordManualPaymentSchema } from "@/lib/finance/http";
import {
  apiChannel,
  isOfSchool,
  manualPaymentBody,
  ownershipOf,
  paymentsToSend,
  sendOutcome,
  takenAt,
  TYPED_NOTE_MAX,
  type PendingPaymentRecord,
} from "@/lib/offline/payment-queue";

// The rules behind the two payment tools (task 0090): what is still owed, who may act, and what happens to a payment kept on the device.

const row = (over: Partial<InvoiceRow>): InvoiceRow => ({
  id: "i1",
  invoiceNo: "INV-1",
  totalAmount: "45000",
  amountPaid: "0",
  status: "UNPAID",
  period: { label: "First term" },
  ...over,
});

const item = (over: Partial<PendingPaymentRecord>): PendingPaymentRecord => ({
  id: "p1",
  userId: "u1",
  schoolCode: "abc",
  invoiceId: "i1",
  studentId: "s1",
  studentName: "A Pupil",
  invoiceNo: "INV-1",
  amount: 100,
  channel: "cash",
  receiptNo: "R-1",
  createdAt: 1,
  status: "pending",
  ...over,
});

test("what is owed is the total less what was paid, to the kobo, and never below zero", () => {
  expect(balanceOf("45000", "15000.5")).toBe(29999.5);
  expect(balanceOf("0.3", "0.1")).toBe(0.2);
  expect(balanceOf(100, "250")).toBe(0);
});

test("only an invoice with something left to pay is offered, with its period's name", () => {
  const offered = openInvoices([
    row({ id: "open" }),
    row({ id: "part", amountPaid: "44999.99", status: "PARTIALLY_PAID", period: null }),
    row({ id: "paid", status: "PAID" }),
    row({ id: "waived", status: "WAIVED" }),
    row({ id: "nothing-left", amountPaid: "45000" }),
  ]);
  expect(offered.map((i) => [i.id, i.periodLabel, i.balance])).toEqual([
    ["open", "First term", 45000],
    ["part", "Term invoice", 0.01],
  ]);
});

test("a button is offered only to a person the route behind it lets in", () => {
  const holds = (
    role: Parameters<typeof canPayOnline>[0]["role"],
    permissions: Parameters<typeof canPayOnline>[0]["permissions"] = [],
  ) => ({
    role,
    permissions,
  });
  for (const role of ["ADMIN", "TEACHING_STAFF", "NON_TEACHING_STAFF", "PARENT", "STUDENT"] as const)
    expect(canPayOnline(holds(role)), role).toBe(true);
  expect(canPayOnline(holds("CAMPUS_ADMIN", ["CAN_MANAGE_FINANCE"]))).toBe(false);
  for (const role of ["ADMIN", "CAMPUS_ADMIN"] as const) expect(canRecordPayment(holds(role)), role).toBe(true);
  expect(canRecordPayment(holds("NON_TEACHING_STAFF"))).toBe(false);
  expect(canRecordPayment(holds("NON_TEACHING_STAFF", ["CAN_MANAGE_FINANCE"]))).toBe(true);
  expect(canRecordPayment(holds("PARENT"))).toBe(false);
});

test("every channel kept on a device, in either spelling, is one the server accepts", () => {
  for (const stored of ["cash", "pos", "bank_transfer", "CASH", "POS", "BANK_TRANSFER"]) {
    const body = manualPaymentBody(item({ channel: stored }));
    expect(body.channel, stored).toBe(apiChannel(stored));
    expect(recordManualPaymentSchema.safeParse(body).success, stored).toBe(true);
  }
});

test("a long note still fits the server's limit with the offline words behind it", () => {
  const body = manualPaymentBody(item({ note: "n".repeat(400) }));
  expect(body.note.startsWith("n".repeat(TYPED_NOTE_MAX))).toBe(true);
  expect(body.note.endsWith("[Synced from offline receipt]")).toBe(true);
  expect(body.note.length).toBeLessThanOrEqual(255);
  expect(manualPaymentBody(item({})).note).toBe("[Synced from offline receipt]");
});

test("only the signed-in person's payments for this school are sent, and a refused one only when asked for", () => {
  const items = [
    item({ id: "mine" }),
    item({ id: "failed", status: "failed" }),
    item({ id: "theirs", userId: "u2" }),
    item({ id: "unowned", userId: undefined }),
    item({ id: "elsewhere", schoolCode: "xyz" }),
  ];
  expect(items.map((i) => ownershipOf(i, "u1"))).toEqual(["mine", "mine", "other", "unowned", "mine"]);
  expect(paymentsToSend(items, { userId: "u1", schoolCode: "abc" }).map((i) => i.id)).toEqual(["mine"]);
  expect(paymentsToSend(items, { userId: "u1", schoolCode: "abc", only: "failed" }).map((i) => i.id)).toEqual(["failed"]);
  expect(paymentsToSend(items, { userId: "u1", schoolCode: "abc", only: "theirs" })).toEqual([]);
});

test("the payments taken at every campus of the school are sent together, wherever in it the person is now", () => {
  const items = [
    item({ id: "main" }),
    item({ id: "south", schoolCode: "abc~cmsouth1" }),
    item({ id: "north", schoolCode: "abc~cmnorth1" }),
    item({ id: "their south", schoolCode: "abc~cmsouth1", userId: "u2" }),
    item({ id: "another school", schoolCode: "xyz~cmsouth1" }),
    item({ id: "a longer code", schoolCode: "abcd" }),
  ];
  for (const schoolCode of ["abc", "abc~cmsouth1", "abc~cmnorth1"]) {
    expect(
      paymentsToSend(items, { userId: "u1", schoolCode }).map((i) => i.id),
      schoolCode,
    ).toEqual(["main", "south", "north"]);
    expect(
      items.filter((i) => isOfSchool(i, schoolCode)).map((i) => i.id),
      schoolCode,
    ).toEqual(["main", "south", "north", "their south"]);
  }
  expect(paymentsToSend(items, { userId: "u1", schoolCode: "abc", only: "south" }).map((i) => i.id)).toEqual(["south"]);
});

test("a kept payment says at which campus it was taken, to somebody who works at several", () => {
  const places = [
    { address: "abc", campus: "North" },
    { address: "abc~cmsouth1", campus: "South" },
  ];
  expect(takenAt({ schoolCode: "abc" }, places)).toBe("Taken at North.");
  expect(takenAt({ schoolCode: "abc~cmsouth1" }, places)).toBe("Taken at South.");
  expect(takenAt({ schoolCode: "abc~cmwest1" }, places)).toBe("Taken at a campus where you no longer have a role.");
  // one place in the school, or a main role that belongs to no campus: nothing to tell apart
  expect(takenAt({ schoolCode: "abc" }, [{ address: "abc", campus: null }])).toBeNull();
  expect(takenAt({ schoolCode: "abc" }, [])).toBeNull();
});

test("an answer says whether the payment is recorded, waits or is refused", () => {
  expect(sendOutcome({ ok: true, status: 201 })).toEqual({ kind: "recorded" });
  for (const status of [0, 401, 429]) expect(sendOutcome({ ok: false, status })).toMatchObject({ kind: "waiting", stop: true });
  expect(sendOutcome({ ok: false, status: 503 })).toMatchObject({ kind: "waiting", stop: false });
  expect(sendOutcome({ ok: false, status: 404 }).kind).toBe("refused");
  const twice = sendOutcome({ ok: false, status: 409, message: "That receipt number is already used." });
  expect(twice.kind).toBe("refused");
  if (twice.kind === "refused") expect(twice.reason).toContain("already on the invoice");
  expect(sendOutcome({ ok: false, status: 400, message: "Too much." })).toEqual({ kind: "refused", reason: "Too much." });
});
