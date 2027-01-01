import type { Gender, Prisma, Role, StaffCategory } from "@prisma/client";
import type { Tx } from "@/lib/tenant/for-tenant";
import type { TenantAuthContext } from "@/lib/auth/with-auth";
import { groupsVisibleTo } from "@/lib/academics/classes";
import { PLACES, holds, mayTeachAt, placesOf, staffRecordAt, worksAtAnother } from "@/lib/members/places";
import { dayOf, staffHold } from "@/lib/standing/rules";
import {
  checkBirthDate,
  checkEmploymentDate,
  cleanEmail,
  cleanOptional,
  cleanOptionalGender,
  cleanOptionalName,
  cleanOptionalText,
  cleanPersonName,
  cleanPhone,
  computeAge,
} from "@/lib/people/rules";
import { auditPeople, invalid, refuse, refuseAndRollBack, rollingBack, type PeopleResult } from "@/lib/people/results";

// Staff records and their teaching assignments (plan "Build design — Phase 1.2", reconciliation 2 and decision P5).
//
// A staff RECORD is how the school knows a person (a security guard has one and never an account). A sign-in ACCOUNT is the member of this school it may be
// linked to — once, by an administrator, and only to a member whose role fits the record's category. Same discipline as the other people services: one
// transaction through `tenant.run`, an audit row in it, nothing deleted (records are ARCHIVED; an assignment, which nothing references yet, is really removed).

type TenantCtx = TenantAuthContext["tenant"];

/// The role a record's category signs in as (the invitation role, and the role a linked member must hold).
export const roleForCategory = (category: StaffCategory): Role => (category === "TEACHING" ? "TEACHING_STAFF" : "NON_TEACHING_STAFF");
export const CATEGORIES: readonly StaffCategory[] = ["TEACHING", "NON_TEACHING"];
const isCategory = (value: unknown): value is StaffCategory =>
  typeof value === "string" && (CATEGORIES as readonly string[]).includes(value);

export type StaffAccount =
  | { state: "none" }
  | { state: "invited"; invitationId: string; expiresAt: string }
  | {
      state: "linked";
      userId: string;
      name: string | null;
      email: string | null;
      role: Role;
      /// Deactivated on the Users page: the link remains, the person cannot sign in.
      deactivated: boolean;
      /// The member's role no longer matches the record's category (the Users page changed it) — shown, not forbidden.
      roleDiffers: boolean;
    };

export type StaffView = {
  id: string;
  /// The campus that keeps the record; null for the whole school. To somebody who is not a school administrator, a record that ANOTHER campus keeps says null here too, and `elsewhere`.
  campusId: string | null;
  campusName: string | null;
  /// Where they work: the campus that keeps the record and those of their roles (ADR 0019), by name. Only a school administrator is told of a campus that is not their own.
  campuses: { id: string; name: string }[];
  /// Whether they work at another campus than that of the person asking (for a school administrator: at more than one).
  elsewhere: boolean;
  /// A record of the whole school: its person may be given the classes of any campus.
  anywhere: boolean;
  /// What the person asking may do with the record, from the same tests that refuse it.
  can: StaffRights;
  category: StaffCategory;
  firstName: string;
  middleName: string | null;
  lastName: string;
  gender: Gender | null;
  dateOfBirth: string | null;
  age: number | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  designation: string | null;
  qualification: string | null;
  employmentDate: string | null;
  nextOfKinName: string | null;
  nextOfKinRelationship: string | null;
  nextOfKinPhone: string | null;
  nextOfKinAddress: string | null;
  archived: boolean;
  account: StaffAccount;
  assignmentCount: number;
};

export type StaffRights = {
  /// Change what the record says.
  change: boolean;
  /// Archive, restore, invite, link and unlink: what reaches every campus the person works at.
  manage: boolean;
  /// Give and take classes.
  assign: boolean;
};

export type AssignmentView = {
  id: string;
  subjectId: string;
  subjectName: string;
  classArmId: string;
  armName: string;
  classGroupName: string;
  /// The campus of the class; null for a class of the whole school.
  campusName: string | null;
};

/// Whoever asks reads the classes of their own campus and of the whole school; a school administrator all of them.
const assignmentsVisibleTo = (tenant: TenantCtx): Prisma.StaffSubjectAssignmentWhereInput => ({
  classArm: { classGroup: groupsVisibleTo(tenant) },
});

const STAFF_INCLUDE = (now: Date, tenant: TenantCtx) =>
  ({
    campus: { select: { name: true } },
    membership: { select: { ...PLACES, user: { select: { name: true, email: true } } } },
    invitations: { where: { acceptedAt: null, revokedAt: null, expiresAt: { gt: now } }, select: { id: true, expiresAt: true }, take: 1 },
    _count: { select: { assignments: { where: assignmentsVisibleTo(tenant) } } },
  }) satisfies Prisma.StaffRecordInclude;
type StaffRow = Prisma.StaffRecordGetPayload<{ include: ReturnType<typeof STAFF_INCLUDE> }>;

/// The role shown is the one the person holds at the campus of whoever asks, and their main one to a school administrator. Any role that fits the record's kind is enough for no warning.
function toAccount(row: StaffRow, tenant: TenantCtx): StaffAccount {
  if (row.userId && row.membership) {
    const places = placesOf(row.membership);
    const fits = roleForCategory(row.category);
    const here = tenant.role === "ADMIN" ? undefined : places.find((place) => place.campusId === tenant.campusId);
    return {
      state: "linked",
      userId: row.userId,
      name: row.membership.user.name,
      email: row.membership.user.email,
      role: (here ?? places[0]).role,
      deactivated: row.membership.deactivatedAt !== null,
      roleDiffers: !places.some((place) => place.role === fits),
    };
  }
  const open = row.invitations[0];
  return open ? { state: "invited", invitationId: open.id, expiresAt: open.expiresAt.toISOString() } : { state: "none" };
}

/// Whether another campus keeps the record: whoever asks sees it because its person works at their campus too, and changes nothing in it (ADR 0019).
const keptElsewhere = (tenant: TenantCtx, record: { campusId: string | null }) =>
  tenant.role !== "ADMIN" && record.campusId !== null && record.campusId !== tenant.campusId;

/// A person has ONE staff record in a school, whichever campuses they work at: what reaches all of them (ending the record, or whose account it is) is the school administrator's when the person
/// works at another campus too.
const isAnothersToo = (tenant: TenantCtx, row: StaffRow) =>
  tenant.role !== "ADMIN" && (keptElsewhere(tenant, row) || worksAtAnother(row.membership, tenant.campusId));

function rightsOver(tenant: TenantCtx, row: StaffRow): StaffRights {
  if (tenant.role === "ADMIN") return { change: true, manage: true, assign: true };
  // a record of the whole school is the school administrator's, as every other row of the whole school (lib/auth/campus-scope.ts)
  if (tenant.role !== "CAMPUS_ADMIN" || tenant.campusId === null || row.campusId === null)
    return { change: false, manage: false, assign: false };
  return { change: !keptElsewhere(tenant, row), manage: !isAnothersToo(tenant, row), assign: true };
}

function campusesOf(row: StaffRow, tenant: TenantCtx): Pick<StaffView, "campusId" | "campusName" | "campuses" | "elsewhere"> {
  const all = new Map<string, string>();
  if (row.campusId !== null) all.set(row.campusId, row.campus?.name ?? "");
  if (row.membership && row.membership.deactivatedAt === null)
    for (const place of placesOf(row.membership)) if (place.campusId !== null) all.set(place.campusId, place.campusName ?? "");
  const campuses = [...all].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  if (tenant.role === "ADMIN")
    return { campusId: row.campusId, campusName: row.campus?.name ?? null, campuses, elsewhere: campuses.length > 1 };
  const own = campuses.filter((campus) => campus.id === tenant.campusId);
  const kept = !keptElsewhere(tenant, row);
  return {
    campusId: kept ? row.campusId : null,
    campusName: kept ? (row.campus?.name ?? null) : null,
    campuses: own,
    elsewhere: campuses.length > own.length,
  };
}

/// What the record says of somebody's private life goes to who may change it, and to nobody else: colleagues find them by name, kind, telephone and e-mail.
const PRIVATE = {
  dateOfBirth: null,
  age: null,
  address: null,
  qualification: null,
  employmentDate: null,
  nextOfKinName: null,
  nextOfKinRelationship: null,
  nextOfKinPhone: null,
  nextOfKinAddress: null,
} satisfies Partial<StaffView>;

export function toStaff(row: StaffRow, tenant: TenantCtx): StaffView {
  const can = rightsOver(tenant, row);
  return { ...everythingOf(row, tenant), can, ...(can.change ? {} : PRIVATE) };
}

const everythingOf = (row: StaffRow, tenant: TenantCtx): Omit<StaffView, "can"> => ({
  id: row.id,
  ...campusesOf(row, tenant),
  anywhere: row.campusId === null,
  category: row.category,
  firstName: row.firstName,
  middleName: row.middleName ?? null,
  lastName: row.lastName,
  gender: row.gender ?? null,
  dateOfBirth: row.dateOfBirth ? row.dateOfBirth.toISOString().slice(0, 10) : null,
  age: row.dateOfBirth ? computeAge(row.dateOfBirth) : null,
  phone: row.phone,
  email: row.email,
  address: row.address ?? null,
  designation: row.designation ?? null,
  qualification: row.qualification ?? null,
  employmentDate: row.employmentDate ? row.employmentDate.toISOString().slice(0, 10) : null,
  nextOfKinName: row.nextOfKinName ?? null,
  nextOfKinRelationship: row.nextOfKinRelationship ?? null,
  nextOfKinPhone: row.nextOfKinPhone ?? null,
  nextOfKinAddress: row.nextOfKinAddress ?? null,
  archived: row.archivedAt !== null,
  account: toAccount(row, tenant),
  assignmentCount: row._count.assignments,
});

/// Which staff records this member may see: an ADMIN every campus's; anyone else the school-wide ones and those of the people who work at their own campus.
export function staffVisibleTo(tenant: TenantCtx): Prisma.StaffRecordWhereInput {
  if (tenant.role === "ADMIN") return {};
  return { OR: [{ campusId: null }, ...(tenant.campusId ? staffRecordAt(tenant.campusId).OR : [])] };
}

const findStaff = (tx: Tx, tenant: TenantCtx, id: string, now: Date) =>
  tx.staffRecord.findFirst({ where: { id, tenantId: tenant.tenantId, ...staffVisibleTo(tenant) }, include: STAFF_INCLUDE(now, tenant) });

/// Serialises a school's staff list changes (the email rule) and each record's account link.
async function lockStaff(tx: Tx, tenantId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`staff:${tenantId}`}::text))`;
}

// --- reading ------------------------------------------------------------------------------------------------------------------

/// `teachers`: whoever may be given classes as a teacher, by the kind of their record or by a teacher's role they hold (for a campus's staff: at that campus).
export type StaffFilters = {
  status: "live" | "archived" | "all";
  q?: string;
  campusId?: string;
  category?: StaffCategory;
  teachers?: boolean;
};

export async function listStaff(
  tenant: TenantCtx,
  filters: StaffFilters,
  page: { skip: number; take: number },
  now: Date = new Date(),
): Promise<{ staff: StaffView[]; total: number }> {
  const and: Prisma.StaffRecordWhereInput[] = [staffVisibleTo(tenant)];
  for (const token of (filters.q ?? "").trim().split(/\s+/).filter(Boolean).slice(0, 5)) {
    and.push({
      OR: [
        { firstName: { contains: token, mode: "insensitive" } },
        { lastName: { contains: token, mode: "insensitive" } },
        { email: { contains: token, mode: "insensitive" } },
        { phone: { contains: token } },
      ],
    });
  }
  if (filters.campusId) {
    // Another campus than their own is nobody's to a campus's staff: the answer must not say which of their colleagues work there too.
    const foreign = tenant.role !== "ADMIN" && filters.campusId !== tenant.campusId;
    and.push(foreign ? { id: { in: [] } } : staffRecordAt(filters.campusId));
  }
  if (filters.teachers) {
    const teaches = holds({ role: "TEACHING_STAFF", ...(tenant.role === "ADMIN" ? {} : { campusId: tenant.campusId ?? "none" }) });
    and.push({ OR: [{ category: "TEACHING" }, { membership: { is: { deactivatedAt: null, ...teaches } } }] });
  }
  const where: Prisma.StaffRecordWhereInput = {
    tenantId: tenant.tenantId,
    AND: and,
    ...(filters.category ? { category: filters.category } : {}),
    ...(filters.status === "live" ? { archivedAt: null } : {}),
    ...(filters.status === "archived" ? { archivedAt: { not: null } } : {}),
  };
  return tenant.run(async (tx) => {
    const [total, rows] = await Promise.all([
      tx.staffRecord.count({ where }),
      tx.staffRecord.findMany({
        where,
        include: STAFF_INCLUDE(now, tenant),
        orderBy: [{ lastName: "asc" }, { firstName: "asc" }, { id: "asc" }],
        skip: page.skip,
        take: page.take,
      }),
    ]);
    return { staff: rows.map((row) => toStaff(row, tenant)), total };
  });
}

const ASSIGNMENT_INCLUDE = {
  subject: { select: { name: true } },
  classArm: { select: { name: true, classGroup: { select: { name: true, campus: { select: { name: true } } } } } },
} satisfies Prisma.StaffSubjectAssignmentInclude;
type AssignmentRow = Prisma.StaffSubjectAssignmentGetPayload<{ include: typeof ASSIGNMENT_INCLUDE }>;
const toAssignment = (row: AssignmentRow): AssignmentView => ({
  id: row.id,
  subjectId: row.subjectId,
  subjectName: row.subject.name,
  classArmId: row.classArmId,
  armName: row.classArm.name,
  classGroupName: row.classArm.classGroup.name,
  campusName: row.classArm.classGroup.campus?.name ?? null,
});

export async function getStaff(
  tenant: TenantCtx,
  id: string,
  now: Date = new Date(),
): Promise<PeopleResult<{ staff: StaffView; assignments: AssignmentView[] }>> {
  return tenant.run(async (tx) => {
    const row = await findStaff(tx, tenant, id, now);
    if (!row) return refuse("NOT_FOUND");
    const assignments = await tx.staffSubjectAssignment.findMany({
      where: { tenantId: tenant.tenantId, staffRecordId: id, ...assignmentsVisibleTo(tenant) },
      include: ASSIGNMENT_INCLUDE,
      orderBy: [
        { classArm: { classGroup: { sortOrder: "asc" } } },
        { classArm: { classGroup: { name: "asc" } } },
        { classArm: { name: "asc" } },
        { subject: { name: "asc" } },
        { id: "asc" },
      ],
    });
    return { ok: true, staff: toStaff(row, tenant), assignments: assignments.map(toAssignment) };
  });
}

// --- writing: the record ------------------------------------------------------------------------------------------------------

export type StaffInput = {
  campusId?: string | null;
  category: unknown;
  firstName: unknown;
  middleName?: unknown;
  lastName: unknown;
  gender?: unknown;
  dateOfBirth?: unknown;
  phone?: unknown;
  email?: unknown;
  address?: unknown;
  designation?: unknown;
  qualification?: unknown;
  employmentDate?: unknown;
  nextOfKinName?: unknown;
  nextOfKinRelationship?: unknown;
  nextOfKinPhone?: unknown;
  nextOfKinAddress?: unknown;
};
type CleanStaff = {
  category: StaffCategory;
  firstName: string;
  middleName: string | null;
  lastName: string;
  gender: Gender | null;
  dateOfBirth: Date | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  designation: string | null;
  qualification: string | null;
  employmentDate: Date | null;
  nextOfKinName: string | null;
  nextOfKinRelationship: string | null;
  nextOfKinPhone: string | null;
  nextOfKinAddress: string | null;
};

function cleanStaffFields(
  input: Omit<StaffInput, "campusId">,
  now = new Date(),
): { ok: true; value: CleanStaff } | ReturnType<typeof invalid> {
  if (!isCategory(input.category)) return invalid("category");
  const firstName = cleanPersonName(input.firstName);
  if (!firstName) return invalid("firstName");
  const middleName = cleanOptionalName(input.middleName);
  if (middleName === undefined) return invalid("middleName");
  const lastName = cleanPersonName(input.lastName);
  if (!lastName) return invalid("lastName");

  const gender = cleanOptionalGender(input.gender);
  if (gender === undefined) return invalid("gender");

  let dateOfBirth: Date | null = null;
  if (input.dateOfBirth !== undefined && input.dateOfBirth !== null && input.dateOfBirth !== "") {
    const dobProblem = checkBirthDate(input.dateOfBirth, now);
    if (dobProblem) return invalid("dateOfBirth");
    dateOfBirth = new Date(`${input.dateOfBirth}T00:00:00.000Z`);
  }

  const phone = cleanOptional(input.phone, cleanPhone);
  if (phone === undefined) return invalid("phone");
  const email = cleanOptional(input.email, cleanEmail);
  if (email === undefined) return invalid("email");

  const address = cleanOptionalText(input.address, 200);
  if (address === undefined) return invalid("address");
  const designation = cleanOptionalText(input.designation, 200);
  if (designation === undefined) return invalid("designation");
  const qualification = cleanOptionalText(input.qualification, 200);
  if (qualification === undefined) return invalid("qualification");

  let employmentDate: Date | null = null;
  if (input.employmentDate !== undefined && input.employmentDate !== null && input.employmentDate !== "") {
    const empProblem = checkEmploymentDate(input.employmentDate, now);
    if (empProblem) return invalid("employmentDate");
    employmentDate = new Date(`${input.employmentDate}T00:00:00.000Z`);
  }

  const nextOfKinName = cleanOptionalText(input.nextOfKinName, 80);
  if (nextOfKinName === undefined) return invalid("nextOfKinName");
  const nextOfKinRelationship = cleanOptionalText(input.nextOfKinRelationship, 80);
  if (nextOfKinRelationship === undefined) return invalid("nextOfKinRelationship");
  const nextOfKinPhone = cleanOptional(input.nextOfKinPhone, cleanPhone);
  if (nextOfKinPhone === undefined) return invalid("nextOfKinPhone");
  const nextOfKinAddress = cleanOptionalText(input.nextOfKinAddress, 200);
  if (nextOfKinAddress === undefined) return invalid("nextOfKinAddress");

  return {
    ok: true,
    value: {
      category: input.category,
      firstName,
      middleName,
      lastName,
      gender,
      dateOfBirth,
      phone,
      email,
      address,
      designation,
      qualification,
      employmentDate,
      nextOfKinName,
      nextOfKinRelationship,
      nextOfKinPhone,
      nextOfKinAddress,
    },
  };
}

const emailTaken = async (tx: Tx, tenantId: string, email: string, exceptId?: string) =>
  Boolean(
    await tx.staffRecord.findFirst({
      where: { tenantId, email, archivedAt: null, ...(exceptId ? { id: { not: exceptId } } : {}) },
      select: { id: true },
    }),
  );

export async function createStaff(
  tenant: TenantCtx,
  actorUserId: string,
  input: StaffInput,
  now: Date = new Date(),
): Promise<PeopleResult<{ staff: StaffView }>> {
  const fields = cleanStaffFields(input, now);
  if (!fields.ok) return fields;
  const campusId = input.campusId ?? null;
  const { tenantId } = tenant;
  return rollingBack(() =>
    tenant.run(async (tx) => {
      if (campusId) {
        const campus = await tx.campus.findFirst({ where: { id: campusId, tenantId }, select: { id: true } });
        if (!campus) return refuse("INVALID_CAMPUS");
      }
      await lockStaff(tx, tenantId);
      if (fields.value.email && (await emailTaken(tx, tenantId, fields.value.email))) return refuse("EMAIL_TAKEN");
      const row = await tx.staffRecord.create({ data: { tenantId, campusId, ...fields.value }, include: STAFF_INCLUDE(now, tenant) });
      await auditPeople(tx, tenantId, actorUserId, "StaffRecord", "STAFF_CREATED", row.id, undefined, { category: row.category, campusId });
      return { ok: true as const, staff: toStaff(row, tenant) };
    }),
  );
}

export async function updateStaff(
  tenant: TenantCtx,
  actorUserId: string,
  id: string,
  input: Partial<Omit<StaffInput, "campusId">>,
  now: Date = new Date(),
): Promise<PeopleResult<{ staff: StaffView; changed: boolean }>> {
  const { tenantId } = tenant;
  return rollingBack(() =>
    tenant.run(async (tx) => {
      const current = await findStaff(tx, tenant, id, now);
      if (!current) return refuse("NOT_FOUND");
      if (keptElsewhere(tenant, current)) return refuse("WORKS_ELSEWHERE");
      if (current.archivedAt) return refuse("ARCHIVED");
      const merged = cleanStaffFields(
        {
          category: input.category ?? current.category,
          firstName: input.firstName ?? current.firstName,
          middleName: input.middleName === undefined ? current.middleName : input.middleName,
          lastName: input.lastName ?? current.lastName,
          gender: input.gender === undefined ? current.gender : input.gender,
          dateOfBirth:
            input.dateOfBirth === undefined
              ? current.dateOfBirth
                ? current.dateOfBirth.toISOString().slice(0, 10)
                : null
              : input.dateOfBirth,
          phone: input.phone === undefined ? current.phone : input.phone,
          email: input.email === undefined ? current.email : input.email,
          address: input.address === undefined ? current.address : input.address,
          designation: input.designation === undefined ? current.designation : input.designation,
          qualification: input.qualification === undefined ? current.qualification : input.qualification,
          employmentDate:
            input.employmentDate === undefined
              ? current.employmentDate
                ? current.employmentDate.toISOString().slice(0, 10)
                : null
              : input.employmentDate,
          nextOfKinName: input.nextOfKinName === undefined ? current.nextOfKinName : input.nextOfKinName,
          nextOfKinRelationship: input.nextOfKinRelationship === undefined ? current.nextOfKinRelationship : input.nextOfKinRelationship,
          nextOfKinPhone: input.nextOfKinPhone === undefined ? current.nextOfKinPhone : input.nextOfKinPhone,
          nextOfKinAddress: input.nextOfKinAddress === undefined ? current.nextOfKinAddress : input.nextOfKinAddress,
        },
        now,
      );
      if (!merged.ok) return merged;
      const next = merged.value;
      const changedFields = (
        [
          "category",
          "firstName",
          "middleName",
          "lastName",
          "gender",
          "dateOfBirth",
          "phone",
          "email",
          "address",
          "designation",
          "qualification",
          "employmentDate",
          "nextOfKinName",
          "nextOfKinRelationship",
          "nextOfKinPhone",
          "nextOfKinAddress",
        ] as const
      ).filter((field) => {
        const n = next[field];
        const c = current[field];
        if (n instanceof Date && c instanceof Date) {
          return n.getTime() !== c.getTime();
        }
        return n !== c;
      });
      if (changedFields.length === 0) return { ok: true as const, staff: toStaff(current, tenant), changed: false };
      // A record with a sign-in account keeps its category: the account's role was matched to it, and the Users page is where roles change.
      if (changedFields.includes("category") && current.userId) return refuse("ACCOUNT_MISMATCH", { field: "category" });
      await lockStaff(tx, tenantId);
      if (next.email && next.email !== current.email && (await emailTaken(tx, tenantId, next.email, id))) return refuse("EMAIL_TAKEN");
      const row = await tx.staffRecord.update({ where: { id }, data: next, include: STAFF_INCLUDE(now, tenant) });
      await auditPeople(tx, tenantId, actorUserId, "StaffRecord", "STAFF_UPDATED", id, undefined, { changed: changedFields });
      return { ok: true as const, staff: toStaff(row, tenant), changed: true };
    }),
  );
}

/// Archives a staff record — refused while subjects are still assigned to them (remove the assignments first). Their account, if any, is untouched:
/// signing in is the Users page's business.
export async function archiveStaff(
  tenant: TenantCtx,
  actorUserId: string,
  id: string,
  now: Date = new Date(),
): Promise<PeopleResult<{ staff: StaffView; changed: boolean }>> {
  const { tenantId } = tenant;
  return rollingBack(() =>
    tenant.run(async (tx) => {
      const current = await findStaff(tx, tenant, id, now);
      if (!current) return refuse("NOT_FOUND");
      if (current.archivedAt) return { ok: true as const, staff: toStaff(current, tenant), changed: false };
      if (isAnothersToo(tenant, current)) return refuse("WORKS_ELSEWHERE");
      await lockStaff(tx, tenantId);
      if (await tx.staffSubjectAssignment.findFirst({ where: { tenantId, staffRecordId: id }, select: { id: true } }))
        return refuse("HAS_ASSIGNMENTS");
      const done = await tx.staffRecord.updateMany({ where: { id, tenantId, archivedAt: null }, data: { archivedAt: now } });
      if (done.count !== 1) return refuseAndRollBack("WRONG_STATE");
      await auditPeople(tx, tenantId, actorUserId, "StaffRecord", "STAFF_ARCHIVED", id);
      return {
        ok: true as const,
        staff: toStaff(await tx.staffRecord.findUniqueOrThrow({ where: { id }, include: STAFF_INCLUDE(now, tenant) }), tenant),
        changed: true,
      };
    }),
  );
}

/// Restores an archived record. Refused while the person is suspended or terminated (task 0028): a termination archives the record and Reinstate is what brings it back, and a
/// suspension is lifted first.
export async function restoreStaff(
  tenant: TenantCtx,
  actorUserId: string,
  id: string,
  now: Date = new Date(),
): Promise<PeopleResult<{ staff: StaffView; changed: boolean }>> {
  const { tenantId } = tenant;
  return rollingBack(() =>
    tenant.run(async (tx) => {
      const current = await findStaff(tx, tenant, id, now);
      if (!current) return refuse("NOT_FOUND");
      if (!current.archivedAt) return { ok: true as const, staff: toStaff(current, tenant), changed: false };
      if (isAnothersToo(tenant, current)) return refuse("WORKS_ELSEWHERE");
      await lockStaff(tx, tenantId);
      // The lock a standing change takes (the membership's row, or the record's for staff with no sign-in), then the standing as stored now.
      if (current.userId)
        await tx.$queryRaw`SELECT "id" FROM "TenantMembership" WHERE "tenantId" = ${tenantId} AND "userId" = ${current.userId} FOR UPDATE`;
      else await tx.$queryRaw`SELECT "id" FROM "StaffRecord" WHERE "tenantId" = ${tenantId} AND "id" = ${id} FOR UPDATE`;
      const stored = await tx.staffRecord.findUniqueOrThrow({
        where: { id },
        select: { standing: true, standingUntil: true, membership: { select: { standing: true, standingUntil: true } } },
      });
      const hold = staffHold(dayOf(now), stored.membership, stored);
      if (hold) return refuse(hold);
      if (current.email && (await emailTaken(tx, tenantId, current.email, id))) return refuse("EMAIL_TAKEN");
      const done = await tx.staffRecord.updateMany({ where: { id, tenantId, archivedAt: { not: null } }, data: { archivedAt: null } });
      if (done.count !== 1) return refuseAndRollBack("WRONG_STATE");
      await auditPeople(tx, tenantId, actorUserId, "StaffRecord", "STAFF_RESTORED", id);
      return {
        ok: true as const,
        staff: toStaff(await tx.staffRecord.findUniqueOrThrow({ where: { id }, include: STAFF_INCLUDE(now, tenant) }), tenant),
        changed: true,
      };
    }),
  );
}

// --- writing: the sign-in account (decision P5) -------------------------------------------------------------------------------

export type LinkableAccount = { userId: string; name: string | null; email: string | null };

/// Whose account may be linked to a record of this kind: an active member with a role that fits it, the main one or one at a further campus. A campus administrator chooses among those who work at
/// their campus alone: the link gives the one record its person, at every campus they work at.
const linkable = (tenant: TenantCtx, category: StaffCategory): Prisma.TenantMembershipWhereInput => ({
  tenantId: tenant.tenantId,
  deactivatedAt: null,
  ...(tenant.role === "CAMPUS_ADMIN"
    ? { campusId: tenant.campusId, role: roleForCategory(category), posts: { none: {} } }
    : holds({ role: roleForCategory(category) })),
});

/// Members of this school an administrator may link to a record: ACTIVE, holding the role that fits the category, and not linked to another staff record.
export async function linkableAccounts(
  tenant: TenantCtx,
  staffId: string,
  now: Date = new Date(),
): Promise<PeopleResult<{ accounts: LinkableAccount[] }>> {
  return tenant.run(async (tx) => {
    const record = await findStaff(tx, tenant, staffId, now);
    if (!record) return refuse("NOT_FOUND");
    const members = await tx.tenantMembership.findMany({
      where: { ...linkable(tenant, record.category), staffRecords: { none: {} } },
      select: { userId: true, user: { select: { name: true, email: true } } },
      orderBy: [{ user: { name: "asc" } }, { userId: "asc" }],
      take: 200,
    });
    return { ok: true, accounts: members.map((m) => ({ userId: m.userId, name: m.user.name, email: m.user.email })) };
  });
}

/// Links a record to an existing member of this school. Conditional (`userId IS NULL`), so two administrators linking at once make one link.
export async function linkAccount(
  tenant: TenantCtx,
  actorUserId: string,
  staffId: string,
  input: { userId: string },
  now: Date = new Date(),
): Promise<PeopleResult<{ staff: StaffView }>> {
  const { tenantId } = tenant;
  return rollingBack(() =>
    tenant.run(async (tx) => {
      const record = await findStaff(tx, tenant, staffId, now);
      if (!record) return refuse("NOT_FOUND");
      if (keptElsewhere(tenant, record)) return refuse("WORKS_ELSEWHERE");
      if (record.archivedAt) return refuse("ARCHIVED");
      if (record.userId) return refuse("ALREADY_LINKED_ACCOUNT");
      await lockStaff(tx, tenantId);
      // A suspended or terminated person is given no way in. The lock is the one a standing change takes for a record with no sign-in.
      await tx.$queryRaw`SELECT "id" FROM "StaffRecord" WHERE "tenantId" = ${tenantId} AND "id" = ${staffId} FOR UPDATE`;
      const stored = await tx.staffRecord.findUniqueOrThrow({ where: { id: staffId }, select: { standing: true, standingUntil: true } });
      const hold = staffHold(dayOf(now), null, stored);
      if (hold) return refuse(hold);
      const member = await tx.tenantMembership.findFirst({
        where: { ...linkable(tenant, record.category), userId: input.userId },
        select: { id: true },
      });
      if (!member) return refuse("ACCOUNT_MISMATCH");
      if (await tx.staffRecord.findFirst({ where: { tenantId, userId: input.userId }, select: { id: true } }))
        return refuse("ACCOUNT_TAKEN");
      const done = await tx.staffRecord.updateMany({
        where: { id: staffId, tenantId, userId: null, archivedAt: null },
        data: { userId: input.userId },
      });
      if (done.count !== 1) return refuseAndRollBack("ALREADY_LINKED_ACCOUNT");
      await auditPeople(tx, tenantId, actorUserId, "StaffRecord", "STAFF_ACCOUNT_LINKED", staffId, undefined, { userId: input.userId });
      return {
        ok: true as const,
        staff: toStaff(await tx.staffRecord.findUniqueOrThrow({ where: { id: staffId }, include: STAFF_INCLUDE(now, tenant) }), tenant),
      };
    }),
  );
}

/// Clears the link (the account and its membership are untouched). Idempotent in effect: a record with no account answers NOT_LINKED.
export async function unlinkAccount(
  tenant: TenantCtx,
  actorUserId: string,
  staffId: string,
  now: Date = new Date(),
): Promise<PeopleResult<{ staff: StaffView }>> {
  const { tenantId } = tenant;
  return rollingBack(() =>
    tenant.run(async (tx) => {
      const record = await findStaff(tx, tenant, staffId, now);
      if (!record) return refuse("NOT_FOUND");
      if (!record.userId) return refuse("NOT_LINKED");
      if (isAnothersToo(tenant, record)) return refuse("WORKS_ELSEWHERE");
      await lockStaff(tx, tenantId);
      const was = record.userId;
      const done = await tx.staffRecord.updateMany({ where: { id: staffId, tenantId, userId: was }, data: { userId: null } });
      if (done.count !== 1) return refuseAndRollBack("NOT_LINKED");
      await auditPeople(tx, tenantId, actorUserId, "StaffRecord", "STAFF_ACCOUNT_UNLINKED", staffId, { userId: was });
      return {
        ok: true as const,
        staff: toStaff(await tx.staffRecord.findUniqueOrThrow({ where: { id: staffId }, include: STAFF_INCLUDE(now, tenant) }), tenant),
      };
    }),
  );
}

/// What the invitation route needs to invite a record's person: the address, the role their category signs in as, and the record's campus. Refused when there is
/// no address, the record is archived, or it already has an account. (The invitation service re-checks the record inside its own transaction.)
export async function staffInviteDetails(
  tenant: TenantCtx,
  staffId: string,
  now: Date = new Date(),
): Promise<PeopleResult<{ email: string; role: Role; campusId: string | null }>> {
  return tenant.run(async (tx) => {
    const record = await findStaff(tx, tenant, staffId, now);
    if (!record) return refuse("NOT_FOUND");
    if (record.archivedAt) return refuse("ARCHIVED");
    if (record.userId) return refuse("ALREADY_LINKED_ACCOUNT");
    const hold = staffHold(dayOf(now), null, record);
    if (hold) return refuse(hold);
    if (!record.email) return refuse("EMAIL_REQUIRED");
    return { ok: true, email: record.email, role: roleForCategory(record.category), campusId: record.campusId };
  });
}

// --- assignments ---------------------------------------------------------------------------------------------------------------

/// A subject may be assigned to an arm only when the arm's class group studies it (`SubjectOffering`), and only to somebody who may teach at the class's campus (`mayTeachAt`: the record's own
/// campus, one where its person holds a role, any campus for a record of the whole school). Of the classes, the caller names one they can see.
export async function addAssignment(
  tenant: TenantCtx,
  actorUserId: string,
  staffId: string,
  input: { subjectId: string; classArmId: string },
  now: Date = new Date(),
): Promise<PeopleResult<{ assignment: AssignmentView }>> {
  const { tenantId } = tenant;
  return rollingBack(() =>
    tenant.run(async (tx) => {
      const record = await findStaff(tx, tenant, staffId, now);
      if (!record) return refuse("NOT_FOUND");
      if (record.archivedAt) return refuse("ARCHIVED");
      const subject = await tx.subject.findFirst({ where: { id: input.subjectId, tenantId, archivedAt: null }, select: { id: true } });
      if (!subject) return refuse("INVALID_SUBJECT");
      const arm = await tx.classArm.findFirst({
        where: { id: input.classArmId, tenantId, archivedAt: null, classGroup: { archivedAt: null, ...groupsVisibleTo(tenant) } },
        select: { id: true, classGroupId: true, classGroup: { select: { campusId: true } } },
      });
      if (!arm || !mayTeachAt(record, arm.classGroup.campusId)) return refuse("INVALID_ARM", { staff: true });
      const offered = await tx.subjectOffering.findFirst({
        where: { tenantId, classGroupId: arm.classGroupId, subjectId: subject.id },
        select: { id: true },
      });
      if (!offered) return refuse("SUBJECT_NOT_OFFERED");
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`staff-assignment:${tenantId}:${staffId}`}::text))`;
      if (
        await tx.staffSubjectAssignment.findFirst({
          where: { tenantId, staffRecordId: staffId, subjectId: subject.id, classArmId: arm.id },
          select: { id: true },
        })
      ) {
        return refuse("ALREADY_ASSIGNED");
      }
      const created = await tx.staffSubjectAssignment.create({
        data: { tenantId, staffRecordId: staffId, subjectId: subject.id, classArmId: arm.id },
        include: ASSIGNMENT_INCLUDE,
      });
      await auditPeople(tx, tenantId, actorUserId, "StaffSubjectAssignment", "STAFF_ASSIGNED", created.id, undefined, {
        staffRecordId: staffId,
        subjectId: subject.id,
        classArmId: arm.id,
      });
      return { ok: true as const, assignment: toAssignment(created) };
    }),
  );
}

/// Removes an assignment (a real delete: nothing references one yet — the day a later phase does, the catalog test fails and this becomes archive-on-reference). The class decides whose it is to
/// remove: one at another campus is no assignment of the caller's.
export async function removeAssignment(
  tenant: TenantCtx,
  actorUserId: string,
  staffId: string,
  assignmentId: string,
  now: Date = new Date(),
): Promise<PeopleResult<{ removed: boolean }>> {
  const { tenantId } = tenant;
  return rollingBack(() =>
    tenant.run(async (tx) => {
      const record = await findStaff(tx, tenant, staffId, now);
      if (!record) return refuse("NOT_FOUND");
      const current = await tx.staffSubjectAssignment.findFirst({
        where: { id: assignmentId, tenantId, staffRecordId: staffId, ...assignmentsVisibleTo(tenant) },
      });
      if (!current) return refuse("NOT_FOUND");
      const done = await tx.staffSubjectAssignment.deleteMany({ where: { id: assignmentId, tenantId, staffRecordId: staffId } });
      if (done.count !== 1) return refuseAndRollBack("NOT_FOUND");
      await auditPeople(tx, tenantId, actorUserId, "StaffSubjectAssignment", "STAFF_UNASSIGNED", assignmentId, {
        staffRecordId: staffId,
        subjectId: current.subjectId,
        classArmId: current.classArmId,
      });
      return { ok: true as const, removed: true };
    }),
  );
}
