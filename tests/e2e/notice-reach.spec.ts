import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";
import { Permission } from "@prisma/client";
import { test, expect } from "../support/fixtures";
import { Role, createTenant, createUser, db, removeCreatedTenants, seedInstance, type TestTenant } from "../support/db";
import { SAAS_URL } from "../support/env";
import { currentTheme, setTheme } from "../support/theme";
import { signInThroughUi } from "./helpers";

// What the notice composer offers each member (task 0097), in a real browser, desktop and phone: a teacher the classes they teach, staff who may publish their campus, a campus administrator what the
// server takes from them, the administrator everything. The rule itself is tested in tests/api/announcements-reach.spec.ts.

test.use({ baseURL: SAAS_URL });
test.describe.configure({ timeout: 120_000 });

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
async function checkBothThemes(page: Page, what: string) {
  const initial = await currentTheme(page);
  for (const theme of ["dark", "light"]) {
    await setTheme(page, theme);
    const { violations } = await new AxeBuilder({ page }).withTags(WCAG).analyze();
    expect(
      violations.map((v) => `${v.id} [${v.impact}] ${v.help}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`),
      `accessibility violations on ${what} [${theme} theme]`,
    ).toEqual([]);
  }
  await setTheme(page, initial);
}

let school: TestTenant;
let north: string;
const arm: Record<string, string> = {};
let subjectId: string;

test.beforeAll(async () => {
  await seedInstance();
});
test.beforeEach(async () => {
  school = await createTenant({ name: "Composer School", campuses: ["North", "South"] });
  north = school.campuses[0].id;
  subjectId = (await db.subject.create({ data: { tenantId: school.id, name: "Mathematics" } })).id;
  const make = async (key: string, group: string, campusId: string | null, sortOrder: number) => {
    const { id } = await db.classGroup.create({ data: { tenantId: school.id, campusId, name: group, sortOrder } });
    arm[key] = (await db.classArm.create({ data: { tenantId: school.id, classGroupId: id, name: "A" } })).id;
  };
  await make("wide", "JSS 1", null, 1);
  await make("north", "JSS 2 North", north, 2);
  await make("other", "JSS 3 North", north, 3);
  await make("south", "JSS 2 South", school.campuses[1].id, 4);
});
test.afterEach(async () => {
  await removeCreatedTenants();
});

/// Signs a member in and opens the school's page.
async function open(page: Page, role: Role, campusId: string | null, opts: { permissions?: Permission[]; teaches?: string[] } = {}) {
  const user = await createUser({ name: "Ada Member" });
  await db.tenantMembership.create({ data: { userId: user.id, tenantId: school.id, role, campusId, permissions: opts.permissions ?? [] } });
  if (opts.teaches) {
    const staff = await db.staffRecord.create({
      data: { tenantId: school.id, campusId, userId: user.id, category: "TEACHING", firstName: "Ada", lastName: "Member" },
    });
    for (const key of opts.teaches)
      await db.staffSubjectAssignment.create({ data: { tenantId: school.id, staffRecordId: staff.id, subjectId, classArmId: arm[key] } });
  }
  await signInThroughUi(page, user);
  await page.goto(`/schools/${school.code}`);
  await expect(page.getByRole("heading", { name: "Announcements & School Notices" })).toBeVisible();
  return user;
}
const newNotice = (page: Page) => page.getByRole("button", { name: "New Notice" });
const feedItem = (page: Page, title: string) => page.getByRole("article").filter({ hasText: title });
const choices = (page: Page, label: string | RegExp) => page.getByRole("dialog").getByLabel(label).getByRole("option").allTextContents();
/// The class to choose. By its exact label: the roles beside it are labelled "... Everyone in the Class".
const classField = (form: Locator) => form.getByLabel("Class", { exact: true });
const only = async (title: string) => db.announcement.findFirstOrThrow({ where: { tenantId: school.id, title } });

test("a teacher writes to a class they teach: the form offers those classes and no campus, and the notice names its class in full", async ({
  page,
}) => {
  await open(page, Role.TEACHING_STAFF, north, { teaches: ["wide", "north"] });
  await newNotice(page).click();
  const form = page.getByRole("dialog", { name: "Create Class Notice" });
  await expect(form).toBeVisible();
  expect(await choices(page, "Class")).toEqual(["Choose a class", "JSS 1 A", "JSS 2 North A"]);
  await expect(form.getByLabel(/^Campus/)).toHaveCount(0);
  expect(
    await form
      .getByRole("group", { name: /Empty = Everyone in the Class/ })
      .getByRole("button")
      .allTextContents(),
  ).toEqual(["Students", "Parents", "Teachers"]);
  await checkBothThemes(page, "a teacher's notice form");

  // Without a class it is not sent, and nothing typed is lost.
  await form.getByLabel("Announcement Title").fill("Bring your atlas");
  await form.getByLabel("Notice Content").fill("We start the map work on Monday.");
  await form.getByRole("button", { name: "Post to Class" }).click();
  await expect(form).toBeVisible();
  expect(await db.announcement.count({ where: { tenantId: school.id } })).toBe(0);

  await classField(form).selectOption({ label: "JSS 1 A" });
  await form.getByRole("button", { name: "Post to Class" }).click();
  await expect(form).toBeHidden();
  await expect(feedItem(page, "Bring your atlas")).toContainText("JSS 1 A");
  await expect(feedItem(page, "Bring your atlas")).toContainText("North");
  await expect(feedItem(page, "Bring your atlas")).toContainText("Everyone");
  await expect(feedItem(page, "Bring your atlas")).not.toContainText("School-wide");
  expect(await only("Bring your atlas")).toMatchObject({ classArmId: arm.wide, campusId: north, targetRoles: [] });
});

test("a teacher with one class has it chosen; one with none is told why there is no button", async ({ page, browser }) => {
  await open(page, Role.TEACHING_STAFF, north, { teaches: ["north"] });
  await newNotice(page).click();
  await expect(classField(page.getByRole("dialog"))).toHaveValue(arm.north);

  const context = await browser.newContext({ baseURL: SAAS_URL, extraHTTPHeaders: { "x-real-ip": "10.77.0.4" } });
  try {
    const other = await context.newPage();
    await open(other, Role.TEACHING_STAFF, north, { teaches: [] });
    await expect(other.getByText("You can post notices once you are assigned a class.")).toBeVisible();
    await expect(newNotice(other)).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test("a teacher puts right the words of an older notice to the whole school, and its audience stays as it was", async ({ page }) => {
  const user = await open(page, Role.TEACHING_STAFF, north, { teaches: ["north"] });
  await db.announcement.create({
    data: {
      tenantId: school.id,
      title: "Older notice",
      body: "From before.",
      authorUserId: user.id,
      targetRoles: [Role.PARENT, Role.NON_TEACHING_STAFF],
      publishedAt: new Date("2026-01-10T00:00:00.000Z"),
    },
  });
  await page.reload();
  await expect(feedItem(page, "Older notice")).toContainText("Non-teaching staff"); // a role by its name, not as it is stored
  await feedItem(page, "Older notice").getByRole("button", { name: "Edit" }).click();
  const form = page.getByRole("dialog", { name: "Edit Announcement" });
  expect(await choices(page, "Class")).toEqual(["No single class (as it is now)", "JSS 2 North A"]);
  await expect(form.getByRole("button", { name: "Non-teaching Staff" })).toHaveAttribute("aria-pressed", "true");
  await form.getByLabel("Announcement Title").fill("Older notice, put right");
  await form.getByRole("button", { name: "Update Notice" }).click();
  await expect(form).toBeHidden();
  expect(await only("Older notice, put right")).toMatchObject({
    classArmId: null,
    campusId: null,
    targetRoles: ["PARENT", "NON_TEACHING_STAFF"],
  });

  // To change who it is for, it has to become a class notice: the refusal is said in the form.
  await feedItem(page, "Older notice, put right").getByRole("button", { name: "Edit" }).click();
  await form.getByRole("button", { name: "Non-teaching Staff" }).click();
  await form.getByRole("button", { name: "Update Notice" }).click();
  await expect(form.getByText("Choose one of the classes you teach.")).toBeVisible();
  await classField(form).selectOption({ label: "JSS 2 North A" });
  await form.getByRole("button", { name: "Update Notice" }).click();
  await expect(form).toBeHidden();
  expect(await only("Older notice, put right")).toMatchObject({ classArmId: arm.north, campusId: north, targetRoles: ["PARENT"] });
});

test("a notice whose class was archived since can still be put right, and stays with that class", async ({ page }) => {
  const user = await open(page, Role.ADMIN, null);
  await db.announcement.create({
    data: {
      tenantId: school.id,
      title: "Trip on Friday",
      body: "Bring lunch.",
      authorUserId: user.id,
      campusId: north,
      classArmId: arm.north,
      publishedAt: new Date("2026-01-10T00:00:00.000Z"),
    },
  });
  await db.classArm.update({ where: { id: arm.north }, data: { archivedAt: new Date() } });
  await page.reload();
  await feedItem(page, "Trip on Friday").getByRole("button", { name: "Edit" }).click();
  const form = page.getByRole("dialog", { name: "Edit Announcement" });
  await form.getByLabel("Announcement Title").fill("Trip on Monday");
  await form.getByRole("button", { name: "Update Notice" }).click();
  await expect(form).toBeHidden();
  await expect(feedItem(page, "Trip on Monday")).toContainText("JSS 2 North A");
  expect(await only("Trip on Monday")).toMatchObject({ classArmId: arm.north, campusId: north });
});

test("staff who may publish write to their campus and its classes; before, they had no button", async ({ page }) => {
  await open(page, Role.NON_TEACHING_STAFF, north, { permissions: [Permission.CAN_PUBLISH_CONTENT] });
  await newNotice(page).click();
  const form = page.getByRole("dialog", { name: "Create Broadcast Notice" });
  expect(await choices(page, /^Campus/)).toEqual(["North"]);
  expect(await choices(page, "Class Arm (Optional)")).toEqual(["All Class Arms", "JSS 1 A", "JSS 2 North A", "JSS 3 North A"]);
  await expect(form.getByRole("group", { name: /Empty = Everyone at the Campus/ })).toBeVisible();
  await form.getByLabel("Announcement Title").fill("Gate closes at six");
  await form.getByLabel("Notice Content").fill("Please collect your children before then.");
  await form.getByRole("button", { name: "Broadcast Notice" }).click();
  await expect(form).toBeHidden();
  await expect(feedItem(page, "Gate closes at six")).toContainText("North");
  expect(await only("Gate closes at six")).toMatchObject({ classArmId: null, campusId: north });
});

test("a campus administrator is offered the classes of their campus, the administrator every campus and class, and a clerk nothing", async ({
  page,
  browser,
}) => {
  await open(page, Role.CAMPUS_ADMIN, north);
  await newNotice(page).click();
  expect(await choices(page, /^Campus/)).toEqual(["North"]);
  expect(await choices(page, "Class Arm (Optional)")).toEqual(["All Class Arms", "JSS 2 North A", "JSS 3 North A"]); // not the whole school's class, which the server refuses from them

  for (const [role, check] of [
    [
      Role.ADMIN,
      async (other: Page) => {
        await newNotice(other).click();
        expect(await choices(other, "Campus (Optional)")).toEqual(["All Campuses", "North", "South"]);
        expect(await choices(other, "Class Arm (Optional)")).toEqual([
          "All Class Arms",
          "JSS 1 A",
          "JSS 2 North A",
          "JSS 3 North A",
          "JSS 2 South A",
        ]);
      },
    ],
    [Role.NON_TEACHING_STAFF, async (other: Page) => expect(newNotice(other)).toHaveCount(0)],
  ] as const) {
    const context = await browser.newContext({ baseURL: SAAS_URL, extraHTTPHeaders: { "x-real-ip": `10.77.1.${role.length}` } });
    try {
      const other = await context.newPage();
      await open(other, role, role === Role.ADMIN ? null : north);
      await check(other);
    } finally {
      await context.close();
    }
  }
});
