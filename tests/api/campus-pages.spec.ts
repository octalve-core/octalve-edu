import "../support/env";
import { Permission, Role } from "@prisma/client";
import { expect, test } from "@playwright/test";
import manifest from "@/app/manifest";
import { brand } from "@/lib/brand";
import { mayOpenPage, type SchoolPage } from "@/lib/tenant/page-access";
import { SAAS_URL } from "../support/env";
import {
  addMembership,
  addPost,
  createTenant,
  createUser,
  removeCreatedTenants,
  seedInstance,
  type TestTenant,
  type TestUser,
} from "../support/db";
import { api, cookieHeader, loginAs } from "../support/http";

// The pages of a school at each of the places where a person works (ADR 0019), over real HTTP and without a browser: where the front door leads, which pages open to which role, and what an
// address that names no place of theirs says. The screens themselves are the subject of tests/e2e/campus-places.spec.ts.

const SAAS = { baseUrl: SAAS_URL };

let school: TestTenant;
let other: TestTenant;
let north: string;
let south: string;
let harbour: string; // a campus of the school where nobody in this file works

const at = (campusId: string | null) => (campusId === null ? school.code : `${school.code}~${campusId}`);

async function cookieFor(user: TestUser): Promise<string> {
  const res = await loginAs(user, SAAS);
  expect(res.status, `sign-in of ${user.email}`).toBe(200);
  return cookieHeader(res.token!);
}
/// Somebody with a main role at North and, when `post` is given, a role at South.
async function worker(name: string, main: Role, post?: { role: Role; permissions?: Permission[] }): Promise<string> {
  const user = await createUser({ name });
  await addMembership(user.id, school.id, main, north);
  if (post) await addPost(user.id, school.id, post.role, south, post.permissions);
  return cookieFor(user);
}
const page = (path: string, cookie: string) => api(path, { ...SAAS, cookie });
const titleOf = (html: string) => /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? null;
/// The links in the page's own area, without the shell's around it.
const linksIn = (html: string) => {
  const main = /<main[\s>][\s\S]*?<\/main>/.exec(html)?.[0] ?? "";
  return [...main.matchAll(/<a\s[^>]*href="([^"]*)"/g)].map((match) => match[1].replaceAll("&amp;", "&"));
};

test.beforeAll(async () => {
  await seedInstance();
  school = await createTenant({ name: "Greenfield Academy", campuses: ["North", "South", "Harbour Road"] });
  other = await createTenant({ name: "Hillcrest School", campuses: ["Mill Lane"] });
  [north, south, harbour] = school.campuses.map((campus) => campus.id);
});
test.afterAll(async () => {
  await removeCreatedTenants();
});

test.describe("the front door", () => {
  test("one place opens at once; with a role at a second campus both are offered, each at its own address", async () => {
    const one = await page("/dashboard", await worker("One Place", Role.TEACHING_STAFF));
    expect([one.status, one.headers.get("location")]).toEqual([307, `/schools/${school.code}`]);

    const two = await page("/dashboard", await worker("Two Places", Role.TEACHING_STAFF, { role: Role.CAMPUS_ADMIN }));
    expect(two.status).toBe(200);
    expect(linksIn(two.text)).toEqual([`/schools/${at(null)}`, `/schools/${at(south)}`]);
  });

  test("a shortcut of the installed app goes on into the place that is chosen", async () => {
    const one = await worker("One Shortcut", Role.TEACHING_STAFF);
    const two = await worker("Two Shortcuts", Role.TEACHING_STAFF, { role: Role.CAMPUS_ADMIN });
    const shortcuts = manifest().shortcuts!.map((shortcut) => shortcut.url);
    expect(shortcuts.length).toBeGreaterThan(3);
    for (const url of shortcuts) {
      const asked = new URL(url, SAAS_URL);
      const [path, query] = asked.searchParams.has("tool") ? ["", asked.search] : ["/academics", "?section=attendance"];
      const straight = await page(url, one);
      expect([straight.status, straight.headers.get("location")], url).toEqual([307, `/schools/${school.code}${path}${query}`]);
      expect(linksIn((await page(url, two)).text), url).toEqual([
        `/schools/${at(null)}${path}${query}`,
        `/schools/${at(south)}${path}${query}`,
      ]);
    }
  });
});

test.describe("which pages open", () => {
  /// Every page of a school, by an address a browser can ask for. "none" is no record's id, so a page of one record that opens says that it is not there.
  const PATHS: readonly (readonly [SchoolPage, string])[] = [
    ["overview", ""],
    ["lms", "/lms"],
    ["academics", "/academics"],
    ["promotion", "/academics?section=promotion"],
    ["people", "/people"],
    ["people", "/people/students/none"],
    ["people", "/people/staff/none"],
    ["results", "/results"],
    ["question-bank", "/question-bank"],
    ["programs", "/programs"],
    ["programs", "/programs/none"],
    ["programs", "/programs/none/certificates/none"],
    ["forms", "/forms"],
    ["form", "/forms/none"],
    ["communication", "/communication"],
    ["users", "/users"],
    ["finance", "/finance"],
    ["finance", "/finance/invoices/none"],
    ["settings", "/settings"],
    ["support", "/support"],
    ["children", "/children"],
    ["learn", "/learn"],
  ];
  const { CAMPUS_ADMIN, TEACHING_STAFF, NON_TEACHING_STAFF } = Role;

  // The main role is always one that opens other pages than the post does: a page judged by the wrong one of the two shows here.
  for (const [who, main, role, permissions] of [
    ["a campus administrator", NON_TEACHING_STAFF, CAMPUS_ADMIN, []],
    ["a teacher", CAMPUS_ADMIN, TEACHING_STAFF, []],
    ["a member of staff who does not teach", CAMPUS_ADMIN, NON_TEACHING_STAFF, []],
    ["a member of staff who keeps the books", TEACHING_STAFF, NON_TEACHING_STAFF, [Permission.CAN_MANAGE_FINANCE]],
  ] as const) {
    test(`${who} by a post: the pages of that role open there, and those of the main role at the school's own address`, async () => {
      const cookie = await worker("Holds Two Roles", main, { role, permissions: [...permissions] });
      for (const [name, path] of PATHS)
        for (const [address, holder] of [
          [at(south), { role, permissions }],
          [at(null), { role: main, permissions: [] }],
        ] as const) {
          const answer = await page(`/schools/${address}${path}`, cookie);
          const opens = mayOpenPage(holder, name);
          const what = `${path || "the overview"} as ${holder.role}`;
          if (opens) expect([200, 404], what).toContain(answer.status);
          else expect(answer.status, what).toBe(403);
        }
    });
  }
});

test("an address that names none of the person's places is refused, whatever is behind it, and its page gives no campus or school away", async () => {
  const cookie = await worker("Asks Around", Role.TEACHING_STAFF, { role: Role.CAMPUS_ADMIN });
  const addresses = {
    "a campus of the school without a post": at(harbour),
    "the campus of the main role": at(north),
    "a campus that does not exist": at("cm0000000000000000000000"),
    "another school's campus": at(other.campuses[0].id),
    "another school": other.code,
    "a school that does not exist": "no-such-school",
  };
  for (const [what, address] of Object.entries(addresses)) {
    const refused = await page(`/schools/${address}/people`, cookie);
    expect(refused.status, what).toBe(403);
    for (const secret of ["Harbour Road", "Hillcrest", "Mill Lane"]) expect(refused.text, `${what}: ${secret}`).not.toContain(secret);
    // the closed page is drawn above the school's own layout, so it takes no page's title either: nothing of the school, the campus or the page is in the tab
    expect(titleOf(refused.text), what).toBe(brand.name);
  }
});

test("the browser's tab says which campus, at a further one only", async () => {
  const cookie = await worker("Two Tabs", Role.TEACHING_STAFF, { role: Role.CAMPUS_ADMIN });
  const title = async (path: string) => titleOf((await page(`/schools/${path}`, cookie)).text);
  expect(await title(at(south))).toBe(`Your school · South · ${brand.name}`);
  expect(await title(`${at(south)}/people`)).toBe(`People · South · ${brand.name}`);
  expect(await title(at(null))).toBe(`Your school · ${brand.name}`);
  expect(await title(`${at(null)}/people`)).toBe(`People · ${brand.name}`);
});
