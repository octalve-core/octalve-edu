import { Role } from "@prisma/client";

// Who may do what with coursework (assignments, learning materials, quizzes) and with what pupils hand in. Pure: facts.ts loads the facts, service.ts asks here, and every service
// function takes the person who is acting (`Actor`), so there is no way to reach coursework that skips these rules.
//
//   CAMPUS   A person anchored to a campus reaches that campus's coursework and the school-wide; another campus's does not exist for them (404). A person with no campus reaches all.
//   CHANGE   Editing and archiving: the school's administrator, the administrator of the work's campus, and the teacher who SET it. A colleague reads it and no more (403).
//   HAND-IN  Reading, marking or recording a pupil's work or quiz attempt: the school's administrator; a campus administrator, for the pupils of their campus; the teacher who set the
//            work; and a teacher ASSIGNED to the work's subject in the pupil's class arm. A timetable slot does not count: it says when a class meets, not who answers for its marks
//            (the rule results use, lib/results/service.ts `armsTaught`). A hand-in outside the rule is a 404, and a list says how many it leaves out.

/// Who is calling: the person, the role the request acts in IN THIS SCHOOL and the campus that role is anchored to (null = the whole school). `postCampusId`: that campus when the role is a
/// post, null when it is the main one (lib/tenant/acting.ts); the rules below do not ask for it, the look-ups of the person's own rows do.
export type Actor = { userId: string; role: Role; campusId: string | null; postCampusId: string | null };

const STAFF_ROLES: readonly Role[] = [Role.ADMIN, Role.CAMPUS_ADMIN, Role.TEACHING_STAFF];
/// The roles that set and mark coursework. Everyone else (a STUDENT, a PARENT, NON_TEACHING_STAFF) sees PUBLISHED work, and only a STUDENT sees hand-ins: their own.
export const isStaff = (actor: Pick<Actor, "role">): boolean => STAFF_ROLES.includes(actor.role);

/// A piece of work as the rules see it.
export type Work = {
  /// Every campus the work names: its class arm's, its class's and its own, each once. Empty = the whole school's.
  campusIds: readonly string[];
  subjectId: string;
  classGroupId: string | null;
  classArmId: string | null;
  /// The sign-ins of whoever set it: the staff record it names, and the audit entry of its creation (a teacher may have no staff record). Empty for old rows that name nobody.
  setBy: readonly string[];
};

/// A pupil: their campus, and the class arms whose roll they are on now (an ACTIVE enrolment in an ACTIVE session).
export type Pupil = { campusId: string | null; arms: readonly { id: string; classGroupId: string }[] };

/// The (class arm, subject) pairs a teacher is assigned to.
export type Teaching = ReadonlySet<string>;
export const teachingKey = (classArmId: string, subjectId: string): string => `${classArmId}:${subjectId}`;

/// Whether the campuses a row names are all within the person's reach. `[]` is a school-wide row.
export function reaches(actor: Actor, campusIds: readonly string[]): boolean {
  if (actor.role === Role.ADMIN || campusIds.length === 0) return true;
  if (actor.campusId === null) return actor.role !== Role.CAMPUS_ADMIN;
  return campusIds.every((id) => id === actor.campusId);
}

export type Verdict = "OK" | "NOT_FOUND" | "SCHOOL_WIDE" | "NOT_SETTER";

/// May this person edit or archive the work?
export function judgeChange(actor: Actor, work: Work): Verdict {
  if (actor.role === Role.ADMIN) return "OK";
  if (!isStaff(actor) || !reaches(actor, work.campusIds)) return "NOT_FOUND";
  if (work.setBy.includes(actor.userId)) return "OK";
  if (actor.role === Role.CAMPUS_ADMIN) return work.campusIds.length > 0 ? "OK" : "SCHOOL_WIDE";
  return "NOT_SETTER";
}

/// May this person set work for (or move work to) a class of this campus (`null`: a school-wide class)?
export function judgeClass(actor: Actor, classCampusId: string | null): Verdict {
  if (!reaches(actor, classCampusId === null ? [] : [classCampusId])) return "NOT_FOUND";
  return actor.role === Role.CAMPUS_ADMIN && classCampusId === null ? "SCHOOL_WIDE" : "OK";
}

/// May this person read the hand-in (or quiz attempt) of this pupil for this work?
export function reachesHandIn(actor: Actor, work: Work, pupil: Pupil, teaching: Teaching): boolean {
  if (actor.role === Role.ADMIN) return true;
  if (!isStaff(actor) || !reaches(actor, work.campusIds)) return false;
  if (!reaches(actor, pupil.campusId === null ? [] : [pupil.campusId])) return false;
  if (actor.role === Role.CAMPUS_ADMIN || work.setBy.includes(actor.userId)) return true;
  // Work set for one arm is answered for by the teacher of that arm; wider work, by the teacher of the arm the pupil is in (when the work covers that arm).
  if (work.classArmId !== null) return teaching.has(teachingKey(work.classArmId, work.subjectId));
  return pupil.arms.some(
    (arm) => (work.classGroupId === null || work.classGroupId === arm.classGroupId) && teaching.has(teachingKey(arm.id, work.subjectId)),
  );
}

/// May this person mark it, or record it on the pupil's behalf? Whoever may read it, except that a campus administrator does not write a school-wide pupil's record.
export function judgeHandInWrite(actor: Actor, work: Work, pupil: Pupil, teaching: Teaching): Verdict {
  if (!reachesHandIn(actor, work, pupil, teaching)) return "NOT_FOUND";
  return actor.role === Role.CAMPUS_ADMIN && pupil.campusId === null ? "SCHOOL_WIDE" : "OK";
}
