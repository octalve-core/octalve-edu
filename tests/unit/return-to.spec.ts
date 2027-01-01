import { test, expect } from "@playwright/test";
import { RETURN_TO_HEADER, loginPathFor, safeReturnTo } from "@/lib/auth/return-to";

// "Take me back to the page I asked for" after signing in (task 0082): only a path inside this site is ever followed.

/// A character by its number, so that no invisible character is written in this file.
const at = (code: number) => String.fromCodePoint(code);
const E_ACUTE = at(0xe9);
/// Characters no address may hold as they are: C0 controls, DEL, a C1 control and the two Unicode line separators.
const CONTROLS = [0x00, 0x09, 0x0a, 0x0d, 0x1f, 0x7f, 0x85, 0x2028, 0x2029].map(at);

const KEPT = [
  "/",
  "/students",
  "/students?page=2&q=ada",
  "/schools/abc/people?section=staff",
  "/schools/abc~cm3x9k2p40001/people?section=staff", // a campus of the school (lib/tenant/address.ts)
  "/users#top",
  "/results/export?term=1",
  "/loginhelp",
  "/setups",
  "/apiary",
  "/dashboards",
  "/dashboard?tool=calculator",
  "/account",
  "/platform",
  "/a//b",
  "/x?q=a%2Fb%0A",
  "/x?q=100%25",
  "/x?q=%zz",
  "/x?next=//h",
  "/x?my_rsc=1",
];

const refused = (values: unknown[]) => {
  for (const value of values) expect(safeReturnTo(value), String(JSON.stringify(value)).slice(0, 60)).toBeNull();
};

test("an in-site path, with its query, is kept as it is", () => {
  for (const value of KEPT) expect(safeReturnTo(value), value).toBe(value);
});

test("a path is answered in the spelling a browser shows", () => {
  expect(safeReturnTo("/students?q=a b")).toBe("/students?q=a%20b");
  expect(safeReturnTo(`/x?q=${E_ACUTE}`)).toBe("/x?q=%C3%A9");
  expect(safeReturnTo(`/${E_ACUTE}cole`)).toBe("/%C3%A9cole");
  for (const value of ["/a/../students", "/./students", "/a/%2e%2e/students", "/students ", "/students?"])
    expect(safeReturnTo(value), value).toBe("/students");
  expect(safeReturnTo(`/x?q=${at(0xd800)}`)).toBe("/x?q=%EF%BF%BD"); // a lone surrogate does not throw
});

test("the router's own mark is removed and nothing else", () => {
  expect(safeReturnTo("/students?page=2&_rsc=abc&q=ada")).toBe("/students?page=2&q=ada");
  expect(safeReturnTo("/students?_rsc=abc")).toBe("/students");
  expect(safeReturnTo("/students?_rsc=1&q=a%20b")).toBe("/students?q=a+b");
  expect(safeReturnTo("/dashboard?_rsc=1")).toBeNull();
});

test("an address of another host, or one that is not a path, is refused", () => {
  refused([
    "//h",
    "//h/path",
    "///h",
    "/\\h",
    "/\\\\h",
    "https://h",
    "http://localhost:3000/students",
    "javascript:alert(1)",
    "data:text/html,x",
    "students",
    "",
    " /students",
    `${at(0x09)}/students`,
    "/x?q=a\\b",
  ]);
  for (const control of CONTROLS) refused([`/stud${control}ents`, `/x?q=${control}`, `/x#${control}`, `/students${control}`]);
});

test("a path whose dot segments resolve to a leading double slash is refused", () => {
  refused(["/.//h", "/..//h", "/x/..//h", "/%2e//h", "/%2E%2E//h", "/x/%2e%2e//h", "/.%2e//h", "/x/.././/h"]);
});

test("a path that reads two ways, or does not decode, is refused", () => {
  refused(["/%2Fh", "/%5Ch", "/%09/h", "/%0a/h", "/%00", "/%7f", "/%C2%85", "/%E2%80%A8", "/%25", "/%252Fh", "/x%2Fy"]);
  refused(["/%", "/%zz", "/%ff", "/%ED%A0%80"]);
});

test("the pages of signing in and setting up, the API and Next's files are never returned to, in any spelling", () => {
  refused([
    "/login",
    "/login/",
    "/login?next=/x",
    "/login#x",
    "/login/mfa",
    "/%6cogin",
    "/x/../login",
    "/./login",
    "/logout",
    "/setup",
    "/setup/x",
    "/forgot-password",
    "/reset-password",
    "/accept-invite",
    "/confirm-email",
    "/api",
    "/api?x",
    "/api/v1/auth/me",
    "/_next/static/x.js",
  ]);
  refused(["/dashboard", "/dashboard?", "/x/../dashboard"]); // where a person goes anyway
});

test("only a short string is accepted", () => {
  expect(safeReturnTo(`/${"a".repeat(511)}`)).toBe(`/${"a".repeat(511)}`);
  refused([`/${"a".repeat(512)}`, `/x?q=${E_ACUTE.repeat(200)}`]); // the second is over the limit once encoded
  refused([undefined, null, 5, true, {}, [], ["/students"], new String("/students")]);
});

test("every accepted value stays on this site, is stable, and survives the sign-in address", () => {
  const origins = ["https://school.example", "http://localhost:3100", "https://a.b.octalve.test"];
  for (const value of KEPT) {
    for (const origin of origins) {
      const url = new URL(value, origin);
      expect(url.origin, value).toBe(origin);
      expect(`${url.pathname}${url.search}${url.hash}`, value).toBe(value);
    }
    expect(safeReturnTo(safeReturnTo(value)), value).toBe(value);
    expect(new URL(loginPathFor(value), "http://x").searchParams.get("next") ?? value, value).toBe(value);
  }
});

test("loginPathFor encodes the page, and falls back to the plain sign-in address", () => {
  expect(loginPathFor("/schools/no-such-school/people?section=staff")).toBe(
    "/login?next=%2Fschools%2Fno-such-school%2Fpeople%3Fsection%3Dstaff",
  );
  expect(loginPathFor("/schools/abc~cm3x9k2p40001")).toBe("/login?next=%2Fschools%2Fabc~cm3x9k2p40001");
  expect(loginPathFor("/account")).toBe("/login?next=%2Faccount");
  expect(loginPathFor("/students?page=2&q=a b")).toBe("/login?next=%2Fstudents%3Fpage%3D2%26q%3Da%2520b");
  for (const value of [null, undefined, "", "//h", "/dashboard", "/login"]) expect(loginPathFor(value), String(value)).toBe("/login");
  expect(RETURN_TO_HEADER).toBe("x-return-to");
});
