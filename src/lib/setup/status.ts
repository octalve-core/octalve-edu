import { prisma } from "@/lib/db";
import { SETUP_TOKEN_MIN_LENGTH, expectedSetupToken } from "./token";

export const isSoloMode = () => process.env.DEPLOYMENT_MODE === "solo";

/// What /setup sets up on this server.
///   "school"    a Solo install: its one school and that school's administrator.
///   "platform"  an installation for several schools: its first platform administrator, who then creates the schools (task 0096).
export type SetupKind = "school" | "platform";

let warnedShortToken = false;

/// `null`: this server offers no set-up, and both the page and the route are a 404. An installation for several schools offers one only while SETUP_TOKEN holds a token long enough to guard it.
export function setupKind(): SetupKind | null {
  if (isSoloMode()) return "school";
  const token = expectedSetupToken();
  if (token === null) return null;
  if (token.length >= SETUP_TOKEN_MIN_LENGTH) return "platform";
  if (!warnedShortToken) {
    warnedShortToken = true;
    console.warn(`[SETUP_TOKEN_TOO_SHORT] SETUP_TOKEN needs at least ${SETUP_TOKEN_MIN_LENGTH} characters, so /setup stays closed.`);
  }
  return null;
}

/// Whether this server's first-run set-up has been done. An installation for several schools is set up on an EMPTY database only: once any account
/// exists it is past that, whoever made it.
///
/// Returns `null` (unknown) on a database error instead of throwing, and
/// callers treat unknown as "don't redirect": a transient DB blip must never
/// lock a deployer out of their own bootstrap step (same fail-open call the
/// setup route and page already make).
export async function isSetupComplete(): Promise<boolean | null> {
  try {
    const settings = await prisma.systemSettings.findUnique({ where: { id: "global" } });
    if (settings?.setupComplete) return true;
    return isSoloMode() ? false : (await prisma.user.findFirst({ select: { id: true } })) !== null;
  } catch (err) {
    console.error("[SETUP_STATUS_ERROR]", err);
    return null;
  }
}

/// A set-up is offered and nobody has done it: no one can sign in yet, so the start page and /login lead to /setup.
export const needsSetup = async (): Promise<boolean> => setupKind() !== null && (await isSetupComplete()) === false;
