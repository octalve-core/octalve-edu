import { Role, StandingState } from "@prisma/client";
import type { Tx } from "@/lib/tenant/for-tenant";
import type { TenantAuthContext } from "@/lib/auth/with-auth";
import { accessCodeSecret, hashCode, newCode, printedCode } from "./code";

// Giving and stopping access codes (task 0108, ADR 0020). A school's administrator for anybody; a campus administrator only for a family whose pupils are all at their campus. The code itself is
// answered once, by the call that makes it: nothing that can be read later holds it.

type TenantCtx = TenantAuthContext["tenant"];
export type CodeOwner = "guardian" | "student";
export const MAX_SLIPS = 100;

export type CodeFailure =
  "NOT_FOUND" | "OTHER_CAMPUSES" | "ARCHIVED" | "EXPELLED" | "HAS_ACCOUNT" | "CODES_OFF" | "NO_CURRENT_TERM" | "NO_PUPILS" | "NO_SECRET";

export type Slip = {
  kind: CodeOwner;
  name: string;
  /// Printed as two groups of four. Null where no code was made: `note` says why.
  code: string | null;
  pupils: { name: string; admissionNo: string }[];
  term: string | null;
  note: string | null;
};
export type CodeStatus = {
  /// Whether the school gives this kind of code at all.
  enabled: boolean;
  state: "none" | "code" | "account";
  code: { madeAt: string; term: string; current: boolean } | null;
};
type Result<T> = { ok: true; value: T } | { ok: false; reason: CodeFailure };
const refuse = (reason: CodeFailure): { ok: false; reason: CodeFailure } => ({ ok: false, reason });

const PUPIL = {
  id: true,
  campusId: true,
  firstName: true,
  lastName: true,
  admissionNo: true,
  archivedAt: true,
  userId: true,
  standing: true,
} as const;
const fullName = (p: { firstName: string; lastName: string }) => `${p.firstName} ${p.lastName}`;

type Owner = {
  id: string;
  userId: string | null;
  name: string;
  archived: boolean;
  expelled: boolean;
  campusId: string | null;
  /// The pupils the code would reach, archived ones left out.
  pupils: { name: string; admissionNo: string; campusId: string | null }[];
};

async function ownerOf(tx: Tx, tenantId: string, kind: CodeOwner, id: string): Promise<Owner | null> {
  if (kind === "student") {
    const row = await tx.studentRecord.findFirst({ where: { tenantId, id }, select: PUPIL });
    if (!row) return null;
    return {
      id: row.id,
      userId: row.userId,
      name: fullName(row),
      archived: row.archivedAt !== null,
      expelled: row.standing === StandingState.EXPELLED,
      campusId: row.campusId,
      pupils: [{ name: fullName(row), admissionNo: row.admissionNo, campusId: row.campusId }],
    };
  }
  const row = await tx.guardianRecord.findFirst({
    where: { tenantId, id },
    select: {
      id: true,
      userId: true,
      firstName: true,
      lastName: true,
      archivedAt: true,
      links: { where: { status: "APPROVED" }, select: { student: { select: PUPIL } }, orderBy: { createdAt: "asc" } },
    },
  });
  if (!row) return null;
  const pupils = row.links.map((link) => link.student).filter((pupil) => !pupil.archivedAt);
  return {
    id: row.id,
    userId: row.userId,
    name: fullName(row),
    archived: row.archivedAt !== null,
    expelled: false,
    campusId: null,
    pupils: pupils.map((pupil) => ({ name: fullName(pupil), admissionNo: pupil.admissionNo, campusId: pupil.campusId })),
  };
}

/// A code opens every pupil it reaches, so a campus administrator gives one only where all of them are at their campus.
function outOfReach(tenant: TenantCtx, owner: Owner): CodeFailure | null {
  if (tenant.role !== "CAMPUS_ADMIN") return null;
  const mine = owner.pupils.filter((pupil) => pupil.campusId === tenant.campusId);
  if (mine.length === 0) return "NOT_FOUND";
  return mine.length === owner.pupils.length ? null : "OTHER_CAMPUSES";
}

const enabledFor = async (tx: Tx, tenantId: string, kind: CodeOwner) => {
  const settings = await tx.schoolSettings.findUniqueOrThrow({ where: { tenantId } });
  return kind === "student" ? settings.accessCodesForStudents : settings.accessCodesForGuardians;
};
const currentTerm = (tx: Tx, tenantId: string) =>
  tx.academicPeriod.findFirst({
    where: { tenantId, isCurrent: true, archivedAt: null },
    select: { id: true, sessionId: true, label: true, session: { select: { label: true } } },
  });
const termText = (term: { label: string; session: { label: string } }) => `${term.label} ${term.session.label}`;

const isCodeAccount = async (tx: Tx, userId: string) =>
  Boolean((await tx.user.findUnique({ where: { id: userId }, select: { accessCodeOnly: true } }))?.accessCodeOnly);

const ownerWhere = (kind: CodeOwner, id: string) => (kind === "student" ? { studentId: id } : { guardianId: id });
const TARGET = { student: "StudentRecord", guardian: "GuardianRecord" } as const;

export async function codeStatus(tenant: TenantCtx, kind: CodeOwner, id: string): Promise<Result<CodeStatus>> {
  const { tenantId } = tenant;
  return tenant.run(async (tx) => {
    const owner = await ownerOf(tx, tenantId, kind, id);
    if (!owner) return refuse("NOT_FOUND");
    const barred = outOfReach(tenant, owner);
    if (barred) return refuse(barred);
    const enabled = await enabledFor(tx, tenantId, kind);
    if (owner.userId && !(await isCodeAccount(tx, owner.userId))) return { ok: true, value: { enabled, state: "account", code: null } };
    const code = await tx.accessCode.findFirst({
      where: { tenantId, revokedAt: null, ...ownerWhere(kind, id) },
      select: { createdAt: true, period: { select: { isCurrent: true, label: true, session: { select: { label: true } } } } },
    });
    return {
      ok: true,
      value: {
        enabled,
        state: code ? "code" : "none",
        code: code ? { madeAt: code.createdAt.toISOString(), term: termText(code.period), current: code.period.isCurrent } : null,
      },
    };
  });
}

/// A new code for one pupil or guardian. The one before it stops at once, and its sessions with it.
export async function makeCode(tenant: TenantCtx, actorUserId: string, kind: CodeOwner, id: string): Promise<Result<Slip>> {
  const { tenantId } = tenant;
  const secret = accessCodeSecret();
  if (!secret) return refuse("NO_SECRET");
  const code = newCode();
  const codeHash = await hashCode(code, tenantId, id, secret); // before the transaction: a slow hash holds no row locked
  return tenant.run(async (tx): Promise<Result<Slip>> => {
    // The record's row, locked, so two people making a code at once make one account and one live code.
    if (kind === "student") await tx.$queryRaw`SELECT "id" FROM "StudentRecord" WHERE "tenantId" = ${tenantId} AND "id" = ${id} FOR UPDATE`;
    else await tx.$queryRaw`SELECT "id" FROM "GuardianRecord" WHERE "tenantId" = ${tenantId} AND "id" = ${id} FOR UPDATE`;
    const owner = await ownerOf(tx, tenantId, kind, id);
    if (!owner) return refuse("NOT_FOUND");
    const barred = outOfReach(tenant, owner);
    if (barred) return refuse(barred);
    if (owner.archived) return refuse("ARCHIVED");
    if (owner.expelled) return refuse("EXPELLED");
    if (!(await enabledFor(tx, tenantId, kind))) return refuse("CODES_OFF");
    if (owner.userId && !(await isCodeAccount(tx, owner.userId))) return refuse("HAS_ACCOUNT");
    if (owner.pupils.length === 0) return refuse("NO_PUPILS");
    const term = await currentTerm(tx, tenantId);
    if (!term) return refuse("NO_CURRENT_TERM");

    let userId = owner.userId;
    if (!userId) {
      const user = await tx.user.create({ data: { name: owner.name, accessCodeOnly: true }, select: { id: true } });
      userId = user.id;
      await tx.tenantMembership.create({
        data: {
          tenantId,
          userId,
          role: kind === "student" ? Role.STUDENT : Role.PARENT,
          campusId: kind === "student" ? owner.campusId : null,
        },
      });
      const where = { tenantId, id, userId: null };
      if (kind === "student") await tx.studentRecord.updateMany({ where, data: { userId } });
      else await tx.guardianRecord.updateMany({ where, data: { userId } });
    }
    await tx.accessCode.updateMany({ where: { tenantId, revokedAt: null, ...ownerWhere(kind, id) }, data: { revokedAt: new Date() } });
    await tx.accessCode.create({
      data: { tenantId, userId, periodId: term.id, codeHash, createdByUserId: actorUserId, ...ownerWhere(kind, id) },
    });
    await tx.auditLog.create({
      data: {
        tenantId,
        actorUserId,
        action: "ACCESS_CODE_MADE",
        targetType: TARGET[kind],
        targetId: id,
        afterValue: { periodId: term.id },
      },
    });
    return {
      ok: true,
      value: {
        kind,
        name: owner.name,
        code: printedCode(code),
        pupils: owner.pupils.map(({ name, admissionNo }) => ({ name, admissionNo })),
        term: termText(term),
        note: null,
      },
    };
  });
}

/// Stops the code: nobody signs in with it again and its sessions end. A new one can be made at any time.
export async function stopCode(tenant: TenantCtx, actorUserId: string, kind: CodeOwner, id: string): Promise<Result<{ stopped: boolean }>> {
  const { tenantId } = tenant;
  return tenant.run(async (tx): Promise<Result<{ stopped: boolean }>> => {
    const owner = await ownerOf(tx, tenantId, kind, id);
    if (!owner) return refuse("NOT_FOUND");
    const barred = outOfReach(tenant, owner);
    if (barred) return refuse(barred);
    const done = await tx.accessCode.updateMany({
      where: { tenantId, revokedAt: null, ...ownerWhere(kind, id) },
      data: { revokedAt: new Date() },
    });
    if (done.count > 0)
      await tx.auditLog.create({ data: { tenantId, actorUserId, action: "ACCESS_CODE_STOPPED", targetType: TARGET[kind], targetId: id } });
    return { ok: true, value: { stopped: done.count > 0 } };
  });
}

const SKIPPED: Record<CodeFailure, string> = {
  NOT_FOUND: "Not found.",
  OTHER_CAMPUSES: "Has children at another campus: the school's administrator gives this code.",
  ARCHIVED: "Archived.",
  EXPELLED: "Expelled.",
  HAS_ACCOUNT: "Signs in with an e-mail address and password.",
  CODES_OFF: "Codes are turned off.",
  NO_CURRENT_TERM: "No current term.",
  NO_PUPILS: "No pupil is linked.",
  NO_SECRET: "Codes are not set up on this server.",
};

/// The slips of one class: a code for each pupil, or for each pupil's main guardian (once, whatever the number of their children). A guardian who already holds a code for this term keeps it,
/// so a second class's slips do not stop the first's.
export async function classSlips(tenant: TenantCtx, actorUserId: string, classArmId: string, kind: CodeOwner): Promise<Result<Slip[]>> {
  const { tenantId } = tenant;
  if (!accessCodeSecret()) return refuse("NO_SECRET");
  const found = await tenant.run(async (tx) => {
    const arm = await tx.classArm.findFirst({
      where: { tenantId, id: classArmId },
      select: { classGroup: { select: { campusId: true } } },
    });
    if (!arm || (tenant.role === "CAMPUS_ADMIN" && arm.classGroup.campusId !== tenant.campusId)) return refuse("NOT_FOUND");
    if (!(await enabledFor(tx, tenantId, kind))) return refuse("CODES_OFF");
    const term = await currentTerm(tx, tenantId);
    if (!term) return refuse("NO_CURRENT_TERM");
    const enrolled = await tx.studentEnrollment.findMany({
      where: { tenantId, classArmId, sessionId: term.sessionId, status: "ACTIVE", student: { archivedAt: null } },
      select: {
        student: {
          select: {
            ...PUPIL,
            guardians: {
              where: { status: "APPROVED", guardian: { archivedAt: null } },
              orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
              take: 1,
              select: { guardianId: true },
            },
          },
        },
      },
      orderBy: [{ student: { lastName: "asc" } }, { student: { firstName: "asc" } }],
      take: MAX_SLIPS,
    });
    const owners: { id: string; pupil: string }[] = [];
    for (const { student } of enrolled) {
      const id = kind === "student" ? student.id : student.guardians[0]?.guardianId;
      if (!id) owners.push({ id: "", pupil: fullName(student) });
      else if (!owners.some((o) => o.id === id)) owners.push({ id, pupil: fullName(student) });
    }
    const held = await tx.accessCode.findMany({
      where: { tenantId, revokedAt: null, periodId: term.id, guardianId: { in: owners.map((o) => o.id) } },
      select: { guardianId: true },
    });
    return { ok: true as const, owners, held: new Set(held.map((h) => h.guardianId)), term: termText(term) };
  });
  if (!found.ok) return found;

  const slips: Slip[] = [];
  const blank = (name: string, note: string, pupils: Slip["pupils"] = []): Slip => ({ kind, name, code: null, pupils, term: null, note });
  for (const { id, pupil } of found.owners) {
    if (!id) {
      slips.push(blank(pupil, "No guardian is linked to this pupil."));
      continue;
    }
    if (kind === "guardian" && found.held.has(id)) {
      const owner = await tenant.run((tx) => ownerOf(tx, tenantId, kind, id));
      if (owner) slips.push(blank(owner.name, "Already has a code for this term. Make a new one from their record if it is lost.", owner.pupils.map(({ name, admissionNo }) => ({ name, admissionNo })))); // prettier-ignore
      continue;
    }
    const made = await makeCode(tenant, actorUserId, kind, id);
    if (made.ok) slips.push(made.value);
    else {
      const owner = await tenant.run((tx) => ownerOf(tx, tenantId, kind, id));
      slips.push(blank(owner?.name ?? pupil, SKIPPED[made.reason]));
    }
  }
  return { ok: true, value: slips };
}
