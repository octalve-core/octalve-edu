import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { expect, test } from "@playwright/test";

// A person can hold a role at each of several campuses, and the address says which one a page or a request acts in (ADR 0019): `/schools/<code>` or `/schools/<code>~<campus>`. Two values
// follow from that, and mixing them up shows no error anywhere:
//
//   tenant.address      for the links and requests of the page that is open. With the school's code instead, a form opened at one campus is saved in the person's main role, at another.
//   tenant.tenantCode   for what is stored, numbered or written for somebody else. With the address instead, a receipt number would carry the id of the writer's campus.
//
// These tests read the source: no server, no database.

const root = process.cwd();
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const at = join(dir, name);
    return statSync(at).isDirectory() ? files(at) : /\.tsx?$/.test(name) ? [at] : [];
  });
const named = (file: string) => relative(root, file).split("\\").join("/");
/// The code without its comments: they may speak of a school's code.
const codeOf = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const PAGES = join(root, "src", "app", "(app)", "schools");
const ROUTES = join(root, "src", "app", "api", "v1", "schools");

/// What a school page does with the `code` of its address besides handing it to the guard.
function otherUsesOfCode(source: string): string[] {
  return codeOf(source)
    .replace(/params: Promise<\{[^}]*\}>/g, "")
    .replace(/const \{[^}]*\bcode\b[^}]*\} = await params;/g, "")
    .replace(/\brequireTenantPage\(code\b/g, "")
    .replace(/\bcampusInTitle\(\(await params\)\.code\)/g, "") // the tab's title: the name of the campus, from the person's own places
    .split("\n")
    .filter((line) => /\bcode\b/.test(line))
    .map((line) => line.trim());
}
/// Whether a route takes the text of the address out of its params.
const readsCode = (source: string) => /\{[^{}]*\bcode\b[^{}]*\}\s*=\s*await\s+(?:ctx\.)?params\b|params\)?\.code\b/.test(codeOf(source));

test("the detectors find what they are meant to find", () => {
  expect(otherUsesOfCode("const { code, id } = await params;\nconst { tenant } = await requireTenantPage(code);")).toEqual([]);
  expect(otherUsesOfCode("// the code of the school\nreturn <Panel schoolCode={code} />;")).toEqual([
    "return <Panel schoolCode={code} />;",
  ]);
  expect(readsCode("const { id } = await ctx.params;")).toBe(false);
  expect(readsCode("type Ctx = { params: Promise<{ code: string; id: string }> };")).toBe(false);
  expect(readsCode("const { code, id } = await ctx.params;")).toBe(true);
  expect(readsCode("const code = (await ctx.params).code;")).toBe(true);
});

test("a school page hands on the address it was opened at, and never the school's code alone", () => {
  const pages = files(PAGES);
  expect(pages.length).toBeGreaterThan(20);
  const uses = pages.flatMap((file) =>
    codeOf(readFileSync(file, "utf8"))
      .split("\n")
      .filter((line) => line.includes("tenantCode"))
      .map((line) => `${named(file)}: ${line.trim()}`),
  );
  // The overview prints the code for the reader: it is the one people quote to each other.
  expect(uses).toEqual([
    'src/app/(app)/schools/[code]/page.tsx: <p className="mt-1 font-mono text-xs text-fg-muted">{tenant.tenantCode}</p>',
  ]);
  for (const file of pages) expect(otherUsesOfCode(readFileSync(file, "utf8")), named(file)).toEqual([]);
});

test("the frame and the front door link to a place by its address, never by the school's code", () => {
  const drawn = [...files(join(root, "src", "components", "shell")), join(root, "src", "app", "(app)", "dashboard", "page.tsx")];
  expect(drawn.length).toBeGreaterThan(15);
  const byCode = drawn.flatMap((file) =>
    codeOf(readFileSync(file, "utf8"))
      .split("\n")
      .filter((line) => /schools\/\$\{[^}]*\bcode\b|key=\{[^}]*\.code\}/.test(line))
      .map((line) => `${named(file)}: ${line.trim()}`),
  );
  expect(byCode).toEqual([]);
});

test("a school route takes the school from the verified tenant, never from the text of the address", () => {
  const routes = files(ROUTES);
  expect(routes.length).toBeGreaterThan(100);
  // A questionnaire shared by a link has no signed-in person: its two routes find the school by the code in the link.
  expect(
    routes
      .filter((file) => readsCode(readFileSync(file, "utf8")))
      .map(named)
      .sort(),
  ).toEqual([
    "src/app/api/v1/schools/[code]/forms/public/[token]/route.ts",
    "src/app/api/v1/schools/[code]/forms/public/[token]/submit/route.ts",
  ]);
});

test("nothing outside the school pages reads the address: what is stored, numbered or sent names the school only", () => {
  const readers = files(join(root, "src"))
    .filter((file) => /\btenant\.address\b/.test(codeOf(readFileSync(file, "utf8"))))
    .map(named)
    .filter((file) => !file.startsWith("src/app/(app)/schools/"));
  expect(readers).toEqual([]);
});
