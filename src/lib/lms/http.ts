import { fail, ok } from "@/lib/api/envelope";
import type { TenantAuthContext } from "@/lib/auth/with-auth";
import type { Actor } from "./authority";

/// The person a coursework route acts for, as the rules (authority.ts) want them.
export const actorOf = (auth: TenantAuthContext): Actor => ({
  userId: auth.userId,
  role: auth.tenant.role,
  campusId: auth.tenant.campusId,
  postCampusId: auth.tenant.postCampusId,
});

/// Why a request about coursework was refused. The service decides (the rules are in authority.ts); this file says it in HTTP.
///   NOT_FOUND          the work, the subject, the class, the hand-in or the named student is not in this school or is out of this person's reach: one answer for both
///   SCHOOL_WIDE        a campus administrator changing what belongs to the whole school
///   NOT_SETTER         a teacher changing work that a colleague set
///   WRONG_ARM          the class arm named is not an arm of the class named
///   SCORE_ABOVE_TOTAL  a score higher than the assignment's total
///   TOTAL_BELOW_SCORE  a total lower than a score already given for the work
///   NOT_YOURS          a student named a student record that is not their own
///   NO_STUDENT_RECORD  a student membership with no student record behind it
///   STUDENT_REQUIRED   staff submitting on a student's behalf did not say which student
///   ALREADY_MARKED     a student handing in work again over work that has been marked
///   CLOSED             a student handing in work after the due date of an assignment that takes no late work
export type LmsFailure =
  | "NOT_FOUND"
  | "SCHOOL_WIDE"
  | "NOT_SETTER"
  | "WRONG_ARM"
  | "SCORE_ABOVE_TOTAL"
  | "TOTAL_BELOW_SCORE"
  | "NOT_YOURS"
  | "NO_STUDENT_RECORD"
  | "STUDENT_REQUIRED"
  | "ALREADY_MARKED"
  | "CLOSED";

export type LmsRefusal = { ok: false; failure: LmsFailure; detail?: string };
export type LmsServiceResult<T> = { ok: true; data: T } | LmsRefusal;

/// A refusal of one field of the body, so a form can show the words beside it.
const field = (path: string, message: string, status = 400, code = "VALIDATION") => fail(message, status, code, [{ path, message }]);

export function lmsFailure(reason: LmsFailure, detail?: string): Response {
  switch (reason) {
    case "NOT_FOUND":
      return fail(detail ?? "Not found.", 404, "NOT_FOUND");
    case "SCHOOL_WIDE":
      return fail(detail ?? "That belongs to the whole school. Only a school administrator can change it.", 403, "FORBIDDEN");
    case "NOT_SETTER":
      return fail(detail ?? "Only the teacher who set this, or an administrator, can change it.", 403, "FORBIDDEN");
    case "WRONG_ARM":
      return field("body.classArmId", detail ?? "That class arm is not part of that class.");
    case "SCORE_ABOVE_TOTAL":
      return field("body.score", detail ?? "The score is higher than the marks this work carries.");
    case "TOTAL_BELOW_SCORE":
      return field("body.totalPoints", detail ?? "A pupil already has a higher score than that for this work.", 409, "TOTAL_BELOW_SCORE");
    case "NOT_YOURS":
      return fail(detail ?? "You can only submit your own work.", 403, "FORBIDDEN");
    case "NO_STUDENT_RECORD":
      return fail(detail ?? "Your account has no student record in this school.", 403, "FORBIDDEN");
    case "STUDENT_REQUIRED":
      return fail(detail ?? "Say which student this is for: studentId is required.", 400, "VALIDATION");
    case "ALREADY_MARKED":
      return fail(detail ?? "This work has already been marked, so it can no longer be changed.", 409, "ALREADY_MARKED");
    case "CLOSED":
      return fail(detail ?? "This assignment is no longer accepting work.", 409, "CLOSED");
  }
}

/// A service's result as the response: its data, or the refusal.
export const lmsAnswer = <T>(result: LmsServiceResult<T>, status = 200): Response =>
  result.ok ? ok(result.data, {}, status) : lmsFailure(result.failure, result.detail);
