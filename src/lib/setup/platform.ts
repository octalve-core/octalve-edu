import { hashPassword } from "@/lib/auth/password";
import { prisma } from "@/lib/db";
import { isSetupComplete } from "./status";

// The first platform administrator of an installation for several schools (task 0096, ADR 0016 as amended on 2026-12-24): made once, on an empty database, by the set-up page. What keeps it to once is
// decided inside the database, by `platform_first_admin` (migration 20261224210000): one request at a time, refused as soon as any account exists, and written to the platform's own log.

export type FirstPlatformAdmin = { ok: true; id: string } | { ok: false; reason: "ALREADY_SET_UP" };

const ALREADY: FirstPlatformAdmin = { ok: false, reason: "ALREADY_SET_UP" };

/// Whether the database raised this reason (the function names its refusals).
function raised(error: unknown, reason: string): boolean {
  const meta = typeof error === "object" && error !== null && "meta" in error ? JSON.stringify((error as { meta: unknown }).meta) : "";
  return `${error instanceof Error ? error.message : ""} ${meta}`.includes(reason);
}

export async function createFirstPlatformAdmin(person: { name: string; email: string; password: string }): Promise<FirstPlatformAdmin> {
  // Asked first, so that a set-up already done costs no password hash; the function asks again.
  if ((await isSetupComplete()) === true) return ALREADY;
  const passwordHash = await hashPassword(person.password);
  try {
    const [row] = await prisma.$queryRaw<
      { id: string }[]
    >`SELECT platform_first_admin(${person.name}, ${person.email}, ${passwordHash}) AS id`;
    return { ok: true, id: row.id };
  } catch (error) {
    if (raised(error, "platform_already_set_up")) return ALREADY;
    throw error;
  }
}
