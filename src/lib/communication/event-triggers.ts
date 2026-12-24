import { NotificationChannel } from "@prisma/client";
import type { Tx } from "@/lib/tenant/for-tenant";
import { enqueueNotificationDispatch } from "@/lib/queue/dispatch-service";
import { asDate, studentsSuspendedOn } from "@/lib/standing/common";
import { SYSTEM_TEMPLATE_CODES, messageTemplates, renderTemplate } from "./templates";

// The messages the app writes by itself. Each is written from the school's own template where the school has changed it, else from the built-in
// text (messageTemplates), and says only what is true today: families have no page for a report card or an invoice, so no message carries a
// web address and no guardian link is made for one.

export interface AttendanceAbsenceTriggerParams {
  tenantId: string;
  classArmId: string;
  dateStr: string;
  absentStudentIds: string[];
  actorUserId: string;
}

export interface ResultsPublishedTriggerParams {
  tenantId: string;
  resultIds: string[];
  actorUserId: string;
}

export interface InvoiceIssuedTriggerParams {
  tenantId: string;
  invoiceIds: string[];
  actorUserId: string;
}

/// The campus a message about this pupil belongs to (task 0068): a campus administrator's delivery log shows only the messages that carry their campus. A pupil of the whole school has none.
const campusIdsOf = (student: { campusId: string | null }): string[] => (student.campusId ? [student.campusId] : []);

/// The pupils a message about an absence on this day was already made for, whatever became of it (one that failed is retried from the delivery log). An absence message is the only one that
/// carries a class arm and a day. Nobody is marked for a day to come, so a message about a day was made on that day or later, which keeps the search to the recent rows.
async function toldAboutAbsence(tx: Tx, tenantId: string, dateStr: string): Promise<Set<string>> {
  const rows = await tx.notificationDispatch.findMany({
    where: { tenantId, createdAt: { gte: asDate(dateStr) }, metadata: { path: ["date"], equals: dateStr } },
    select: { metadata: true },
  });
  const about = rows.map((row) => row.metadata as { studentId?: string; classArmId?: string } | null);
  return new Set(about.flatMap((data) => (data?.classArmId && data.studentId ? [data.studentId] : [])));
}

/**
 * Dispatches attendance absence notifications to primary guardians for absent students: at most one per student and day (an SMS and an email are one notification), and none
 * for a student who was suspended on that day. The caller names only the students whose mark became ABSENT.
 */
export async function triggerAttendanceAbsenceAlerts(tx: Tx, params: AttendanceAbsenceTriggerParams): Promise<{ dispatched: number }> {
  const { tenantId, classArmId, dateStr, absentStudentIds, actorUserId } = params;
  if (absentStudentIds.length === 0) return { dispatched: 0 };

  const [tenant, classArm, told, suspended, templateFor] = await Promise.all([
    tx.tenant.findUnique({ where: { id: tenantId } }),
    tx.classArm.findUnique({ where: { id: classArmId } }),
    toldAboutAbsence(tx, tenantId, dateStr),
    studentsSuspendedOn(tx, tenantId, dateStr, absentStudentIds),
    messageTemplates(tx, tenantId, SYSTEM_TEMPLATE_CODES.ATTENDANCE_ABSENCE),
  ]);

  const schoolName = tenant?.name || "School";
  const armName = classArm?.name || "Class";
  let dispatched = 0;

  for (const studentId of absentStudentIds) {
    if (told.has(studentId) || suspended.has(studentId)) continue;

    const student = await tx.studentRecord.findUnique({
      where: { id: studentId },
      include: {
        guardians: {
          where: { status: "APPROVED", isPrimary: true },
          include: { guardian: true },
        },
      },
    });

    if (!student) continue;

    const primaryGuardian = student.guardians[0]?.guardian;
    if (!primaryGuardian) continue;

    const variables = {
      student_name: `${student.firstName} ${student.lastName}`,
      class_arm: armName,
      date: dateStr,
      school_name: schoolName,
    };

    // 1. SMS Alert if phone available
    if (primaryGuardian.phone) {
      const template = templateFor(NotificationChannel.SMS);
      await enqueueNotificationDispatch(
        {
          tenantId,
          channel: NotificationChannel.SMS,
          recipientAddress: primaryGuardian.phone,
          recipientUserId: primaryGuardian.userId,
          templateId: template.id,
          templateCode: SYSTEM_TEMPLATE_CODES.ATTENDANCE_ABSENCE,
          body: renderTemplate(template, variables).body,
          priority: 1, // High priority
          metadata: {
            studentId,
            classArmId,
            date: dateStr,
            triggeredBy: actorUserId,
            campusIds: campusIdsOf(student),
          },
        },
        tx,
      );
      dispatched++;
    }

    // 2. Email Alert if email available
    if (primaryGuardian.email) {
      const template = templateFor(NotificationChannel.EMAIL);
      await enqueueNotificationDispatch(
        {
          tenantId,
          channel: NotificationChannel.EMAIL,
          recipientAddress: primaryGuardian.email,
          recipientUserId: primaryGuardian.userId,
          templateId: template.id,
          templateCode: SYSTEM_TEMPLATE_CODES.ATTENDANCE_ABSENCE,
          ...renderTemplate(template, variables),
          priority: 1,
          metadata: {
            studentId,
            classArmId,
            date: dateStr,
            triggeredBy: actorUserId,
            campusIds: campusIdsOf(student),
          },
        },
        tx,
      );
      dispatched++;
    }
  }

  return { dispatched };
}

/**
 * Tells the primary guardians that results are published and that the school gives them the report card.
 */
export async function triggerResultsPublishedAlerts(tx: Tx, params: ResultsPublishedTriggerParams): Promise<{ dispatched: number }> {
  const { tenantId, resultIds, actorUserId } = params;
  if (resultIds.length === 0) return { dispatched: 0 };

  const results = await tx.result.findMany({
    where: { tenantId, id: { in: resultIds } },
    include: {
      student: {
        include: {
          guardians: {
            where: { status: "APPROVED", isPrimary: true },
            include: { guardian: true },
          },
        },
      },
      period: true,
      tenant: true,
    },
  });

  const templateFor = await messageTemplates(tx, tenantId, SYSTEM_TEMPLATE_CODES.RESULTS_PUBLISHED);

  const studentMap = new Map<string, (typeof results)[0]>();
  for (const res of results) {
    if (!studentMap.has(res.studentId)) {
      studentMap.set(res.studentId, res);
    }
  }

  let dispatched = 0;

  for (const [studentId, sampleResult] of studentMap.entries()) {
    const student = sampleResult.student;
    const guardian = student.guardians[0]?.guardian;
    if (!guardian) continue;

    const variables = {
      student_name: `${student.firstName} ${student.lastName}`,
      term_name: sampleResult.period.label,
      school_name: sampleResult.tenant.name,
    };

    if (guardian.phone) {
      const template = templateFor(NotificationChannel.SMS);
      await enqueueNotificationDispatch(
        {
          tenantId,
          channel: NotificationChannel.SMS,
          recipientAddress: guardian.phone,
          recipientUserId: guardian.userId,
          templateId: template.id,
          templateCode: SYSTEM_TEMPLATE_CODES.RESULTS_PUBLISHED,
          body: renderTemplate(template, variables).body,
          priority: 5,
          metadata: {
            studentId,
            periodId: sampleResult.periodId,
            triggeredBy: actorUserId,
            campusIds: campusIdsOf(student),
          },
        },
        tx,
      );
      dispatched++;
    }

    if (guardian.email) {
      const template = templateFor(NotificationChannel.EMAIL);
      await enqueueNotificationDispatch(
        {
          tenantId,
          channel: NotificationChannel.EMAIL,
          recipientAddress: guardian.email,
          recipientUserId: guardian.userId,
          templateId: template.id,
          templateCode: SYSTEM_TEMPLATE_CODES.RESULTS_PUBLISHED,
          ...renderTemplate(template, variables),
          priority: 5,
          metadata: {
            studentId,
            periodId: sampleResult.periodId,
            triggeredBy: actorUserId,
            campusIds: campusIdsOf(student),
          },
        },
        tx,
      );
      dispatched++;
    }
  }

  return { dispatched };
}

/**
 * Tells the primary guardians that an invoice is issued: its amount, term and due date, and that the school says how to pay it.
 */
export async function triggerInvoiceIssuedAlerts(tx: Tx, params: InvoiceIssuedTriggerParams): Promise<{ dispatched: number }> {
  const { tenantId, invoiceIds, actorUserId } = params;
  if (invoiceIds.length === 0) return { dispatched: 0 };

  const invoices = await tx.invoice.findMany({
    where: { tenantId, id: { in: invoiceIds } },
    include: {
      student: {
        include: {
          guardians: {
            where: { status: "APPROVED", isPrimary: true },
            include: { guardian: true },
          },
        },
      },
      period: true,
      tenant: true,
    },
  });

  const templateFor = await messageTemplates(tx, tenantId, SYSTEM_TEMPLATE_CODES.FEE_INVOICE_ISSUED);
  let dispatched = 0;

  for (const invoice of invoices) {
    const student = invoice.student;
    const guardian = student.guardians[0]?.guardian;
    if (!guardian) continue;

    const variables = {
      student_name: `${student.firstName} ${student.lastName}`,
      invoice_amount: `NGN ${Number(invoice.totalAmount).toLocaleString()}`,
      term_name: invoice.period.label,
      due_date: invoice.dueDate ? invoice.dueDate.toISOString().split("T")[0] : "End of Term",
      school_name: invoice.tenant.name,
    };

    if (guardian.phone) {
      const template = templateFor(NotificationChannel.SMS);
      await enqueueNotificationDispatch(
        {
          tenantId,
          channel: NotificationChannel.SMS,
          recipientAddress: guardian.phone,
          recipientUserId: guardian.userId,
          templateId: template.id,
          templateCode: SYSTEM_TEMPLATE_CODES.FEE_INVOICE_ISSUED,
          body: renderTemplate(template, variables).body,
          priority: 5,
          metadata: {
            studentId: student.id,
            invoiceId: invoice.id,
            triggeredBy: actorUserId,
            campusIds: campusIdsOf(student),
          },
        },
        tx,
      );
      dispatched++;
    }

    if (guardian.email) {
      const template = templateFor(NotificationChannel.EMAIL);
      await enqueueNotificationDispatch(
        {
          tenantId,
          channel: NotificationChannel.EMAIL,
          recipientAddress: guardian.email,
          recipientUserId: guardian.userId,
          templateId: template.id,
          templateCode: SYSTEM_TEMPLATE_CODES.FEE_INVOICE_ISSUED,
          ...renderTemplate(template, variables),
          priority: 5,
          metadata: {
            studentId: student.id,
            invoiceId: invoice.id,
            triggeredBy: actorUserId,
            campusIds: campusIdsOf(student),
          },
        },
        tx,
      );
      dispatched++;
    }
  }

  return { dispatched };
}
