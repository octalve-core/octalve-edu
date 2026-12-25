import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { test, expect } from "../support/fixtures";
import { db, resetDatabase, seedInstance } from "../support/db";
import { SAAS_SETUP_TOKEN, SAAS_URL } from "../support/env";
import { alertWith, fillCredentials, signInButton } from "./helpers";

// The first account of an installation for several schools (task 0096) in a real browser, desktop and phone: a fresh server leads to /setup, the person who installed it types the token and their own
// details, signs in and stands on the platform pages. What the route refuses is tests/api/platform-setup.spec.ts; a Solo install's wizard is setup-handoff.spec.ts.
test.use({ baseURL: SAAS_URL });
test.describe.configure({ mode: "serial" });
test.beforeEach(async () => {
  await resetDatabase();
});
test.afterAll(async () => {
  await resetDatabase();
  await seedInstance(); // leave the database usable for whatever runs next
});

const ADMIN = { name: "Amina Yusuf", email: "amina@platform.test", password: "correct-horse-battery-9" };
const complete = (page: Page) => page.getByRole("button", { name: "Complete setup" });
const token = (page: Page) => page.getByLabel("Deployment setup token");
const done = (page: Page) => page.getByRole("heading", { name: "Setup complete" });

async function fillWizard(page: Page) {
  await page.getByLabel("Administrator name").fill(ADMIN.name);
  await page.getByLabel("Administrator email").fill(ADMIN.email);
  await page.getByLabel("Password", { exact: true }).fill(ADMIN.password);
  await page.getByLabel("Confirm password", { exact: true }).fill(ADMIN.password);
}
async function expectAccessible(page: Page, what: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(
    violations.map((v) => `${v.id} [${v.impact}] ${v.help}`),
    `accessibility violations on ${what}`,
  ).toEqual([]);
}

test("from an empty server to the platform pages: the token, the account, the sign-in", async ({ page }) => {
  await page.goto("/login");
  await expect(page).toHaveURL(/\/setup$/);
  await expect(page).toHaveTitle(/Set up this installation/);
  await expect(page.getByText("It creates the platform administrator, the account that creates the schools")).toBeVisible();
  await expect(page.getByLabel("School name")).toHaveCount(0);
  await expect(page.getByLabel("Administrator name")).toBeFocused();
  await expectAccessible(page, "the set-up form");

  await fillWizard(page);
  await expect(complete(page)).toBeDisabled(); // the token is part of the form, not a surprise after it
  await token(page).fill("not-the-token");
  await complete(page).click();
  await expect(alertWith(page, "Invalid or missing setup token")).toBeVisible();
  expect(await db.user.count()).toBe(0);

  await token(page).fill(SAAS_SETUP_TOKEN);
  await complete(page).click();
  await expect(done(page)).toBeVisible();
  await expect(page.getByText(`The platform administrator account for ${ADMIN.email} has been created.`)).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "turn on two-step verification" })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "SETUP_TOKEN" })).toBeVisible();
  await expect(page.getByText("Two-step verification isn't ready on this server")).toHaveCount(0); // this server has its key
  await expectAccessible(page, "the end of the set-up");

  await page.getByRole("button", { name: "Continue to sign in" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await fillCredentials(page, ADMIN.email, ADMIN.password);
  await signInButton(page).click();
  await expect(page).toHaveURL(/\/platform$/, { timeout: 15_000 });
  await expect(page.getByText("Turn on two-step verification first")).toBeVisible();
  await page.getByRole("link", { name: "Open your account" }).click();
  await expect(page).toHaveURL(/\/account$/);

  await page.goto("/setup"); // closed for good: a signed-in person is led on from the sign-in page
  await expect(page).not.toHaveURL(/\/setup$/);
});

test("a server that cannot do two-step verification yet says so at the end of the set-up, where it can still be put right", async ({
  page,
}) => {
  await page.route("**/api/v1/setup", (route) =>
    route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({
        data: { admin: { id: "x", name: ADMIN.name, email: ADMIN.email }, twoStepReady: false },
        meta: {},
        error: null,
      }),
    }),
  );
  await page.goto("/setup");
  await fillWizard(page);
  await token(page).fill(SAAS_SETUP_TOKEN);
  await complete(page).click();
  await expect(done(page)).toBeVisible();
  await expect(page.getByText("Two-step verification isn't ready on this server")).toBeVisible();
  await expect(page.getByText("MFA_ENCRYPTION_KEY")).toBeVisible();
  await expectAccessible(page, "the end of the set-up with a warning");
});
