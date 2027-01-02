import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { Role, addMembership, createTenant, createUser, db, removeCreatedTenants, seedInstance, type TestTenant } from "../support/db";
import { SAAS_URL } from "../support/env";
import { expect, test } from "../support/fixtures";
import { signInThroughUi } from "./helpers";

// Task 0109 in a real browser on a desktop and a phone: an administrator held for two-step verification is told why on the Account page; the activity log is searched.
test.use({ baseURL: SAAS_URL });

let school: TestTenant;

test.beforeAll(async () => {
  await seedInstance();
});
test.beforeEach(async () => {
  school = await createTenant({ name: "Greenfield Academy" });
});
test.afterEach(async () => {
  await removeCreatedTenants();
});

async function accessible(page: Page, what: string) {
  const { violations } = await new AxeBuilder({ page }).include("main").analyze();
  expect(
    violations.flatMap((v) => v.nodes.map((n) => `${v.id} ${n.target.join(" ")}`)),
    what,
  ).toEqual([]);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, `${what}: sideways scroll`).toBeLessThanOrEqual(0);
}

async function administrator() {
  const admin = await createUser({ name: "Ada Admin" });
  await addMembership(admin.id, school.id, Role.ADMIN);
  return admin;
}

test("a school that asks for two-step verification sends its administrator to Account, and says why", async ({ page }) => {
  await signInThroughUi(page, await administrator());
  // The school turns the requirement on while the administrator is signed in.
  await db.schoolSettings.update({ where: { tenantId: school.id }, data: { mfaRequiredForAdmins: true } });

  await page.goto(`/schools/${school.code}/people`);
  await expect(page).toHaveURL(/\/account\?setup=two-step/);
  await expect(page.getByRole("main").getByRole("status").filter({ hasText: "asks for two-step verification" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Two-step verification" })).toBeVisible();
  await accessible(page, "account, held");
});

test("the settings screen offers the switch only to somebody who has two-step verification", async ({ page }) => {
  await signInThroughUi(page, await administrator());
  await page.goto(`/schools/${school.code}/settings`);
  const toggle = page.getByRole("switch", { name: "Administrators must use two-step verification" });
  await expect(toggle).toBeDisabled();
  await expect(page.getByRole("main")).toContainText("set it up on your own account first");
});

test("an administrator searches the activity log", async ({ page }) => {
  const admin = await administrator();
  await db.auditLog.createMany({
    data: ["TEST_ROLL_MOVED", "TEST_FEE_CHANGED"].map((action) => ({
      tenantId: school.id,
      actorUserId: admin.id,
      action,
      targetType: "Thing",
      targetId: "thing-1",
      afterValue: { note: "a-very-long-unbroken-value-".repeat(8) },
    })),
  });
  await signInThroughUi(page, admin);
  await page.goto(`/schools/${school.code}/activity`);

  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: "Test roll moved" })).toBeVisible();
  await expect(main.getByRole("heading", { name: "Test fee changed" })).toBeVisible();
  await main.getByText("What changed").first().click();
  await accessible(page, "activity log");

  await main.getByLabel("Kind of action").selectOption("TEST_FEE_CHANGED");
  await main.getByRole("button", { name: "Search" }).click();
  await expect(main.getByRole("heading", { name: "Test roll moved" })).toHaveCount(0);
  await expect(main.getByRole("heading", { name: "Test fee changed" })).toBeVisible();

  await main.getByLabel("Person").fill("nobody at all");
  await main.getByRole("button", { name: "Search" }).click();
  await expect(main).toContainText("Nothing matches.");
});
