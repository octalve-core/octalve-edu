import { startOfSchoolDay } from "@/lib/school-settings/school-day";

// The rules of the activity log screen (task 0109). Pure: no database.

export const HIDDEN = "hidden";
export const GONE_ACTOR_NAME = "Removed account";
/// Actors that are a part of the system and not anybody's account.
export const SYSTEM_ACTORS: Readonly<Record<string, string>> = { "system.paystack": "Online payment (Paystack)" };

const SECRET_NAME = /password|secret|token|hash|otp|recovery|accesscode/i;

/// A stored value with anything that looks like a secret replaced, however deep it sits. A secret is text (or a list or object of it): a yes/no or a number under such a
/// name is a setting and stays. No writer stores a secret today; this keeps a later one off the screen.
export function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, inner]) => [
      key,
      SECRET_NAME.test(key) && (typeof inner === "string" || (typeof inner === "object" && inner !== null)) ? HIDDEN : redact(inner),
    ]),
  );
}

/// "MEMBER_ADDED" is read as "Member added".
export function actionLabel(action: string): string {
  const words = action.replace(/_/g, " ").toLowerCase().trim();
  return words ? words[0]!.toUpperCase() + words.slice(1) : action;
}

/// A day as a date box gives it, and a real one: 2027-02-30 is not.
export function isCalendarDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const at = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === value;
}

const HALF_DAY_MS = 12 * 60 * 60 * 1000;

/// The instant a calendar day starts in the school's time zone.
function startOf(day: string, zone: string): Date {
  const noon = new Date(`${day}T12:00:00Z`);
  const start = startOfSchoolDay(noon, zone);
  // Far enough east, noon UTC is already the next day: ask again from the day's first UTC hour.
  const local = new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(start);
  return local > day ? startOfSchoolDay(new Date(noon.getTime() - HALF_DAY_MS), zone) : start;
}

const dayAfter = (day: string): string => new Date(new Date(`${day}T12:00:00Z`).getTime() + 2 * HALF_DAY_MS).toISOString().slice(0, 10);

/// The instants from the start of `from` to the end of `to`, both the school's own days. Undefined when neither is given. `zone` is a resolved time zone name.
export function dayRange(from: string | undefined, to: string | undefined, zone: string): { gte?: Date; lt?: Date } | undefined {
  if (!from && !to) return undefined;
  return { ...(from ? { gte: startOf(from, zone) } : {}), ...(to ? { lt: startOf(dayAfter(to), zone) } : {}) };
}
