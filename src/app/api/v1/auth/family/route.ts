import { after, type NextRequest, type NextResponse } from "next/server";
import { z } from "zod";
import { fail, noStore, ok } from "@/lib/api/envelope";
import { readJsonBody } from "@/lib/api/validate";
import { auditPersonEvent } from "@/lib/auth/audit";
import { validateCSRF } from "@/lib/auth/csrf";
import { getClientIp, refundAttempt, reserveAttempt } from "@/lib/auth/rate-limit";
import { createSession, deleteSessionByToken, SESSION_COOKIE_NAME, setSessionCookie } from "@/lib/auth/session";
import { describeUserAgent } from "@/lib/auth/user-agent";
import { familySignIn } from "@/lib/family/sign-in";

// POST /api/v1/auth/family  { school, admissionNo, code }        (task 0108, ADR 0020)
// A family's sign-in with an access code. The session it opens is this school's, as pupil or parent, for 12 hours at most, and is refused everywhere that does not ask for such a session.

const body = z.strictObject({
  school: z.string().trim().toLowerCase().min(1).max(60),
  admissionNo: z.string().trim().min(1).max(60),
  code: z.string().min(1).max(20),
});

/// Failed tries only, in five minutes: from one address, at one admission number (from anywhere), and at one school.
const IP_LIMIT = 30;
const PUPIL_LIMIT = 10;
const SCHOOL_LIMIT = 300;
const INVALID = "The school, admission number and access code don't match.";
const ENDED = "That access code was for an earlier term. Ask the school for a new one.";
const TOO_MANY = "Too many attempts. Please try again in a few minutes.";

async function handle(req: NextRequest): Promise<NextResponse> {
  if (!validateCSRF(req)) return fail("Cross-origin request blocked", 403, "CSRF");
  const ipKey = `family:ip:${getClientIp(req)}`;
  if (!(await reserveAttempt(ipKey, IP_LIMIT))) return fail(TOO_MANY, 429, "RATE_LIMITED");
  const read = await readJsonBody(req);
  if (!read.ok) return read.response;
  const parsed = body.safeParse(read.json);
  if (!parsed.success) return fail(INVALID, 401, "INVALID_CREDENTIALS");
  const { school, admissionNo, code } = parsed.data;
  const pupilKey = `family:pupil:${school}:${admissionNo.toLowerCase()}`;
  const schoolKey = `family:school:${school}`;
  if (!(await reserveAttempt(pupilKey, PUPIL_LIMIT))) return fail(TOO_MANY, 429, "RATE_LIMITED");
  if (!(await reserveAttempt(schoolKey, SCHOOL_LIMIT))) return fail(TOO_MANY, 429, "RATE_LIMITED");

  const who = await familySignIn({ school, admissionNo, code });
  if (!who.ok) return who.reason === "ENDED_TERM" ? fail(ENDED, 401, "CODE_ENDED") : fail(INVALID, 401, "INVALID_CREDENTIALS");
  await Promise.all([refundAttempt(ipKey), refundAttempt(pupilKey), refundAttempt(schoolKey)]);

  const presented = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (presented) await deleteSessionByToken(presented);
  const { token } = await createSession(who.userId, req.headers.get("user-agent"), {
    family: { tenantId: who.tenantId, accessCodeId: who.accessCodeId },
  });
  const device = describeUserAgent(req.headers.get("user-agent"));
  after(async () => {
    try {
      await auditPersonEvent(who.userId, "LOGIN_SUCCEEDED", { after: { device, accessCode: true } });
    } catch (error) {
      console.error("[family sign-in] audit failed:", error instanceof Error ? error.message : error);
    }
  });
  // A browser-session cookie, never a remembered one.
  return setSessionCookie(ok({ school: who.schoolCode, name: who.name }), token, null);
}

export async function POST(req: NextRequest) {
  return noStore(await handle(req));
}
