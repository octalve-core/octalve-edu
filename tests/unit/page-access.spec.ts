import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { expect, test } from "@playwright/test";
import { Permission, Role } from "@prisma/client";
import { mayOpenPage, schoolPageAt, type SchoolPage } from "@/lib/tenant/page-access";

// Who may open each page of a school (lib/tenant/page-access.ts). The pages ask it, and the view of a page that does not open offers the same page at another of the person's campuses by it
// (ADR 0019): a page with a rule of its own would be offered where it is closed, or not offered where it is open.

const EVERYONE = Object.values(Role);
const STAFF: Role[] = [Role.ADMIN, Role.CAMPUS_ADMIN, Role.TEACHING_STAFF, Role.NON_TEACHING_STAFF];
const ADMINISTRATORS: Role[] = [Role.ADMIN, Role.CAMPUS_ADMIN];

const OPENS: Record<SchoolPage, Role[]> = {
  overview: EVERYONE,
  lms: EVERYONE,
  academics: STAFF,
  promotion: ADMINISTRATORS,
  people: STAFF,
  results: STAFF,
  "question-bank": STAFF,
  programs: STAFF,
  forms: STAFF,
  form: [Role.ADMIN, Role.CAMPUS_ADMIN, Role.TEACHING_STAFF],
  communication: ADMINISTRATORS,
  users: ADMINISTRATORS,
  finance: ADMINISTRATORS,
  settings: [Role.ADMIN],
  activity: [Role.ADMIN],
  support: [Role.ADMIN],
  children: [Role.PARENT],
  learn: [Role.STUDENT],
};
const PAGES = Object.keys(OPENS) as SchoolPage[];

test("each page opens to these roles and no others", () => {
  for (const page of PAGES)
    for (const role of EVERYONE) expect(mayOpenPage({ role, permissions: [] }, page), `${page}, ${role}`).toBe(OPENS[page].includes(role));
});

test("the finance permission opens Finance and nothing else; the other permissions open no page", () => {
  for (const permission of Object.values(Permission))
    for (const page of PAGES)
      for (const role of EVERYONE) {
        const opens = OPENS[page].includes(role) || (page === "finance" && permission === Permission.CAN_MANAGE_FINANCE);
        expect(mayOpenPage({ role, permissions: [permission] }, page), `${page}, ${role}, ${permission}`).toBe(opens);
      }
});

test("a path below a school's address is read as its page", () => {
  for (const [rest, page] of [
    ["", "overview"],
    ["/people/students/abc", "people"],
    ["/people/staff/abc", "people"],
    ["/finance/invoices/abc", "finance"],
    ["/forms/abc", "form"],
    ["/programs/abc", "programs"],
    ["/programs/abc/certificates/def", "programs"],
  ] as const)
    expect(schoolPageAt(rest, null), rest).toBe(page);
  for (const rest of [
    "/",
    "/nothing-here",
    "/people/students",
    "/people/other/abc",
    "/people/students/abc/more",
    "/finance/invoices",
    "/forms/abc/more",
    "/programs/abc/certificates",
    "/users/abc",
    "/constructor",
    "users",
  ])
    expect(schoolPageAt(rest, null), rest).toBeNull();
});

test("the Promotion section of Academics is a page of its own; no other section or page is", () => {
  expect(schoolPageAt("/academics", "promotion")).toBe("promotion");
  for (const section of [null, "", "attendance", "Promotion", "promotion "]) expect(schoolPageAt("/academics", section)).toBe("academics");
  expect(schoolPageAt("/people", "promotion")).toBe("people");
});

test.describe("the pages themselves", () => {
  const root = join(process.cwd(), "src", "app", "(app)", "schools", "[code]");
  const pages = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const at = join(dir, name);
      return statSync(at).isDirectory() ? pages(at) : name === "page.tsx" ? [at] : [];
    });
  /// "/people/staff/[id]" and its source.
  const all = pages(root).map((file) => ({
    path: `/${relative(root, file).split("\\").join("/")}`.replace(/\/page\.tsx$/, ""),
    source: readFileSync(file, "utf8"),
  }));

  test("every page is in the table, and asks for its own row of it", () => {
    expect(all.length).toBeGreaterThan(20);
    for (const { path, source } of all) {
      const page = schoolPageAt(path.replace(/\[[^\]]+\]/g, "abc"), null);
      expect(page, `${path || "the overview"} is a page the table does not know`).not.toBeNull();
      const asked = [...source.matchAll(/mayOpenPage\(tenant, "([a-z-]+)"\)/g)].map((match) => match[1]);
      // The overview opens to every member, which `requireTenantPage` has already checked. Academics asks for its Promotion section too.
      expect(asked, path).toEqual(page === "overview" ? [] : page === "academics" ? ["academics", "promotion"] : [page]);
    }
  });

  test("no page is closed by a rule of its own", () => {
    const closings = all.flatMap(({ path, source }) =>
      source
        .split("\n")
        .filter((line) => /\bforbidden\(\)/.test(line) && !line.trim().startsWith("//"))
        .map((line) => `${path}: ${line.trim()}`),
    );
    expect(closings.filter((line) => !/: if \(!mayOpenPage\(tenant, "[a-z-]+"\)\) forbidden\(\);$/.test(line)).sort()).toEqual([
      '/academics: if (section === "promotion" && !mayPromote) forbidden();',
      '/support: if (!mayOpenPage(tenant, "support") || tenant.support) forbidden();', // a support view cannot reach its own controls
    ]);
  });
});
