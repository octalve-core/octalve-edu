import { Prisma } from "@prisma/client";
import { classInSession, currentPlaces, openSessions } from "@/lib/academics/current-session";
import { currentSessionFor } from "@/lib/academics/rules";
import type { Tx } from "@/lib/tenant/for-tenant";
import { isFutureDate, canEditAttendance, calculateAttendanceSummary, AttendanceStatus, type AttendanceCountSummary } from "./rules";
import { rollPupilsOf } from "./access";
import type { BulkMarkAttendanceInput, AttendanceFailure } from "./http";
import { triggerAttendanceAbsenceAlerts } from "@/lib/communication/event-triggers";

export type ServiceResult<T> = { ok: true; data: T } | { ok: false; failure: AttendanceFailure; detail?: Record<string, unknown> };

export type StudentRollCallEntry = {
  studentId: string;
  admissionNo: string;
  firstName: string;
  middleName: string | null;
  lastName: string;
  status: AttendanceStatus | null;
  remarks: string | null;
  markedAt: Date | null;
  markedByUserId: string | null;
};

export type RollCallResult = {
  classArm: {
    id: string;
    name: string;
    classGroup: {
      id: string;
      name: string;
      campusId: string | null;
    };
  };
  /// The current session of the class's campus, or the school's for a class of the whole school: null when only campuses have one running (its pupils follow their campuses).
  sessionId: string | null;
  date: string;
  students: StudentRollCallEntry[];
  summary: AttendanceCountSummary;
  canEdit: boolean;
};

/**
 * Retrieves the roll call roster for a specific class arm and date. The pupils named (and counted) are those `rollPupilsOf` gives this reader.
 */
export async function getArmRollCall(
  tx: Tx,
  tenantId: string,
  classArmId: string,
  dateStr: string,
  actorRole: string,
  actorCampusId: string | null = null,
): Promise<ServiceResult<RollCallResult>> {
  // 1. Verify ClassArm exists in this tenant
  const classArm = await tx.classArm.findFirst({
    where: { tenantId, id: classArmId, archivedAt: null },
    include: {
      classGroup: {
        select: { id: true, name: true, campusId: true },
      },
    },
  });

  if (!classArm) {
    return { ok: false, failure: "NOT_FOUND" };
  }

  // 2. The sessions running now; a class none of them covers has no roll
  const open = await openSessions(tx, tenantId);
  const classCampusId = classArm.classGroup.campusId;

  if (!classInSession(classCampusId, open)) {
    return { ok: false, failure: "SESSION_NOT_ACTIVE" };
  }

  // 3. Fetch the pupils whose place now is in this arm
  const enrollments = await tx.studentEnrollment.findMany({
    where: {
      tenantId,
      classArmId,
      student: rollPupilsOf(actorRole, actorCampusId),
      ...currentPlaces(open),
    },
    include: {
      student: {
        select: {
          id: true,
          admissionNo: true,
          firstName: true,
          middleName: true,
          lastName: true,
          archivedAt: true,
        },
      },
    },
    orderBy: [{ student: { lastName: "asc" } }, { student: { firstName: "asc" } }],
  });

  // Filter out any archived students
  const activeStudents = enrollments.filter((e) => e.student.archivedAt === null).map((e) => e.student);

  // 4. Fetch existing attendance records for these students on the specified date
  const date = new Date(dateStr);
  const studentIds = activeStudents.map((s) => s.id);

  const existingRecords = await tx.attendanceRecord.findMany({
    where: {
      tenantId,
      classArmId,
      date,
      studentId: { in: studentIds },
    },
  });

  const recordMap = new Map(existingRecords.map((r) => [r.studentId, r]));

  // 5. Compose the student roll call entries
  const students: StudentRollCallEntry[] = activeStudents.map((s) => {
    const record = recordMap.get(s.id);
    return {
      studentId: s.id,
      admissionNo: s.admissionNo,
      firstName: s.firstName,
      middleName: s.middleName,
      lastName: s.lastName,
      status: record?.status ?? null,
      remarks: record?.remarks ?? null,
      markedAt: record?.markedAt ?? null,
      markedByUserId: record?.markedByUserId ?? null,
    };
  });

  // Calculate summary based only on marked records
  const markedRecords = existingRecords.map((r) => ({ status: r.status }));
  const summary = calculateAttendanceSummary(markedRecords, activeStudents.length);
  const canEdit = canEditAttendance(dateStr, actorRole);

  return {
    ok: true,
    data: {
      classArm: {
        id: classArm.id,
        name: classArm.name,
        classGroup: classArm.classGroup,
      },
      sessionId: currentSessionFor(classCampusId, open)?.id ?? null,
      date: dateStr,
      students,
      summary,
      canEdit,
    },
  };
}

/**
 * Idempotently records/upserts roll call attendance for students in an arm.
 */
export async function markArmAttendance(
  tx: Tx,
  tenantId: string,
  classArmId: string,
  actorUserId: string,
  actorRole: string,
  input: BulkMarkAttendanceInput,
  actorCampusId: string | null,
): Promise<ServiceResult<{ count: number; summary: AttendanceCountSummary }>> {
  // 1. Boundary and authorization checks
  if (isFutureDate(input.date)) {
    return { ok: false, failure: "FUTURE_DATE_NOT_ALLOWED" };
  }

  if (!canEditAttendance(input.date, actorRole)) {
    return { ok: false, failure: "EDIT_WINDOW_EXPIRED" };
  }

  // 2. Verify ClassArm exists
  const classArm = await tx.classArm.findFirst({
    where: { tenantId, id: classArmId, archivedAt: null },
    select: { classGroup: { select: { campusId: true } } },
  });

  if (!classArm) {
    return { ok: false, failure: "NOT_FOUND" };
  }

  // 3. Every student must be on THIS arm's roll as getArmRollCall shows it to this person: their place now is in this arm, not archived, one `rollPupilsOf` names
  // to them, each once. Decided before the first write, so a refused request changes nothing.
  const open = await openSessions(tx, tenantId);
  if (!classInSession(classArm.classGroup.campusId, open)) {
    return { ok: false, failure: "SESSION_NOT_ACTIVE" };
  }
  const ids = input.records.map((record) => record.studentId);
  const onRoll = await tx.studentEnrollment.findMany({
    where: {
      tenantId,
      classArmId,
      studentId: { in: ids },
      student: { archivedAt: null, ...rollPupilsOf(actorRole, actorCampusId) },
      ...currentPlaces(open),
    },
    select: { studentId: true },
  });
  if (new Set(ids).size !== ids.length || new Set(onRoll.map((row) => row.studentId)).size !== ids.length) {
    return { ok: false, failure: "INVALID_STUDENTS" };
  }

  const date = new Date(input.date);

  // 4. Who is marked absent now and was not before this save. Saves of the same roll take turns, so the second of two at once sees the marks of the first.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`attendance-roll:${tenantId}:${classArmId}:${input.date}`}::text))`;
  const absentIds = input.records.filter((record) => record.status === AttendanceStatus.ABSENT).map((record) => record.studentId);
  const absentBefore = await tx.attendanceRecord.findMany({
    where: { tenantId, date, status: AttendanceStatus.ABSENT, studentId: { in: absentIds } },
    select: { studentId: true },
  });
  const alreadyAbsent = new Set(absentBefore.map((row) => row.studentId));
  const newlyAbsentIds = absentIds.filter((id) => !alreadyAbsent.has(id));

  // 5. Upsert each attendance record
  for (const record of input.records) {
    await tx.attendanceRecord.upsert({
      where: {
        tenantId_studentId_date: {
          tenantId,
          studentId: record.studentId,
          date,
        },
      },
      create: {
        tenantId,
        studentId: record.studentId,
        classArmId,
        date,
        status: record.status,
        remarks: record.remarks ?? null,
        markedByUserId: actorUserId,
        source: input.source,
      },
      update: {
        classArmId,
        status: record.status,
        remarks: record.remarks ?? null,
        markedByUserId: actorUserId,
        source: input.source,
      },
    });
  }

  // 6. Audit Log
  await tx.auditLog.create({
    data: {
      tenantId,
      actorUserId,
      action: "ATTENDANCE_MARKED",
      targetType: "ClassArm",
      targetId: classArmId,
      afterValue: {
        date: input.date,
        recordsCount: input.records.length,
        source: input.source,
      } as Prisma.InputJsonValue,
    },
  });

  // 7. The guardians of the newly absent are told (the trigger leaves out who was suspended that day and who has been told about the day already)
  if (newlyAbsentIds.length > 0) {
    await triggerAttendanceAbsenceAlerts(tx, {
      tenantId,
      classArmId,
      dateStr: input.date,
      absentStudentIds: newlyAbsentIds,
      actorUserId,
    });
  }

  const summary = calculateAttendanceSummary(
    input.records.map((r) => ({ status: r.status })),
    input.records.length,
  );

  return {
    ok: true,
    data: {
      count: input.records.length,
      summary,
    },
  };
}

/**
 * Retrieves a single student's attendance history.
 */
export async function getStudentAttendanceHistory(
  tx: Tx,
  tenantId: string,
  studentId: string,
  limit = 60,
): Promise<
  ServiceResult<{
    student: { id: string; admissionNo: string; firstName: string; lastName: string };
    records: {
      id: string;
      date: string;
      status: AttendanceStatus;
      remarks: string | null;
      classArmName: string;
    }[];
    summary: AttendanceCountSummary;
  }>
> {
  const student = await tx.studentRecord.findFirst({
    where: { tenantId, id: studentId },
    select: { id: true, admissionNo: true, firstName: true, lastName: true },
  });

  if (!student) {
    return { ok: false, failure: "NOT_FOUND" };
  }

  const rows = await tx.attendanceRecord.findMany({
    where: { tenantId, studentId },
    orderBy: { date: "desc" },
    take: limit,
    include: {
      classArm: {
        select: { name: true },
      },
    },
  });

  const records = rows.map((r) => ({
    id: r.id,
    date: r.date.toISOString().split("T")[0],
    status: r.status,
    remarks: r.remarks,
    classArmName: r.classArm.name,
  }));

  const summary = calculateAttendanceSummary(records, records.length);

  return {
    ok: true,
    data: {
      student,
      records,
      summary,
    },
  };
}
