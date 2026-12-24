import type { Page } from "@playwright/test";
import { test, expect } from "../support/fixtures";
import { Role, createTenant, removeCreatedTenants, seedInstance, type TestTenant } from "../support/db";
import { SAAS_URL } from "../support/env";
import { member, type Person } from "../support/qbank-world";
import { signInThroughUi, waitForHydration } from "./helpers";

// Only a school administrator saves a notification template, so only they are offered the change (ISS-0072).

test.use({ baseURL: SAAS_URL });

let school: TestTenant;
test.beforeAll(async () => {
  await seedInstance();
});
test.beforeEach(async () => {
  school = await createTenant({ name: "Template Access School", campuses: ["Alpha Campus"] });
});
test.afterEach(async () => {
  await removeCreatedTenants();
});

async function openTemplates(page: Page, person: Person) {
  await signInThroughUi(page, person.user);
  await page.goto(`/schools/${school.code}/communication`);
  await waitForHydration(page);
  await page.getByRole("tab", { name: "Notification Templates" }).click();
  await expect(page.getByRole("button", { name: "Preview" }).first()).toBeVisible();
}

const customize = (page: Page) => page.getByRole("button", { name: "Customize" });
const onlyAnAdministrator = (page: Page) => page.getByText("Only a school administrator can change a template.");

test("a school administrator is offered Customize", async ({ page }) => {
  await openTemplates(page, await member(school, Role.ADMIN, null));

  await expect(customize(page).first()).toBeVisible();
  await expect(onlyAnAdministrator(page)).toHaveCount(0);
});

test("a campus administrator reads and previews templates, and is told who can change one", async ({ page }) => {
  await openTemplates(page, await member(school, Role.CAMPUS_ADMIN, school.campuses[0].id));

  await expect(onlyAnAdministrator(page)).toBeVisible();
  await expect(customize(page)).toHaveCount(0);
});
