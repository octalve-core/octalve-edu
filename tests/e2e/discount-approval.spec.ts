import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { Role, addMembership, createTenant, createUser, db, removeCreatedTenants, seedInstance, type TestTenant } from "../support/db";
import { SAAS_URL } from "../support/env";
import { expect, test } from "../support/fixtures";
import { signInThroughUi, signOut, waitForHydration } from "./helpers";

// A discount that waits for an administrator (task 0107), in a real browser on a desktop and a phone: a finance officer asks, the administrator finds it on the Finance page and approves it,
// and another is refused with a reason.
test.use({ baseURL: SAAS_URL });

let school: TestTenant;
let invoiceId: string;

test.beforeAll(async () => {
  await seedInstance();
});
test.beforeEach(async () => {
  school = await createTenant({ name: "Greenfield Academy" });
  await db.schoolSettings.update({ where: { tenantId: school.id }, data: { discountWorkflowMode: "APPROVAL_REQUIRED" } });
  const session = await db.academicSession.create({
    data: { tenantId: school.id, label: "2043", startDate: new Date("2043-09-01"), endDate: new Date("2044-07-01") },
  });
  const period = await db.academicPeriod.create({
    data: {
      tenantId: school.id,
      sessionId: session.id,
      kind: "TERM",
      ordinal: 1,
      label: "First term",
      startDate: new Date("2043-09-02"),
      endDate: new Date("2043-12-20"),
    },
  });
  const student = await db.studentRecord.create({
    data: { tenantId: school.id, firstName: "Fatima", lastName: "Aliyu", dateOfBirth: new Date("2031-03-15"), admissionNo: "DA-1" },
  });
  invoiceId = (
    await db.invoice.create({
      data: { tenantId: school.id, studentId: student.id, periodId: period.id, invoiceNo: "INV-DA-1", totalAmount: 10000, lineItems: [] },
    })
  ).id;
});
test.afterEach(async () => {
  await removeCreatedTenants();
});

async function person(name: string, role: Role, permissions: "CAN_MANAGE_FINANCE"[] = []) {
  const user = await createUser({ name });
  await addMembership(user.id, school.id, role, null, permissions);
  return user;
}
async function accessible(page: Page, what: string) {
  const { violations } = await new AxeBuilder({ page }).include("main").analyze();
  expect(
    violations.flatMap((v) => v.nodes.map((n) => `${v.id} ${n.target.join(" ")}`)),
    what,
  ).toEqual([]);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, `${what}: sideways scroll`).toBeLessThanOrEqual(0);
}
const open = async (page: Page, path: string) => {
  await page.goto(`/schools/${school.code}${path}`);
  await waitForHydration(page);
};

test("a finance officer asks, the administrator finds it and approves it, and the next one is refused with a reason", async ({ page }) => {
  const bursar = await person("Bola Bursar", Role.NON_TEACHING_STAFF, ["CAN_MANAGE_FINANCE"]);
  const admin = await person("Amina Admin", Role.ADMIN);

  await signInThroughUi(page, bursar);
  await open(page, `/finance/invoices/${invoiceId}`);
  await page.getByRole("button", { name: "Apply Discount" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("This waits for an administrator of the school.");
  await dialog.getByLabel("Discount Amount").fill("2500");
  await dialog.getByLabel("Reason / Scholarship Scheme").fill("Second child");
  await dialog.getByRole("button", { name: "Send for approval" }).click();
  await expect(page.getByRole("main")).toContainText("Waiting for an administrator (asked by Bola Bursar)");
  await expect(page.getByRole("button", { name: /^Approve/ })).toHaveCount(0);
  await accessible(page, "the invoice, as the one who asked");
  await signOut(page);

  await signInThroughUi(page, admin);
  await open(page, "/finance");
  const waiting = page.getByRole("region", { name: "Discounts waiting for approval (1)" });
  await expect(waiting).toContainText("Fatima Aliyu");
  await accessible(page, "the Finance page with one waiting");
  await waiting.getByRole("link", { name: "Open INV-DA-1" }).click();
  await waitForHydration(page);
  await accessible(page, "the invoice with the decision buttons");
  await page.getByRole("button", { name: /^Approve/ }).click();
  await expect(page.getByRole("main")).toContainText("The discount was approved and taken off.");
  await expect(page.getByRole("main")).toContainText("Taken off");
  expect(Number((await db.invoice.findUniqueOrThrow({ where: { id: invoiceId } })).totalAmount)).toBe(7500);

  await db.invoiceDiscount.create({
    data: { tenantId: school.id, invoiceId, amount: 100, reason: "Late request", status: "PENDING", appliedByUserId: bursar.id },
  });
  await open(page, `/finance/invoices/${invoiceId}`);
  await page.getByRole("button", { name: /^Refuse/ }).click();
  await page.getByLabel("Why is it refused?").fill("Not agreed");
  await accessible(page, "the invoice while refusing");
  await page.getByRole("button", { name: "Refuse the discount" }).click();
  await expect(page.getByRole("main")).toContainText("Refused: Not agreed");
  expect(Number((await db.invoice.findUniqueOrThrow({ where: { id: invoiceId } })).totalAmount)).toBe(7500);
});
