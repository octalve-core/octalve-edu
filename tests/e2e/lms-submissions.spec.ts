import AxeBuilder from "@axe-core/playwright";
import type { Browser, Page } from "@playwright/test";
import { test, expect } from "../support/fixtures";
import { SAAS_URL } from "../support/env";
import { Role, createTenant, db, removeCreatedTenants, type TestTenant } from "../support/db";
import { member, pupil, teachesTheClassOf, type Person, type Pupil } from "../support/qbank-world";
import { signInThroughUi } from "./helpers";

// The hand-ins of an assignment on the screen (task 0078): a teacher marks their own pupils and is told how many hand-ins are other teachers'; a pupil reads their mark and has nothing to
// mark with; a refusal is said, and marks already given are kept. The rules themselves are tests/api/lms-authority.spec.ts.

test.use({ baseURL: SAAS_URL });

let school: TestTenant;
let teacher: Person;
let campusAdmin: Person;
let mine: Pupil;
let theirs: Pupil;
let submission: string;

test.beforeEach(async () => {
  school = await createTenant({ name: "Marking Screen School", campuses: ["North", "South"] });
  const [north, south] = school.campuses.map((campus) => campus.id);
  teacher = await member(school, Role.TEACHING_STAFF, north, "Tolu Ade");
  campusAdmin = await member(school, Role.CAMPUS_ADMIN, north, "Ngozi Eze");
  mine = await pupil(school, north, null, "Ada");
  theirs = await pupil(school, north, null, "Bola");
  const subjectId = (await db.subject.create({ data: { tenantId: school.id, name: "Mathematics" } })).id;
  await teachesTheClassOf(school, teacher.user, subjectId, north, [mine.student.id]);
  await db.classGroup.create({ data: { tenantId: school.id, name: "North class", campusId: north } });
  await db.classGroup.create({ data: { tenantId: school.id, name: "South class", campusId: south } });
  const work = await db.assignment.create({
    data: { tenantId: school.id, campusId: north, subjectId, title: "Fractions", status: "PUBLISHED", totalPoints: 20 },
  });
  const handIn = (studentId: string) =>
    db.assignmentSubmission.create({
      data: { tenantId: school.id, assignmentId: work.id, studentId, content: "x", status: "SUBMITTED", submittedAt: new Date() },
    });
  submission = (await handIn(mine.student.id)).id;
  await handIn(theirs.student.id);
});
test.afterEach(async () => {
  await removeCreatedTenants();
});

async function openLms(page: Page, person: Person) {
  await signInThroughUi(page, person.user);
  await page.goto(`/schools/${school.code}/lms`);
}
const secondPage = async (browser: Browser) => (await browser.newContext({ baseURL: SAAS_URL })).newPage();

test("a teacher marks their pupil: a score out of range is refused in words, a good one is kept with its comment", async ({ page }) => {
  await openLms(page, teacher);
  await page.getByRole("button", { name: /2 submissions for Fractions/i }).click();
  await expect(page.getByText(/^Ada /)).toBeVisible();
  await expect(page.getByText(/^Bola /)).toHaveCount(0);
  await expect(page.getByText(/1 more submission is from a pupil outside your classes or campus/)).toBeVisible();

  const score = page.getByLabel(/^Score for Ada/);
  const save = page.getByRole("button", { name: /^Save the marks for Ada/ });
  await save.click();
  await expect(page.getByText(/^Give Ada .* a score from 0 to 20\.$/)).toBeVisible();
  await score.fill("21");
  await save.click();
  await expect(page.getByText(/^Give Ada .* a score from 0 to 20\.$/)).toBeVisible();
  await score.fill("17");
  await page.getByLabel(/^Comment for Ada/).fill("Neat work");
  await save.click();
  await expect(page.getByText(/^Saved: Ada .* has 17 out of 20\.$/)).toBeVisible();

  // opened again, a new score keeps the comment that is already there
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: /2 submissions for Fractions/i }).click();
  await expect(score).toHaveValue("17");
  await score.fill("18");
  await save.click();
  await expect(page.getByText(/^Saved: Ada .* has 18 out of 20\.$/)).toBeVisible();
  expect(await db.assignmentSubmission.findUniqueOrThrow({ where: { id: submission } })).toMatchObject({
    score: 18,
    feedback: "Neat work",
  });
  // The check reads the screen from its top: scrolled down, the sticky top bar hides most of the tabs and they would be measured by the sliver that shows.
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((node) => node.target.join(" ")).join(", ")}`)).toEqual([]);
});

test("marks the server refuses are said on the screen, not dropped", async ({ page }) => {
  await openLms(page, teacher);
  await page.getByRole("button", { name: /submissions for Fractions/i }).click();
  await page.getByLabel(/^Score for Ada/).fill("9");
  await db.staffSubjectAssignment.deleteMany({ where: { tenantId: school.id } }); // the class was given to someone else meanwhile
  await page.getByRole("button", { name: /^Save the marks for Ada/ }).click();
  await expect(page.getByText("No such submission.")).toBeVisible();
  expect((await db.assignmentSubmission.findUniqueOrThrow({ where: { id: submission } })).score).toBeNull();
});

test("a pupil reads their mark and has nothing to mark with; the class list offers a campus administrator their own classes", async ({
  page,
  browser,
}) => {
  await db.assignmentSubmission.update({ where: { id: submission }, data: { score: 16, feedback: "Good", status: "GRADED" } });
  await openLms(page, mine);
  await expect(page.getByRole("button", { name: /submissions/i })).toHaveCount(0);
  await page.getByRole("button", { name: /My work for Fractions/ }).click();
  await expect(page.getByText("16 out of 20")).toBeVisible();
  await expect(page.getByRole("spinbutton")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Save/ })).toHaveCount(0);

  const other = await secondPage(browser);
  await openLms(other, campusAdmin);
  await other.getByRole("button", { name: "+ Create Assignment" }).click();
  const options = await other.getByLabel("Class Group").locator("option").allTextContents();
  expect(options).toContain("North class");
  expect(options).not.toContain("South class");
  await other.context().close();
});
