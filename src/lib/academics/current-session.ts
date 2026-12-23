import { EnrollmentStatus, SessionStatus, type Prisma } from "@prisma/client";
import type { Tx } from "@/lib/tenant/for-tenant";
import { currentSessionFor, effectiveStatus, type SessionLike } from "./rules";

// The current session, read from the database. `currentSessionFor` (rules.ts) is the definition: a campus works in its own ACTIVE session if it has one, else in the school's. A school
// can therefore have several sessions running at once, and "the ACTIVE session" always means "of which campus".
//
// A PUPIL is in the current session of THEIR OWN campus (a pupil of no campus: the school's), whatever class they are in (task 0089). A class of one campus has pupils of that campus only.
// A class of the whole school has pupils of every campus, each enrolled in their campus's calendar: an enrolment takes a session that is the school's or the pupil's campus's, and such a
// class is rolled separately inside each calendar (`classCalendarProblem`, `campusAdminMayRoll`). So its pupils can be in several sessions, and no single one is the class's.

/// The sessions running now: at most one for the school and one for each campus. One whose scheduled close has passed is not running.
export async function openSessions(tx: Tx, tenantId: string, now: Date = new Date()): Promise<SessionLike[]> {
  const rows = await tx.academicSession.findMany({
    where: { tenantId, status: SessionStatus.ACTIVE, archivedAt: null },
    select: { id: true, campusId: true, status: true, closeAt: true },
  });
  return rows.filter((row) => effectiveStatus(row, now) === "ACTIVE").map((row) => ({ ...row, archived: false }));
}

/// Whether a class can have a roll now: a campus's class when that campus has a current session, a class of the whole school when any session is running (its pupils follow their campuses).
export const classInSession = (classCampusId: string | null, open: readonly SessionLike[]): boolean =>
  classCampusId === null ? open.length > 0 : currentSessionFor(classCampusId, open) !== null;

/// The enrolments that are a pupil's place now: ACTIVE, in the current session of the pupil's campus. At most one for each pupil; none when no session is running.
export function currentPlaces(open: readonly SessionLike[]): Prisma.StudentEnrollmentWhereInput {
  const ofCampuses = open.flatMap((session) => (session.campusId === null ? [] : [{ sessionId: session.id, campusId: session.campusId }]));
  const ofSchool = currentSessionFor(null, open);
  return {
    status: EnrollmentStatus.ACTIVE,
    OR: [
      ...ofCampuses.map(({ sessionId, campusId }) => ({ sessionId, student: { campusId } })),
      ...(ofSchool
        ? [
            {
              sessionId: ofSchool.id,
              student: { OR: [{ campusId: null }, { campusId: { notIn: ofCampuses.map((session) => session.campusId) } }] },
            },
          ]
        : []),
    ],
  };
}
