import { fail } from "@/lib/api/envelope";
import { notFound } from "@/lib/academics/http";

// The HTTP face of the higher-education refusals: the service decides, this file says it. Anything that is not one of these is thrown on and answered as a
// 500, so no database or program text reaches the client.

export type HigherEdFailure =
  | "NO_STUDENT"
  | "NO_COURSE"
  | "NO_PERIOD"
  | "NO_DEPARTMENT"
  | "NO_REGISTRATION"
  | "ALREADY_REGISTERED"
  | "DEPARTMENT_CODE_TAKEN"
  | "COURSE_CODE_TAKEN";

export type HigherEdResult<T> = { ok: true; data: T } | { ok: false; failure: HigherEdFailure };

const codeTaken = (message: string) => fail(message, 409, "DUPLICATE", [{ path: "body.code", message }]);

export function higherEdFailure(reason: HigherEdFailure): Response {
  switch (reason) {
    case "NO_STUDENT":
      return notFound("student");
    case "NO_COURSE":
      return notFound("course");
    case "NO_PERIOD":
      return notFound("academic period");
    case "NO_DEPARTMENT":
      return notFound("department");
    case "NO_REGISTRATION":
      return notFound("course registration");
    case "ALREADY_REGISTERED":
      return fail("This student is already registered for this course in this period.", 409, "DUPLICATE");
    case "DEPARTMENT_CODE_TAKEN":
      return codeTaken("This school already has a department with that code.");
    case "COURSE_CODE_TAKEN":
      return codeTaken("This school already has a course with that code.");
  }
}
