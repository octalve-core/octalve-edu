import { z } from "zod";
import { Permission, Role } from "@prisma/client";
import { fail } from "@/lib/api/envelope";
import { STAFF_HOLD_MESSAGE } from "@/lib/standing/rules";
import { POST_ROLES, type PostFailure } from "./posts";
import type { MemberFailure } from "./service";

// The HTTP face of the members/invitations rules: one place that turns a refusal into a status, a stable `code` and words a
// person can act on. The unknown-person and wrong-school cases share ONE answer (NOT_FOUND) — see service.ts.

export const ROLES = Object.values(Role) as [Role, ...Role[]];

/// A path parameter that cannot be an id of ours is the same "no such thing" as one that merely does not exist.
export const isPlausibleId = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(value);

export const emailField = z
  .string({ error: "Enter an email address." })
  .trim()
  .max(254, "That email address is too long.")
  .email("Enter a valid email address.")
  .toLowerCase();

export const roleField = z.enum(ROLES, { error: "Choose a role." });
export const PERMISSIONS = Object.values(Permission) as [Permission, ...Permission[]];
/// The full desired set of permissions: real values only, at most one of each (a duplicate is a client bug, refused rather than merged).
export const permissionsField = z
  .array(z.enum(PERMISSIONS, { error: "Choose from the listed permissions." }), { error: "Give a list of permissions." })
  .max(PERMISSIONS.length)
  .refine((list) => new Set(list).size === list.length, "Give each permission once.");
export const campusIdField = z.string().min(1).max(64);

export const notFound = (what: string) => fail(`No such ${what}.`, 404, "NOT_FOUND");

export function memberFailure(reason: MemberFailure): Response {
  switch (reason) {
    case "NOT_FOUND":
      return notFound("member");
    case "SELF":
      return fail("You can't change your own access here. Ask another administrator.", 409, "SELF");
    case "LAST_ADMIN":
      return fail("This is the school's last administrator. Make someone else an administrator first.", 409, "LAST_ADMIN");
    case "INVALID_CAMPUS":
      return fail("Choose one of this school's campuses.", 400, "VALIDATION", [
        { path: "body.campusId", message: "Choose one of this school's campuses." },
      ]);
    case "PERMISSIONS_NOT_APPLICABLE":
      return fail("Extra permissions can only be given to teaching and non-teaching staff.", 400, "VALIDATION", [
        { path: "body.permissions", message: "Extra permissions can only be given to teaching and non-teaching staff." },
      ]);
    case "DEACTIVATED":
      return fail("This person is deactivated. Reactivate them first.", 409, "DEACTIVATED");
    case "ADMIN_ONLY":
      return fail("Only a school administrator can do that.", 403, "FORBIDDEN");
    case "CAMPUS_REQUIRED":
      return fail("A campus administrator needs a campus. Choose one.", 400, "VALIDATION", [
        { path: "body.campusId", message: "Choose the campus they will administer." },
      ]);
    case "WORKS_ELSEWHERE":
      return fail("They also work elsewhere in the school, so only a school administrator can do that.", 403, "WORKS_ELSEWHERE");
    case "POST_AT_CAMPUS":
      return fail("They already have a role at that campus. End that role first, then make it their main campus.", 409, "POST_AT_CAMPUS", [
        { path: "body.campusId", message: "They already have a role at this campus." },
      ]);
    case "SUSPENDED":
    case "TERMINATED":
      return fail(STAFF_HOLD_MESSAGE[reason], 409, reason);
  }
}

/// What a school administrator asks for on "Campuses and roles": each campus once, `role: null` to end the role there.
export const postChangesField = z
  .array(
    z.strictObject({
      campusId: campusIdField,
      role: z.enum(POST_ROLES, { error: "Choose Campus administrator, Teaching staff or Non-teaching staff." }).nullable(),
      permissions: permissionsField.optional(),
    }),
  )
  .min(1, "Name at least one campus.")
  .max(50)
  .refine((list) => new Set(list.map((change) => change.campusId)).size === list.length, "Name each campus once.");

export function postFailure(reason: PostFailure, index?: number): Response {
  const at = (key: string, message: string) => (index === undefined ? undefined : [{ path: `body.posts.${index}.${key}`, message }]);
  switch (reason) {
    case "NOT_FOUND":
    case "SELF":
    case "DEACTIVATED":
    case "ADMIN_ONLY":
      return memberFailure(reason);
    case "NO_SUCH_POST":
      return notFound("role at that campus");
    case "HAS_EVERY_CAMPUS":
      return fail("An administrator already has every campus, so there is no role to give at one.", 409, "NOT_STAFF");
    case "NOT_STAFF":
      return fail("Only staff can have a role at another campus. Change their main role first.", 409, "NOT_STAFF");
    case "PROOF_NEEDED": {
      const message = "Confirm with your password or your authenticator code to make someone a campus administrator.";
      return fail(message, 400, "PROOF_NEEDED", [{ path: "body.stepUp.value", message }]);
    }
    case "INVALID_CAMPUS": {
      const message = "Choose one of this school's campuses.";
      return fail(message, 400, "VALIDATION", at("campusId", message));
    }
    case "MAIN_CAMPUS": {
      const message = "That is their main campus. Change the role they have there with Edit.";
      return fail(message, 409, "MAIN_CAMPUS", at("campusId", message));
    }
    case "PERMISSIONS_NOT_APPLICABLE": {
      const message = "Extra permissions can only be given to teaching and non-teaching staff.";
      return fail(message, 400, "VALIDATION", at("permissions", message));
    }
  }
}
