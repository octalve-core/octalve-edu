import { fail, ok } from "@/lib/api/envelope";
import type { CodeFailure } from "./codes";

// What the code routes answer for each refusal.

const FAILURES: Record<CodeFailure, [string, number]> = {
  NOT_FOUND: ["Not found.", 404],
  OTHER_CAMPUSES: ["This family has children at another campus too: the school's administrator gives and stops their code.", 403],
  ARCHIVED: ["This record is archived.", 409],
  EXPELLED: ["This pupil has been expelled.", 409],
  HAS_ACCOUNT: ["This person signs in with an e-mail address and password, so no access code is made for them.", 409],
  CODES_OFF: ["Access codes are turned off. The school's administrator turns them on under Settings.", 409],
  NO_CURRENT_TERM: ["Set the current term first, under Academics.", 409],
  NO_PUPILS: ["No pupil is linked to this guardian, so there is nothing for a code to open.", 409],
  NO_SECRET: ["Access codes are not set up on this server. The person who runs it sets ACCESS_CODE_SECRET.", 503],
};

export function codeResponse<T>(result: { ok: true; value: T } | { ok: false; reason: CodeFailure }, status = 200): Response {
  if (result.ok) return ok(result.value, {}, status);
  const [message, code] = FAILURES[result.reason];
  return fail(message, code, result.reason);
}
