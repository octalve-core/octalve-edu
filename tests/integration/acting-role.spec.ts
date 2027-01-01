import "../support/env";
import { Permission, Role } from "@prisma/client";
import { test, expect } from "@playwright/test";
import {
  addMembership,
  addPost,
  createTenant,
  createUser,
  db,
  deactivateMembership,
  reactivateMembership,
  removeCreatedTenants,
  seedInstance,
  type TestTenant,
  type TestUser,
} from "../support/db";
import { withEnv } from "../support/with-env";
import { noticeViewer } from "@/lib/announcements/audience";
import { noticeReach } from "@/lib/announcements/reach";
import { deleteAnnouncement, getAnnouncementById, listAnnouncements, updateAnnouncement } from "@/lib/announcements/service";
import { assignedArmIds } from "@/lib/attendance/access";
import type { TenantAuthContext } from "@/lib/auth/with-auth";
import { teachingOf } from "@/lib/lms/facts";
import { levelsOf, viewerOf } from "@/lib/programs/access";
import { loadViewer } from "@/lib/question-bank/viewer";
import { queryResults, recordStudentResults, transitionResultStatuses } from "@/lib/results/service";
import { actorIn, type Actor } from "@/lib/tenant/acting";
import { schoolAddress } from "@/lib/tenant/address";
import { forTenant, type Tx } from "@/lib/tenant/for-tenant";
import { resolveTenant } from "@/lib/tenant/resolve-tenant";
import { trustedTenantId } from "@/lib/tenant/verified-tenant";

// ADR 0019: a person has ONE staff record in a school, one list of classes, one set of program places. A request acts at one campus, and every service that looks those rows up
// again must answer for that campus alone. The person here teaches at South (their main role) and at North (a post).

let school: TestTenant;
let teacher: TestUser;
let termId: string;
const campus = (name: "North" | "South" | "East") => school.campuses.find((row) => row.name === name)!.id;
const arms: Record<string, string> = {};
const subjects: Record<string, string> = {};
const pupils: Record<string, string> = {};
const SUBJECT_OF: Record<string, string> = { North: "Physics", South: "Mathematics", East: "Chemistry", Everywhere: "English" };

const inSchool = <T>(fn: (tx: Tx) => Promise<T>) => forTenant(trustedTenantId(school.id)).transaction(fn);
const at = (postCampusId: string | null): Actor => ({ tenantId: school.id, userId: teacher.id, postCampusId });
const armNames = (ids: Iterable<string>) => [...ids].map((id) => Object.keys(arms).find((name) => arms[name] === id) ?? id).sort();

/// The request's tenant, as the resolver gives it for that address.
async function tenantAt(campusId: string | null, userId = teacher.id): Promise<TenantAuthContext["tenant"]> {
  return withEnv({ DEPLOYMENT_MODE: "saas" }, async () => {
    const result = await resolveTenant({ userId, code: schoolAddress(school.code, campusId) });
    if (!result.ok) throw new Error(`no role at ${campusId ?? "the school's code"}`);
    return { ...result.tenant, run: inSchool } as TenantAuthContext["tenant"];
  });
}

test.beforeAll(async () => {
  await seedInstance();
  school = await createTenant({ name: "Acting School", campuses: ["North", "South", "East"] });
  const session = await db.academicSession.create({
    data: { tenantId: school.id, label: "This year", startDate: new Date("2020-01-01"), endDate: new Date("2099-12-31"), status: "ACTIVE" },
  });
  termId = (
    await db.academicPeriod.create({
      data: {
        tenantId: school.id,
        sessionId: session.id,
        kind: "TERM",
        ordinal: 1,
        label: "First Term",
        startDate: new Date("2020-01-01"),
        endDate: new Date("2099-12-31"),
        isCurrent: true,
      },
    })
  ).id;

  teacher = await createUser({ name: "Teaches Twice" });
  await addMembership(teacher.id, school.id, Role.TEACHING_STAFF, campus("South"));
  const record = await db.staffRecord.create({
    data: {
      tenantId: school.id,
      campusId: campus("South"),
      userId: teacher.id,
      category: "TEACHING",
      firstName: "Teaches",
      lastName: "Twice",
    },
  });
  for (const where of ["North", "South", "East", "Everywhere"] as const) {
    const campusId = where === "Everywhere" ? null : campus(where);
    const group = await db.classGroup.create({ data: { tenantId: school.id, campusId, name: `Class ${where}`, sortOrder: 1 } });
    const arm = await db.classArm.create({ data: { tenantId: school.id, classGroupId: group.id, name: "A" } });
    const subject = await db.subject.create({
      data: { tenantId: school.id, name: SUBJECT_OF[where], code: `ACT${where.slice(0, 5).toUpperCase()}` },
    });
    await db.subjectOffering.create({ data: { tenantId: school.id, classGroupId: group.id, subjectId: subject.id } });
    await db.staffSubjectAssignment.create({
      data: { tenantId: school.id, staffRecordId: record.id, subjectId: subject.id, classArmId: arm.id },
    });
    arms[where] = arm.id;
    subjects[where] = subject.id;
  }
  // a class the timetable alone gives them, at each of the two campuses
  for (const [where, startTime, endTime] of [
    ["North", "08:00", "08:40"],
    ["South", "09:00", "09:40"],
  ] as const) {
    const { classGroupId } = await db.classArm.findUniqueOrThrow({ where: { id: arms[where] } });
    const arm = await db.classArm.create({ data: { tenantId: school.id, classGroupId, name: "B" } });
    await db.timetableSlot.create({
      data: {
        tenantId: school.id,
        classArmId: arm.id,
        subjectId: subjects[where],
        staffRecordId: record.id,
        dayOfWeek: 1,
        startTime,
        endTime,
      },
    });
    arms[`${where} B`] = arm.id;
  }
  // The pupils of the two campuses, and one of no campus who sits in a class of North.
  for (const [name, campusId, where] of [
    ["Nora", campus("North"), "North"],
    ["Sade", campus("South"), "South"],
    ["Wale", null, "North"],
  ] as const) {
    const pupil = await db.studentRecord.create({
      data: {
        tenantId: school.id,
        campusId,
        firstName: name,
        lastName: "Acting",
        dateOfBirth: new Date("2013-03-03"),
        admissionNo: `ACT/${name}`,
      },
    });
    await db.studentEnrollment.create({
      data: { tenantId: school.id, sessionId: session.id, classArmId: arms[where], studentId: pupil.id },
    });
    await db.result.create({
      data: {
        tenantId: school.id,
        studentId: pupil.id,
        subjectId: subjects[where],
        periodId: termId,
        score: 50,
        maxScore: 100,
        enteredByStaffId: teacher.id,
      },
    });
    pupils[name] = pupil.id;
  }
});
test.afterAll(async () => {
  await removeCreatedTenants();
});
test.afterEach(async () => {
  await db.staffPost.deleteMany({ where: { tenantId: school.id } });
});

const teachAtNorth = () => addPost(teacher.id, school.id, Role.TEACHING_STAFF, campus("North"));

test.describe("the classes a person teaches", () => {
  test("somebody with no post sees no difference: every class of their staff record", async () => {
    const everything = ["East", "Everywhere", "North", "North B", "South", "South B"];
    expect(armNames(await inSchool((tx) => assignedArmIds(tx, at(null))))).toEqual(everything);
  });

  test("with a post, each class answers at one address: the post's campus there, the others in the main role, the whole school's in both", async () => {
    await teachAtNorth();
    expect(armNames(await inSchool((tx) => assignedArmIds(tx, at(null))))).toEqual(["East", "Everywhere", "South", "South B"]);
    expect(armNames(await inSchool((tx) => assignedArmIds(tx, at(campus("North")))))).toEqual(["Everywhere", "North", "North B"]);
  });

  test("coursework follows the same classes, by subject", async () => {
    await teachAtNorth();
    const teaching = async (postCampusId: string | null) => {
      const pairs = await inSchool((tx) =>
        teachingOf(tx, school.id, {
          userId: teacher.id,
          role: Role.TEACHING_STAFF,
          campusId: postCampusId ?? campus("South"),
          postCampusId,
        }),
      );
      return armNames([...pairs].map((pair) => pair.split(":")[0]!));
    };
    expect(await teaching(null)).toEqual(["East", "Everywhere", "South"]);
    expect(await teaching(campus("North"))).toEqual(["Everywhere", "North"]);
  });

  test("notices: they read those of the classes that answer here, and may write to no others", async () => {
    await teachAtNorth();
    const member = (postCampusId: string | null) => ({
      userId: teacher.id,
      role: Role.TEACHING_STAFF,
      campusId: postCampusId ?? campus("South"),
      postCampusId,
    });
    const read = async (postCampusId: string | null) => {
      const viewer = await inSchool((tx) => noticeViewer(tx, school.id, member(postCampusId)));
      return [armNames(viewer.classArmIds ?? []), [...new Set(viewer.campusIds)].sort()];
    };
    expect(await read(null)).toEqual([["East", "Everywhere", "South", "South B"], [campus("East"), campus("South")].sort()]);
    expect(await read(campus("North"))).toEqual([["Everywhere", "North", "North B"], [campus("North")]]);

    const reach = await inSchool((tx) => noticeReach(tx, school.id, member(campus("North"))));
    expect(reach).toMatchObject({ to: "CLASSES", campusId: campus("North") });
    expect(armNames((reach as { classArmIds: ReadonlySet<string> }).classArmIds)).toEqual(["Everywhere", "North", "North B"]);
  });

  test("results: the list and the entry of marks are those of the classes that answer here", async () => {
    await teachAtNorth();
    const caller = (postCampusId: string | null) => ({
      userId: teacher.id,
      role: "TEACHING_STAFF",
      campusId: postCampusId ?? campus("South"),
      postCampusId,
      permissions: [],
    });
    const listed = async (postCampusId: string | null) =>
      (await inSchool((tx) => queryResults(tx, school.id, {}, caller(postCampusId)))).map((row) => row.student.firstName).sort();
    expect(await listed(null)).toEqual(["Sade"]); // not Wale, who is of no campus but in a class of North
    expect(await listed(campus("North"))).toEqual(["Nora", "Wale"]);

    const enter = (postCampusId: string | null) =>
      inSchool((tx) =>
        recordStudentResults(
          tx,
          school.id,
          teacher.id,
          { periodId: termId, subjectId: subjects.North, results: [{ studentId: pupils.Wale, score: 61, maxScore: 100 }] },
          caller(postCampusId),
        ),
      );
    expect(await enter(null)).toMatchObject({ ok: false, failure: "NOT_ASSIGNED" });
    expect(await enter(campus("North"))).toMatchObject({ ok: true });
  });
});

test.describe("a notice belongs to the campus it was written for", () => {
  const as = (postCampusId: string | null) => ({
    userId: teacher.id,
    role: Role.TEACHING_STAFF,
    campusId: postCampusId ?? campus("South"),
    postCampusId,
  });
  const write = (campusId: string | null) =>
    db.announcement.create({
      data: { tenantId: school.id, campusId, title: "A draft", body: "Text", authorUserId: teacher.id, status: "DRAFT", targetRoles: [] },
    });
  const listed = async (postCampusId: string | null) =>
    (await listAnnouncements(school.id, as(postCampusId), { page: 1, pageSize: 50 })).items.map((row) => row.id);
  test.afterEach(async () => {
    await db.announcement.deleteMany({ where: { tenantId: school.id } });
  });

  test("its author reads and changes it at that campus, and at no other place of theirs", async () => {
    await teachAtNorth();
    for (const [mine, elsewhere] of [
      [campus("North"), null],
      [null, campus("North")],
    ]) {
      const { id } = await write(mine ?? campus("South"));
      expect(await listed(elsewhere)).not.toContain(id);
      expect(await getAnnouncementById(school.id, id, as(elsewhere))).toMatchObject({ ok: false, failure: "NOT_FOUND" });
      expect(await updateAnnouncement(school.id, id, as(elsewhere), { title: "Changed" })).toMatchObject({
        ok: false,
        failure: "NOT_FOUND",
      });
      expect(await deleteAnnouncement(school.id, id, as(elsewhere))).toMatchObject({ ok: false, failure: "NOT_FOUND" });

      expect(await listed(mine)).toContain(id);
      expect(await updateAnnouncement(school.id, id, as(mine), { title: "Changed" })).toMatchObject({ ok: true });
      expect(await deleteAnnouncement(school.id, id, as(mine))).toMatchObject({ ok: true });
    }
  });

  test("a notice for the whole school is its author's at every place", async () => {
    await teachAtNorth();
    const { id } = await write(null);
    for (const place of [null, campus("North")])
      expect(await updateAnnouncement(school.id, id, as(place), { title: "Changed" })).toMatchObject({ ok: true });
  });
});

test.describe("a mark is approved by somebody who did not set it", () => {
  let colleague: TestUser;
  let resultId: string;
  type Entry = { score: number; maxScore: number; components?: { name: string; score: number; maxScore: number }[] };

  test.beforeAll(async () => {
    colleague = await createUser({ name: "Entered First" });
    await addMembership(colleague.id, school.id, Role.TEACHING_STAFF, campus("South"));
  });
  test.beforeEach(async () => {
    await db.result.deleteMany({ where: { tenantId: school.id, studentId: pupils.Sade } });
    resultId = (
      await db.result.create({
        data: {
          tenantId: school.id,
          studentId: pupils.Sade,
          subjectId: subjects.South,
          periodId: termId,
          score: 50,
          maxScore: 100,
          enteredByStaffId: colleague.id,
        },
      })
    ).id;
    await db.resultApprovalScope.create({
      data: { tenantId: school.id, userId: teacher.id, kind: "GENERAL", createdById: teacher.id },
    });
  });
  test.afterEach(async () => {
    await db.resultApprovalScope.deleteMany({ where: { tenantId: school.id } });
  });

  const change = (entry: Entry) =>
    inSchool((tx) =>
      recordStudentResults(
        tx,
        school.id,
        teacher.id,
        { periodId: termId, subjectId: subjects.South, results: [{ studentId: pupils.Sade, ...entry }] },
        { role: "TEACHING_STAFF", campusId: campus("South"), postCampusId: null },
      ),
    );
  const move = (who: TestUser, toStatus: "SUBMITTED" | "APPROVED" | "DRAFT", reason?: string, role = "TEACHING_STAFF") =>
    inSchool((tx) =>
      transitionResultStatuses(
        tx,
        school.id,
        who.id,
        role,
        who === teacher ? ["CAN_APPROVE_RESULTS"] : [],
        { resultIds: [resultId], toStatus, reason },
        campus("South"),
      ),
    );
  const REFUSED = { ok: false, failure: "UNAUTHORIZED", message: "You cannot approve results that you entered or changed yourself" };

  test("somebody who only reads it approves it", async () => {
    expect(await move(colleague, "SUBMITTED")).toMatchObject({ ok: true });
    expect(await move(teacher, "APPROVED")).toMatchObject({ ok: true });
  });

  test("somebody who changed the score does not, also when it was sent back and sent again; an administrator does", async () => {
    expect(await change({ score: 90, maxScore: 100 })).toMatchObject({ ok: true });
    expect(await move(colleague, "SUBMITTED")).toMatchObject({ ok: true });
    expect(await move(teacher, "APPROVED")).toEqual(REFUSED);

    expect(await move(teacher, "DRAFT", "Look again")).toMatchObject({ ok: true });
    expect(await move(colleague, "SUBMITTED")).toMatchObject({ ok: true });
    expect(await move(teacher, "APPROVED")).toEqual(REFUSED);
    expect(await move(teacher, "APPROVED", undefined, "ADMIN")).toMatchObject({ ok: true });
  });

  test("a change of the parts or of the most a mark can be counts, and saving the same mark again does not", async () => {
    const audits = () => db.resultAudit.count({ where: { tenantId: school.id, resultId } });
    const parts = (test: number, exam: number) => [
      { name: "Test", score: test, maxScore: 40 },
      { name: "Exam", score: exam, maxScore: 60 },
    ];
    expect(await change({ score: 50, maxScore: 100 })).toMatchObject({ ok: true });
    expect(await audits(), "the same mark").toBe(0);
    expect(await change({ score: 50, maxScore: 60 })).toMatchObject({ ok: true });
    expect(await audits(), "out of 60").toBe(1);
    expect(await change({ score: 50, maxScore: 100, components: parts(20, 30) })).toMatchObject({ ok: true });
    expect(await audits(), "with parts").toBe(2);
    expect(await change({ score: 50, maxScore: 100, components: parts(20, 30) })).toMatchObject({ ok: true });
    expect(await audits(), "the same parts").toBe(2);
    expect(await change({ score: 50, maxScore: 100, components: parts(30, 20) })).toMatchObject({ ok: true });
    expect(await audits(), "other parts, the same total").toBe(3);
    expect(await move(colleague, "SUBMITTED")).toMatchObject({ ok: true });
    expect(await move(teacher, "APPROVED")).toEqual(REFUSED);
  });
});

test.describe("the question bank's view of the person", () => {
  const view = (postCampusId: string | null) => inSchool((tx) => loadViewer(tx, at(postCampusId)));

  test("holds the one role the request acts in, read fresh; nothing once that role is gone", async () => {
    const post = await addPost(teacher.id, school.id, Role.NON_TEACHING_STAFF, campus("North"), [Permission.CAN_VIEW_FORM_RESULTS]);
    const main = { role: "TEACHING_STAFF", campusId: campus("South"), permissions: [] };
    expect((await view(null)).memberships).toEqual([main]);
    expect((await view(campus("North"))).memberships).toEqual([
      { role: "NON_TEACHING_STAFF", campusId: campus("North"), permissions: ["CAN_VIEW_FORM_RESULTS"] },
    ]);
    expect((await view(campus("East"))).memberships, "no post there").toEqual([]);

    await deactivateMembership(teacher.id, school.id);
    try {
      for (const campusId of [null, campus("North")]) expect((await view(campusId)).memberships).toEqual([]);
    } finally {
      await reactivateMembership(teacher.id, school.id);
    }
    await db.staffPost.delete({ where: { id: post.id } });
    expect((await view(campus("North"))).memberships).toEqual([]);
    expect((await view(null)).memberships).toEqual([main]);
  });

  test("an administrator of the school is one in their main role; somebody who is no member is nobody", async () => {
    const [admin, stranger] = [await createUser(), await createUser()];
    await addMembership(admin.id, school.id, Role.ADMIN);
    const seen = (userId: string) => inSchool((tx) => loadViewer(tx, { ...at(null), userId }));
    expect(await seen(admin.id)).toMatchObject({ isSchoolAdmin: true, memberships: [{ role: "ADMIN" }] });
    expect(await seen(stranger.id)).toMatchObject({ isSchoolAdmin: false, memberships: [] });
  });

  test("the subjects they teach are those of the classes that answer here, for this campus", async () => {
    const subjectsAt = async (postCampusId: string | null) =>
      (await view(postCampusId)).teaches.map((row) => [row.subjectKey, row.campusId]).sort();
    const south = campus("South");
    expect(await subjectsAt(null)).toEqual([
      ["chemistry", south],
      ["english", south],
      ["mathematics", south],
      ["physics", south],
    ]);
    await teachAtNorth();
    expect(await subjectsAt(null)).toEqual([
      ["chemistry", south],
      ["english", south],
      ["mathematics", south],
    ]);
    expect(await subjectsAt(campus("North"))).toEqual([
      ["english", campus("North")],
      ["physics", campus("North")],
    ]);
  });

  test("a reviewer's place counts for the whole school, or at its own campus", async () => {
    await teachAtNorth();
    const rows = await Promise.all(
      [null, campus("North"), campus("South")].map((campusId) =>
        db.questionBankReviewer.create({
          data: { tenantId: school.id, userId: teacher.id, campusId, scope: "GENERAL", assignedById: teacher.id },
        }),
      ),
    );
    try {
      const places = async (postCampusId: string | null) => (await view(postCampusId)).reviewerRows.map((row) => row.campusId).sort();
      expect(await places(null)).toEqual([null, campus("South")].sort());
      expect(await places(campus("North"))).toEqual([null, campus("North")].sort());
    } finally {
      await db.questionBankReviewer.deleteMany({ where: { id: { in: rows.map((row) => row.id) } } });
    }
  });
});

test("a place in a program counts at the campuses the program runs in, and only there", async () => {
  await addPost(teacher.id, school.id, Role.CAMPUS_ADMIN, campus("North"));
  const program = async (name: string, runsIn: string[], role: "ADMIN" | "SUPERVISOR" | "TEACHER") => {
    const row = await db.program.create({ data: { tenantId: school.id, name, kind: "ONGOING", createdByUserId: teacher.id } });
    for (const campusId of runsIn) await db.programCampus.create({ data: { tenantId: school.id, programId: row.id, campusId } });
    await db.programStaff.create({
      data: { tenantId: school.id, programId: row.id, userId: teacher.id, role, createdByUserId: teacher.id },
    });
    return row.id;
  };
  const ids = {
    northAdmin: await program("North only, admin", [campus("North")], "ADMIN"),
    northTeacher: await program("North only, teacher", [campus("North")], "TEACHER"),
    south: await program("South only, supervisor", [campus("South")], "SUPERVISOR"),
    wide: await program("Everywhere, teacher", [], "TEACHER"),
    east: await program("East only, admin", [campus("East")], "ADMIN"),
  };
  const levels = async (campusId: string | null) => {
    const auth = { userId: teacher.id, tenant: await tenantAt(campusId) };
    const seen = await Promise.all(Object.values(ids).map((id) => inSchool((tx) => viewerOf(auth, tx, id))));
    const listed = await inSchool((tx) => levelsOf(auth, tx));
    const list = (set: Set<string>) =>
      Object.entries(ids)
        .filter(([, id]) => set.has(id))
        .map(([name]) => name);
    return [
      Object.fromEntries(Object.keys(ids).map((name, i) => [name, seen[i]?.level ?? null])),
      { admin: list(listed.admin), campus: list(listed.campus), staff: list(listed.staff) },
    ];
  };
  expect(await levels(null)).toEqual([
    { northAdmin: null, northTeacher: null, south: "STAFF", wide: "STAFF", east: null },
    { admin: [], campus: [], staff: ["south", "wide"] },
  ]);
  expect(await levels(campus("North"))).toEqual([
    { northAdmin: "ADMIN", northTeacher: "CAMPUS", south: null, wide: "STAFF", east: null },
    { admin: ["northAdmin"], campus: ["northTeacher"], staff: ["wide"] },
  ]);
});

test("the resolver's tenant names the role to look up again", async () => {
  await teachAtNorth();
  expect(actorIn(await tenantAt(null), teacher.id)).toEqual(at(null));
  expect(actorIn(await tenantAt(campus("North")), teacher.id)).toEqual(at(campus("North")));
});
