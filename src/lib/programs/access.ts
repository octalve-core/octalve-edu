import { ProgramStaffRole, ProgramStaffStatus, Role } from "@prisma/client";
import type { TenantAuthContext } from "@/lib/auth/with-auth";
import { placesOf, type Place } from "@/lib/members/places";
import type { Tx } from "@/lib/tenant/for-tenant";
import { groupAndInner } from "./people-rules";

// Who may see and change a program (task 0027, design 2 points 3 and 4). Read at every request from the live data: an ended program admin, a deactivated membership or a campus the program no
// longer runs in loses the authority at once, with nothing to clean up. A program the person has no place in is "not found", exactly like one that does not exist.

// A place belongs to the person, and counts in the role the request acts in (ADR 0019): the campus asked about is that role's, whichever campuses their other roles are at.

/// SUPER: the school's administrator. ADMIN: a program admin (named by the school's administrator, an active member of staff acting for the whole school or a campus the program runs in).
/// CAMPUS: the administrator of a campus the program runs in - they read the program and (from slice P2) manage their own campus's people, never its structure.
/// STAFF (slice P3): a supervisor, a teacher or a recorder of the program, named by the school's administrator or a program admin. They READ the program; what else they may do is decided per
/// group (a supervisor reads and corrects everything; a teacher or a recorder takes attendance for the groups they are assigned to) and never by this level.
export type ProgramViewer =
  | { level: "SUPER" }
  | { level: "ADMIN" }
  | { level: "CAMPUS"; campusId: string }
  /// `campusId`: the campus the request acts at, or null for the whole school.
  | { level: "STAFF"; userId: string; campusId: string | null; supervisor: boolean };

export const canManage = (viewer: ProgramViewer): boolean => viewer.level === "SUPER" || viewer.level === "ADMIN";

/// The roles of a membership that can carry a program role (a pupil's or a guardian's membership cannot).
export const STAFF_ROLES: readonly Role[] = [Role.ADMIN, Role.CAMPUS_ADMIN, Role.TEACHING_STAFF, Role.NON_TEACHING_STAFF];

type Auth = Pick<TenantAuthContext, "userId" | "tenant">;

/// Does somebody at `campusId` count in a program that runs in `programCampusIds`? A school-wide program (no campus) takes anyone; otherwise the person's campus is empty
/// (the whole school) or one the program runs in.
export const placeFits = (programCampusIds: readonly string[], campusId: string | null): boolean =>
  programCampusIds.length === 0 || campusId === null || programCampusIds.includes(campusId);

/// Which of a person's roles in the school carries them in a program that runs in `programCampusIds` (ADR 0019): the first that fits, the main one before the others. null: none does.
export const fittingPlace = (programCampusIds: readonly string[], member: Parameters<typeof placesOf>[0]): Place | null =>
  placesOf(member).find((place) => placeFits(programCampusIds, place.campusId)) ?? null;

/// The program admin places a person holds that are live: the place is active and the membership behind it is an active staff one.
const liveAdminPlaces = (tx: Tx, tenantId: string, userId: string, programId?: string) =>
  tx.programStaff.findMany({
    where: {
      tenantId,
      userId,
      ...(programId ? { programId } : {}),
      role: ProgramStaffRole.ADMIN,
      status: ProgramStaffStatus.ACTIVE,
      membership: { deactivatedAt: null, role: { in: [...STAFF_ROLES] } },
    },
    select: { programId: true },
  });

const STAFF_PLACE_ROLES = [ProgramStaffRole.SUPERVISOR, ProgramStaffRole.TEACHER, ProgramStaffRole.RECORDER];

/// The live places a person holds as a supervisor, teacher or recorder: the place is active and the membership behind it is an active staff one (a deactivated membership ends the
/// authority at once, as for a program admin).
const liveStaffPlaces = (tx: Tx, tenantId: string, userId: string, programId?: string) =>
  tx.programStaff.findMany({
    where: {
      tenantId,
      userId,
      ...(programId ? { programId } : {}),
      role: { in: STAFF_PLACE_ROLES },
      status: ProgramStaffStatus.ACTIVE,
      membership: { deactivatedAt: null, role: { in: [...STAFF_ROLES] } },
    },
    select: { id: true, programId: true, role: true },
  });

/// The person a program is opened for: `campusId` is the campus the request acts at (null = the whole school).
export type ProgramPerson = { userId: string; campusId: string | null };

/// The places that count in this program: all of them when the campus the request acts at fits the campuses the program runs in, and otherwise none.
async function fittingStaffPlaces(tx: Tx, tenantId: string, person: ProgramPerson, programId: string) {
  const linked = (await tx.programCampus.findMany({ where: { tenantId, programId }, select: { campusId: true } })).map((r) => r.campusId);
  return placeFits(linked, person.campusId) ? liveStaffPlaces(tx, tenantId, person.userId, programId) : [];
}

/// The groups (and everything inside them) a teacher and a recorder are each assigned to, kept apart (progress records let the program choose which of the two write). A supervisor and an
/// administrator reach every group and do not need this.
export async function assignedGroupsByRole(
  tx: Tx,
  tenantId: string,
  person: ProgramPerson,
  programId: string,
): Promise<{ TEACHER: string[]; RECORDER: string[] }> {
  const [places, groups] = await Promise.all([
    fittingStaffPlaces(tx, tenantId, person, programId),
    tx.programGroup.findMany({ where: { tenantId, programId }, select: { id: true, parentId: true, name: true } }),
  ]);
  const out = { TEACHER: [] as string[], RECORDER: [] as string[] };
  for (const role of ["TEACHER", "RECORDER"] as const) {
    const mine = places.filter((place) => place.role === role);
    if (mine.length === 0) continue;
    const assigned = await tx.programStaffGroup.findMany({
      where: { tenantId, programStaffId: { in: mine.map((place) => place.id) } },
      select: { groupId: true },
    });
    out[role] = [...new Set(assigned.flatMap((row) => groupAndInner(groups, row.groupId)))];
  }
  return out;
}

/// The groups a teacher or a recorder is assigned to in a program, and everything inside them.
export async function assignedGroupIds(tx: Tx, tenantId: string, person: ProgramPerson, programId: string): Promise<string[]> {
  const byRole = await assignedGroupsByRole(tx, tenantId, person, programId);
  return [...new Set([...byRole.TEACHER, ...byRole.RECORDER])];
}

/// Whether the person is an active supervisor of the program (reads and corrects every group).
export async function isSupervisor(tx: Tx, tenantId: string, person: ProgramPerson, programId: string): Promise<boolean> {
  return (await fittingStaffPlaces(tx, tenantId, person, programId)).some((place) => place.role === ProgramStaffRole.SUPERVISOR);
}

export async function viewerOf(auth: Auth, tx: Tx, programId: string): Promise<ProgramViewer | null> {
  const { tenantId, role, campusId } = auth.tenant;
  const program = await tx.program.findFirst({ where: { tenantId, id: programId }, select: { campuses: { select: { campusId: true } } } });
  if (!program) return null;
  if (role === Role.ADMIN) return { level: "SUPER" };
  const linked = program.campuses.map((row) => row.campusId);
  const fits = placeFits(linked, campusId);
  if (fits && (await liveAdminPlaces(tx, tenantId, auth.userId, programId)).length > 0) return { level: "ADMIN" };
  if (role === Role.CAMPUS_ADMIN && campusId !== null && linked.includes(campusId)) return { level: "CAMPUS", campusId };
  const staff = fits ? await liveStaffPlaces(tx, tenantId, auth.userId, programId) : [];
  return staff.length > 0
    ? { level: "STAFF", userId: auth.userId, campusId, supervisor: staff.some((place) => place.role === ProgramStaffRole.SUPERVISOR) }
    : null;
}

/// For each program the person can see, how: as the school's administrator (everything), as a program admin, or as the administrator of a campus it runs in. A program admin who is also a
/// campus administrator counts as a program admin (the wider of the two).
export async function levelsOf(
  auth: Auth,
  tx: Tx,
): Promise<{ superAdmin: boolean; admin: Set<string>; campus: Set<string>; staff: Set<string> }> {
  const { tenantId, role, campusId } = auth.tenant;
  if (role === Role.ADMIN) return { superAdmin: true, admin: new Set(), campus: new Set(), staff: new Set() };
  const places = await liveAdminPlaces(tx, tenantId, auth.userId);
  const placeIds = [...new Set(places.map((place) => place.programId))];
  const runsIn = placeIds.length
    ? await tx.programCampus.findMany({ where: { tenantId, programId: { in: placeIds } }, select: { programId: true, campusId: true } })
    : [];
  const campusesOf = (programId: string) => runsIn.filter((row) => row.programId === programId).map((row) => row.campusId);
  const admin = new Set(placeIds.filter((programId) => placeFits(campusesOf(programId), campusId)));
  const viaCampus =
    role === Role.CAMPUS_ADMIN && campusId !== null
      ? await tx.programCampus.findMany({ where: { tenantId, campusId }, select: { programId: true } })
      : [];
  const campus = new Set(viaCampus.map((row) => row.programId).filter((id) => !admin.has(id)));
  const staffPlaces = await liveStaffPlaces(tx, tenantId, auth.userId);
  const staffIds = [...new Set(staffPlaces.map((place) => place.programId))];
  const staffRuns = staffIds.length
    ? await tx.programCampus.findMany({ where: { tenantId, programId: { in: staffIds } }, select: { programId: true, campusId: true } })
    : [];
  const staffCampusesOf = (programId: string) => staffRuns.filter((row) => row.programId === programId).map((row) => row.campusId);
  const staff = new Set(staffIds.filter((id) => placeFits(staffCampusesOf(id), campusId) && !admin.has(id) && !campus.has(id)));
  return { superAdmin: false, admin, campus, staff };
}
