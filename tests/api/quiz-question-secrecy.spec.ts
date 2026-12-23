import "../support/env";
import { test, expect } from "@playwright/test";
import { SAAS_URL } from "../support/env";
import { Role, createTenant, db, removeCreatedTenants, seedInstance, type TestTenant } from "../support/db";
import { api } from "../support/http";
import { classArm, member, type Person } from "../support/qbank-world";

// Where a quiz's questions and answers go besides its own screen (task 0078): into the question bank, when someone offers one, and onto paper. Both follow what the person may read on the quiz:
// another campus's quiz does not exist for them, and an exam template keeps its questions to whoever set it until the exam is over. On paper an exam approver and an administrator are let
// through, because they print the exam. Who changes and marks coursework is lms-authority.spec.ts.

const DAY = 24 * 60 * 60 * 1000;
const at = (days: number) => new Date(Date.now() + days * DAY).toISOString();
const AHEAD = { isExamTemplate: true, examWindowStart: at(30), examWindowEnd: at(31) };
const OVER = { isExamTemplate: true, examWindowStart: at(-3), examWindowEnd: at(-2) };
const UNKNOWN = "cl0000000000000000000000x";

let school: TestTenant;
let north: string;
let south: string;
let maths: string;
let northClass: string;
let southClass: string;
const who: Record<string, Person> = {};

const call = (person: string, method: string, path: string, body?: object) =>
  api(`/api/v1/schools/${school.code}/${path}`, { baseUrl: SAAS_URL, method, cookie: who[person].cookie, body });

test.beforeAll(async () => {
  await seedInstance();
  school = await createTenant({ name: "Quiz Secrecy School", campuses: ["North", "South"] });
  [north, south] = school.campuses.map((campus) => campus.id);
  maths = (await db.subject.create({ data: { tenantId: school.id, name: "Mathematics" } })).id;
  northClass = (await classArm(school, north, "JSS 1")).groupId;
  southClass = (await classArm(school, south, "JSS 1")).groupId;
  who.admin = await member(school, Role.ADMIN, null, "Admin");
  who.northAdmin = await member(school, Role.CAMPUS_ADMIN, north, "North Admin");
  who.setter = await member(school, Role.TEACHING_STAFF, north, "Setter"); // no staff record: known by the entry in the audit log
  who.colleague = await member(school, Role.TEACHING_STAFF, north, "Colleague");
  who.southTeacher = await member(school, Role.TEACHING_STAFF, south, "South Teacher");
  who.approver = await member(school, Role.TEACHING_STAFF, north, "Exam Approver");
  who.clerk = await member(school, Role.NON_TEACHING_STAFF, north, "Clerk"); // reviews questions, sets none
  for (const [person, isExamApprover] of [
    ["approver", true],
    ["clerk", false],
  ] as const)
    await db.questionBankReviewer.create({
      data: {
        tenantId: school.id,
        userId: who[person].user.id,
        assignedById: who.admin.user.id,
        scope: "GENERAL",
        campusId: north,
        isExamApprover,
      },
    });
});
test.afterAll(async () => {
  await removeCreatedTenants();
});

let n = 0;
type Question = { questionType: string; options?: { id: string; text: string }[]; correctAnswer: string };
const CAPITAL: Question = {
  questionType: "MULTIPLE_CHOICE",
  options: [
    { id: "a", text: "Lagos" },
    { id: "b", text: "Abuja" },
  ],
  correctAnswer: "b",
};
async function quizBy(person: string, over: object = {}, question: Question = CAPITAL) {
  n += 1;
  const res = await call(person, "POST", "lms/quizzes", {
    title: `Quiz ${n}`,
    subjectId: maths,
    classGroupId: northClass,
    status: "PUBLISHED",
    questions: [{ prompt: `Question ${n}: what is the capital of country number ${n * 13}?`, points: 2, ...question }],
    ...over,
  });
  expect(res.status, res.text.slice(0, 300)).toBe(201);
  return { id: res.json.data.id as string, question: res.json.data.questions[0].id as string };
}

test.describe("offering a quiz's question to the question bank", () => {
  const offer = (person: string, quizQuestionId: string) =>
    call(person, "POST", "question-bank/items/offer-back", { quizQuestionId, subjectLabel: "Mathematics" });
  const itemCount = () => db.questionBankItem.count({ where: { tenantId: school.id } });

  test("the offered question waits for review like any other: no decision is recorded, and its history is empty", async () => {
    const quiz = await quizBy("setter");
    const res = await offer("setter", quiz.question);
    expect(res.status, res.text).toBe(201);
    const id = res.json.data.item.id as string;
    const item = await db.questionBankItem.findUniqueOrThrow({ where: { id } });
    expect(item).toMatchObject({ status: "PENDING", campusId: north, approvedById: null, submittedById: who.setter.user.id, points: 2 });
    expect(item.options).toEqual([expect.objectContaining({ text: "Lagos" }), expect.objectContaining({ text: "Abuja" })]);
    expect((item.options as { id: string; text: string }[]).find((option) => option.id === item.correctAnswer)?.text).toBe("Abuja");

    expect(await db.questionBankReview.count({ where: { itemId: id } })).toBe(0);
    const [entry] = await db.questionBankAudit.findMany({ where: { itemId: id, action: "ITEM_SUBMITTED" } });
    expect(entry.newValue).toMatchObject({ status: "PENDING", offeredBackFrom: quiz.question });
    const read = await call("setter", "GET", `question-bank/items/${id}`);
    expect(read.status).toBe(200);
    expect(read.json.data.history).toEqual([]);
  });

  test("a colleague of the campus may offer one; another campus's teacher, a reviewer who sets no work and an unknown or archived quiz's question are a 404", async () => {
    const quiz = await quizBy("setter");
    const archived = await quizBy("setter");
    await db.quiz.update({ where: { id: archived.id }, data: { archivedAt: new Date() } });
    const before = await itemCount();
    for (const [person, question] of [
      ["southTeacher", quiz.question],
      ["clerk", quiz.question],
      ["setter", archived.question],
      ["setter", UNKNOWN],
    ] as const) {
      const res = await offer(person, question);
      expect(res.status, `${person} ${question}`).toBe(404);
      expect(res.text).not.toContain("Abuja");
    }
    expect(await itemCount()).toBe(before);
    expect((await offer("colleague", quiz.question)).status).toBe(201);
  });

  test("an exam's question is offered by whoever set it, and by others only when the exam is over", async () => {
    const ahead = await quizBy("setter", AHEAD);
    for (const person of ["colleague", "approver", "northAdmin"]) expect((await offer(person, ahead.question)).status, person).toBe(404);
    expect((await offer("setter", ahead.question)).status).toBe(201);
    const over = await quizBy("setter", OVER);
    expect((await offer("colleague", over.question)).status).toBe(201);
  });

  test("a question whose answer is not one of its options is refused with the reason, not given another answer", async () => {
    const before = await itemCount();
    const lost = await quizBy("setter", {}, { ...CAPITAL, correctAnswer: "Port Harcourt" });
    const res = await offer("setter", lost.question);
    expect(res.status).toBe(400);
    expect(res.json.error).toMatchObject({ code: "VALIDATION", message: "The correct answer must be the number of an option." });
    expect(await itemCount()).toBe(before);
  });
});

test.describe("printing a quiz", () => {
  const print = (person: string, targetId: string) =>
    call(person, "POST", "question-bank/print", { targetKind: "QUIZ", targetId, includeAnswerKey: true });
  const logged = (targetId: string) => db.questionBankPrintLog.count({ where: { tenantId: school.id, targetId } });

  test("until the exam is over it is printed by whoever set it, an exam approver and the administrators, and a colleague is told why not", async () => {
    const { id } = await quizBy("setter", AHEAD);
    const refused = await print("colleague", id);
    expect(refused.status).toBe(403);
    expect(refused.json.error).toMatchObject({
      code: "EXAM_WINDOW_RESTRICTION",
      message: "Until this exam is over, only the person who set it, an exam approver or an administrator may print it.",
    });
    expect(await logged(id)).toBe(0);
    for (const person of ["setter", "approver", "northAdmin", "admin"]) expect((await print(person, id)).status, person).toBe(200);
    expect(await logged(id)).toBe(4);
    expect((await print("southTeacher", id)).status).toBe(404);
  });

  test("an exam that is over, and a quiz that is not an exam, are printed by any teacher of the campus", async () => {
    for (const over of [OVER, {}]) expect((await print("colleague", (await quizBy("setter", over)).id)).status).toBe(200);
  });

  test("a quiz belongs to its class's campus, also when the row itself names no campus", async () => {
    const { id } = await quizBy("southTeacher", { classGroupId: southClass });
    await db.quiz.update({ where: { id }, data: { campusId: null } }); // as rows were stored before the campus was kept
    expect((await print("colleague", id)).status).toBe(404);
    expect((await print("southTeacher", id)).status).toBe(200);
  });
});
