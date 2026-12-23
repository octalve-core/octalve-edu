import "../support/env";
import { test, expect } from "@playwright/test";
import { SAAS_URL } from "../support/env";
import { Role, createTenant, db, removeCreatedTenants, seedInstance, type TestTenant } from "../support/db";
import { api } from "../support/http";
import { activeSession, approvedItem, classArm, guardianOf, member, pupil, type Person, type Pupil } from "../support/qbank-world";

// Who changes coursework, and who reads, marks and records a pupil's work (task 0078; the rules are lib/lms/authority.ts, their table is tests/unit/lms-authority.spec.ts).
// One school with two campuses. JSS 1 is a class of the North campus with two arms; the Mathematics teacher of arm A sets the work.

let school: TestTenant;
let north: string;
let south: string;
let maths: string;
let english: string;
let jss1: { groupId: string; armId: string };
let armB: string;
let southClass: { groupId: string; armId: string };
let wideClass: { groupId: string; armId: string };
const who: Record<string, Person> = {};
let ada: Pupil; // North, JSS 1 A
let bola: Pupil; // North, JSS 1 B
let chidi: Pupil; // South
let dami: Pupil; // no campus

const UNKNOWN = "cl0000000000000000000000x";
const call = (person: string | Person, method: string, path: string, body?: object) =>
  api(`/api/v1/schools/${school.code}/lms/${path}`, {
    baseUrl: SAAS_URL,
    method,
    cookie: (typeof person === "string" ? who[person] : person).cookie,
    body,
  });
let n = 0;
const homework = (over: object = {}) => ({
  title: `Homework ${++n}`,
  subjectId: maths,
  classGroupId: jss1.groupId,
  totalPoints: 20,
  status: "PUBLISHED",
  ...over,
});
async function set(person: string, over: object = {}): Promise<string> {
  const res = await call(person, "POST", "assignments", homework(over));
  expect(res.status, res.text.slice(0, 200)).toBe(201);
  return res.json.data.id;
}
async function handIn(work: string, student: Pupil): Promise<string> {
  const res = await call(student, "POST", `assignments/${work}/submissions`, { content: "my answer" });
  expect(res.status, res.text.slice(0, 200)).toBe(201);
  return res.json.data.id;
}
const mark = (person: string, work: string, submission: string, body: object = { score: 15 }) =>
  call(person, "PATCH", `assignments/${work}/submissions/${submission}/grade`, body);
const quizBody = (over: object = {}) => ({
  title: `Quiz ${++n}`,
  subjectId: maths,
  classGroupId: jss1.groupId,
  status: "PUBLISHED",
  questions: [{ prompt: "2 + 2?", questionType: "SHORT_ANSWER", correctAnswer: "4", points: 1 }],
  ...over,
});
const materialBody = (over: object = {}) => ({ title: `Notes ${++n}`, subjectId: maths, classGroupId: jss1.groupId, ...over });

async function teacher(name: string, campusId: string | null, teaches: [string, string][], record = true) {
  who[name] = await member(school, Role.TEACHING_STAFF, campusId, name);
  if (!record) return;
  const staff = await db.staffRecord.create({
    data: { tenantId: school.id, userId: who[name].user.id, category: "TEACHING", firstName: name, lastName: "Teacher", campusId },
  });
  for (const [classArmId, subjectId] of teaches)
    await db.staffSubjectAssignment.create({ data: { tenantId: school.id, staffRecordId: staff.id, subjectId, classArmId } });
}

test.beforeAll(async () => {
  await seedInstance();
  school = await createTenant({ name: "Coursework Authority School", campuses: ["North", "South"] });
  [north, south] = school.campuses.map((campus) => campus.id);
  const subject = async (name: string) => (await db.subject.create({ data: { tenantId: school.id, name } })).id;
  maths = await subject("Mathematics");
  english = await subject("English");
  await activeSession(school);
  jss1 = await classArm(school, north, "JSS 1");
  armB = (await db.classArm.create({ data: { tenantId: school.id, classGroupId: jss1.groupId, name: "B" } })).id;
  southClass = await classArm(school, south, "JSS 1 South");
  wideClass = await classArm(school, null, "Evening class");

  who.admin = await member(school, Role.ADMIN, null, "Admin");
  who.northAdmin = await member(school, Role.CAMPUS_ADMIN, north, "North Admin");
  who.southAdmin = await member(school, Role.CAMPUS_ADMIN, south, "South Admin");
  await teacher("setter", north, [[jss1.armId, maths]]);
  await teacher("colleague", north, [
    [armB, maths],
    [jss1.armId, english],
  ]);
  await teacher("newcomer", north, [], false); // a teacher account with no staff record
  await teacher("southTeacher", south, [[southClass.armId, maths]]);

  ada = await pupil(school, north, "JSS 1", "Ada");
  bola = await pupil(school, north, null, "Bola");
  await db.studentEnrollment.create({
    data: { tenantId: school.id, sessionId: await activeSession(school), classArmId: armB, studentId: bola.student.id, status: "ACTIVE" },
  });
  chidi = await pupil(school, south, "JSS 1 South", "Chidi");
  dami = await pupil(school, null, "Evening class", "Dami");
  who.parent = await guardianOf(school, [ada.student.id]);
});
test.afterAll(async () => {
  await removeCreatedTenants();
});

test.describe("changing work", () => {
  test("a teacher's work is edited by its setter and the administrators above it; a colleague is told so, another campus finds nothing", async () => {
    const id = await set("setter");
    for (const [person, status] of [
      ["colleague", 403],
      ["newcomer", 403],
      ["southTeacher", 404],
      ["southAdmin", 404],
      ["parent", 403],
    ] as const) {
      expect((await call(person, "PATCH", `assignments/${id}`, { title: "Changed" })).status, `${person} edits`).toBe(status);
      expect((await call(person, "DELETE", `assignments/${id}`)).status, `${person} archives`).toBe(status);
    }
    const row = await db.assignment.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ title: expect.stringMatching(/^Homework/), archivedAt: null, status: "PUBLISHED", campusId: north });
    for (const person of ["setter", "northAdmin", "admin"]) {
      const res = await call(person, "PATCH", `assignments/${id}`, { title: `Edited by ${person}` });
      expect(res.status, person).toBe(200);
      expect(res.json.data.title).toBe(`Edited by ${person}`);
    }
    expect((await call("setter", "DELETE", `assignments/${id}`)).status).toBe(200);
    expect((await call("setter", "PATCH", `assignments/${id}`, { title: "Late" })).status, "archived work is no longer there").toBe(404);
  });

  test("the same for a learning material", async () => {
    const made = await call("setter", "POST", "materials", materialBody());
    expect(made.status).toBe(201);
    const path = `materials/${made.json.data.id}`;
    for (const [person, status] of [
      ["colleague", 403],
      ["southTeacher", 404],
      ["southAdmin", 404],
    ] as const)
      expect((await call(person, "DELETE", path)).status, person).toBe(status);
    expect((await call("northAdmin", "DELETE", path)).status).toBe(200);
  });

  test("a teacher with no staff record changes the work they set", async () => {
    const id = await set("newcomer");
    expect((await db.assignment.findUniqueOrThrow({ where: { id } })).createdById).toBeNull();
    expect((await call("newcomer", "PATCH", `assignments/${id}`, { title: "Mine" })).status).toBe(200);
    expect((await call("setter", "PATCH", `assignments/${id}`, { title: "Not mine" })).status).toBe(403);
  });

  test("the school's own work, and older work that names nobody, are the administrators'", async () => {
    const wide = await set("admin", { classGroupId: null });
    for (const person of ["northAdmin", "setter"])
      expect((await call(person, "PATCH", `assignments/${wide}`, { title: "x" })).status, person).toBe(403);
    const older = await db.assignment.create({
      data: { tenantId: school.id, subjectId: maths, classGroupId: jss1.groupId, title: "Older", status: "PUBLISHED" },
    });
    expect((await call("setter", "PATCH", `assignments/${older.id}`, { title: "x" })).status).toBe(403);
    expect((await call("southAdmin", "PATCH", `assignments/${older.id}`, { title: "x" })).status).toBe(404);
    expect((await call("northAdmin", "PATCH", `assignments/${older.id}`, { title: "Older, renamed" })).status).toBe(200);
  });

  test("an edit changes the fields that are sent and leaves the others", async () => {
    const attachments = [{ title: "Sheet", url: "https://example.com/sheet.pdf" }];
    const id = await set("setter", { totalPoints: 35, allowLate: false, attachments, dueDate: "2027-01-10T12:00:00.000Z" });
    expect((await call("setter", "PATCH", `assignments/${id}`, { title: "Only the title" })).status).toBe(200);
    const row = await db.assignment.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ title: "Only the title", totalPoints: 35, allowLate: false, attachments, status: "PUBLISHED" });
    expect(row.dueDate?.toISOString()).toBe("2027-01-10T12:00:00.000Z");
  });

  test("work moves only to a class the person may set work for, and takes its campus", async () => {
    const id = await set("setter");
    const move = (classGroupId: string | null, classArmId: string | null = null) =>
      call("setter", "PATCH", `assignments/${id}`, { classGroupId, classArmId });
    expect((await move(southClass.groupId)).status).toBe(404);
    expect((await move(UNKNOWN)).status).toBe(404);
    expect((await move(jss1.groupId, southClass.armId)).status).toBe(404);
    expect(await db.assignment.findUniqueOrThrow({ where: { id } })).toMatchObject({ classGroupId: jss1.groupId, classArmId: null });
    expect((await move(jss1.groupId, armB)).status).toBe(200);
    expect((await move(null)).status).toBe(200);
    expect(await db.assignment.findUniqueOrThrow({ where: { id } }), "off its class, it stays in its campus").toMatchObject({
      classGroupId: null,
      classArmId: null,
      campusId: north,
    });
  });
});

test.describe("setting work", () => {
  test("work belongs to the campus of its class, else to the setter's own", async () => {
    const campusOf = async (id: string) => (await db.assignment.findUniqueOrThrow({ where: { id } })).campusId;
    expect(await campusOf(await set("setter"))).toBe(north);
    expect(await campusOf(await set("setter", { classGroupId: null }))).toBe(north);
    expect(await campusOf(await set("setter", { classGroupId: wideClass.groupId }))).toBe(north);
    expect(await campusOf(await set("northAdmin", { classGroupId: null }))).toBe(north);
    expect(await campusOf(await set("admin", { classGroupId: southClass.groupId }))).toBe(south);
    expect(await campusOf(await set("admin", { classGroupId: null }))).toBeNull();
  });

  test("the subject and the class are live ones of this school within reach: assignments, materials and quizzes alike, and nothing is written", async () => {
    const retired = await db.subject.create({ data: { tenantId: school.id, name: "History", archivedAt: new Date() } });
    const kinds = [
      ["assignments", homework],
      ["materials", materialBody],
      ["quizzes", quizBody],
    ] as const;
    const counts = async () => [await db.assignment.count(), await db.learningMaterial.count(), await db.quiz.count()];
    const before = await counts();
    for (const [path, body] of kinds) {
      for (const [label, person, over, status] of [
        ["unknown subject", "setter", { subjectId: UNKNOWN }, 404],
        ["archived subject", "setter", { subjectId: retired.id }, 404],
        ["unknown class", "setter", { classGroupId: UNKNOWN }, 404],
        ["another campus's class, a teacher", "setter", { classGroupId: southClass.groupId }, 404],
        ["another campus's class, a campus administrator", "northAdmin", { classGroupId: southClass.groupId }, 404],
        ["a school-wide class, a campus administrator", "northAdmin", { classGroupId: wideClass.groupId }, 403],
      ] as const)
        expect((await call(person, "POST", path, body(over))).status, `${path}: ${label}`).toBe(status);
    }
    const wrongArm = await call("admin", "POST", "assignments", homework({ classArmId: southClass.armId }));
    expect(wrongArm.status).toBe(400);
    expect(wrongArm.json.error.details[0].path).toBe("body.classArmId");
    expect(await counts()).toEqual(before);
  });

  test("a quiz names a bank question of this school that the setter's campus reaches", async () => {
    const quizFrom = (sourceItemId: string) =>
      quizBody({ questions: [{ prompt: "Copied", questionType: "SHORT_ANSWER", correctAnswer: "a", sourceItemId, sourceVersion: 1 }] });
    const ours = await approvedItem(school.id, north, who.admin.user.id);
    const theirs = await approvedItem(school.id, south, who.admin.user.id);
    expect((await call("setter", "POST", "quizzes", quizFrom(ours.id))).status).toBe(201);
    expect((await call("setter", "POST", "quizzes", quizFrom(theirs.id))).status).toBe(404);
    expect((await call("setter", "POST", "quizzes", quizFrom(UNKNOWN))).status).toBe(404);
  });

  test("a link that is not a web address is refused, on work and on a hand-in", async () => {
    const attachments = [{ title: "Notes", url: "notes.pdf" }];
    expect((await call("setter", "POST", "assignments", homework({ attachments }))).status).toBe(400);
    const id = await set("setter");
    expect((await call(ada, "POST", `assignments/${id}/submissions`, { content: "x", attachments })).status).toBe(400);
  });
});

test.describe("reading and marking what pupils hand in", () => {
  test("each member of staff gets the hand-ins they answer for, and is told how many more there are", async () => {
    const id = await set("setter");
    const [fromAda, fromBola] = [await handIn(id, ada), await handIn(id, bola)];
    for (const [person, mine, hidden] of [
      ["admin", [fromAda, fromBola], 0],
      ["northAdmin", [fromAda, fromBola], 0],
      ["setter", [fromAda, fromBola], 0],
      ["colleague", [fromBola], 1], // Mathematics in arm B; English, not Mathematics, in arm A
      ["newcomer", [], 2],
    ] as const) {
      const { data } = (await call(person, "GET", `assignments/${id}`)).json;
      expect(data.submissions.map((s: { id: string }) => s.id).sort(), person).toEqual([...mine].sort());
      expect(data.hiddenSubmissions, person).toBe(hidden);
      expect(
        data.submissions.every((s: { mayMark: boolean }) => s.mayMark),
        person,
      ).toBe(true);
    }
    const colleagueView = await call("colleague", "GET", `assignments/${id}`);
    expect(colleagueView.text).not.toContain(ada.student.id);
    expect((await call("southTeacher", "GET", `assignments/${id}`)).status).toBe(404);

    // the list's pupil filter follows the same rule
    const listed = async (person: string, student: Pupil) => {
      const rows = (await call(person, "GET", `assignments?studentId=${student.student.id}`)).json.data;
      return rows.find((row: { id: string }) => row.id === id).submissions.map((s: { id: string }) => s.id);
    };
    expect(await listed("setter", ada)).toEqual([fromAda]);
    expect(await listed("colleague", ada)).toEqual([]);
    expect(await listed("colleague", bola)).toEqual([fromBola]);
  });

  test("marks are given by the same people, and a refused mark leaves the hand-in as it was", async () => {
    const id = await set("setter");
    const [fromAda, fromBola] = [await handIn(id, ada), await handIn(id, bola)];
    for (const person of ["colleague", "newcomer", "southTeacher", "southAdmin"])
      expect((await mark(person, id, fromAda)).status, person).toBe(404);
    expect(await db.assignmentSubmission.findUniqueOrThrow({ where: { id: fromAda } })).toMatchObject({ score: null, status: "SUBMITTED" });
    expect((await mark("colleague", id, fromBola)).status).toBe(200);
    for (const person of ["setter", "northAdmin", "admin"]) expect((await mark(person, id, fromAda)).status, person).toBe(200);
  });

  test("work for the whole school: a campus administrator marks their campus's pupils, reads the school-wide ones, and is told of the rest", async () => {
    const id = await set("admin", { classGroupId: null });
    const [fromAda, fromChidi, fromDami] = [await handIn(id, ada), await handIn(id, chidi), await handIn(id, dami)];
    const { data } = (await call("northAdmin", "GET", `assignments/${id}`)).json;
    const seen = Object.fromEntries(data.submissions.map((s: { id: string; mayMark: boolean }) => [s.id, s.mayMark]));
    expect(seen).toEqual({ [fromAda]: true, [fromDami]: false });
    expect(data.hiddenSubmissions).toBe(1);
    expect((await mark("northAdmin", id, fromDami)).status).toBe(403);
    expect((await mark("northAdmin", id, fromChidi)).status).toBe(404);
    expect((await mark("southTeacher", id, fromChidi)).status, "the teacher of the pupil's arm").toBe(200);
  });

  test("a score is between 0 and the total, and belongs to the assignment in the address", async () => {
    const [id, other] = [await set("setter"), await set("setter")];
    const submission = await handIn(id, ada);
    const above = await mark("setter", id, submission, { score: 20.5 });
    expect(above.status).toBe(400);
    expect(above.json.error.details[0]).toMatchObject({ path: "body.score", message: expect.stringContaining("out of 20") });
    expect((await mark("setter", other, submission)).status).toBe(404);
    expect((await mark("setter", id, UNKNOWN)).status).toBe(404);
    expect((await mark("setter", UNKNOWN, submission)).status).toBe(404);
    expect((await db.assignmentSubmission.findUniqueOrThrow({ where: { id: submission } })).score).toBeNull();
    expect((await mark("setter", id, submission, { score: 20, feedback: "Full marks" })).status).toBe(200);

    // marking again without a comment keeps the comment, and the total stays at or above the marks given
    expect((await mark("setter", id, submission, { score: 18 })).json.data).toMatchObject({ score: 18, feedback: "Full marks" });
    const lower = await call("setter", "PATCH", `assignments/${id}`, { totalPoints: 10 });
    expect(lower.status).toBe(409);
    expect(lower.json.error.code).toBe("TOTAL_BELOW_SCORE");
    expect((await call("setter", "PATCH", `assignments/${id}`, { totalPoints: 18 })).status).toBe(200);
  });

  test("a teacher records work and quiz attempts for the pupils whose work they mark", async () => {
    const id = await set("setter");
    const quiz = (await call("setter", "POST", "quizzes", quizBody())).json.data.id;
    const record = (person: string, student: Pupil) =>
      call(person, "POST", `assignments/${id}/submissions`, { studentId: student.student.id, content: "on paper" });
    const attempt = (person: string, student: Pupil) =>
      call(person, "POST", `quizzes/${quiz}/attempt`, { studentId: student.student.id, answers: [] });
    for (const act of [record, attempt]) {
      expect((await act("colleague", ada)).status).toBe(404);
      expect((await act("newcomer", bola)).status).toBe(404);
      expect((await act("setter", chidi)).status, "another campus's pupil").toBe(404);
      expect((await act("southTeacher", chidi)).status, "another campus's work").toBe(404);
      expect((await act("colleague", bola)).status).toBe(201);
      expect((await act("setter", ada)).status).toBe(201);
    }
    expect(await db.assignmentSubmission.count({ where: { assignmentId: id } })).toBe(2);
    expect(await db.quizAttempt.count({ where: { quizId: quiz } })).toBe(2);
  });
});

test.describe("what each campus and role sees", () => {
  test("a campus's work, notes and quizzes are for that campus; the school's are for everyone", async () => {
    const ours = {
      assignments: await set("setter"),
      materials: (await call("setter", "POST", "materials", materialBody())).json.data.id,
      quizzes: (await call("setter", "POST", "quizzes", quizBody())).json.data.id,
    };
    const everyones = {
      assignments: await set("admin", { classGroupId: null }),
      materials: (await call("admin", "POST", "materials", materialBody({ classGroupId: null }))).json.data.id,
      quizzes: (await call("admin", "POST", "quizzes", quizBody({ classGroupId: null }))).json.data.id,
    };
    who.ada = ada;
    who.chidi = chidi;
    for (const kind of ["assignments", "materials", "quizzes"] as const) {
      for (const [person, seesOurs] of [
        ["ada", true],
        ["colleague", true],
        ["northAdmin", true],
        ["admin", true],
        ["chidi", false],
        ["southTeacher", false],
        ["southAdmin", false],
      ] as const) {
        const ids = (await call(person, "GET", kind)).json.data.map((row: { id: string }) => row.id);
        expect(ids.includes(ours[kind]), `${person} ${kind}`).toBe(seesOurs);
        expect(ids.includes(everyones[kind]), `${person} the school's ${kind}`).toBe(true);
        if (kind !== "materials") expect((await call(person, "GET", `${kind}/${ours[kind]}`)).status).toBe(seesOurs ? 200 : 404);
      }
    }
    expect((await call(chidi, "POST", `assignments/${ours.assignments}/submissions`, { content: "x" })).status).toBe(404);
    expect((await call(chidi, "POST", `quizzes/${ours.quizzes}/attempt`, { answers: [] })).status).toBe(404);
  });

  test("how many handed in, or attempted a quiz, is sent to staff only", async () => {
    const id = await set("setter");
    await handIn(id, ada);
    const quiz = (await call("setter", "POST", "quizzes", quizBody())).json.data.id;
    const row = async (person: string | Person, kind: string, wanted: string) =>
      (await call(person, "GET", kind)).json.data.find((item: { id: string }) => item.id === wanted);
    expect((await row("setter", "assignments", id))._count).toEqual({ submissions: 1 });
    expect((await row("setter", "quizzes", quiz))._count).toEqual({ questions: 1, attempts: 0 });
    for (const person of [ada, bola, who.parent]) {
      expect((await row(person, "assignments", id))._count).toBeUndefined();
      expect((await row(person, "quizzes", quiz))._count).toEqual({ questions: 1 });
    }
  });
});

test("setting, changing, marking, recording and archiving are written to the audit log with the person who did it", async () => {
  const id = await set("setter");
  const submission = await handIn(id, ada);
  await mark("setter", id, submission, { score: 12 });
  await call("northAdmin", "PATCH", `assignments/${id}`, { totalPoints: 30 });
  const recorded = await call("colleague", "POST", `assignments/${id}/submissions`, { studentId: bola.student.id, content: "x" });
  await call("setter", "DELETE", `assignments/${id}`);
  const rows = await db.auditLog.findMany({
    where: { tenantId: school.id, targetId: { in: [id, submission, recorded.json.data.id] } },
    orderBy: { createdAt: "asc" },
  });
  expect(rows.map((row) => [row.action, row.actorUserId])).toEqual([
    ["ASSIGNMENT_CREATED", who.setter.user.id],
    ["SUBMISSION_GRADED", who.setter.user.id],
    ["ASSIGNMENT_UPDATED", who.northAdmin.user.id],
    ["SUBMISSION_RECORDED", who.colleague.user.id],
    ["ASSIGNMENT_ARCHIVED", who.setter.user.id],
  ]);
  expect(rows[1]).toMatchObject({ beforeValue: { score: null }, afterValue: { score: 12, status: "GRADED" } });
  expect(rows[2]).toMatchObject({ beforeValue: { totalPoints: 20 }, afterValue: { totalPoints: 30 } });
});
