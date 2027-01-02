import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { requirementFor } from "@/lib/auth/two-step-requirement";

// Task 0109: a school may ask teaching staff for two-step verification before they write scores or attendance. The guard applies it to the routes that say `records: true`, so this spec
// holds the list of them, and asks about every other writing route whose address sounds like one.

const ROOT = join(process.cwd(), "src/app/api/v1/schools/[code]");

/// Writes scores or attendance.
const RECORDS = [
  "academics/arms/[id]/attendance",
  "academics/results",
  "academics/results/import",
  "academics/results/transition",
  "forms/[id]/responses/[responseId]/marking",
  "lms/assignments/[id]/submissions/[submissionId]/grade",
  "programs/[id]/assessments/[aid]/scores",
  "programs/[id]/attendance",
];

/// Sounds like it, and writes neither: the scheme and scale definitions, the school's switches, a pupil asking for paper work to be marked, and the assessments themselves.
const NOT_RECORDS = [
  /^academics\/(assessment-schemes|grade-scales)(\/|$)/,
  /^settings\//,
  /^portal\//,
  /^programs\/\[id\]\/assessments(\/\[aid\])?$/,
  /^people\/students\/\[id\]\/report-remarks$/,
];

const routes = (readdirSync(ROOT, { recursive: true }) as string[])
  .filter((file) => file.endsWith("route.ts"))
  .map((file) => ({ path: file.replace(/\/route\.ts$/, ""), source: readFileSync(join(ROOT, file), "utf8") }))
  .filter((route) => /export const (POST|PUT|PATCH|DELETE)\b/.test(route.source));

test("every route that writes scores or attendance says so to the guard", () => {
  for (const path of RECORDS) {
    const route = routes.find((r) => r.path === path);
    expect(route, `${path} has a writing handler`).toBeDefined();
    expect(route!.source, path).toMatch(/records: true/);
  }
});

test("a writing route whose address is about marks or attendance has been decided about", () => {
  const sounds = /mark|score|attendance|grade|result|assess|remark|rating/i;
  const undecided = routes
    .filter((r) => sounds.test(r.path) && !RECORDS.includes(r.path) && !NOT_RECORDS.some((rule) => rule.test(r.path)))
    .map((r) => r.path);
  expect(undecided).toEqual([]);
});

test("which requirement a request falls under", () => {
  expect(requirementFor("ADMIN", false)).toBe("administrator");
  expect(requirementFor("CAMPUS_ADMIN", true)).toBe("administrator");
  expect(requirementFor("TEACHING_STAFF", true)).toBe("teaching");
  expect(requirementFor("TEACHING_STAFF", false)).toBeNull();
  for (const role of ["NON_TEACHING_STAFF", "PARENT", "STUDENT"] as const) expect(requirementFor(role, true)).toBeNull();
});
