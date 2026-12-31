import { NotificationChannel, type GuardianRecord } from "@prisma/client";
import type { Tx } from "@/lib/tenant/for-tenant";
import { enqueueBulkNotificationDispatches, type EnqueueDispatchParams } from "@/lib/queue/dispatch-service";
import { asDate, studentsSuspendedOn } from "@/lib/standing/common";
import { SYSTEM_TEMPLATE_CODES, messageTemplates, renderTemplate, type SystemTemplateCode } from "./templates";

// The messages the app writes by itself. Each is written from the school's own template where the school has changed it, else from the built-in
// text (messageTemplates), and says only what is true today: families have no page for a report card or an invoice, so no message carries a
// web address and no guardian link is made for one.
//
// Results and invoices are about a whole class or school at once, so each function reads everybody it needs in one go and queues all its messages together (task 0106).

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

/// The guardian who is written to about a pupil: the primary one of an approved link.
const PRIMARY_GUARDIAN = { where: { status: "APPROVED", isPrimary: true }, include: { guardian: true } } as const;

/// The messages to one guardian about one thing: an SMS when they have a phone number, an email when they have an address, none when they have neither.
function messagesTo(
  guardian: GuardianRecord,
  about: {
    tenantId: string;
    code: SystemTemplateCode;
    templateFor: Awaited<ReturnType<typeof messageTemplates>>;
    variables: Record<string, string>;
    metadata: Record<string, unknown>;
    /// 1 = high, 5 = normal.
    priority: number;
  },
): EnqueueDispatchParams[] {
  const { tenantId, code, templateFor, variables, metadata, priority } = about;
  const common = { tenantId, recipientUserId: guardian.userId, templateCode: code, priority, metadata };
  const messages: EnqueueDispatchParams[] = [];
  if (guardian.phone) {
    const template = templateFor(NotificationChannel.SMS);
    messages.push({
      ...common,
      channel: NotificationChannel.SMS,
      recipientAddress: guardian.phone,
      templateId: template.id,
      body: renderTemplate(template, variables).body,
    });
  }
  if (guardian.email) {
    const template = templateFor(NotificationChannel.EMAIL);
    messages.push({
      ...common,
      channel: NotificationChannel.EMAIL,
      recipientAddress: guardian.email,
      templateId: template.id,
      ...renderTemplate(template, variables),
    });
  }
  return messages;
}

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

  const [tenant, classArm, told, suspended, templateFor, students] = await Promise.all([
    tx.tenant.findUnique({ where: { id: tenantId } }),
    tx.classArm.findUnique({ where: { id: classArmId } }),
    toldAboutAbsence(tx, tenantId, dateStr),
    studentsSuspendedOn(tx, tenantId, dateStr, absentStudentIds),
    messageTemplates(tx, tenantId, SYSTEM_TEMPLATE_CODES.ATTENDANCE_ABSENCE),
    tx.studentRecord.findMany({ where: { tenantId, id: { in: absentStudentIds } }, include: { guardians: PRIMARY_GUARDIAN } }),
  ]);

  const messages = students.flatMap((student) => {
    const guardian = student.guardians[0]?.guardian;
    if (!guardian || told.has(student.id) || suspended.has(student.id)) return [];
    return messagesTo(guardian, {
      tenantId,
      code: SYSTEM_TEMPLATE_CODES.ATTENDANCE_ABSENCE,
      templateFor,
      variables: {
        student_name: `${student.firstName} ${student.lastName}`,
        class_arm: classArm?.name || "Class",
        date: dateStr,
        school_name: tenant?.name || "School",
      },
      priority: 1,
      metadata: { studentId: student.id, classArmId, date: dateStr, triggeredBy: actorUserId, campusIds: campusIdsOf(student) },
    });
  });

  await enqueueBulkNotificationDispatches(messages, tx);
  return { dispatched: messages.length };
}

/**
 * Tells the primary guardians that results are published and that the school gives them the report card.
 */
export async function triggerResultsPublishedAlerts(tx: Tx, params: ResultsPublishedTriggerParams): Promise<{ dispatched: number }> {
  const { tenantId, resultIds, actorUserId } = params;
  if (resultIds.length === 0) return { dispatched: 0 };

  // One result of each pupil is enough to know whom to write to, and about which term.
  const results = await tx.result.findMany({
    where: { tenantId, id: { in: resultIds } },
    distinct: ["studentId"],
    include: { student: { include: { guardians: PRIMARY_GUARDIAN } }, period: true, tenant: true },
  });
  const templateFor = await messageTemplates(tx, tenantId, SYSTEM_TEMPLATE_CODES.RESULTS_PUBLISHED);

  const messages = results.flatMap(({ student, studentId, period, periodId, tenant }) => {
    const guardian = student.guardians[0]?.guardian;
    if (!guardian) return [];
    return messagesTo(guardian, {
      tenantId,
      code: SYSTEM_TEMPLATE_CODES.RESULTS_PUBLISHED,
      templateFor,
      variables: { student_name: `${student.firstName} ${student.lastName}`, term_name: period.label, school_name: tenant.name },
      priority: 5,
      metadata: { studentId, periodId, triggeredBy: actorUserId, campusIds: campusIdsOf(student) },
    });
  });

  await enqueueBulkNotificationDispatches(messages, tx);
  return { dispatched: messages.length };
}

/**
 * Tells the primary guardians that an invoice is issued: its amount, term and due date, and that the school says how to pay it.
 */
export async function triggerInvoiceIssuedAlerts(tx: Tx, params: InvoiceIssuedTriggerParams): Promise<{ dispatched: number }> {
  const { tenantId, invoiceIds, actorUserId } = params;
  if (invoiceIds.length === 0) return { dispatched: 0 };

  const invoices = await tx.invoice.findMany({
    where: { tenantId, id: { in: invoiceIds } },
    include: { student: { include: { guardians: PRIMARY_GUARDIAN } }, period: true, tenant: true },
  });
  const templateFor = await messageTemplates(tx, tenantId, SYSTEM_TEMPLATE_CODES.FEE_INVOICE_ISSUED);

  const messages = invoices.flatMap(({ id: invoiceId, student, period, tenant, totalAmount, dueDate }) => {
    const guardian = student.guardians[0]?.guardian;
    if (!guardian) return [];
    return messagesTo(guardian, {
      tenantId,
      code: SYSTEM_TEMPLATE_CODES.FEE_INVOICE_ISSUED,
      templateFor,
      variables: {
        student_name: `${student.firstName} ${student.lastName}`,
        invoice_amount: `NGN ${Number(totalAmount).toLocaleString()}`,
        term_name: period.label,
        due_date: dueDate ? dueDate.toISOString().split("T")[0] : "End of Term",
        school_name: tenant.name,
      },
      priority: 5,
      metadata: { studentId: student.id, invoiceId, triggeredBy: actorUserId, campusIds: campusIdsOf(student) },
    });
  });

  await enqueueBulkNotificationDispatches(messages, tx);
  return { dispatched: messages.length };
}
