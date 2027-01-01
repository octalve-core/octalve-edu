import type { Page } from "@playwright/test";
import { Role, addMembership, addPost, createTenant, createUser, db, removeCreatedTenants, seedInstance, type TestTenant, type TestUser } from "../support/db"; // prettier-ignore
import { SAAS_URL } from "../support/env";
import { expect, test } from "../support/fixtures";
import { signInThroughUi, waitForHydration } from "./helpers";

// What a person is at each campus, on the Users page in a real browser, desktop and phone (task 0103, ADR 0019): given and ended in one window by a school administrator, and ended at their own
// campus by a campus administrator.
test.use({ baseURL: SAAS_URL });

let school: TestTenant;
let tola: TestUser; // teaches at North

test.beforeAll(async () => {
  await seedInstance();
});
test.beforeEach(async () => {
  school = await createTenant({ name: "Greenfield Academy", campuses: ["North", "South", "West"] });
  tola = await createUser({ name: "Tola Teacher" });
  await addMembership(tola.id, school.id, Role.TEACHING_STAFF, campus("North"));
});
test.afterEach(async () => {
  await removeCreatedTenants();
});

const campus = (name: string) => school.campuses.find((row) => row.name === name)!.id;
const row = (page: Page) => page.getByRole("listitem").filter({ hasText: "Tola Teacher" });
const dialog = (page: Page) => page.getByRole("dialog");
const roles = () => db.staffPost.findMany({ where: { tenantId: school.id, userId: tola.id }, select: { campusId: true, role: true } });

async function openUsers(page: Page, role: Role, campusId: string | null = null) {
  const user = await createUser({ name: "Amina Yusuf" });
  await addMembership(user.id, school.id, role, campusId);
  await signInThroughUi(page, user);
  await page.goto(`/schools/${school.code}/users`);
  await waitForHydration(page);
  await expect(row(page)).toBeVisible();
  return user;
}

test("an administrator gives roles at two campuses in one save, with their password, and ends one of them", async ({ page }) => {
  const admin = await openUsers(page, Role.ADMIN);
  await row(page).getByRole("button", { name: "Campuses and roles for Tola Teacher" }).click();
  await expect(dialog(page)).toContainText("Main campus: North");
  await expect(dialog(page).getByRole("button", { name: "Save" })).toBeDisabled();
  await expect(dialog(page).getByLabel("Your password")).toHaveCount(0);

  await dialog(page).getByLabel("South", { exact: true }).selectOption({ label: "Campus administrator" });
  await dialog(page).getByLabel("West", { exact: true }).selectOption({ label: "Non-teaching staff" });
  await dialog(page).getByRole("button", { name: "Choose the extra permissions at West" }).click();
  await dialog(page).getByLabel("Manage fees and payments").check();
  await expect(dialog(page)).toContainText("2 changes");
  await expect(dialog(page)).toContainText("will be able to change the people, classes, payments and notices of South.");

  // no password, then a wrong one: both are said beside the field, and what was chosen stays
  await dialog(page).getByRole("button", { name: "Save" }).click();
  await expect(dialog(page)).toContainText("Enter your password.");
  await dialog(page).getByLabel("Your password").fill("not the password");
  await dialog(page).getByRole("button", { name: "Save" }).click();
  await expect(dialog(page)).toContainText("Incorrect password");
  expect(await roles()).toEqual([]);
  await dialog(page).getByLabel("Your password").fill(admin.password);
  await dialog(page).getByRole("button", { name: "Save" }).click();

  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByRole("status")).toContainText("Saved for Tola Teacher. South: Campus administrator; West: Non-teaching staff.");
  await expect(row(page)).toContainText("Also at South: Campus administrator");
  await expect(row(page)).toContainText("Also at West: Non-teaching staff (extra: manage fees and payments)");

  await row(page).getByRole("button", { name: "Campuses and roles for Tola Teacher" }).click();
  await dialog(page).getByLabel("South", { exact: true }).selectOption({ label: "No role here" });
  await expect(dialog(page)).toContainText("They lose access to South on their next request.");
  await expect(dialog(page)).toContainText("1 change");
  await dialog(page).getByRole("button", { name: "Save" }).click();
  await expect(row(page)).not.toContainText("Also at South");
  expect(await roles()).toEqual([{ campusId: campus("West"), role: "NON_TEACHING_STAFF" }]);
});

test("the Edit window is about the main role, and says when it would end the others", async ({ page }) => {
  await addPost(tola.id, school.id, Role.TEACHING_STAFF, campus("South"));
  await openUsers(page, Role.ADMIN);
  await row(page).getByRole("button", { name: "Change role or campus for Tola Teacher" }).click();
  await expect(dialog(page).getByLabel("Main campus")).toHaveValue(campus("North"));
  await dialog(page).getByLabel("Main role").selectOption({ label: "Parent" });
  await expect(dialog(page)).toContainText("saving ends their roles at South.");
  await dialog(page).getByLabel("Main role").selectOption({ label: "Teaching staff" });
  await dialog(page).getByLabel("Main campus").selectOption({ label: "South" });
  await dialog(page).getByRole("button", { name: "Save changes" }).click();
  await expect(dialog(page)).toContainText("They already have a role at this campus.");
});

test("a campus administrator ends the role somebody has at their campus, and cannot stop somebody who works elsewhere", async ({
  page,
}) => {
  await addPost(tola.id, school.id, Role.TEACHING_STAFF, campus("South"));
  const both = await createUser({ name: "Bola Both" });
  await addMembership(both.id, school.id, Role.NON_TEACHING_STAFF, campus("South"));
  await addPost(both.id, school.id, Role.TEACHING_STAFF, campus("West"));
  await openUsers(page, Role.CAMPUS_ADMIN, campus("South"));

  const bola = page.getByRole("listitem").filter({ hasText: "Bola Both" });
  await expect(bola).toContainText("Also works elsewhere in the school.");
  await expect(bola).toContainText("Only a school administrator can suspend or deactivate them.");
  await expect(bola.getByRole("button", { name: "Deactivate Bola Both" })).toHaveCount(0);
  await expect(page.getByRole("main")).not.toContainText("North");
  await expect(page.getByRole("main")).not.toContainText("West");

  await row(page).getByRole("button", { name: "End the role of Tola Teacher at South" }).click();
  await expect(dialog(page)).toContainText(
    "They lose access to South on their next request and keep the rest of their work at the school.",
  );
  await dialog(page).getByRole("button", { name: "End role" }).click();
  await expect(page.getByRole("status")).toContainText("Tola Teacher no longer has a role at South.");
  await expect(row(page)).toHaveCount(0);
  expect(await roles()).toEqual([]);
});
