import "../support/env";
import { NotificationChannel } from "@prisma/client";
import { test, expect } from "@playwright/test";
import { createTenant, db, removeCreatedTenants, seedInstance, type TestTenant } from "../support/db";
import { forTenant } from "@/lib/tenant/for-tenant";
import { trustedTenantId } from "@/lib/tenant/verified-tenant";
import { triggerAttendanceAbsenceAlerts } from "@/lib/communication/event-triggers";
import { DEFAULT_SYSTEM_TEMPLATES, EARLIER_DEFAULT_BODIES, ensureSystemTemplates } from "@/lib/communication/templates";
import { closeQueues } from "@/lib/queue/definitions";
import { closeQueueRedisClient } from "@/lib/queue/redis";

// A message the app sends by itself is written in the school's own words where it has changed them, and in today's built-in words where it has not.

let school: TestTenant;
let other: TestTenant;
let classArmId: string;
let studentId: string;

test.beforeAll(async () => {
  await seedInstance();
  school = await createTenant({ name: "Own Wording School" });
  other = await createTenant({ name: "Earlier Wording School" });
  const group = await db.classGroup.create({ data: { tenantId: school.id, name: "Primary 5" } });
  classArmId = (await db.classArm.create({ data: { tenantId: school.id, classGroupId: group.id, name: "Blue" } })).id;
  studentId = (
    await db.studentRecord.create({
      data: { tenantId: school.id, admissionNo: "OW/1", firstName: "Tariq", lastName: "Nasir", dateOfBirth: new Date("2014-03-12") },
    })
  ).id;
  const guardian = await db.guardianRecord.create({
    data: { tenantId: school.id, firstName: "Nasir", lastName: "Bello", phone: "+2348022224444", email: "own.words@example.com" },
  });
  await db.guardianLink.create({
    data: { tenantId: school.id, studentId, guardianId: guardian.id, relationship: "FATHER", isPrimary: true },
  });
});

test.afterAll(async () => {
  await closeQueues();
  await closeQueueRedisClient();
  await removeCreatedTenants();
});

/// Tells the guardian about an absence on `day` and returns the two messages, the text message first.
async function absence(day: string) {
  await forTenant(trustedTenantId(school.id)).transaction((tx) =>
    triggerAttendanceAbsenceAlerts(tx, {
      tenantId: school.id,
      classArmId,
      dateStr: day,
      absentStudentIds: [studentId],
      actorUserId: "teacher",
    }),
  );
  const rows = await db.notificationDispatch.findMany({
    where: { tenantId: school.id, metadata: { path: ["date"], equals: day } },
  });
  return [NotificationChannel.SMS, NotificationChannel.EMAIL].map((channel) => rows.find((row) => row.channel === channel)!);
}

test("the school's own text is sent, with its template on record; a channel it did not change keeps the built-in text", async () => {
  const [builtIn] = await absence("2026-10-01");
  expect(builtIn.templateId).toBeNull();
  await ensureSystemTemplates(school.id);
  const [unchanged] = await absence("2026-10-02");
  expect(unchanged.templateId).toBeNull();

  const row = await db.notificationTemplate.update({
    where: { tenantId_code_channel: { tenantId: school.id, code: "ATTENDANCE_ABSENCE", channel: NotificationChannel.SMS } },
    data: { bodyTemplate: "Own words for {{student_name}} {{report_card_url}}|" },
  });
  const [text, email] = await absence("2026-10-05");
  // A placeholder that nothing fills in is left out, never sent as braces.
  expect(text.body).toBe("Own words for Tariq Nasir |");
  expect(text.templateId).toBe(row.id);
  expect(email.templateId).toBeNull();
  expect(email.body).toContain("was marked absent in");
});

test("a message is queued only with the change it is about: when that change is undone, nothing is left to send", async () => {
  const day = "2026-10-08";
  const change = forTenant(trustedTenantId(school.id)).transaction(async (tx) => {
    const told = await triggerAttendanceAbsenceAlerts(tx, {
      tenantId: school.id,
      classArmId,
      dateStr: day,
      absentStudentIds: [studentId],
      actorUserId: "teacher",
    });
    expect(told.dispatched).toBe(2);
    throw new Error("the change is undone");
  });
  await expect(change).rejects.toThrow("the change is undone");
  expect(await db.notificationDispatch.count({ where: { tenantId: school.id, metadata: { path: ["date"], equals: day } } })).toBe(0);
});

test("a template still holding an earlier built-in text is moved to today's; one the school changed is left alone", async () => {
  await ensureSystemTemplates(other.id);
  const where = (code: string, channel: NotificationChannel) => ({
    tenantId_code_channel: { tenantId: other.id, code, channel },
  });
  for (const old of EARLIER_DEFAULT_BODIES) {
    await db.notificationTemplate.update({ where: where(old.code, old.channel), data: { bodyTemplate: old.bodyTemplate } });
  }
  const own = where("ATTENDANCE_ABSENCE", NotificationChannel.SMS);
  await db.notificationTemplate.update({ where: own, data: { bodyTemplate: "Ours: {{student_name}}" } });

  await ensureSystemTemplates(other.id);
  for (const old of EARLIER_DEFAULT_BODIES) {
    if (old.code === "ATTENDANCE_ABSENCE" && old.channel === NotificationChannel.SMS) continue;
    const now = await db.notificationTemplate.findUniqueOrThrow({ where: where(old.code, old.channel) });
    const today = DEFAULT_SYSTEM_TEMPLATES.find((t) => t.code === old.code && t.channel === old.channel)!;
    expect(now.bodyTemplate, `${old.code} ${old.channel}`).toBe(today.bodyTemplate);
  }
  expect((await db.notificationTemplate.findUniqueOrThrow({ where: own })).bodyTemplate).toBe("Ours: {{student_name}}");
  expect((await ensureSystemTemplates(other.id)).updated).toBe(0);
});
