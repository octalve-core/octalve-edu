import "../support/env";
import { test, expect } from "@playwright/test";
import { NotificationChannel, NotificationDispatchStatus, ResultStatus } from "@prisma/client";
import {
  Role,
  addMembership,
  createTenant,
  createUser,
  db,
  removeCreatedTenants,
  seedInstance,
  type TestTenant,
  type TestUser,
} from "../support/db";
import { countSteps } from "../support/steps";
import type { TenantAuthContext } from "@/lib/auth/with-auth";
import { triggerAttendanceAbsenceAlerts } from "@/lib/communication/event-triggers";
import { createBroadcast, listDispatches } from "@/lib/communication/service";
import { generateInvoicesForPeriod } from "@/lib/finance/service";
import { toCsv } from "@/lib/people/csv";
import { importStudents } from "@/lib/people/import";
import { issueCertificates } from "@/lib/programs/completion-service";
import { generateInvoices } from "@/lib/programs/fees-service";
import { enqueueBulkNotificationDispatches } from "@/lib/queue/dispatch-service";
import { calculateVerificationHash } from "@/lib/results/rules";
import { transitionResultStatuses } from "@/lib/results/service";
import { forTenant, type Tx } from "@/lib/tenant/for-tenant";
import { trustedTenantId } from "@/lib/tenant/verified-tenant";

// What is done for a whole school at once (task 0106): importing a file of pupils, billing a term, publishing results, writing to families, billing a program and issuing its certificates. Each is
// one transaction, or one group of rows that belong together, and a transaction has a time limit. When each pupil cost a few questions to the database, a school of ordinary size ran out of time on
// a hosted one, and nothing was saved. Each now asks as often for many pupils as for a few, and every pupil still gets what is theirs.
//
// Two schools with the same shape: FEW pupils and MANY. One class, one term, one subject, a primary guardian for each pupil (phone and email) and a program they all belong to.

const FEW = 3;
const MANY = 40;
const NOW = new Date("2026-10-07T10:00:00.000Z");

type World = {
  school: TestTenant;
  size: number;
  boss: TestUser;
  tenant: TenantAuthContext["tenant"];
  auth: TenantAuthContext;
  id: (kind: string, n?: number) => string;
};
let few: World;
let many: World;

async function worldOf(size: number): Promise<World> {
  const school = await createTenant({ name: `School of ${size}` });
  const boss = await createUser({ name: "Ada Admin" });
  await addMembership(boss.id, school.id, Role.ADMIN);
  const tenantId = school.id;
  const id = (kind: string, n = 0) => `${tenantId}-${kind}-${String(n).padStart(3, "0")}`;
  const each = <T>(row: (n: number) => T) => Array.from({ length: size }, (_, n) => row(n));

  await db.academicSession.create({
    data: {
      id: id("session"),
      tenantId,
      label: "2026/2027",
      startDate: new Date("2026-09-01"),
      endDate: new Date("2027-07-20"),
      status: "ACTIVE",
    },
  });
  await db.academicPeriod.create({
    data: {
      id: id("term"),
      tenantId,
      sessionId: id("session"),
      kind: "TERM",
      ordinal: 1,
      label: "First Term",
      startDate: new Date("2026-09-01"),
      endDate: new Date("2026-12-15"),
      isCurrent: true,
    },
  });
  await db.classGroup.create({ data: { id: id("class"), tenantId, name: "JSS 1", sortOrder: 1 } });
  await db.classArm.create({ data: { id: id("arm"), tenantId, classGroupId: id("class"), name: "A" } });
  await db.subject.create({ data: { id: id("subject"), tenantId, name: "Mathematics", code: "MTH" } });
  await db.studentRecord.createMany({
    data: each((n) => ({
      id: id("pupil", n),
      tenantId,
      firstName: `Pupil${n}`,
      lastName: "Many",
      dateOfBirth: new Date("2013-03-03"),
      admissionNo: `OLD/${n}`,
    })),
  });
  await db.studentEnrollment.createMany({
    data: each((n) => ({ tenantId, studentId: id("pupil", n), sessionId: id("session"), classArmId: id("arm") })),
  });
  await db.guardianRecord.createMany({
    data: each((n) => ({
      id: id("guardian", n),
      tenantId,
      firstName: `Parent${n}`,
      lastName: "Many",
      phone: `+234800000${1000 + n}`,
      email: `parent${n}@example.com`,
    })),
  });
  await db.guardianLink.createMany({
    data: each((n) => ({
      tenantId,
      studentId: id("pupil", n),
      guardianId: id("guardian", n),
      relationship: "MOTHER" as const,
      isPrimary: true,
    })),
  });
  await db.feeStructure.create({ data: { tenantId, periodId: id("term"), name: "Tuition", amount: 50000 } });
  await db.feeStructure.create({
    data: { tenantId, periodId: id("term"), classGroupId: id("class"), name: "Laboratory", amount: 2500.5 },
  });
  await db.result.createMany({
    data: each((n) => ({
      id: id("result", n),
      tenantId,
      studentId: id("pupil", n),
      subjectId: id("subject"),
      periodId: id("term"),
      score: 40 + n,
      maxScore: 100,
      gradeLetter: "C",
      status: ResultStatus.APPROVED,
      enteredByStaffId: boss.id,
    })),
  });
  await db.program.create({
    data: { id: id("program"), tenantId, name: "Hifz", kind: "ONGOING", status: "ACTIVE", feesEnabled: true, createdByUserId: boss.id },
  });
  await db.programGroup.create({ data: { id: id("group"), tenantId, programId: id("program"), levelIndex: 0, name: "Juz A" } });
  await db.programParticipant.createMany({
    data: each((n) => ({
      id: id("place", n),
      tenantId,
      programId: id("program"),
      kind: "STUDENT" as const,
      studentId: id("pupil", n),
      groupId: id("group"),
      joinedOn: new Date("2026-09-10"),
      createdByUserId: boss.id,
    })),
  });
  await db.programFeeItem.create({
    data: { tenantId, programId: id("program"), name: "Registration", amount: 1500, frequency: "ONCE", createdByUserId: boss.id },
  });

  const tenant: TenantAuthContext["tenant"] = {
    tenantId: trustedTenantId(tenantId),
    tenantCode: school.code,
    address: school.code,
    tenantName: school.name,
    schoolType: "K12",
    role: Role.ADMIN,
    campusId: null,
    postCampusId: null,
    permissions: [],
    run: <T>(fn: (tx: Tx) => Promise<T>) => forTenant(trustedTenantId(tenantId)).transaction(fn),
  };
  return { school, size, boss, tenant, auth: { userId: boss.id, tenant } as TenantAuthContext, id };
}

test.beforeEach(async () => {
  await seedInstance();
  few = await worldOf(FEW);
  many = await worldOf(MANY);
});
test.afterEach(async () => {
  await removeCreatedTenants();
});

/// Does the same thing in both schools; the number of steps must be the same. Returns what it answered in each.
async function sameStepsInBoth<T>(what: string, work: (world: World) => Promise<T>): Promise<{ few: T; many: T }> {
  const a = await countSteps(() => work(few));
  const b = await countSteps(() => work(many));
  expect(a.steps, `${what}: the steps are counted`).toBeGreaterThan(2);
  expect(b.steps, `${what}: ${MANY} pupils take as many steps as ${FEW}`).toBe(a.steps);
  return { few: a.result, many: b.result };
}
const messagesOf = (world: World, channel: NotificationChannel) =>
  db.notificationDispatch.findMany({ where: { tenantId: world.school.id, channel }, orderBy: { recipientAddress: "asc" } });

test("importing a file: as many steps for many pupils as for a few, and each has their own class, guardian and log entries", async () => {
  const columns = [
    "first_name",
    "last_name",
    "date_of_birth",
    "class",
    "arm",
    "session",
    "guardian_name",
    "guardian_phone",
    "relationship",
  ];
  const csv = (size: number) =>
    toCsv([
      columns,
      ...Array.from({ length: size }, (_, n) => [
        `New${n}`,
        `Child${n}`,
        "2014-05-06",
        "JSS 1",
        "A",
        "2026/2027",
        `Parent Child${n}`,
        `0803 000 ${1000 + n}`,
        "father",
      ]),
    ]);
  const { many: answer } = await sameStepsInBoth("import", (world) =>
    importStudents(world.tenant, world.boss.id, { csv: csv(world.size), dryRun: false }, NOW),
  );
  expect(answer).toMatchObject({ ok: true, report: { committed: true, counts: { rows: MANY, created: MANY, skipped: 0, errors: 0 } } });

  const tenantId = many.school.id;
  const pupils = await db.studentRecord.findMany({
    where: { tenantId, firstName: { startsWith: "New" } },
    include: { enrollments: true, guardians: { include: { guardian: true } } },
  });
  expect(pupils).toHaveLength(MANY);
  const log = await db.auditLog.findMany({ where: { tenantId } });
  const logged = (action: string, targetId: string) => log.filter((entry) => entry.action === action && entry.targetId === targetId);
  for (const pupil of pupils) {
    const n = Number(pupil.firstName.slice(3));
    expect(pupil.admissionNo, "numbered in the order of the file").toBe(`2026/${String(n + 1).padStart(4, "0")}`);
    expect(pupil.enrollments.map((e) => [e.classArmId, e.sessionId, e.status])).toEqual([[many.id("arm"), many.id("session"), "ACTIVE"]]);
    expect(pupil.guardians.map((g) => [g.guardian.lastName, g.isPrimary, g.relationship, g.status, g.approvedById])).toEqual([
      [`Child${n}`, true, "FATHER", "APPROVED", many.boss.id],
    ]);
    const [link] = pupil.guardians;
    expect(logged("STUDENT_CREATED", pupil.id).map((e) => e.afterValue)).toEqual([
      { admissionNo: pupil.admissionNo, campusId: null, generated: true },
    ]);
    expect(logged("ENROLMENT_CREATED", pupil.enrollments[0].id).map((e) => e.afterValue)).toEqual([
      { studentId: pupil.id, sessionId: many.id("session"), classArmId: many.id("arm") },
    ]);
    expect(logged("GUARDIAN_CREATED", link.guardianId).map((e) => e.afterValue)).toEqual([{ studentId: pupil.id }]);
    expect(logged("GUARDIAN_LINKED", link.id).map((e) => e.afterValue)).toEqual([
      { studentId: pupil.id, guardianId: link.guardianId, relationship: "FATHER", isPrimary: true },
    ]);
  }
});

test("billing a term: as many steps for many pupils as for a few; each has one invoice with a number of its own, and their guardian is told their amount", async () => {
  const bill = (world: World) =>
    generateInvoicesForPeriod(trustedTenantId(world.school.id), world.school.code, world.id("term"), { actorUserId: world.boss.id });
  expect(await sameStepsInBoth("the bill run", bill)).toEqual({
    few: { created: FEW, skipped: 0 },
    many: { created: MANY, skipped: 0 },
  });

  const invoices = await db.invoice.findMany({ where: { tenantId: many.school.id } });
  expect(new Set(invoices.map((i) => i.studentId)).size).toBe(MANY);
  expect(new Set(invoices.map((i) => i.invoiceNo)).size).toBe(MANY);
  for (const invoice of invoices) {
    expect([Number(invoice.totalAmount), Number(invoice.amountPaid), invoice.status]).toEqual([52500.5, 0, "UNPAID"]);
    expect((invoice.lineItems as { name: string; amount: string }[]).map((l) => [l.name, Number(l.amount)]).sort()).toEqual([
      ["Laboratory", 2500.5],
      ["Tuition", 50000],
    ]);
  }
  const texts = await messagesOf(many, NotificationChannel.SMS);
  expect(texts).toHaveLength(MANY);
  for (const text of texts) {
    const about = text.metadata as { studentId: string; invoiceId: string };
    const n = Number(about.studentId.slice(-3));
    expect(text.recipientAddress, "the guardian of that pupil").toBe(`+234800000${1000 + n}`);
    expect(text.body).toContain(`Pupil${n} Many`);
    expect(invoices.find((i) => i.id === about.invoiceId)?.studentId, "about that pupil's invoice").toBe(about.studentId);
  }
  expect(await messagesOf(many, NotificationChannel.EMAIL)).toHaveLength(MANY);

  expect(await bill(many), "running it again bills nobody twice").toEqual({ created: 0, skipped: MANY });
});

test("publishing results: as many steps for many as for a few; each result has its own fingerprint and log entry, and each family one message", async () => {
  const publish = (world: World) =>
    world.tenant.run((tx) =>
      transitionResultStatuses(tx, world.school.id, world.boss.id, "ADMIN", [], {
        resultIds: Array.from({ length: world.size }, (_, n) => world.id("result", n)),
        toStatus: ResultStatus.PUBLISHED,
      }),
    );
  const { many: answer } = await sameStepsInBoth("publishing", publish);
  expect(answer).toEqual({ ok: true, data: { updatedCount: MANY, toStatus: "PUBLISHED" } });

  const results = await db.result.findMany({ where: { tenantId: many.school.id } });
  const audits = await db.resultAudit.findMany({ where: { tenantId: many.school.id } });
  for (const result of results) {
    const n = Number(result.id.slice(-3));
    expect([result.status, Number(result.score)]).toEqual(["PUBLISHED", 40 + n]);
    expect(result.verificationHash, `the fingerprint of result ${n}`).toBe(
      calculateVerificationHash({
        tenantCode: many.school.code,
        admissionNo: `OLD/${n}`,
        periodLabel: "First Term",
        sessionLabel: "2026/2027",
        subjectCodeOrName: "MTH",
        score: 40 + n,
        maxScore: 100,
        gradeLetter: "C",
        issuedAt: result.publishedAt!.toISOString(),
      }),
    );
    const own = audits.filter((audit) => audit.resultId === result.id);
    expect(
      own.map((audit) => [audit.fromStatus, audit.toStatus, Number(audit.fromScore), Number(audit.toScore), audit.actorUserId]),
    ).toEqual([["APPROVED", "PUBLISHED", 40 + n, 40 + n, many.boss.id]]);
  }
  expect(await messagesOf(many, NotificationChannel.SMS)).toHaveLength(MANY);
});

test("telling families about absences: as many steps for many as for a few, and each family once however often it is asked", async () => {
  const day = "2026-10-06";
  const tell = (world: World) =>
    world.tenant.run((tx) =>
      triggerAttendanceAbsenceAlerts(tx, {
        tenantId: world.school.id,
        classArmId: world.id("arm"),
        dateStr: day,
        absentStudentIds: Array.from({ length: world.size }, (_, n) => world.id("pupil", n)),
        actorUserId: world.boss.id,
      }),
    );
  expect(await sameStepsInBoth("absences", tell)).toEqual({ few: { dispatched: FEW * 2 }, many: { dispatched: MANY * 2 } });
  expect(await tell(many)).toEqual({ dispatched: 0 });
  const texts = await messagesOf(many, NotificationChannel.SMS);
  expect(texts.map((text) => (text.metadata as { studentId: string }).studentId).sort()).toEqual(
    Array.from({ length: MANY }, (_, n) => many.id("pupil", n)),
  );
});

test("a broadcast: as many steps for many as for a few, and every message is on one page of the log", async () => {
  const send = (world: World) =>
    createBroadcast(world.school.id, world.boss.id, {
      channel: NotificationChannel.SMS,
      audienceRole: "GUARDIAN",
      body: "School closes early for {{student_name}}.",
    } as Parameters<typeof createBroadcast>[2]);
  const answer = await sameStepsInBoth("a broadcast", send);
  expect(answer.many).toMatchObject({ count: MANY, withoutAddress: 0 });

  const texts = await messagesOf(many, NotificationChannel.SMS);
  texts.forEach((text, n) => expect(text.body).toBe(`School closes early for Pupil${n} Many.`));

  // The messages of one broadcast are written at the same moment, so the time alone does not order them.
  const seen: string[] = [];
  for (let page = 1; page <= 6; page++) {
    const list = await listDispatches(many.school.id, { page, limit: 7 } as Parameters<typeof listDispatches>[1], { kind: "school" });
    expect(list.total).toBe(MANY);
    seen.push(...list.items.map((item) => item.id));
  }
  expect(seen.slice().sort()).toEqual(texts.map((text) => text.id).sort());
});

test("messages queued together are queued all or not at all", async () => {
  const to = (n: number, templateId: string | null = null) => ({
    tenantId: many.school.id,
    channel: NotificationChannel.SMS,
    recipientAddress: `+234800000${1000 + n}`,
    body: "Together",
    templateId,
  });
  await expect(enqueueBulkNotificationDispatches([to(1), to(2), to(3, "no-such-template")])).rejects.toThrow();
  expect(await messagesOf(many, NotificationChannel.SMS), "the good ones before the bad one are not left behind").toHaveLength(0);
  expect(await enqueueBulkNotificationDispatches([to(1), to(2)])).toEqual({ count: 2 });
  expect((await messagesOf(many, NotificationChannel.SMS)).map((m) => m.status)).toEqual([
    NotificationDispatchStatus.QUEUED,
    NotificationDispatchStatus.QUEUED,
  ]);
  expect(await enqueueBulkNotificationDispatches([])).toEqual({ count: 0 });
});

test("a program's bill run and its certificates: as many steps for many as for a few, each person with their own number", async () => {
  const bills = await sameStepsInBoth("a program's bill run", (world) => generateInvoices(world.auth, world.id("program"), "once"));
  expect(bills.many).toMatchObject({ ok: true, data: { created: MANY, totalAmount: 1500 * MANY, more: false } });
  const invoices = await db.programInvoice.findMany({ where: { tenantId: many.school.id } });
  expect(new Set(invoices.map((i) => i.participantId)).size).toBe(MANY);
  expect(new Set(invoices.map((i) => i.invoiceNo)).size).toBe(MANY);

  for (const world of [few, many])
    await db.programParticipant.updateMany({
      where: { tenantId: world.school.id },
      data: { status: "COMPLETED", endedOn: new Date("2026-10-01") },
    });
  // One person had a certificate that was withdrawn: the new one names it.
  for (const world of [few, many])
    await db.programCertificate.create({
      data: {
        id: world.id("withdrawn"),
        tenantId: world.school.id,
        programId: world.id("program"),
        participantId: world.id("place", 1),
        serialNo: "PC-OLD-1",
        issuedOn: new Date("2026-10-01"),
        completedOn: new Date("2026-10-01"),
        title: "Certificate",
        bodyText: "Old wording",
        personName: "Pupil1 Many",
        programName: "Hifz",
        schoolName: world.school.name,
        issuedByUserId: world.boss.id,
        status: "REVOKED",
        revokedAt: NOW,
        revokeReason: "Wrong name",
      },
    });
  const issued = await sameStepsInBoth("certificates", (world) => issueCertificates(world.auth, world.id("program")));
  expect(issued.many).toEqual({ ok: true, data: { issued: MANY, skipped: [] } });
  const certificates = await db.programCertificate.findMany({ where: { tenantId: many.school.id, status: "ISSUED" } });
  expect(certificates).toHaveLength(MANY);
  expect(new Set(certificates.map((c) => c.serialNo)).size).toBe(MANY);
  expect(new Set(certificates.map((c) => c.verificationToken)).size).toBe(MANY);
  const log = await db.programAudit.findMany({ where: { tenantId: many.school.id, action: "CERTIFICATE_ISSUED" } });
  for (const certificate of certificates) {
    const n = Number(certificate.participantId.slice(-3));
    expect(certificate.personName).toBe(`Pupil${n} Many`);
    expect(certificate.bodyText).toContain(`Pupil${n} Many`);
    expect(certificate.replacesId).toBe(n === 1 ? many.id("withdrawn") : null);
    expect(log.filter((entry) => entry.targetId === certificate.id).map((entry) => entry.afterValue)).toEqual([
      { serialNo: certificate.serialNo, participantId: certificate.participantId },
    ]);
  }
  expect(await issueCertificates(many.auth, many.id("program")), "issuing again makes nothing new").toEqual({
    ok: true,
    data: { issued: 0, skipped: [] },
  });
});
