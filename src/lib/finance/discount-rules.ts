// When a discount waits for an administrator (task 0107). One rule for school invoices and program invoices, so the two cannot drift.

export type DiscountMode = "MANUAL_OVERRIDE" | "APPROVAL_REQUIRED";

/// The school's setting decides. A request may ask to wait where the school does not; it can never ask to skip the wait. An administrator's own discount never waits: they are the sign-off.
export const discountWaits = (school: DiscountMode, asked: DiscountMode | undefined, actorRole: string): boolean =>
  actorRole !== "ADMIN" && (school === "APPROVAL_REQUIRED" || asked === "APPROVAL_REQUIRED");

export const ALREADY_WAITING = "A discount for this invoice is already waiting for an administrator.";
export const NOT_YOUR_OWN = "Somebody else has to decide a discount that you asked for.";
export type DiscountDecision = { decision: "approve" } | { decision: "refuse"; reason: string };
