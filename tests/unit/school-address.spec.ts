import { expect, test } from "@playwright/test";
import { parseSchoolAddress, readSchoolPath, schoolAddress, schoolCodeOf } from "@/lib/tenant/address";

// ADR 0019: `/schools/<code>` is a person's main role in a school, `/schools/<code>~<campus>` the post they hold at that campus.

const CAMPUS = "cmjk3v0a90001qz5h8d2f7x4b";

test("a school's code alone names the main role", () => {
  expect(parseSchoolAddress("greenfield")).toEqual({ code: "greenfield", campusId: null });
  expect(parseSchoolAddress("  GreenField ")).toEqual({ code: "greenfield", campusId: null });
});

test("a code and a campus name the post at that campus, and the campus's id keeps its case", () => {
  expect(parseSchoolAddress(`greenfield~${CAMPUS}`)).toEqual({ code: "greenfield", campusId: CAMPUS });
  expect(parseSchoolAddress(`GREENFIELD~aB_c-9`)).toEqual({ code: "greenfield", campusId: "aB_c-9" });
});

test("the sign between them is read when a program has encoded it", () => {
  expect(parseSchoolAddress(`greenfield%7E${CAMPUS}`)).toEqual({ code: "greenfield", campusId: CAMPUS });
  expect(parseSchoolAddress(`greenfield%7e${CAMPUS}`)).toEqual({ code: "greenfield", campusId: CAMPUS });
});

test("what is written is read back", () => {
  for (const campusId of [null, CAMPUS]) {
    expect(parseSchoolAddress(schoolAddress("green-field-2", campusId))).toEqual({ code: "green-field-2", campusId });
  }
});

test("a link for somebody else is written with the school's own code", () => {
  expect(schoolCodeOf(schoolAddress("greenfield", CAMPUS))).toBe("greenfield");
  expect(schoolCodeOf("greenfield")).toBe("greenfield");
});

test("the path of a page names the place and the page below it", () => {
  const south = { address: `greenfield~${CAMPUS}`, code: "greenfield", campusId: CAMPUS };
  expect(readSchoolPath(`/schools/greenfield~${CAMPUS}`)).toEqual({ ...south, rest: "" });
  expect(readSchoolPath(`/schools/greenfield~${CAMPUS}/`)).toEqual({ ...south, rest: "" });
  expect(readSchoolPath(`/schools/greenfield~${CAMPUS}/people/staff/abc`)).toEqual({ ...south, rest: "/people/staff/abc" });
  expect(readSchoolPath("/schools/greenfield/users")).toEqual({
    address: "greenfield",
    code: "greenfield",
    campusId: null,
    rest: "/users",
  });
  // however it is typed, the address comes back as the app writes it; the rest of the path is left alone
  expect(readSchoolPath(`/schools/GreenField%7E${CAMPUS}/Users`)).toEqual({ ...south, rest: "/Users" });
});

test("a path that is in no school, or names none, is read as nothing", () => {
  for (const path of [
    "",
    "/",
    "/account",
    "/schools",
    "/schools/",
    "/schools//greenfield",
    "/x/schools/greenfield",
    "/schools/%E0%A4%A",
    "/schools/greenfield~",
    "/schools/greenfield~a%2Fb/users",
  ])
    expect(readSchoolPath(path), path).toBeNull();
});

for (const [what, segment] of [
  ["nothing", ""],
  ["no school", `~${CAMPUS}`],
  ["no campus after the sign", "greenfield~"],
  ["two campuses", `greenfield~${CAMPUS}~${CAMPUS}`],
  ["a reserved word", `dashboard~${CAMPUS}`],
  ["a school's code that is not valid", `green field~${CAMPUS}`],
  ["a campus with a slash", "greenfield~a/b"],
  ["a campus with a space", "greenfield~a b"],
  ["a campus with a percent sign", "greenfield~a%20b"],
  ["a campus with a NUL", "greenfield~a\u0000b"],
  ["a campus that is too long", `greenfield~${"a".repeat(65)}`],
  ["not a text", undefined],
  ["a list", ["greenfield"]],
] as const) {
  test(`names nothing: ${what}`, () => expect(parseSchoolAddress(segment)).toBeNull());
}
