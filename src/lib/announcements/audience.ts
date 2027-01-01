import { EnrollmentStatus, GuardianLinkStatus, Role, StandingState } from "@prisma/client";
import { assignedArmIds } from "@/lib/attendance/access";
import type { Tx } from "@/lib/tenant/for-tenant";
import type { ViewerProfile } from "./rules";

// Whose notices reach a member: the campuses and class arms the school's own records give them, read once per request, beside the campus of their
// membership (which an invitation may leave empty). A class arm also brings the campus of its class.
//   STUDENT        - their own record and its ACTIVE enrolments;
//   PARENT         - the same for each pupil an APPROVED link names;
//   TEACHING_STAFF - the arms they are assigned to in the role the request acts in (`assignedArmIds`).
// Pupils are the ones the portal shows: not archived, not expelled. Every other role is reached by role and by the campus of their membership.

/// The member as the request knows them. `postCampusId`: the campus of the post it acts at (lib/tenant/acting.ts), or null for the main role.
export type NoticeMember = Pick<ViewerProfile, "userId" | "role" | "campusId"> & { postCampusId: string | null };

const campusesOf = (rows: { classGroup: { campusId: string | null } }[]) => rows.flatMap((row) => row.classGroup.campusId ?? []);

export async function noticeViewer(tx: Tx, tenantId: string, member: NoticeMember): Promise<ViewerProfile> {
  const { userId, role, postCampusId } = member;

  if (role === Role.TEACHING_STAFF) {
    const classArmIds = [...(await assignedArmIds(tx, { tenantId, userId, postCampusId }))];
    if (classArmIds.length === 0) return member;
    const arms = await tx.classArm.findMany({
      where: { tenantId, id: { in: classArmIds } },
      select: { classGroup: { select: { campusId: true } } },
    });
    return { ...member, campusIds: campusesOf(arms), classArmIds };
  }

  if (role !== Role.STUDENT && role !== Role.PARENT) return member;

  const pupils = await tx.studentRecord.findMany({
    where: {
      tenantId,
      archivedAt: null,
      standing: { not: StandingState.EXPELLED },
      ...(role === Role.STUDENT
        ? { userId }
        : { guardians: { some: { status: GuardianLinkStatus.APPROVED, guardian: { userId, archivedAt: null } } } }),
    },
    select: {
      campusId: true,
      enrollments: {
        where: { status: EnrollmentStatus.ACTIVE },
        select: { classArmId: true, classArm: { select: { classGroup: { select: { campusId: true } } } } },
      },
    },
  });
  const enrolments = pupils.flatMap((pupil) => pupil.enrollments);
  return {
    ...member,
    campusIds: [...pupils.flatMap((pupil) => pupil.campusId ?? []), ...campusesOf(enrolments.map((row) => row.classArm))],
    classArmIds: enrolments.map((row) => row.classArmId),
    openArmIds: pupils
      .filter((pupil) => pupil.campusId === null)
      .flatMap((pupil) => pupil.enrollments)
      .filter((row) => row.classArm.classGroup.campusId === null)
      .map((row) => row.classArmId),
  };
}
