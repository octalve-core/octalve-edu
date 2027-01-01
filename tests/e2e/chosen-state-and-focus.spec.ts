import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";
import { test, expect } from "../support/fixtures";
import { Role, createTenant, db, removeCreatedTenants, seedInstance, type TestTenant } from "../support/db";
import { SAAS_URL } from "../support/env";
import { member } from "../support/qbank-world";
import { setTheme } from "../support/theme";
import { signInThroughUi, waitForHydration } from "./helpers";

// What is chosen is said and not only coloured, chosen text can be read, and a box drawn over the page holds the keyboard and gives it back (ISS-0079, ISS-0080).

test.use({ baseURL: SAAS_URL });

let school: TestTenant;
test.beforeAll(async () => {
  await seedInstance();
});
test.beforeEach(async () => {
  school = await createTenant({ name: "Chosen State School" });
});
test.afterEach(async () => {
  await removeCreatedTenants();
});

async function signInAsAdmin(page: Page, path: string) {
  const admin = await member(school, Role.ADMIN, null, "Amina Admin");
  await signInThroughUi(page, admin.user);
  await page.goto(`/schools/${school.code}${path}`);
  await waitForHydration(page);
}

async function contrastProblems(page: Page) {
  // The buttons fade from one colour to the next: a scan straight after a click would read a colour on the way there.
  await page.evaluate(async () => {
    const fading = document.getAnimations().filter((animation) => animation instanceof CSSTransition);
    await Promise.all(fading.map((animation) => animation.finished.catch(() => undefined)));
  });
  const { violations } = await new AxeBuilder({ page }).include("main").withRules(["color-contrast"]).analyze();
  return violations.flatMap((v) => v.nodes.map((n) => `${n.target.join(" ")}: ${n.failureSummary}`));
}

const pressed = (control: Locator) => expect(control).toHaveAttribute("aria-pressed", "true");
const notPressed = (control: Locator) => expect(control).toHaveAttribute("aria-pressed", "false");

test("the roll can be read, and says which status is chosen and whose it is", async ({ page }) => {
  const session = await db.academicSession.create({
    data: {
      tenantId: school.id,
      label: "2040/2041",
      startDate: new Date("2040-09-01"),
      endDate: new Date("2041-07-01"),
      status: "ACTIVE",
    },
  });
  const group = await db.classGroup.create({ data: { tenantId: school.id, name: "Primary 1", sortOrder: 1 } });
  const arm = await db.classArm.create({ data: { tenantId: school.id, classGroupId: group.id, name: "Diamond" } });
  const student = await db.studentRecord.create({
    data: { tenantId: school.id, admissionNo: "CS-1", firstName: "Fatima", lastName: "Aliyu", dateOfBirth: new Date("2031-03-15") },
  });
  await db.studentEnrollment.create({
    data: { tenantId: school.id, studentId: student.id, sessionId: session.id, classArmId: arm.id, status: "ACTIVE" },
  });
  await signInAsAdmin(page, "/academics?section=attendance");
  await expect(page.getByText("Aliyu, Fatima")).toBeVisible();

  for (const theme of ["light", "dark"]) {
    await setTheme(page, theme);
    for (const status of ["PRESENT", "LATE", "ABSENT", "EXCUSED"]) {
      await page.getByRole("button", { name: status, exact: true }).click();
      expect(await contrastProblems(page), `${status} chosen, ${theme} theme`).toEqual([]);
    }
  }

  const roll = page.getByRole("group", { name: "Attendance of Fatima Aliyu" });
  await pressed(roll.getByRole("button", { name: "EXCUSED" }));
  await notPressed(roll.getByRole("button", { name: "PRESENT" }));
  await expect(page.getByRole("textbox", { name: "Remarks for Fatima Aliyu" })).toBeVisible();
});

test("the channel and filter buttons of Communication say which is chosen", async ({ page }) => {
  await signInAsAdmin(page, "/communication");

  await pressed(page.getByRole("button", { name: "Email", exact: true }));
  await notPressed(page.getByRole("button", { name: "SMS", exact: true }));

  await page.getByRole("tab", { name: "Notification Templates" }).click();
  await pressed(page.getByRole("button", { name: "ALL", exact: true }));
  await notPressed(page.getByRole("button", { name: "SMS", exact: true }));

  await page.getByRole("tab", { name: "Delivery Logs & Diagnostics" }).click();
  await pressed(page.getByRole("button", { name: "ALL", exact: true }).first());
});

/// Presses Tab well past the number of controls in the box: focus may leave the page for the browser's own controls, but never reaches the page behind.
async function keyboardStaysInside(page: Page, box: Locator) {
  await expect(box).toBeVisible();
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press("Tab");
    const behind = await page.evaluate(() => {
      const at = document.activeElement;
      return at && at !== document.body && !at.closest('dialog, [role="dialog"]') ? at.outerHTML.slice(0, 120) : null;
    });
    expect(behind, "focus reached the page behind the box").toBeNull();
  }
}

test("Quick Tools holds the keyboard, says which tool is open, and gives focus back", async ({ page }) => {
  await signInAsAdmin(page, "");
  const opener = page.getByRole("button", { name: /Open Quick Tools/ });
  await opener.click();
  const drawer = page.getByRole("dialog", { name: "Quick Tools" });
  await keyboardStaysInside(page, drawer);
  await pressed(drawer.getByRole("button", { name: "Calculator" }));
  await notPressed(drawer.getByRole("button", { name: "Scratchpad" }));

  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await expect(opener).toBeFocused();
});

for (const { path, button, title } of [
  { path: "/academics", button: "Schedule Slot", title: "Schedule New Lesson Slot" },
  { path: "", button: "New Notice", title: "Create Broadcast Notice" },
]) {
  test(`the "${title}" box holds the keyboard and gives focus back`, async ({ page }) => {
    await signInAsAdmin(page, path);
    const opener = page.getByRole("button", { name: button, exact: true });
    await opener.click();
    const box = page.getByRole("dialog", { name: title });

    await keyboardStaysInside(page, box);
    await page.keyboard.press("Escape");
    await expect(box).toBeHidden();
    await expect(opener).toBeFocused();
  });
}
