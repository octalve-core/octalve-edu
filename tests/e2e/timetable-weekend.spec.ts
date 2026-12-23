import { test, expect } from "../support/fixtures";
import { Role, createTenant, db, removeCreatedTenants, seedInstance } from "../support/db";
import { SAAS_URL } from "../support/env";
import { member } from "../support/qbank-world";
import { signInThroughUi } from "./helpers";

// The days of the timetable grid are Monday to Friday, and Saturday or Sunday when a lesson is there (ISS-0071).

test.use({ baseURL: SAAS_URL });

test.beforeAll(async () => {
  await seedInstance();
});
test.afterEach(async () => {
  await removeCreatedTenants();
});

test("a Sunday lesson is drawn on the grid", async ({ page }) => {
  const school = await createTenant({ name: "Weekend Lessons School" });
  const group = await db.classGroup.create({ data: { tenantId: school.id, name: "Form 1", sortOrder: 1 } });
  const arm = await db.classArm.create({ data: { tenantId: school.id, classGroupId: group.id, name: "A" } });
  const subject = await db.subject.create({ data: { tenantId: school.id, name: "Arabic" } });
  const teacher = await db.staffRecord.create({
    data: { tenantId: school.id, category: "TEACHING", firstName: "Ada", lastName: "Teacher" },
  });
  await db.timetableSlot.create({
    data: {
      tenantId: school.id,
      classArmId: arm.id,
      subjectId: subject.id,
      staffRecordId: teacher.id,
      dayOfWeek: 7,
      startTime: "10:00",
      endTime: "11:00",
    },
  });
  const admin = await member(school, Role.ADMIN, null);

  await signInThroughUi(page, admin.user);
  await page.goto(`/schools/${school.code}/academics`);

  await expect(page.getByRole("heading", { level: 2, name: "Weekly Timetable Schedule" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit Arabic, Form 1 A, Ada Teacher, 10:00 to 11:00" })).toBeVisible();
});
