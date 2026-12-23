import { isMalformedPath } from "@/lib/api/malformed-path";

// "Take me back to the page I asked for" after signing in (task 0082). The page travels in the sign-in address (`/login?next=/schools/abc/people`), so it is input from outside and is treated
// as such: only a path INSIDE this site is ever followed, judged as the browser and the router will read it. Anything else goes to the dashboard. The page itself still decides who may see it.
// The browser uses this file too (SessionRevalidator), so nothing server-only is imported here.

const MAX_LENGTH = 512;
/// Only to read a path the way a browser does. Nothing is ever requested from it.
const BASE = "http://return-to.invalid";
/// The pages of signing in, setting up and emailed links, and what is not a page: each one, and everything under it.
const NEVER = ["/login", "/logout", "/setup", "/forgot-password", "/reset-password", "/accept-invite", "/confirm-email", "/api", "/_next"];
/// A backslash (a browser reads it as a slash), any control character, a Unicode line or paragraph separator.
const UNSAFE = /[\\\p{Cc}\p{Zl}\p{Zp}]/u;
/// An encoded slash or percent sign: decoded once more it is a different path. No page here has one in its address.
const READS_TWO_WAYS = /%(2f|25)/i;

/// The path to return to, spelled as the browser will show it, or null when `value` is not a page of this site to come back to (the caller then goes to the dashboard).
export function safeReturnTo(value: unknown): string | null {
  if (typeof value !== "string" || value.length > MAX_LENGTH) return null;
  if (!value.startsWith("/") || value.startsWith("//") || UNSAFE.test(value)) return null;

  const url = new URL(value, BASE);
  // Once its dot segments are resolved, a path can begin with two slashes, and that is an address on another host.
  if (url.origin !== BASE || url.pathname.startsWith("//")) return null;
  if (READS_TWO_WAYS.test(url.pathname) || isMalformedPath(url.pathname)) return null;
  const path = decodeURIComponent(url.pathname);
  if (UNSAFE.test(path) || NEVER.some((page) => path === page || path.startsWith(`${page}/`))) return null;

  // The mark Next's router puts on its own requests is not part of the page's address. Only when it is there: deleting rewrites the spelling of the whole query.
  if (url.searchParams.has("_rsc")) url.searchParams.delete("_rsc");
  const address = `${url.pathname}${url.search}${url.hash}`;
  if (address === "/dashboard" || address.length > MAX_LENGTH) return null; // the dashboard is where it goes anyway
  return address;
}

/// The sign-in address for a person sent away from `path`; the plain one when there is no page to come back to.
export function loginPathFor(path: unknown): string {
  const safe = safeReturnTo(path);
  return safe ? `/login?next=${encodeURIComponent(safe)}` : "/login";
}

/// The request header in which the proxy puts the path and query being asked for, so a page that has to send the person to sign in knows which page it is.
export const RETURN_TO_HEADER = "x-return-to";
