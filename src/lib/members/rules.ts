import { Permission, type Role } from "@prisma/client";

/// Permissions are meaningful only on these roles (a CHECK constraint in the database says the same).
export const STAFF_ROLES: readonly Role[] = ["TEACHING_STAFF", "NON_TEACHING_STAFF"];
/// Levels a campus administrator may not create, change or remove (their own level and above), and never grant.
export const ADMIN_LEVEL_ROLES: readonly Role[] = ["ADMIN", "CAMPUS_ADMIN"];

const PERMISSION_ORDER = Object.values(Permission);
/// A canonical set: deduplicated, in enum order — so comparing two sets, auditing one and showing one are all the same string.
export const normalisePermissions = (list: readonly Permission[]): Permission[] =>
  PERMISSION_ORDER.filter((permission) => list.includes(permission));
