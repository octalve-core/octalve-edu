import { isValidTenantCode } from "@/lib/tenant/validate-code";

// How an address names a school AND the role a person acts in there (ADR 0019).
//
//   /schools/<code>            their main role in the school
//   /schools/<code>~<campus>   the post they hold at that campus; <campus> is its id, because a campus has no short code and its name can change
//
// `~` cannot occur in a school's code, and nothing that writes an address encodes it. The segment is a lookup key and never a claim: whether the person holds
// that post is decided in lib/tenant/resolve-tenant.ts.

export type SchoolAddress = {
  /// The school's own code.
  code: string;
  /// The campus of the post, or null for the main role.
  campusId: string | null;
};

const SEPARATOR = "~";
/// The shape of an id, as in lib/question-bank/validation.ts.
const CAMPUS_ID = /^[A-Za-z0-9_-]{1,64}$/;

/// What the `[code]` segment of an address names, or null when it can name nothing. The school's part is trimmed and lower-cased; an id is taken as it is written.
export function parseSchoolAddress(segment: unknown): SchoolAddress | null {
  if (typeof segment !== "string") return null;
  const [school, campusId, ...more] = segment.trim().replace(/%7e/gi, SEPARATOR).split(SEPARATOR);
  const code = school.trim().toLowerCase();
  if (more.length > 0 || !isValidTenantCode(code)) return null;
  if (campusId === undefined) return { code, campusId: null };
  return CAMPUS_ID.test(campusId) ? { code, campusId } : null;
}

/// The segment that names the main role in a school (`campusId` null), or the post at a campus.
export function schoolAddress(code: string, campusId: string | null): string {
  return campusId === null ? code : `${code}${SEPARATOR}${campusId}`;
}

/// What the path of a page inside a school names: the place, and the rest of the path below it ("/users", or "" for the overview). null for a path outside any school, and for one that can
/// name none.
export function readSchoolPath(pathname: string): (SchoolAddress & { address: string; rest: string }) | null {
  const match = /^\/schools\/([^/]+)(\/[^]*)?$/.exec(pathname);
  if (!match) return null;
  let segment: string;
  try {
    segment = decodeURIComponent(match[1]);
  } catch {
    return null; // a malformed escape names nothing
  }
  const named = parseSchoolAddress(segment);
  return named && { ...named, address: schoolAddress(named.code, named.campusId), rest: (match[2] ?? "").replace(/\/+$/, "") };
}

/// The school's own code out of either form: for a link that is written for somebody else, who holds no post of the writer's.
export function schoolCodeOf(address: string): string {
  return parseSchoolAddress(address)?.code ?? address;
}
