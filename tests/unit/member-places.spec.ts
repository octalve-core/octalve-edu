import { expect, test } from "@playwright/test";
import { campusesOfStaff, holds, mayTeachAt, placesOf, staffRecordAt, worksAtAnother } from "@/lib/members/places";

// Where somebody works in a school (ADR 0019): the rules every list of a campus's people shares (task 0104).

type Member = Parameters<typeof placesOf>[0];
const campus = (name: string) => ({ name });
const member = (main: string | null, further: string[] = [], deactivated = false): Member => ({
  role: "TEACHING_STAFF",
  campusId: main,
  permissions: [],
  deactivatedAt: deactivated ? new Date() : null,
  campus: main ? campus(main) : null,
  posts: further.map((id) => ({ role: "NON_TEACHING_STAFF" as const, campusId: id, permissions: [], campus: campus(id) })),
});

test("the main role comes first, then the others", () => {
  expect(placesOf(member("north", ["south"])).map((place) => [place.role, place.campusId])).toEqual([
    ["TEACHING_STAFF", "north"],
    ["NON_TEACHING_STAFF", "south"],
  ]);
});

test("a class or a lesson goes to who works at its campus", () => {
  const table: [string | null, Member | null, string | null, boolean][] = [
    ["north", null, "north", true],
    ["north", null, "south", false],
    ["north", null, null, true], // a class of the whole school
    [null, null, "south", true], // a record of the whole school
    ["north", member("north", ["south"]), "south", true],
    ["north", member("south"), "south", true],
    ["north", member("north", ["south"], true), "south", false], // deactivated
    ["north", member("north", ["south"]), "west", false],
  ];
  for (const [record, membership, cls, expected] of table)
    expect(mayTeachAt({ campusId: record, membership }, cls), `${record}/${membership?.campusId}/${cls}`).toBe(expected);
});

test("elsewhere is another campus, never a role for the whole school", () => {
  expect(worksAtAnother(member("north", ["south"]), "north")).toBe(true);
  expect(worksAtAnother(member("north", ["south"]), "south")).toBe(true);
  expect(worksAtAnother(member("north"), "north")).toBe(false);
  expect(worksAtAnother(member(null), "north")).toBe(false);
  expect(worksAtAnother(null, "north")).toBe(false);
});

test("a staff record's campuses are the one that keeps it and those of its person's roles", () => {
  expect(campusesOfStaff({ campusId: "west", membership: member("north", ["south"]) }).sort()).toEqual(["north", "south", "west"]);
  expect(campusesOfStaff({ campusId: "north", membership: member("north") })).toEqual(["north"]);
  expect(campusesOfStaff({ campusId: null, membership: null })).toEqual([]);
  expect(campusesOfStaff({ campusId: "north", membership: member("south", [], true) })).toEqual(["north"]);
});

test("what is asked for is true of one and the same role", () => {
  expect(holds({ campusId: "north", role: "TEACHING_STAFF" })).toEqual({
    OR: [{ campusId: "north", role: "TEACHING_STAFF" }, { posts: { some: { campusId: "north", role: "TEACHING_STAFF" } } }],
  });
  expect(staffRecordAt("north", { active: true }).OR[1]).toMatchObject({ membership: { is: { deactivatedAt: null } } });
});
