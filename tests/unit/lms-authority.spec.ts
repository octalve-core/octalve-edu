import "../support/env";
import { test, expect } from "@playwright/test";
import { Role } from "@prisma/client";
import {
  judgeChange,
  judgeClass,
  judgeHandInWrite,
  reaches,
  reachesHandIn,
  teachingKey,
  type Actor,
  type Pupil,
  type Work,
} from "@/lib/lms/authority";
import { classesToSetWorkFor, toWork } from "@/lib/lms/facts";
import { isWebLink } from "@/lib/lms/rules";
import { createAssignmentSchema, submitAssignmentSchema, updateAssignmentSchema } from "@/lib/lms/validation";

// The coursework rules on their own (task 0078): no database, no server. What the routes answer is tests/api/lms-authority.spec.ts.

const NORTH = "north";
const SOUTH = "south";
const actor = (role: Role, campusId: string | null = null, userId = "someone"): Actor => ({ userId, role, campusId, postCampusId: null });
const work = (over: Partial<Work> = {}): Work => ({
  campusIds: [NORTH],
  subjectId: "maths",
  classGroupId: "jss1",
  classArmId: null,
  setBy: ["setter"],
  ...over,
});
const pupil = (over: Partial<Pupil> = {}): Pupil => ({ campusId: NORTH, arms: [{ id: "a", classGroupId: "jss1" }], ...over });
const teaches = (...pairs: [string, string][]) => new Set(pairs.map(([arm, subject]) => teachingKey(arm, subject)));
const none = teaches();

test.describe("campus reach", () => {
  test("a person of a campus reaches that campus and the school-wide; a person with no campus, and the administrator, reach all", () => {
    const teacher = actor(Role.TEACHING_STAFF, NORTH);
    expect(reaches(teacher, [NORTH])).toBe(true);
    expect(reaches(teacher, [])).toBe(true);
    expect(reaches(teacher, [SOUTH])).toBe(false);
    expect(reaches(teacher, [NORTH, SOUTH]), "every campus a row names must be theirs").toBe(false);
    expect(reaches(actor(Role.TEACHING_STAFF), [SOUTH])).toBe(true);
    expect(reaches(actor(Role.ADMIN, NORTH), [SOUTH])).toBe(true);
    expect(reaches(actor(Role.CAMPUS_ADMIN, null), [NORTH]), "a campus administrator with no campus has none").toBe(false);
  });
});

test.describe("who may edit or archive work", () => {
  const cases: [string, Actor, Partial<Work>, string][] = [
    ["the administrator", actor(Role.ADMIN), { campusIds: [SOUTH] }, "OK"],
    ["the campus's administrator", actor(Role.CAMPUS_ADMIN, NORTH), {}, "OK"],
    ["another campus's administrator", actor(Role.CAMPUS_ADMIN, SOUTH), {}, "NOT_FOUND"],
    ["a campus administrator, for the school's work", actor(Role.CAMPUS_ADMIN, NORTH), { campusIds: [] }, "SCHOOL_WIDE"],
    ["the teacher who set it", actor(Role.TEACHING_STAFF, NORTH, "setter"), {}, "OK"],
    ["the teacher who set it, now at another campus", actor(Role.TEACHING_STAFF, SOUTH, "setter"), {}, "NOT_FOUND"],
    ["a colleague", actor(Role.TEACHING_STAFF, NORTH), {}, "NOT_SETTER"],
    ["a teacher, for work that names nobody", actor(Role.TEACHING_STAFF, NORTH), { setBy: [] }, "NOT_SETTER"],
    ["non-teaching staff", actor(Role.NON_TEACHING_STAFF, NORTH, "setter"), {}, "NOT_FOUND"],
    ["a pupil", actor(Role.STUDENT, NORTH, "setter"), {}, "NOT_FOUND"],
    ["a parent", actor(Role.PARENT, NORTH, "setter"), {}, "NOT_FOUND"],
  ];
  for (const [who, person, over, verdict] of cases) test(`${who}: ${verdict}`, () => expect(judgeChange(person, work(over))).toBe(verdict));
});

test.describe("which class work may be set for", () => {
  test("the person's campus and, for a teacher, a school-wide class; the list the screen offers says the same", () => {
    expect(judgeClass(actor(Role.TEACHING_STAFF, NORTH), NORTH)).toBe("OK");
    expect(judgeClass(actor(Role.TEACHING_STAFF, NORTH), null)).toBe("OK");
    expect(judgeClass(actor(Role.TEACHING_STAFF, NORTH), SOUTH)).toBe("NOT_FOUND");
    expect(judgeClass(actor(Role.CAMPUS_ADMIN, NORTH), NORTH)).toBe("OK");
    expect(judgeClass(actor(Role.CAMPUS_ADMIN, NORTH), null)).toBe("SCHOOL_WIDE");
    expect(judgeClass(actor(Role.CAMPUS_ADMIN, NORTH), SOUTH)).toBe("NOT_FOUND");
    expect(judgeClass(actor(Role.ADMIN), SOUTH)).toBe("OK");
    expect(classesToSetWorkFor(actor(Role.ADMIN))).toEqual({});
    expect(classesToSetWorkFor(actor(Role.TEACHING_STAFF))).toEqual({});
    expect(classesToSetWorkFor(actor(Role.CAMPUS_ADMIN, NORTH))).toEqual({ campusId: NORTH });
    expect(classesToSetWorkFor(actor(Role.TEACHING_STAFF, NORTH))).toEqual({ OR: [{ campusId: null }, { campusId: NORTH }] });
  });
});

test.describe("who reads and marks a hand-in", () => {
  const teacher = actor(Role.TEACHING_STAFF, NORTH);

  test("the teacher assigned to the subject in the pupil's arm, and not another subject, another arm or another class", () => {
    expect(reachesHandIn(teacher, work(), pupil(), teaches(["a", "maths"]))).toBe(true);
    expect(reachesHandIn(teacher, work(), pupil(), teaches(["a", "english"]))).toBe(false);
    expect(reachesHandIn(teacher, work(), pupil(), teaches(["b", "maths"]))).toBe(false);
    expect(reachesHandIn(teacher, work(), pupil({ arms: [] }), teaches(["a", "maths"]))).toBe(false);
    expect(reachesHandIn(teacher, work(), pupil({ arms: [{ id: "a", classGroupId: "jss2" }] }), teaches(["a", "maths"]))).toBe(false);
    expect(reachesHandIn(teacher, work(), pupil(), none)).toBe(false);
  });

  test("work for one arm is answered for by that arm's teacher; work that names no class, by the teacher of the pupil's arm", () => {
    const forArm = work({ classArmId: "b" });
    expect(reachesHandIn(teacher, forArm, pupil(), teaches(["b", "maths"]))).toBe(true);
    expect(reachesHandIn(teacher, forArm, pupil(), teaches(["a", "maths"]))).toBe(false);
    expect(reachesHandIn(teacher, work({ classGroupId: null }), pupil(), teaches(["a", "maths"]))).toBe(true);
  });

  test("the teacher who set the work, for every pupil of their campus reach", () => {
    const setter = actor(Role.TEACHING_STAFF, NORTH, "setter");
    expect(reachesHandIn(setter, work(), pupil({ arms: [] }), none)).toBe(true);
    expect(reachesHandIn(setter, work({ campusIds: [] }), pupil({ campusId: SOUTH }), teaches(["a", "maths"]))).toBe(false);
  });

  test("a campus administrator reads their campus's pupils and the school-wide ones, and marks their campus's only", () => {
    const admin = actor(Role.CAMPUS_ADMIN, NORTH);
    const wide = work({ campusIds: [] });
    expect(judgeHandInWrite(admin, wide, pupil(), none)).toBe("OK");
    expect(judgeHandInWrite(admin, wide, pupil({ campusId: SOUTH }), none)).toBe("NOT_FOUND");
    expect(reachesHandIn(admin, wide, pupil({ campusId: null }), none)).toBe(true);
    expect(judgeHandInWrite(admin, wide, pupil({ campusId: null }), none)).toBe("SCHOOL_WIDE");
  });

  test("nobody who is not staff, whatever the facts say", () => {
    for (const role of [Role.STUDENT, Role.PARENT, Role.NON_TEACHING_STAFF])
      expect(judgeHandInWrite(actor(role, NORTH, "setter"), work(), pupil(), teaches(["a", "maths"])), role).toBe("NOT_FOUND");
  });
});

test("a row's facts: every campus it names, once, and everyone who set it", () => {
  const row = {
    id: "w",
    campusId: null,
    subjectId: "maths",
    classGroupId: "g",
    classGroup: { campusId: NORTH },
    creator: { userId: "u1" },
  };
  expect(toWork(row, ["u1", "u2"])).toEqual({
    campusIds: [NORTH],
    subjectId: "maths",
    classGroupId: "g",
    classArmId: null,
    setBy: ["u1", "u2"],
  });
  expect(toWork({ ...row, campusId: SOUTH }).campusIds).toEqual([NORTH, SOUTH]);
  expect(toWork({ ...row, classGroup: { campusId: null }, creator: null })).toMatchObject({ campusIds: [], setBy: [] });
});

test.describe("what a request may carry", () => {
  test("a partial edit holds only the fields that were sent; a new assignment gets its defaults", () => {
    expect(updateAssignmentSchema.parse({ title: "Renamed" })).toEqual({ title: "Renamed" });
    expect(updateAssignmentSchema.parse({})).toEqual({});
    expect(updateAssignmentSchema.safeParse({ totalPoints: 0 }).success).toBe(false);
    expect(createAssignmentSchema.parse({ title: "New", subjectId: "s" })).toMatchObject({
      totalPoints: 100,
      allowLate: true,
      status: "DRAFT",
      attachments: [],
    });
  });

  test("a link is a web address", () => {
    for (const url of ["https://example.com/a.pdf", "http://school.example/notes?x=1"]) expect(isWebLink(url), url).toBe(true);
    for (const url of ["ftp://example.com/a", "mailto:a@example.com", "data:text/plain,a", "notes.pdf", ""])
      expect(isWebLink(url), url).toBe(false);
    const attachments = [{ title: "Notes", url: "notes.pdf" }];
    expect(submitAssignmentSchema.safeParse({ attachments }).success).toBe(false);
    expect(
      submitAssignmentSchema.safeParse({ attachments: [{ title: "Notes", url: " https://example.com/n " }] }).data?.attachments[0].url,
    ).toBe("https://example.com/n");
  });
});
