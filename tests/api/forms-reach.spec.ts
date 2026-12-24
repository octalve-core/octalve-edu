import "../support/env";
import { test, expect } from "@playwright/test";
import { SAAS_URL } from "../support/env";
import { Role, createTenant, db, removeCreatedTenants, seedInstance, type TestTenant } from "../support/db";
import { api as rawApi } from "../support/http";
import { activeSession, approvedItem, classArm, member, pupil, type Person } from "../support/qbank-world";

// What a form may be made of (task 0084). Who reaches a form by its id is forms-campus-scope.spec.ts; this is the other side:
//   - CLASSES: a practice set, a questionnaire and paper work are written for live classes of their own campus or of the whole school. Anything else (another campus's, an archived one, another
//     school's, one that does not exist) is one and the same 400, and nothing is stored. A class the form names already may stay after it was archived.
//   - ROLL CALL: paper work of a campus holds that campus's pupils (and those with no campus) also when the class is the whole school's, when it is made and when it is brought up to date.
//   - QUESTIONS: a practice set copies a question of the bank only when the bank shows it to the person who makes the set; any other is a 404, the same as one that does not exist.

const SAAS = { baseUrl: SAAS_URL };
const api: typeof rawApi = (path, opts = {}) => rawApi(path, { ...SAAS, ...opts });
const WRONG_CLASSES = "Choose classes of this form's own campus or of the whole school.";

let t: TestTenant;
let other: TestTenant;
let north: string;
let south: string;
let admin: Person;
let northAdmin: Person;
let teacher: Person; // of North
let colleague: Person; // of North
let southTeacher: Person;
const classes = {} as Record<"north" | "south" | "wide" | "archived" | "otherSchool", string>;
let wideArm = "";
let FORMS = "";

test.beforeAll(async () => {
  await seedInstance();
  t = await createTenant({ name: "Forms Reach School", campuses: ["North", "South"] });
  other = await createTenant({ name: "Another Forms School", campuses: ["Elsewhere"] });
  [north, south] = t.campuses.map((campus) => campus.id);
  FORMS = `/api/v1/schools/${t.code}/forms`;
  admin = await member(t, Role.ADMIN, null, "School Admin");
  northAdmin = await member(t, Role.CAMPUS_ADMIN, north, "North Admin");
  teacher = await member(t, Role.TEACHING_STAFF, north, "North Teacher");
  colleague = await member(t, Role.TEACHING_STAFF, north, "North Colleague");
  southTeacher = await member(t, Role.TEACHING_STAFF, south, "South Teacher");
  classes.north = (await classArm(t, north, "JSS 1")).groupId;
  classes.south = (await classArm(t, south, "JSS 1")).groupId;
  const wide = await classArm(t, null, "Choir");
  classes.wide = wide.groupId;
  wideArm = wide.armId;
  classes.archived = (await classArm(t, north, "Old class")).groupId;
  await db.classGroup.update({ where: { id: classes.archived }, data: { archivedAt: new Date() } });
  classes.otherSchool = (await classArm(other, null, "JSS 1")).groupId;
});
test.afterAll(async () => {
  await removeCreatedTenants();
});

type Kind = "practice" | "questionnaire" | "paper";
/// `edit` is the route that changes a form of the kind: paper work has none, it is made, handed in against and closed.
const KINDS: Record<Kind, { path: string; edit: string | null; body: (title: string) => Record<string, unknown> }> = {
  practice: {
    path: "",
    edit: "",
    body: (title) => ({ title, questions: [{ prompt: "What is 2 + 2?", questionType: "SHORT", correctAnswer: "4" }] }),
  },
  questionnaire: {
    path: "/questionnaires",
    edit: "/questionnaires",
    body: (title) => ({
      title,
      audienceKind: "MEMBERS",
      roles: ["STUDENT"],
      questions: [{ prompt: "How was the trip?", questionType: "TEXT" }],
    }),
  },
  paper: { path: "/paper-work", edit: null, body: (title) => ({ title }) },
};
let made = 0;
const make = (who: Person, kind: Kind, classGroupIds: string[], over: Record<string, unknown> = {}) =>
  api(`${FORMS}${KINDS[kind].path}`, {
    method: "POST",
    cookie: who.cookie,
    body: { ...KINDS[kind].body(`${kind} ${++made}`), classGroupIds, ...over },
  });
const idOf = (res: { json: { data: { formId?: string; id?: string } } }) => (res.json.data.formId ?? res.json.data.id)!;
const edit = (who: Person, kind: Kind, id: string, body: Record<string, unknown>) =>
  api(`${FORMS}${KINDS[kind].edit}/${id}`, { method: "PATCH", cookie: who.cookie, body });
const formCount = () => db.form.count({ where: { tenantId: t.id } });
const classesOf = async (formId: string) => (await db.formAudience.findFirstOrThrow({ where: { formId } })).classGroupIds;

for (const kind of Object.keys(KINDS) as Kind[]) {
  test.describe(`${kind}: the classes it is written for`, () => {
    test("a campus's staff write it for their own campus's classes and the whole school's", async () => {
      for (const who of [teacher, northAdmin]) {
        const res = await make(who, kind, [classes.north, classes.wide]);
        expect(res.status, res.text).toBe(201);
        expect(await classesOf(idOf(res))).toEqual([classes.north, classes.wide]);
      }
    });

    test("another campus's class, an archived one, another school's and an unknown one get one and the same refusal, and nothing is stored", async () => {
      const before = await formCount();
      for (const wrong of [classes.south, classes.archived, classes.otherSchool, "cl0000000000000000000000x"]) {
        const res = await make(teacher, kind, [classes.north, wrong]);
        expect(res.status, wrong).toBe(400);
        expect(res.json.error.message, wrong).toBe(WRONG_CLASSES);
      }
      expect(await formCount()).toBe(before);
    });

    test("the school's administrator writes it for the classes of any campus, not for an archived or a foreign one", async () => {
      const res = await make(admin, kind, [classes.north, classes.south, classes.wide]);
      expect(res.status, res.text).toBe(201);
      for (const wrong of [classes.archived, classes.otherSchool]) expect((await make(admin, kind, [wrong])).status).toBe(400);
    });

    test("changing the classes follows the same rule; a class that was archived since does not block another change", async () => {
      test.skip(KINDS[kind].edit === null, "this kind has no route that changes it");
      const id = idOf(await make(teacher, kind, [classes.north]));
      const refused = await edit(teacher, kind, id, { title: "Moved away", classGroupIds: [classes.south] });
      expect(refused.status).toBe(400);
      expect(refused.json.error.message).toBe(WRONG_CLASSES);
      expect((await db.form.findUniqueOrThrow({ where: { id } })).title).not.toBe("Moved away"); // refused as a whole
      expect(await classesOf(id)).toEqual([classes.north]);

      await db.formAudience.updateMany({ where: { formId: id }, data: { classGroupIds: [classes.north, classes.archived] } });
      const kept = await edit(teacher, kind, id, { title: "Renamed", classGroupIds: [classes.north, classes.archived, classes.wide] });
      expect(kept.status, kept.text).toBe(200);
      expect(await classesOf(id)).toEqual([classes.north, classes.archived, classes.wide]);
      // once taken off, it cannot be put back
      expect((await edit(teacher, kind, id, { classGroupIds: [classes.north] })).status).toBe(200);
      expect((await edit(teacher, kind, id, { classGroupIds: [classes.north, classes.archived] })).status).toBe(400);
    });
  });
}

test.describe("the roll call of paper work", () => {
  const enrol = async (studentId: string) =>
    db.studentEnrollment.create({
      data: { tenantId: t.id, sessionId: await activeSession(t), classArmId: wideArm, studentId, status: "ACTIVE" },
    });
  const roll = async (formId: string) =>
    (await db.formTurnIn.findMany({ where: { formId }, select: { studentId: true } })).map((row) => row.studentId).sort();

  test("paper work of a campus for a class of the whole school holds that campus's pupils, when it is made and when it is brought up to date", async () => {
    const [ofNorth, ofSouth, ofNone] = [
      await pupil(t, north, null, "Ada"),
      await pupil(t, south, null, "Bola"),
      await pupil(t, null, null, "Chidi"),
    ].map((p) => p.student.id);
    for (const id of [ofNorth, ofSouth, ofNone]) await enrol(id);

    const res = await make(teacher, "paper", [classes.wide]);
    expect(res.status, res.text).toBe(201);
    expect(res.json.data.rosterCount).toBe(2);
    const id = idOf(res);
    expect(await roll(id)).toEqual([ofNorth, ofNone].sort());

    const [lateNorth, lateSouth] = [await pupil(t, north, null, "Dayo"), await pupil(t, south, null, "Efe")].map((p) => p.student.id);
    for (const late of [lateNorth, lateSouth]) await enrol(late);
    const synced = await api(`${FORMS}/${id}/turn-ins/sync`, { method: "POST", cookie: teacher.cookie });
    expect(synced.status, synced.text).toBe(200);
    expect(synced.json.data.addedCount).toBe(1);
    expect(await roll(id)).toEqual([ofNorth, ofNone, lateNorth].sort());

    // the whole school's paper work, by the school's administrator, holds everyone
    const whole = await make(admin, "paper", [classes.wide]);
    expect(whole.json.data.rosterCount).toBe(5);
  });
});

test.describe("a practice set made from the question bank", () => {
  const from = (who: Person, sourceItemId: string) => make(who, "practice", [], { questions: [{ sourceItemId }] });

  test("a question the bank shows its writer is copied, with its answer and its version", async () => {
    const item = await approvedItem(t.id, north, colleague.user.id, { version: 3, points: 4 });
    const res = await from(teacher, item.id);
    expect(res.status, res.text).toBe(201);
    const [copy] = await db.formQuestion.findMany({ where: { formId: idOf(res) } });
    expect(copy).toMatchObject({ sourceItemId: item.id, sourceVersion: 3, prompt: item.prompt, correctAnswer: "a", points: 4 });
  });

  test("a question the bank does not show them is a 404, the same as one that does not exist, and no set is made", async () => {
    const hidden = {
      "another campus's": await approvedItem(t.id, south, southTeacher.user.id),
      "a colleague's draft": await approvedItem(t.id, north, colleague.user.id, { status: "DRAFT", approvedById: null, approvedAt: null }),
      "a secret one of a subject they do not teach": await approvedItem(t.id, north, colleague.user.id, { visibility: "TEACHERS_ONLY" }),
      "another school's": await approvedItem(other.id, null, (await member(other, Role.ADMIN, null)).user.id),
    };
    const before = await formCount();
    for (const [what, id] of [
      ...Object.entries(hidden).map(([what, item]) => [what, item.id] as const),
      ["one that does not exist", "cl0000000000000000000000x"] as const,
    ]) {
      const res = await from(teacher, id);
      expect(res.status, what).toBe(404);
      expect(res.json.error, what).toMatchObject({ code: "NOT_FOUND", message: "No such question in the question bank." });
    }
    expect(await formCount()).toBe(before);
    // the same draft is its writer's to use, and the school's administrator reads every question
    expect((await from(colleague, hidden["a colleague's draft"].id)).status).toBe(201);
    expect((await from(admin, hidden["another campus's"].id)).status).toBe(201);
  });
});

// Each kind of form has its own routes. A questionnaire's answers have one staff read, its analytics, which is where an anonymous questionnaire's minimum number of responses is kept.
test.describe("each kind of form is read by its own routes", () => {
  test("a questionnaire's and a paper work's id are 404 on the practice-set and marking routes, and the queue does not list their answers", async () => {
    const form = (kind: "QUESTIONNAIRE" | "PAPER_WORK", title: string) =>
      db.form.create({
        data: { tenantId: t.id, kind, title, status: "PUBLISHED", isAnonymous: kind === "QUESTIONNAIRE", createdById: admin.user.id },
      });
    const questionnaire = await form("QUESTIONNAIRE", "Anonymous trip");
    const paper = await form("PAPER_WORK", "Signed slip");
    const question = await db.formQuestion.create({
      data: { tenantId: t.id, formId: questionnaire.id, prompt: "How was it?", questionType: "TEXT", points: 1, markingMethod: "MANUAL" },
    });
    // stored as waiting for a mark, which is what the queue lists by default
    const response = await db.formResponse.create({
      data: { tenantId: t.id, formId: questionnaire.id, status: "COMPLETED", markingStatus: "PENDING", submittedAt: new Date() },
    });
    const answer = await db.formAnswer.create({
      data: { tenantId: t.id, responseId: response.id, formQuestionId: question.id, value: { text: "Long" }, markingStatus: "PENDING" },
    });

    const as = { cookie: admin.cookie };
    const marking = `${FORMS}/${questionnaire.id}/responses/${response.id}/marking`;
    const calls = {
      read: () => api(`${FORMS}/${questionnaire.id}`, as),
      change: () => api(`${FORMS}/${questionnaire.id}`, { ...as, method: "PATCH", body: { title: "Renamed" } }),
      close: () => api(`${FORMS}/${questionnaire.id}/close`, { ...as, method: "POST", body: {} }),
      answers: () => api(`${FORMS}/${questionnaire.id}/responses`, as),
      queue: () => api(`${FORMS}/${questionnaire.id}/marking-queue`, as),
      oneAnswer: () => api(marking, as),
      mark: () => api(marking, { ...as, method: "PATCH", body: { answerId: answer.id, score: 1 } }),
      paperRead: () => api(`${FORMS}/${paper.id}`, as),
      paperAnswers: () => api(`${FORMS}/${paper.id}/responses`, as),
    };
    for (const [what, call] of Object.entries(calls)) expect((await call()).status, what).toBe(404);
    expect(await db.form.findUniqueOrThrow({ where: { id: questionnaire.id } })).toMatchObject({
      title: "Anonymous trip",
      status: "PUBLISHED",
    });
    expect(await db.formAnswer.findUniqueOrThrow({ where: { id: answer.id } })).toMatchObject({ score: 0, markingStatus: "PENDING" });

    const queue = await api(`${FORMS}/marking-queue`, as);
    expect(queue.status, queue.text).toBe(200);
    expect(queue.json.data.queue.map((row: { id: string }) => row.id)).not.toContain(response.id);

    // the one staff read of a questionnaire's answers
    expect((await api(`${FORMS}/${questionnaire.id}/analytics`, as)).status).toBe(200);
  });
});
