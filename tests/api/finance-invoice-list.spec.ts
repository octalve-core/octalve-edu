import "../support/env";
import { test, expect } from "@playwright/test";
import { removeCreatedTenants, seedInstance } from "../support/db";
import { SAAS_URL } from "../support/env";
import { api } from "../support/http";
import { longInvoiceList } from "../support/invoice-list-world";
import { summariseInvoices } from "@/lib/finance/service";
import { trustedTenantId } from "@/lib/tenant/verified-tenant";

// The invoice list and its totals cover every invoice the viewer may see, however many there are: a search looks through all of them, the pages give each one once, and the totals
// are added up by the database over the whole set, inside the viewer's campus for a campus administrator.

let w: Awaited<ReturnType<typeof longInvoiceList>>;

test.beforeAll(async () => {
  await seedInstance();
  w = await longInvoiceList();
});

test.afterAll(async () => {
  await removeCreatedTenants();
});

type Page = { items: { id: string; invoiceNo: string }[]; total: number; totalPages: number };

async function list(cookie: string, query: Record<string, string>): Promise<Page> {
  const res = await api(`/api/v1/schools/${w.school.code}/finance/invoices?${new URLSearchParams(query)}`, { baseUrl: SAAS_URL, cookie });
  expect(res.status).toBe(200);
  return res.json.data as unknown as Page;
}

test("a search looks through every invoice, not only the newest hundred", async () => {
  const oldest = w.rows[0]!;
  for (const q of [oldest.admissionNo, "okonkwo adaeze", "Adaeze Okonkwo", oldest.invoiceNo.toLowerCase()]) {
    const found = await list(w.admin.cookie, { q });
    expect(
      found.items.map((i) => i.invoiceNo),
      `search for ${q}`,
    ).toEqual([oldest.invoiceNo]);
    expect(found.total).toBe(1);
  }
  // neither character stands for "anything": nothing here contains them
  for (const q of ["%", "_"]) expect((await list(w.admin.cookie, { q })).total, `search for ${q}`).toBe(0);
});

test("the pages give every invoice once, and a status is filtered over all of them", async () => {
  const seen: string[] = [];
  let pages = 1;
  for (let page = 1; page <= pages; page++) {
    const answer = await list(w.admin.cookie, { page: String(page), pageSize: "7" });
    seen.push(...answer.items.map((i) => i.invoiceNo));
    pages = answer.totalPages;
  }
  expect(seen).toHaveLength(105);
  expect(new Set(seen).size).toBe(105);
  expect((await list(w.admin.cookie, { status: "PAID" })).total).toBe(11);
});

test("the totals add up every invoice the viewer may see", async () => {
  const tenantId = trustedTenantId(w.school.id);
  const whole = await summariseInvoices(tenantId, { userId: w.admin.user.id, roles: ["ADMIN"], permissions: [], campusId: null });
  // 94 invoices of 1,000 that are not waived; 11 paid in full and 11 with 400 paid; 72 unpaid and 11 owing 600
  expect(whole).toEqual({ invoiced: "94000", collected: "15400", outstanding: "78600" });

  const north = w.rows.filter((r) => r.campusId === w.north.id);
  const sum = (pick: (r: (typeof north)[number]) => number) => String(north.reduce((n, r) => n + pick(r), 0));
  const campus = await summariseInvoices(tenantId, {
    userId: w.northAdmin.user.id,
    roles: ["CAMPUS_ADMIN"],
    permissions: [],
    campusId: w.north.id,
  });
  expect(campus).toEqual({
    invoiced: sum((r) => r.totalAmount),
    collected: sum((r) => r.amountPaid),
    outstanding: sum((r) => r.totalAmount - r.amountPaid),
  });
  expect(campus.invoiced).not.toBe(whole.invoiced);
});

test("a campus administrator's search stays inside their campus", async () => {
  const south = w.rows[4]!;
  expect(south.campusId).toBe(w.south.id);
  expect((await list(w.admin.cookie, { q: south.admissionNo })).total).toBe(1);
  expect((await list(w.northAdmin.cookie, { q: south.admissionNo })).total).toBe(0);
});
