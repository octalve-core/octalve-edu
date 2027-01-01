import { Role, type Prisma } from "@prisma/client";
import { currentPlaces, openSessions } from "@/lib/academics/current-session";
import { PLACES, mayTeachAt } from "@/lib/members/places";
import { classesOfRole } from "@/lib/tenant/acting";
import { forTenant, type Tx } from "@/lib/tenant/for-tenant";
import { trustedTenantId } from "@/lib/tenant/verified-tenant";
import {
  findSlotClashes,
  findBatchClashes,
  groupSlotsByDay,
  isValidTimeRange,
  type TimetableSlotInput,
  type TimetableClash,
} from "./rules";
import type {
  CreateTimetableSlotInput,
  UpdateTimetableSlotInput,
  BatchSaveTimetableInput,
  QueryTimetableInput,
  TimetableFailure,
} from "./http";

export type TimetableServiceResult<T> =
  { ok: true; data: T } | { ok: false; failure: TimetableFailure; detail?: string; clashes?: TimetableClash[] };

export interface TimetableSlotDto {
  id: string;
  tenantId: string;
  classArmId: string;
  classArmName: string;
  classGroupName: string;
  subjectId: string;
  subjectName: string;
  subjectCode: string;
  staffRecordId: string;
  teacherName: string;
  dayOfWeek: number;
  periodNumber: number | null;
  startTime: string;
  endTime: string;
  room: string | null;
  createdAt: string;
  updatedAt: string;
}

const slotInclude = {
  classArm: {
    select: {
      id: true,
      name: true,
      classGroup: { select: { id: true, name: true } },
    },
  },
  subject: {
    select: { id: true, name: true, code: true },
  },
  staffRecord: {
    select: {
      id: true,
      firstName: true,
      lastName: true,
    },
  },
} as const;

type SlotWithIncludes = {
  id: string;
  tenantId: string;
  classArmId: string;
  subjectId: string;
  staffRecordId: string;
  dayOfWeek: number;
  periodNumber: number | null;
  startTime: string;
  endTime: string;
  room: string | null;
  createdAt: Date;
  updatedAt: Date;
  classArm: { id: string; name: string; classGroup: { id: string; name: string } };
  subject: { id: string; name: string; code: string };
  staffRecord: { id: string; firstName: string; lastName: string };
};

function formatSlotDto(slot: SlotWithIncludes): TimetableSlotDto {
  return {
    id: slot.id,
    tenantId: slot.tenantId,
    classArmId: slot.classArmId,
    classArmName: slot.classArm.name,
    classGroupName: slot.classArm.classGroup.name,
    subjectId: slot.subjectId,
    subjectName: slot.subject.name,
    subjectCode: slot.subject.code,
    staffRecordId: slot.staffRecordId,
    teacherName: `${slot.staffRecord.firstName} ${slot.staffRecord.lastName}`.trim(),
    dayOfWeek: slot.dayOfWeek,
    periodNumber: slot.periodNumber,
    startTime: slot.startTime,
    endTime: slot.endTime,
    room: slot.room,
    createdAt: slot.createdAt.toISOString(),
    updatedAt: slot.updatedAt.toISOString(),
  };
}

/// Who is reading a timetable.
export interface TimetableReader {
  userId: string;
  role: Role;
  campusId: string | null;
  /// The campus of the post the request acts at (lib/tenant/acting.ts), or null for the main role.
  postCampusId: string | null;
}

/**
 * The lessons a reader sees (task 0068's campus rule, applied to reading). A school administrator: all of them. Other staff: those of their own campus's class arms and of
 * the whole school's, and their own lessons in the classes that answer in the role they act in (ADR 0019: for somebody with no post, wherever they are); staff with no campus see every class, except a campus administrator, who then sees the whole school's only.
 * A pupil and a guardian: the lessons of the class arms they, or their children, are in now.
 */
async function timetableReach(tx: Tx, tenantId: string, reader: TimetableReader): Promise<Prisma.TimetableSlotWhereInput> {
  if (reader.role === Role.ADMIN) return {};
  if (reader.role === Role.STUDENT || reader.role === Role.PARENT) {
    const whose: Prisma.StudentRecordWhereInput =
      reader.role === Role.STUDENT
        ? { userId: reader.userId, archivedAt: null }
        : { archivedAt: null, guardians: { some: { status: "APPROVED", guardian: { userId: reader.userId, archivedAt: null } } } };
    const places = await tx.studentEnrollment.findMany({
      where: { tenantId, AND: [currentPlaces(await openSessions(tx, tenantId)), { student: whose }] },
      select: { classArmId: true },
    });
    return { classArmId: { in: places.map((place) => place.classArmId) } };
  }
  if (reader.campusId === null && reader.role !== Role.CAMPUS_ADMIN) return {};
  const ofCampus = reader.campusId === null ? [{ campusId: null }] : [{ campusId: null }, { campusId: reader.campusId }];
  const own = await classesOfRole(tx, { tenantId, userId: reader.userId, postCampusId: reader.postCampusId });
  return {
    OR: [{ classArm: { classGroup: { OR: ofCampus } } }, { staffRecord: { userId: reader.userId }, classArm: { classGroup: own } }],
  };
}

/**
 * Queries timetable slots filtered by class arm, teacher, day of week, or room.
 * With a `reader`, only the lessons that person sees; without one, the school's (the caller has its own reason to read them all).
 */
export async function queryTimetableSlots(
  tenantId: string,
  query: QueryTimetableInput,
  reader?: TimetableReader,
): Promise<{ slots: TimetableSlotDto[]; groupedByDay: Record<number, TimetableSlotDto[]> }> {
  const tId = trustedTenantId(tenantId);

  return forTenant(tId).transaction(async (tx) => {
    const where: {
      tenantId: string;
      classArmId?: string;
      staffRecordId?: string;
      dayOfWeek?: number;
      room?: string;
      AND?: Prisma.TimetableSlotWhereInput;
    } = { tenantId };
    if (reader) where.AND = await timetableReach(tx, tenantId, reader);

    if (query.classArmId) where.classArmId = query.classArmId;
    if (query.staffRecordId) where.staffRecordId = query.staffRecordId;
    if (query.dayOfWeek) where.dayOfWeek = query.dayOfWeek;
    if (query.room) where.room = query.room;

    const rows = (await tx.timetableSlot.findMany({
      where,
      include: slotInclude,
      orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
    })) as unknown as SlotWithIncludes[];

    const dtos = rows.map(formatSlotDto);
    const grouped = groupSlotsByDay(dtos);

    return {
      slots: dtos,
      groupedByDay: grouped,
    };
  });
}

/// The campus of the class, and where the teacher works: what `mayTeachAt` compares. A lesson goes to somebody who works at the campus of its class (ADR 0019), whoever writes the timetable.
const ARM_CAMPUS = { id: true, classGroup: { select: { campusId: true } } } as const;
const TEACHER = { id: true, campusId: true, membership: { select: PLACES } } as const;
const ELSEWHERE = "That teacher does not work at this class's campus. Choose somebody who does, or give them a role there first.";

/// One write of a school's timetable at a time: the clash check reads the lessons already there, so two saves must not both read before either has written.
const lockTimetable = (tx: Tx, tenantId: string) =>
  tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`timetable:${tenantId}`}::text))`;

/**
 * Creates a single timetable slot, ensuring zero teacher/class/room conflicts.
 *
 * The staff record named in a write is a live one, and one the writer reaches: `staffInReach` is the route's `staffVisibleTo` (a campus administrator: whoever works at their campus and
 * the whole school's). The person has to work at the campus of the class. Both hold for the change and the batch below too.
 */
export async function createTimetableSlot(
  tenantId: string,
  input: CreateTimetableSlotInput,
  staffInReach: Prisma.StaffRecordWhereInput = {},
): Promise<TimetableServiceResult<TimetableSlotDto>> {
  const tId = trustedTenantId(tenantId);

  return forTenant(tId).transaction(async (tx) => {
    await lockTimetable(tx, tenantId);
    // 1. Verify foreign keys in this tenant
    const [arm, subject, staff] = await Promise.all([
      tx.classArm.findFirst({ where: { id: input.classArmId, tenantId, archivedAt: null }, select: ARM_CAMPUS }),
      tx.subject.findFirst({ where: { id: input.subjectId, tenantId } }),
      tx.staffRecord.findFirst({ where: { id: input.staffRecordId, tenantId, archivedAt: null, ...staffInReach }, select: TEACHER }),
    ]);

    if (!arm || !subject || !staff) {
      return { ok: false, failure: "INVALID_FOREIGN_KEY", detail: "Class arm, subject, or staff record does not exist in this school." };
    }
    if (!mayTeachAt(staff, arm.classGroup.campusId)) return { ok: false, failure: "TEACHER_ELSEWHERE", detail: ELSEWHERE };

    // 2. Query all existing slots on this day to detect clashes
    const existingOnDay = await tx.timetableSlot.findMany({
      where: { tenantId, dayOfWeek: input.dayOfWeek },
      select: {
        id: true,
        classArmId: true,
        subjectId: true,
        staffRecordId: true,
        dayOfWeek: true,
        startTime: true,
        endTime: true,
        room: true,
      },
    });

    const clashes = findSlotClashes(input, existingOnDay);
    if (clashes.length > 0) {
      return {
        ok: false,
        failure: "CLASH",
        detail: clashes.map((c) => c.message).join(" "),
        clashes,
      };
    }

    // 3. Create the slot
    const created = (await tx.timetableSlot.create({
      data: {
        tenantId,
        classArmId: input.classArmId,
        subjectId: input.subjectId,
        staffRecordId: input.staffRecordId,
        dayOfWeek: input.dayOfWeek,
        periodNumber: input.periodNumber ?? null,
        startTime: input.startTime,
        endTime: input.endTime,
        room: input.room?.trim() ?? null,
      },
      include: slotInclude,
    })) as unknown as SlotWithIncludes;

    return { ok: true, data: formatSlotDto(created) };
  });
}

/**
 * Updates an existing timetable slot, ensuring the edit does not introduce clashes.
 */
export async function updateTimetableSlot(
  tenantId: string,
  id: string,
  input: UpdateTimetableSlotInput,
  staffInReach: Prisma.StaffRecordWhereInput = {},
): Promise<TimetableServiceResult<TimetableSlotDto>> {
  const tId = trustedTenantId(tenantId);

  return forTenant(tId).transaction(async (tx) => {
    await lockTimetable(tx, tenantId);
    const existing = await tx.timetableSlot.findFirst({
      where: { id, tenantId },
    });

    if (!existing) {
      return { ok: false, failure: "NOT_FOUND" };
    }

    // Check FKs if modified
    if (input.classArmId && input.classArmId !== existing.classArmId) {
      const arm = await tx.classArm.findFirst({ where: { id: input.classArmId, tenantId, archivedAt: null } });
      if (!arm) return { ok: false, failure: "INVALID_FOREIGN_KEY", detail: "Class arm not found." };
    }
    if (input.subjectId && input.subjectId !== existing.subjectId) {
      const subj = await tx.subject.findFirst({ where: { id: input.subjectId, tenantId } });
      if (!subj) return { ok: false, failure: "INVALID_FOREIGN_KEY", detail: "Subject not found." };
    }
    // Checked whenever the change puts a teacher somewhere new (another teacher, or another arm). A lesson's room or time can still be corrected under the teacher it already has.
    const staffId = input.staffRecordId ?? existing.staffRecordId;
    if (staffId !== existing.staffRecordId || (input.classArmId ?? existing.classArmId) !== existing.classArmId) {
      const staff = await tx.staffRecord.findFirst({
        where: { id: staffId, tenantId, archivedAt: null, ...staffInReach },
        select: TEACHER,
      });
      if (!staff) return { ok: false, failure: "INVALID_FOREIGN_KEY", detail: "Staff record not found." };
      const arm = await tx.classArm.findFirst({ where: { id: input.classArmId ?? existing.classArmId, tenantId }, select: ARM_CAMPUS });
      if (arm && !mayTeachAt(staff, arm.classGroup.campusId)) return { ok: false, failure: "TEACHER_ELSEWHERE", detail: ELSEWHERE };
    }

    const mergedDayOfWeek = input.dayOfWeek ?? existing.dayOfWeek;
    const mergedStartTime = input.startTime ?? existing.startTime;
    const mergedEndTime = input.endTime ?? existing.endTime;
    // The schema judges the order only when both times are sent; a request that sends one is judged against the other as stored (the database refuses a lesson that
    // ends before it starts, and that refusal was an unhandled error).
    if (!isValidTimeRange(mergedStartTime, mergedEndTime)) {
      return { ok: false, failure: "BAD_REQUEST", detail: "startTime must be strictly before endTime." };
    }

    const candidate: TimetableSlotInput = {
      id: existing.id,
      classArmId: input.classArmId ?? existing.classArmId,
      subjectId: input.subjectId ?? existing.subjectId,
      staffRecordId: input.staffRecordId ?? existing.staffRecordId,
      dayOfWeek: mergedDayOfWeek,
      periodNumber: input.periodNumber !== undefined ? input.periodNumber : existing.periodNumber,
      startTime: mergedStartTime,
      endTime: mergedEndTime,
      room: input.room !== undefined ? input.room : existing.room,
    };

    // Query existing slots for this day to test for clashes
    const existingOnDay = await tx.timetableSlot.findMany({
      where: { tenantId, dayOfWeek: mergedDayOfWeek },
      select: {
        id: true,
        classArmId: true,
        subjectId: true,
        staffRecordId: true,
        dayOfWeek: true,
        startTime: true,
        endTime: true,
        room: true,
      },
    });

    const clashes = findSlotClashes(candidate, existingOnDay);
    if (clashes.length > 0) {
      return {
        ok: false,
        failure: "CLASH",
        detail: clashes.map((c) => c.message).join(" "),
        clashes,
      };
    }

    const updated = (await tx.timetableSlot.update({
      where: { tenantId_id: { tenantId, id } },
      data: {
        classArmId: candidate.classArmId,
        subjectId: candidate.subjectId,
        staffRecordId: candidate.staffRecordId,
        dayOfWeek: candidate.dayOfWeek,
        periodNumber: candidate.periodNumber,
        startTime: candidate.startTime,
        endTime: candidate.endTime,
        room: candidate.room?.trim() ?? null,
      },
      include: slotInclude,
    })) as unknown as SlotWithIncludes;

    return { ok: true, data: formatSlotDto(updated) };
  });
}

/**
 * Deletes a timetable slot.
 */
export async function deleteTimetableSlot(tenantId: string, id: string): Promise<TimetableServiceResult<{ id: string; deleted: true }>> {
  const tId = trustedTenantId(tenantId);

  return forTenant(tId).transaction(async (tx) => {
    const existing = await tx.timetableSlot.findFirst({
      where: { id, tenantId },
    });

    if (!existing) {
      return { ok: false, failure: "NOT_FOUND" };
    }

    await tx.timetableSlot.delete({
      where: { tenantId_id: { tenantId, id } },
    });

    return { ok: true, data: { id, deleted: true } };
  });
}

/**
 * Batch saves timetable slots atomically, optionally replacing existing slots for a class arm.
 *
 * Every refusal comes BEFORE the first write (ADR 0002): a batch that is refused leaves the whole timetable exactly as it was. `forTenant().transaction` rolls back only
 * when the callback throws, and a refusal is a normal return, so a delete that had already run would have been committed with it.
 */
export async function batchSaveTimetable(
  tenantId: string,
  input: BatchSaveTimetableInput,
  staffInReach: Prisma.StaffRecordWhereInput = {},
): Promise<TimetableServiceResult<{ savedCount: number; slots: TimetableSlotDto[] }>> {
  const tId = trustedTenantId(tenantId);

  // 1. Check internal batch collisions
  const internalClashes = findBatchClashes(input.slots);
  if (internalClashes.length > 0) {
    return {
      ok: false,
      failure: "CLASH",
      detail: `Internal collisions in proposed batch: ${internalClashes.map((c) => c.message).join(" ")}`,
      clashes: internalClashes,
    };
  }

  return forTenant(tId).transaction(async (tx) => {
    await lockTimetable(tx, tenantId);
    // 2. Every class arm, subject and teacher the batch names must be in this school, and an archived class arm is not one: the same rule createTimetableSlot applies
    const armIds = [...new Set([...(input.classArmId ? [input.classArmId] : []), ...input.slots.map((s) => s.classArmId)])];
    const subjectIds = [...new Set(input.slots.map((s) => s.subjectId))];
    const staffIds = [...new Set(input.slots.map((s) => s.staffRecordId))];
    const [arms, subjects, staff] = await Promise.all([
      tx.classArm.findMany({ where: { tenantId, id: { in: armIds }, archivedAt: null }, select: ARM_CAMPUS }),
      tx.subject.count({ where: { tenantId, id: { in: subjectIds } } }),
      tx.staffRecord.findMany({ where: { tenantId, id: { in: staffIds }, archivedAt: null, ...staffInReach }, select: TEACHER }),
    ]);
    if (arms.length !== armIds.length || subjects !== subjectIds.length || staff.length !== staffIds.length) {
      return { ok: false, failure: "INVALID_FOREIGN_KEY", detail: "Class arm, subject, or staff record does not exist in this school." };
    }
    // A teacher who has a lesson with a class already keeps it when the class's timetable is saved again; the rule is for one who is new to the class.
    const campusOfArm = new Map(arms.map((arm) => [arm.id, arm.classGroup.campusId]));
    const teacherOf = new Map(staff.map((teacher) => [teacher.id, teacher]));
    const strangers = input.slots.filter(
      (slot) => !mayTeachAt(teacherOf.get(slot.staffRecordId)!, campusOfArm.get(slot.classArmId) ?? null),
    );
    if (strangers.length > 0) {
      const held = await tx.timetableSlot.findMany({
        where: { tenantId, OR: strangers.map(({ classArmId, staffRecordId }) => ({ classArmId, staffRecordId })) },
        select: { classArmId: true, staffRecordId: true },
        distinct: ["classArmId", "staffRecordId"],
      });
      const known = new Set(held.map((slot) => `${slot.classArmId} ${slot.staffRecordId}`));
      if (strangers.some((slot) => !known.has(`${slot.classArmId} ${slot.staffRecordId}`)))
        return { ok: false, failure: "TEACHER_ELSEWHERE", detail: ELSEWHERE };
    }

    // 3. The lessons the new ones must not collide with: every lesson in the school, except the arm's own when they are about to be replaced
    const replacing = input.replaceExisting && input.classArmId ? input.classArmId : null;
    const remainingSlots = await tx.timetableSlot.findMany({
      where: { tenantId, ...(replacing ? { classArmId: { not: replacing } } : {}) },
      select: {
        id: true,
        classArmId: true,
        subjectId: true,
        staffRecordId: true,
        dayOfWeek: true,
        startTime: true,
        endTime: true,
        room: true,
      },
    });

    // Check each proposed slot against existing database slots
    for (const slot of input.slots) {
      const clashes = findSlotClashes(slot, remainingSlots);
      if (clashes.length > 0) {
        return {
          ok: false,
          failure: "CLASH",
          detail: `Conflict with existing schedule: ${clashes.map((c) => c.message).join(" ")}`,
          clashes,
        };
      }
    }

    // 4. Only now write: delete the lessons being replaced, then create the new ones
    if (replacing) {
      await tx.timetableSlot.deleteMany({
        where: { tenantId, classArmId: replacing },
      });
    }
    await tx.timetableSlot.createMany({
      data: input.slots.map((s) => ({
        tenantId,
        classArmId: s.classArmId,
        subjectId: s.subjectId,
        staffRecordId: s.staffRecordId,
        dayOfWeek: s.dayOfWeek,
        periodNumber: s.periodNumber ?? null,
        startTime: s.startTime,
        endTime: s.endTime,
        room: s.room?.trim() ?? null,
      })),
    });

    // Fetch saved slots for return
    const saved = (await tx.timetableSlot.findMany({
      where: {
        tenantId,
        ...(input.classArmId ? { classArmId: input.classArmId } : {}),
      },
      include: slotInclude,
      orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
    })) as unknown as SlotWithIncludes[];

    return {
      ok: true,
      data: {
        savedCount: input.slots.length,
        slots: saved.map(formatSlotDto),
      },
    };
  });
}
