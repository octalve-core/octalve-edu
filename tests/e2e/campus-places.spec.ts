import type { Page } from "@playwright/test";
import { brand } from "@/lib/brand";
import {
  Role,
  addMembership,
  addPost,
  createTenant,
  createUser,
  db,
  removeCreatedTenants,
  seedInstance,
  type TestTenant,
} from "../support/db";
import { SAAS_URL } from "../support/env";
import { expect, test } from "../support/fixtures";
import { fillCredentials, signInButton, signInThroughUi, waitForHydration } from "./helpers";

// Somebody who works at several campuses of one school, in a real browser (ADR 0019): they act at one of them at a time and change place from the list of their schools. Runs on the desktop and on
// the phone: the sidebar's switcher and the breadcrumb on the one, the More sheet and the top bar on the other. That nothing changes for a person with one place is what every other shell test
// says; the same screens with long names, in both themes, are in responsive-and-a11y.spec.ts.
test.use({ baseURL: SAAS_URL });

let school: TestTenant;
let other: TestTenant;
let north: string;
let south: string;
let harbour: string; // a campus of the school where nobody in this file works

test.beforeAll(async () => {
  await seedInstance();
  school = await createTenant({ name: "Greenfield Academy", campuses: ["North", "South", "Harbour Road"] });
  other = await createTenant({ name: "Hillcrest School", campuses: ["Mill Lane"] });
  [north, south, harbour] = school.campuses.map((campus) => campus.id);
});
test.afterAll(async () => {
  await removeCreatedTenants();
});

/// The address of a page at the school's own code (the main role) or at a campus.
const at = (campusId: string | null, path = "") => `/schools/${school.code}${campusId === null ? "" : `~${campusId}`}${path}`;

const mainNav = (page: Page) => page.getByRole("navigation", { name: "Main" });
const sheet = (page: Page) => page.getByRole("dialog");
const sidebar = (page: Page) => page.locator("#app-sidebar");
const switcher = (page: Page) => sidebar(page).getByRole("button", { name: /^School/ });
const heading = (page: Page) => page.getByRole("main").getByRole("heading", { level: 1 });

/// Their main role is at North, their post at South.
async function person(main: Role = Role.TEACHING_STAFF, post: Role = Role.CAMPUS_ADMIN) {
  const user = await createUser({ name: "Amina Yusuf" });
  await addMembership(user.id, school.id, main, north);
  await addPost(user.id, school.id, post, south);
  return user;
}
async function signedIn(page: Page, main?: Role, post?: Role) {
  const user = await person(main, post);
  await signInThroughUi(page, user);
  await expect(page).toHaveURL("/dashboard"); // more than one place to work: they choose
  return user;
}
async function open(page: Page, path: string) {
  await page.goto(path);
  await waitForHydration(page); // the tests click straight away
}
/// Opens the list of the person's places and returns the link to one of them.
async function placeInList(page: Page, isMobile: boolean, campus: string) {
  const list = isMobile ? sheet(page) : sidebar(page);
  if (isMobile) await mainNav(page).getByRole("button", { name: "More" }).click();
  else await switcher(page).click();
  return list.getByRole("link", { name: new RegExp(`^Greenfield Academy, ${campus}`) });
}
const goTo = async (page: Page, isMobile: boolean, campus: string) => (await placeInList(page, isMobile, campus)).click();

/// Everything around the page that says where the person is and what they are there.
async function expectShellAt(
  page: Page,
  isMobile: boolean,
  place: { campus: string; role: string; address: string; administers: boolean },
) {
  const list = isMobile ? sheet(page) : sidebar(page);
  if (isMobile) {
    // the breadcrumb of wider screens is in the header too, and hidden here
    await expect(page.locator("header").getByText(place.campus, { exact: true }).filter({ visible: true })).toBeVisible();
  } else {
    const crumbs = page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("listitem");
    await expect(crumbs).toHaveText(["Greenfield Academy", place.campus, "Overview"]);
    await expect(page.getByRole("group", { name: "Signed in as" })).toContainText(place.role);
  }
  const current = await placeInList(page, isMobile, place.campus);
  await expect(current).toHaveAttribute("aria-current", "true");
  await expect(list.locator('[aria-current="true"]')).toHaveCount(1);
  await expect(list.getByRole("link", { name: /^Greenfield Academy, / })).toHaveCount(2);
  if (isMobile) await expect(list.getByText(`${place.role} · Greenfield Academy, ${place.campus}`)).toBeVisible();
  const users = list.getByRole("link", { name: "Users" });
  if (place.administers) await expect(users).toHaveAttribute("href", `${place.address}/users`);
  else await expect(users).toHaveCount(0);
  await page.keyboard.press("Escape");
}

test.describe("choosing where to work", () => {
  test("the front door offers each campus with the role held there; the one opened is what everything around the page shows, and so after a switch", async ({
    page,
    isMobile,
  }) => {
    await signedIn(page);
    await expect(page.getByText("Choose where to work.")).toBeVisible();
    const cards = page.getByRole("main").getByRole("link");
    await expect(cards).toHaveCount(2);
    await expect(cards.nth(0)).toContainText("Greenfield Academy, North");
    await expect(cards.nth(0)).toContainText("Teaching staff");
    await expect(cards.nth(1)).toContainText("Greenfield Academy, South");
    await expect(cards.nth(1)).toContainText("Campus administrator");

    await cards.nth(1).click();
    await expect(page).toHaveURL(at(south));
    await expect(page).toHaveTitle(`Your school · South · ${brand.name}`);
    await expect(page.getByRole("main").getByText("Campus administrator")).toBeVisible();
    await waitForHydration(page);
    await expectShellAt(page, isMobile, { campus: "South", role: "Campus administrator", address: at(south), administers: true });

    await goTo(page, isMobile, "North");
    await expect(page).toHaveURL(at(null));
    await expect(page).toHaveTitle(`Your school · ${brand.name}`);
    await expect(page.getByRole("main").getByText("Teaching staff")).toBeVisible();
    if (isMobile) await expect(sheet(page)).toBeHidden();
    else await expect(switcher(page)).toHaveAttribute("aria-expanded", "false");
    await expectShellAt(page, isMobile, { campus: "North", role: "Teaching staff", address: at(null), administers: false });
  });

  test("a screen reader is told where the person is now after a switch, and nothing at any other moment", async ({ page, isMobile }) => {
    await signedIn(page);
    await open(page, at(south));
    const spoken = page.locator('p.sr-only[aria-live="polite"]');
    await expect(spoken).toHaveCount(1);
    await expect(spoken).toHaveText("");
    await mainNav(page).getByRole("link", { name: "People" }).click();
    await expect(page).toHaveURL(at(south, "/people"));
    await expect(heading(page)).toHaveText("People");
    await expect(spoken).toHaveText("");

    await goTo(page, isMobile, "North");
    await expect(page).toHaveURL(at(null));
    await expect(spoken).toHaveText("You are now at Greenfield Academy, North, as Teaching staff.");
  });

  test("outside a school the list asks where to work, in full", async ({ page, isMobile }) => {
    test.skip(isMobile, "the sidebar exists from the `lg` breakpoint up");
    await signedIn(page);
    await open(page, "/account");
    const asks = switcher(page).getByText("Choose where to work");
    await expect(asks).toBeVisible();
    expect(await asks.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0); // not cut off
  });

  test("with a campus name on two lines nothing jumps when the rail opens", async ({ page, isMobile }) => {
    test.skip(isMobile, "the sidebar exists from the `lg` breakpoint up");
    const long = await createTenant({ name: "Greenfield Academy", campuses: ["Annex", "Victoria Island and Lekki Phase One"] });
    const user = await createUser({ name: "Amina Yusuf" });
    await addMembership(user.id, long.id, Role.CAMPUS_ADMIN, long.campuses[0].id);
    await addPost(user.id, long.id, Role.CAMPUS_ADMIN, long.campuses[1].id);
    await signInThroughUi(page, user);
    await open(page, `/schools/${long.code}~${long.campuses[1].id}`);
    const width = () => sidebar(page).evaluate((el) => Math.round(el.getBoundingClientRect().width));
    const link = mainNav(page).getByRole("link", { name: "Overview" });
    expect((await switcher(page).getByText("Victoria Island").boundingBox())!.height).toBeGreaterThan(30); // two lines of it, or this proves nothing

    await sidebar(page).getByRole("button", { name: "Collapse sidebar" }).click();
    await expect.poll(width).toBe(64);
    const resting = (await link.boundingBox())!;
    await link.hover();
    await expect.poll(width).toBe(248);
    expect(Math.abs((await link.boundingBox())!.y - resting.y)).toBeLessThanOrEqual(1);
  });

  test("signed out at a campus, signing in comes back to the page at that campus", async ({ page }) => {
    const user = await person();
    await page.goto(at(south, "/people"));
    await expect(page).toHaveURL(/\/login\?next=/);
    await fillCredentials(page, user.email, user.password);
    await signInButton(page).click();
    await expect(page).toHaveURL(at(south, "/people"), { timeout: 15_000 });
    await expect(heading(page)).toHaveText("People");
  });
});

test.describe("what is saved goes to the campus of its own page", () => {
  const classForm = async (page: Page, campusId: string | null, name: string) => {
    await open(page, at(campusId, "/academics?section=classes"));
    await page.getByRole("button", { name: "New class" }).click();
    await sheet(page).getByLabel("Name").fill(name);
    await sheet(page).getByLabel("Order (optional)").fill("5");
  };
  const save = (page: Page) => sheet(page).getByRole("button", { name: "Create class" }).click();
  const campusOf = async (name: string) =>
    (await db.classGroup.findMany({ where: { tenantId: school.id, name }, select: { campusId: true } })).map((row) => row.campusId);

  test("two tabs at two campuses: each form is saved at its own, also one opened before the other tab switched", async ({
    page,
    isMobile,
  }) => {
    await signedIn(page, Role.CAMPUS_ADMIN, Role.CAMPUS_ADMIN);
    const second = await page.context().newPage();
    await classForm(page, null, `North Class ${isMobile}`);

    await open(second, at(null));
    await goTo(second, isMobile, "South");
    await expect(second).toHaveURL(at(south));
    await classForm(second, south, `South Class ${isMobile}`);

    await save(page); // the form that was open all the while
    await expect(
      page
        .getByRole("listitem")
        .filter({ hasText: `North Class ${isMobile}` })
        .first(),
    ).toBeVisible();
    await save(second);
    await expect(
      second
        .getByRole("listitem")
        .filter({ hasText: `South Class ${isMobile}` })
        .first(),
    ).toBeVisible();
    expect(await campusOf(`North Class ${isMobile}`)).toEqual([north]);
    expect(await campusOf(`South Class ${isMobile}`)).toEqual([south]);
    await second.close();
  });

  test("a role that has ended while its page was open saves nothing", async ({ page, isMobile }) => {
    const user = await signedIn(page);
    await classForm(page, south, `Too Late ${isMobile}`);
    await db.staffPost.deleteMany({ where: { userId: user.id } });
    await save(page);
    await expect(sheet(page).getByText("You don't have access to this school.")).toBeVisible();
    expect(await campusOf(`Too Late ${isMobile}`)).toEqual([]);
  });

  test("an alert half written at one campus is not carried to the other by the Back button", async ({ page, isMobile }) => {
    await signedIn(page, Role.CAMPUS_ADMIN, Role.CAMPUS_ADMIN);
    await open(page, at(null));
    await goTo(page, isMobile, "South");
    await expect(page).toHaveURL(at(south));
    const drawer = page.getByRole("dialog", { name: "Quick Tools" });
    const words = drawer.getByPlaceholder("Compose quick urgent broadcast...");
    await page.getByRole("button", { name: /Open Quick Tools/i }).click();
    await drawer.getByRole("button", { name: "Quick Alert" }).click();
    await expect(drawer.getByText("At Greenfield Academy, South")).toBeVisible();
    await words.fill("South closes at noon today.");

    await page.goBack();
    await expect(page).toHaveURL(at(null));
    await expect(drawer.getByText("At Greenfield Academy, North")).toBeVisible();
    await expect(words).toHaveValue("");
  });
});

test.describe("a page that does not open here", () => {
  test("the role here does not open it and another one does: it says so, and offers the same page there", async ({ page }) => {
    await signedIn(page);
    const answer = await page.goto(at(null, "/users?status=all"));
    expect(answer!.status()).toBe(403);
    await expect(heading(page)).toHaveText("Your role at North can't open this page");
    await expect(page.getByText("You are at Greenfield Academy, North, as Teaching staff. Your other role can open it:")).toBeVisible();
    await page.getByRole("link", { name: "Open it at South, as Campus administrator" }).click();
    await expect(page).toHaveURL(at(south, "/users?status=all"));
    await expect(heading(page)).toHaveText("Users");
  });

  test("no role of theirs opens it: the plain words, and no offer", async ({ page }) => {
    await signedIn(page);
    await page.goto(at(null, "/settings"));
    await expect(heading(page)).toHaveText("You don't have access to this school");
    await expect(page.getByRole("link", { name: /^Open it at/ })).toHaveCount(0);
  });

  test("a campus where they hold no role reads the same whether it is the school's, another school's or nobody's, and offers the places they have", async ({
    page,
  }) => {
    await signedIn(page);
    const read: string[] = [];
    for (const campusId of [harbour, other.campuses[0].id, "cm0000000000000000000000"]) {
      const answer = await page.goto(at(campusId, "/people?section=staff"));
      expect(answer!.status()).toBe(403);
      await expect(heading(page)).toHaveText("You have no role at the campus in this address");
      read.push(await page.getByRole("main").innerText());
    }
    expect(new Set(read).size).toBe(1);
    expect(read[0]).not.toMatch(/Harbour|Hillcrest|Mill Lane/);
    await expect(page.getByRole("link", { name: "Open it at North, as Teaching staff" })).toHaveAttribute(
      "href",
      at(null, "/people?section=staff"),
    );
    await page.getByRole("link", { name: "Open it at South, as Campus administrator" }).click();
    await expect(page).toHaveURL(at(south, "/people?section=staff"));
    await expect(heading(page)).toHaveText("People");
  });

  test("a record of the other campus is not found here, and the same page is offered there; the words are those of a record that does not exist", async ({
    page,
  }) => {
    await signedIn(page);
    const pupil = await db.studentRecord.create({
      data: {
        tenantId: school.id,
        campusId: south,
        firstName: "Bola",
        lastName: "South",
        dateOfBirth: new Date("2015-02-02"),
        admissionNo: "PLACES/001",
      },
    });
    const read: string[] = [];
    for (const id of ["cm0000000000000000000000", pupil.id]) {
      const answer = await page.goto(at(null, `/people/students/${id}`));
      expect(answer!.status()).toBe(404);
      await expect(heading(page)).toHaveText("We couldn't find that page");
      await expect(page.getByText("If it belongs to another campus where you work, open it there:")).toBeVisible();
      read.push(await page.getByRole("main").innerText());
    }
    expect(read[1]).toBe(read[0]);
    await page.getByRole("link", { name: "Open it at South, as Campus administrator" }).click();
    await expect(page).toHaveURL(at(south, `/people/students/${pupil.id}`));
    await expect(page.getByText("Bola South at Greenfield Academy.")).toBeVisible();
  });
});
