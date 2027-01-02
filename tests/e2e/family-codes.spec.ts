import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { Role, addMembership, createTenant, createUser, db, removeCreatedTenants, seedInstance, type TestTenant } from "../support/db";
import { SAAS_URL } from "../support/env";
import { expect, test } from "../support/fixtures";
import { signInThroughUi, signOut, waitForHydration } from "./helpers";

// Access codes in a real browser on a desktop and a phone (task 0108, ADR 0020): the administrator makes a guardian's code and a class's slips, and the guardian signs in with the code.
test.use({ baseURL: SAAS_URL });

let school: TestTenant;
let studentId: string;
let armId: string;

test.beforeAll(async () => {
  await seedInstance();
});
test.beforeEach(async () => {
  school = await createTenant({ name: "Greenfield Academy" });
  await db.schoolSettings.update({ where: { tenantId: school.id }, data: { accessCodesForGuardians: true } });
  const session = await db.academicSession.create({
    data: { tenantId: school.id, label: "2046", startDate: new Date("2046-09-01"), endDate: new Date("2047-07-01"), status: "ACTIVE" },
  });
  await db.academicPeriod.create({
    data: {
      tenantId: school.id,
      sessionId: session.id,
      kind: "TERM",
      ordinal: 1,
      label: "First term",
      startDate: new Date("2046-09-02"),
      endDate: new Date("2046-12-20"),
      isCurrent: true,
    },
  });
  const group = await db.classGroup.create({ data: { tenantId: school.id, name: "Primary 1", sortOrder: 1 } });
  armId = (await db.classArm.create({ data: { tenantId: school.id, classGroupId: group.id, name: "Diamond" } })).id;
  studentId = (
    await db.studentRecord.create({
      data: { tenantId: school.id, firstName: "Fatima", lastName: "Aliyu", dateOfBirth: new Date("2038-03-15"), admissionNo: "GF/001" },
    })
  ).id;
  await db.studentEnrollment.create({
    data: { tenantId: school.id, studentId, sessionId: session.id, classArmId: armId, status: "ACTIVE" },
  });
  const guardian = await db.guardianRecord.create({
    data: { tenantId: school.id, firstName: "Maryam", lastName: "Aliyu", phone: "08030001111" },
  });
  await db.guardianLink.create({
    data: { tenantId: school.id, studentId, guardianId: guardian.id, relationship: "MOTHER", isPrimary: true },
  });
});
test.afterEach(async () => {
  await removeCreatedTenants();
});

async function accessible(page: Page, what: string, scope = "main") {
  const { violations } = await new AxeBuilder({ page }).include(scope).analyze();
  expect(
    violations.flatMap((v) => v.nodes.map((n) => `${v.id} ${n.target.join(" ")}`)),
    what,
  ).toEqual([]);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, `${what}: sideways scroll`).toBeLessThanOrEqual(0);
}

test("an administrator makes a guardian's code, and the guardian signs in with it and sees their child and no account pages", async ({
  page,
  isMobile,
}) => {
  const admin = await createUser({ name: "Amina Admin" });
  await addMembership(admin.id, school.id, Role.ADMIN);
  await signInThroughUi(page, admin);
  await page.goto(`/schools/${school.code}/people/students/${studentId}`);
  await waitForHydration(page);
  await page.getByRole("button", { name: "Make an access code for Maryam Aliyu" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("GF/001");
  await expect(dialog).toContainText(`/family/${school.code}`);
  const code = (await dialog.getByText(/^[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$/).textContent())!;
  await accessible(page, "the slip in its window", "dialog");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("main")).toContainText("Access code for First term 2046.");
  await expect(page.getByRole("main")).toContainText("Signs in with an access code");
  await accessible(page, "the pupil's page with a code");
  await signOut(page);
  await page.waitForURL(/\/login/);

  await page.goto(`/family/${school.code}`);
  await waitForHydration(page);
  await accessible(page, "the family sign-in");
  await page.getByLabel("Admission number").fill("GF/001");
  // The code opens the account for the whole term, so it is hidden as it is typed unless the person asks (task 0109).
  await expect(page.getByLabel("Access code")).toHaveAttribute("type", "password");
  await page.getByRole("button", { name: "Show code" }).click();
  await expect(page.getByLabel("Access code")).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Hide code" }).click();
  await page.getByLabel("Access code").fill("AAAA-2222");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("don't match");
  await page.getByLabel("Access code").fill(code);
  await page.getByRole("button", { name: "Sign in" }).click();

  await page.waitForURL(new RegExp(`/schools/${school.code}`));
  await page.goto(`/schools/${school.code}/children`);
  await expect(page.getByRole("main")).toContainText("Fatima");
  await accessible(page, "my children, signed in with a code");
  if (isMobile) await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "More" }).click();
  else await page.getByRole("button", { name: /Maryam Aliyu/ }).click();
  await expect(page.getByRole("button", { name: "Sign out" }).filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Profile" })).toHaveCount(0);

  await page.goto("/account");
  await expect(page).not.toHaveURL(/\/account$/);
  await page.goto(`/schools/${school.code}/users`);
  await expect(page.getByRole("heading", { name: "You don't have access to this school" })).toBeVisible();
});

test("the slips of a class are made from the students list", async ({ page }) => {
  const admin = await createUser({ name: "Amina Admin" });
  await addMembership(admin.id, school.id, Role.ADMIN);
  await signInThroughUi(page, admin);
  await page.goto(`/schools/${school.code}/people`);
  await waitForHydration(page);
  await expect(page.getByRole("button", { name: "Access slips…" })).toHaveCount(0);
  await page.getByLabel("Class", { exact: true }).selectOption(armId);
  await page.getByRole("button", { name: "Access slips…" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Make pupils' slips" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Make guardians' slips" }).click();
  await expect(dialog).toContainText("Maryam Aliyu");
  await expect(dialog.getByRole("button", { name: "Print" })).toBeVisible();
  await accessible(page, "a class's slips", "dialog");
  await page.emulateMedia({ media: "print" });
  await expect(page.locator("#slip-print")).toBeVisible();
  await expect(page.locator("main")).toBeHidden();
});
