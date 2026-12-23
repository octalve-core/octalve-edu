// --- Higher-Ed Service (Phase 5) ---
import { CourseRegStatus, Prisma } from "@prisma/client";
import { forTenant } from "@/lib/tenant/for-tenant";
import { trustedTenantId } from "@/lib/tenant/verified-tenant";
import { calculateGPA, scoreToGradePoint, validateSemesterCourseLoad, isValidHigherEdLevel, isValidSemester } from "./rules";
import type { HigherEdFailure, HigherEdResult } from "./http";

const refuse = (failure: HigherEdFailure) => ({ ok: false as const, failure });

/// The database's unique indexes are the last word on a repeat (two clients saving at once included): that one error is a refusal, any other is thrown on.
async function unlessRepeated<T>(failure: HigherEdFailure, run: () => Promise<HigherEdResult<T>>): Promise<HigherEdResult<T>> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return refuse(failure);
    throw error;
  }
}

export async function listDepartments(tenantId: string) {
  const tId = trustedTenantId(tenantId);
  return forTenant(tId).transaction(async (tx) => {
    return tx.department.findMany({
      where: { tenantId },
      orderBy: { name: "asc" },
      include: {
        _count: { select: { courses: true } },
      },
    });
  });
}

export async function createDepartment(tenantId: string, data: { name: string; code: string }) {
  const tId = trustedTenantId(tenantId);
  const code = data.code.trim().toUpperCase();
  const name = data.name.trim();

  return unlessRepeated("DEPARTMENT_CODE_TAKEN", () =>
    forTenant(tId).transaction(async (tx) => {
      const department = await tx.department.create({
        data: {
          tenantId,
          name,
          code,
        },
      });
      return { ok: true as const, data: department };
    }),
  );
}

export async function listCourses(
  tenantId: string,
  filters: {
    departmentId?: string;
    level?: number;
    semester?: number;
  } = {},
) {
  const tId = trustedTenantId(tenantId);
  return forTenant(tId).transaction(async (tx) => {
    const where: Prisma.CourseWhereInput = { tenantId };
    if (filters.departmentId) where.departmentId = filters.departmentId;
    if (filters.level) where.level = filters.level;
    if (filters.semester) where.semester = filters.semester;

    return tx.course.findMany({
      where,
      orderBy: [{ level: "asc" }, { code: "asc" }],
      include: {
        department: { select: { id: true, name: true, code: true } },
        _count: { select: { registrations: true } },
      },
    });
  });
}

export async function createCourse(
  tenantId: string,
  data: {
    departmentId: string;
    code: string;
    title: string;
    creditUnits: number;
    level: number;
    semester: number;
    description?: string;
  },
) {
  const tId = trustedTenantId(tenantId);
  if (!isValidHigherEdLevel(data.level)) {
    throw new Error(`Invalid academic level: ${data.level}. Must be 100, 200, 300, 400, or 500.`);
  }
  if (!isValidSemester(data.semester)) {
    throw new Error(`Invalid semester: ${data.semester}. Must be 1 or 2.`);
  }

  return unlessRepeated("COURSE_CODE_TAKEN", () =>
    forTenant(tId).transaction(async (tx) => {
      const department = await tx.department.findFirst({ where: { tenantId, id: data.departmentId }, select: { id: true } });
      if (!department) return refuse("NO_DEPARTMENT");

      const course = await tx.course.create({
        data: {
          tenantId,
          departmentId: data.departmentId,
          code: data.code.trim().toUpperCase(),
          title: data.title.trim(),
          creditUnits: data.creditUnits,
          level: data.level,
          semester: data.semester,
          description: data.description?.trim() || null,
        },
        include: {
          department: { select: { id: true, name: true, code: true } },
        },
      });
      return { ok: true as const, data: course };
    }),
  );
}

/// Registers a live pupil record for a course in a live period of that pupil's own calendar: their campus's or the whole school's (a pupil with no campus has the
/// school's only). WHO may register this pupil is the route's question, asked before this is called.
export async function registerStudentCourse(
  tenantId: string,
  data: {
    studentId: string;
    courseId: string;
    periodId: string;
  },
) {
  const tId = trustedTenantId(tenantId);
  return unlessRepeated("ALREADY_REGISTERED", () =>
    forTenant(tId).transaction(async (tx) => {
      // Every refusal is decided before the write.
      const student = await tx.studentRecord.findFirst({
        where: { tenantId, id: data.studentId, archivedAt: null },
        select: { campusId: true },
      });
      if (!student) return refuse("NO_STUDENT");
      const course = await tx.course.findFirst({ where: { tenantId, id: data.courseId }, select: { creditUnits: true } });
      if (!course) return refuse("NO_COURSE");
      const period = await tx.academicPeriod.findFirst({
        where: {
          tenantId,
          id: data.periodId,
          archivedAt: null,
          session: { archivedAt: null, OR: [{ campusId: null }, { campusId: student.campusId }] },
        },
        select: { id: true },
      });
      if (!period) return refuse("NO_PERIOD");

      const registration = await tx.courseRegistration.create({
        data: {
          tenantId,
          studentId: data.studentId,
          courseId: data.courseId,
          periodId: data.periodId,
          creditUnits: course.creditUnits,
          status: CourseRegStatus.REGISTERED,
        },
        include: {
          course: { select: { code: true, title: true, creditUnits: true } },
          student: { select: { id: true, firstName: true, lastName: true, admissionNo: true } },
        },
      });
      return { ok: true as const, data: registration };
    }),
  );
}

/// What the audit row keeps of a registration's mark, before and after.
const markOf = (row: {
  score: Prisma.Decimal | null;
  grade: string | null;
  gradePoint: Prisma.Decimal | null;
  status: CourseRegStatus;
}) => ({
  score: row.score === null ? null : Number(row.score),
  grade: row.grade,
  gradePoint: row.gradePoint === null ? null : Number(row.gradePoint),
  status: row.status,
});

/// Records a score on a registration; a COMPLETED one may be graded again (a correction). The audit row, written in the same transaction, carries the mark
/// that was replaced. WHO may grade this registration is the route's question, asked before this is called.
export async function gradeStudentCourse(
  tenantId: string,
  actorUserId: string,
  data: {
    registrationId: string;
    score: number;
  },
) {
  const tId = trustedTenantId(tenantId);
  const { grade, gradePoint } = scoreToGradePoint(data.score);

  return forTenant(tId).transaction(async (tx) => {
    // One grade at a time per registration, so the "before" of the audit row is the mark this write replaces.
    await tx.$queryRaw`SELECT "id" FROM "CourseRegistration" WHERE "tenantId" = ${tenantId} AND "id" = ${data.registrationId} FOR UPDATE`;
    const earlier = await tx.courseRegistration.findFirst({
      where: { tenantId, id: data.registrationId },
      select: { score: true, grade: true, gradePoint: true, status: true },
    });
    if (!earlier) return refuse("NO_REGISTRATION");

    const updated = await tx.courseRegistration.update({
      where: { id: data.registrationId },
      data: {
        score: new Prisma.Decimal(data.score),
        grade,
        gradePoint: new Prisma.Decimal(gradePoint),
        status: CourseRegStatus.COMPLETED,
      },
      include: {
        course: { select: { code: true, title: true, creditUnits: true } },
        student: { select: { id: true, firstName: true, lastName: true, admissionNo: true } },
      },
    });
    await tx.auditLog.create({
      data: {
        tenantId,
        actorUserId,
        action: "COURSE_GRADE_RECORDED",
        targetType: "CourseRegistration",
        targetId: updated.id,
        beforeValue: markOf(earlier),
        afterValue: markOf(updated),
      },
    });
    return { ok: true as const, data: updated };
  });
}

/// The pupil's registrations and CGPA, or null when this school has no such pupil record (an archived pupil's is still readable). WHO may read it is the
/// route's question, asked before this is called.
export async function getStudentTranscript(tenantId: string, studentId: string) {
  const tId = trustedTenantId(tenantId);
  return forTenant(tId).transaction(async (tx) => {
    const student = await tx.studentRecord.findFirst({ where: { tenantId, id: studentId }, select: { id: true } });
    if (!student) return null;

    const registrations = await tx.courseRegistration.findMany({
      where: { tenantId, studentId },
      orderBy: [{ period: { startDate: "asc" } }, { course: { code: "asc" } }],
      include: {
        course: { select: { code: true, title: true, creditUnits: true, level: true, semester: true } },
        period: { select: { id: true, label: true, startDate: true, endDate: true } },
      },
    });

    const gpaItems = registrations.map((r) => ({
      creditUnits: r.creditUnits,
      gradePoint: r.gradePoint ? Number(r.gradePoint) : null,
      status: r.status,
    }));

    const cgpa = calculateGPA(gpaItems);

    return {
      registrations,
      summary: cgpa,
    };
  });
}
