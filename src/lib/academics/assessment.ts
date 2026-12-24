import type { Prisma } from "@prisma/client";
import type { Tx } from "@/lib/tenant/for-tenant";
import type { TenantAuthContext } from "@/lib/auth/with-auth";
import { cleanName, effectiveStatus } from "@/lib/academics/rules";
import { checkScheme, snapshotScheme, toHundredths, type SchemeProblem } from "@/lib/academics/scoring";
import { auditAcademic, refuse, type AcademicResult } from "@/lib/academics/sessions";

// Assessment schemes: how a mark is built (continuous-assessment components + the exam = a total), versioned so history cannot be rewritten
// (plan "Build design — Phase 1.0 and 1.1", decision 14). Edited in place only while UNLOCKED; `lockScheme` (called by Phase 1.4 the first time a
// result references one) freezes it — a database trigger then refuses every change to it and its components — and any later change is a NEW VERSION.

type TenantCtx = TenantAuthContext["tenant"];

export const SCHEME_NAME_MAX = 60;

export type ComponentView = { id: string; name: string; maxScore: number; sortOrder: number };
export type SchemeView = {
  id: string;
  classGroupId: string | null;
  classGroupName: string | null;
  name: string;
  totalMax: number;
  examMax: number;
  /// What the school calls the exam part (task 0048); null = the default, "Exam".
  examName: string | null;
  version: number;
  locked: boolean;
  supersedesId: string | null;
  /// The version that took this one's place, if any: such a scheme stays archived (task 0091).
  replacedByVersion: number | null;
  archived: boolean;
  components: ComponentView[];
};

const num = (value: { toString(): string }) => Number(value.toString());
const SCHEME_INCLUDE = {
  classGroup: { select: { name: true } },
  components: { orderBy: [{ sortOrder: "asc" }, { name: "asc" }] },
  successors: { select: { version: true }, orderBy: { version: "desc" }, take: 1 },
} satisfies Prisma.AssessmentSchemeInclude;
type SchemeRow = Prisma.AssessmentSchemeGetPayload<{ include: typeof SCHEME_INCLUDE }>;
const toScheme = (row: SchemeRow): SchemeView => ({
  id: row.id,
  classGroupId: row.classGroupId,
  classGroupName: row.classGroup?.name ?? null,
  name: row.name,
  totalMax: num(row.totalMax),
  examMax: num(row.examMax),
  examName: row.examName,
  version: row.version,
  locked: row.lockedAt !== null,
  supersedesId: row.supersedesId,
  replacedByVersion: row.successors[0]?.version ?? null,
  archived: row.archivedAt !== null,
  components: row.components.map((component) => ({
    id: component.id,
    name: component.name,
    maxScore: num(component.maxScore),
    sortOrder: component.sortOrder,
  })),
});

/// Which schemes this member may see: the school default, and those of class groups they may see (an ADMIN: all; others: school-wide groups and their own campus's).
function visibleTo(tenant: TenantCtx): Prisma.AssessmentSchemeWhereInput {
  if (tenant.role === "ADMIN") return {};
  const groupVisible: Prisma.ClassGroupWhereInput = {
    OR: [{ campusId: null }, ...(tenant.campusId ? [{ campusId: tenant.campusId }] : [])],
  };
  return { OR: [{ classGroupId: null }, { classGroup: groupVisible }] };
}
const findVisible = (tx: Tx, tenant: TenantCtx, id: string) =>
  tx.assessmentScheme.findFirst({ where: { id, tenantId: tenant.tenantId, ...visibleTo(tenant) }, include: SCHEME_INCLUDE });

const schemeLockKey = (tenantId: string) => `assessment-scheme:${tenantId}`;

/// The exclusive lock every scheme edit takes before it writes.
async function lockSchemes(tx: Tx, tenantId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${schemeLockKey(tenantId)}::text))`;
}

/// The SHARED form of the same lock, for a save of results (task 0032): any number of saves hold it together, a save waits for an edit that is in progress and an edit waits for the saves
/// in progress, so the scheme a save checks its marks against is the scheme it then locks. Held to the end of the transaction.
export async function shareSchemeLock(tx: Tx, tenantId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(hashtext(${schemeLockKey(tenantId)}::text))`;
}

export type SchemeInputComponents = readonly { name: unknown; maxScore: unknown }[];
type Parsed = {
  components: { name: string; maxScore: number; sortOrder: number }[];
  totalMax: number;
  examMax: number;
  examName: string | null;
};

/// The name a school gave the exam part, cleaned like a component's (runs of whitespace become one space, trimmed): null for "none given" (null, undefined or blank), and "" for something that is not text,
/// which `checkScheme` refuses. Whether it is 1 to 40 characters and free of a component's name is `checkScheme`'s.
function cleanExamName(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim() || null;
}

/// Cleans and validates the numbers and components of a scheme with the pure rule; the components keep the order they were given in (that is their sortOrder).
function parseScheme(input: {
  totalMax: unknown;
  examMax: unknown;
  examName: unknown;
  components: SchemeInputComponents;
}): { ok: true; value: Parsed } | { ok: false; detail: { problem: SchemeProblem; index?: number; sum?: number } } {
  const components = input.components.map((component, sortOrder) => ({
    name: typeof component.name === "string" ? component.name.replace(/\s+/g, " ").trim() : "",
    maxScore: component.maxScore as number,
    sortOrder,
  }));
  const examName = cleanExamName(input.examName);
  const bad = checkScheme({ totalMax: input.totalMax as number, examMax: input.examMax as number, examName, components });
  if (bad) return { ok: false, detail: bad };
  return { ok: true, value: { components, totalMax: input.totalMax as number, examMax: input.examMax as number, examName } };
}
const asRecord = (view: Pick<SchemeView, "name" | "totalMax" | "examMax" | "examName" | "components">) => ({
  name: view.name,
  totalMax: view.totalMax,
  examMax: view.examMax,
  examName: view.examName,
  components: view.components.map((component) => ({ name: component.name, maxScore: component.maxScore })),
});

// --- reads ----------------------------------------------------------------------------------------------------------------------

export async function listSchemes(
  tenant: TenantCtx,
  filters: { status: "live" | "archived" | "all"; classGroupId?: string },
  page: { skip: number; take: number },
): Promise<{ schemes: SchemeView[]; total: number }> {
  const where: Prisma.AssessmentSchemeWhereInput = {
    tenantId: tenant.tenantId,
    AND: [visibleTo(tenant)],
    ...(filters.classGroupId ? { classGroupId: filters.classGroupId } : {}),
    ...(filters.status === "live" ? { archivedAt: null } : {}),
    ...(filters.status === "archived" ? { archivedAt: { not: null } } : {}),
  };
  return tenant.run(async (tx) => {
    const [total, rows] = await Promise.all([
      tx.assessmentScheme.count({ where }),
      tx.assessmentScheme.findMany({
        where,
        include: SCHEME_INCLUDE,
        orderBy: [{ name: "asc" }, { version: "desc" }, { id: "asc" }],
        skip: page.skip,
        take: page.take,
      }),
    ]);
    return { schemes: rows.map(toScheme), total };
  });
}

export async function getScheme(
  tenant: TenantCtx,
  id: string,
): Promise<AcademicResult<{ scheme: SchemeView; snapshot: { json: string; sha256: string } }>> {
  return tenant.run(async (tx) => {
    const row = await findVisible(tx, tenant, id);
    if (!row) return refuse("NOT_FOUND");
    const scheme = toScheme(row);
    return { ok: true, scheme, snapshot: snapshotScheme(scheme) };
  });
}

// --- writes ---------------------------------------------------------------------------------------------------------------------

export async function createScheme(
  tenant: TenantCtx,
  actorUserId: string,
  input: {
    classGroupId?: string | null;
    name: unknown;
    totalMax?: unknown;
    examMax: unknown;
    examName?: unknown;
    components: SchemeInputComponents;
  },
): Promise<AcademicResult<{ scheme: SchemeView }>> {
  const name = cleanName(input.name, SCHEME_NAME_MAX);
  if (!name) return refuse("INVALID_NAME");
  const parsed = parseScheme({
    totalMax: input.totalMax === undefined ? 100 : input.totalMax,
    examMax: input.examMax,
    examName: input.examName,
    components: input.components,
  });
  if (!parsed.ok) return refuse("SCHEME_INVALID", parsed.detail);
  const classGroupId = input.classGroupId ?? null;
  const { tenantId } = tenant;
  return tenant.run(async (tx) => {
    if (classGroupId) {
      // a live class group of THIS school that this member may see; anything else is "no such class"
      const group = await tx.classGroup.findFirst({
        where: {
          id: classGroupId,
          tenantId,
          archivedAt: null,
          ...(tenant.role === "ADMIN" ? {} : { OR: [{ campusId: null }, ...(tenant.campusId ? [{ campusId: tenant.campusId }] : [])] }),
        },
        select: { id: true },
      });
      if (!group) return refuse("UNKNOWN_CLASS_GROUP");
    }
    await lockSchemes(tx, tenantId);
    if (await tx.assessmentScheme.findFirst({ where: { tenantId, classGroupId, archivedAt: null }, select: { id: true } }))
      return refuse("SCOPE_TAKEN");
    if (await tx.assessmentScheme.findFirst({ where: { tenantId, name, archivedAt: null }, select: { id: true } }))
      return refuse("NAME_TAKEN");
    const created = await tx.assessmentScheme.create({
      data: {
        tenantId,
        classGroupId,
        name,
        totalMax: parsed.value.totalMax,
        examMax: parsed.value.examMax,
        examName: parsed.value.examName,
      },
    });
    await tx.assessmentComponent.createMany({
      data: parsed.value.components.map((component) => ({ tenantId, schemeId: created.id, ...component })),
    });
    await auditAcademic(tx, tenantId, actorUserId, "AssessmentScheme", "ASSESSMENT_SCHEME_CREATED", created.id, undefined, {
      name,
      classGroupId,
      totalMax: parsed.value.totalMax,
      examMax: parsed.value.examMax,
      examName: parsed.value.examName,
      components: parsed.value.components.map((component) => ({ name: component.name, maxScore: component.maxScore })),
    });
    return {
      ok: true,
      scheme: toScheme(await tx.assessmentScheme.findUniqueOrThrow({ where: { id: created.id }, include: SCHEME_INCLUDE })),
    };
  });
}

/// Edits a scheme IN PLACE — only while it is unlocked and live. Anything not given stays as it was; the whole result is re-validated.
export async function updateScheme(
  tenant: TenantCtx,
  actorUserId: string,
  id: string,
  input: { name?: unknown; totalMax?: unknown; examMax?: unknown; examName?: unknown; components?: SchemeInputComponents },
): Promise<AcademicResult<{ scheme: SchemeView; changed: boolean }>> {
  const { tenantId } = tenant;
  return tenant.run(async (tx) => {
    const current = await findVisible(tx, tenant, id);
    if (!current) return refuse("NOT_FOUND");
    if (current.archivedAt) return refuse("ARCHIVED");
    if (current.lockedAt) return refuse("LOCKED");
    const before = toScheme(current);
    const name = input.name === undefined ? current.name : cleanName(input.name, SCHEME_NAME_MAX);
    if (!name) return refuse("INVALID_NAME");
    const parsed = parseScheme({
      totalMax: input.totalMax === undefined ? before.totalMax : input.totalMax,
      examMax: input.examMax === undefined ? before.examMax : input.examMax,
      examName: input.examName === undefined ? before.examName : input.examName,
      components: input.components ?? before.components,
    });
    if (!parsed.ok) return refuse("SCHEME_INVALID", parsed.detail);
    const after = {
      name,
      totalMax: parsed.value.totalMax,
      examMax: parsed.value.examMax,
      examName: parsed.value.examName,
      components: parsed.value.components.map((c) => ({ name: c.name, maxScore: c.maxScore })),
    };
    if (JSON.stringify(asRecord(before)) === JSON.stringify(after)) return { ok: true, scheme: before, changed: false };
    await lockSchemes(tx, tenantId);
    if (
      name !== current.name &&
      (await tx.assessmentScheme.findFirst({ where: { tenantId, name, archivedAt: null, id: { not: id } }, select: { id: true } }))
    )
      return refuse("NAME_TAKEN");
    await tx.assessmentScheme.update({
      where: { id },
      data: { name, totalMax: parsed.value.totalMax, examMax: parsed.value.examMax, examName: parsed.value.examName },
    });
    await tx.assessmentComponent.deleteMany({ where: { tenantId, schemeId: id } });
    await tx.assessmentComponent.createMany({
      data: parsed.value.components.map((component) => ({ tenantId, schemeId: id, ...component })),
    });
    await auditAcademic(tx, tenantId, actorUserId, "AssessmentScheme", "ASSESSMENT_SCHEME_UPDATED", id, asRecord(before), after);
    return {
      ok: true,
      scheme: toScheme(await tx.assessmentScheme.findUniqueOrThrow({ where: { id }, include: SCHEME_INCLUDE })),
      changed: true,
    };
  });
}

/// A change to a LOCKED scheme: copies it as version + 1 (with the given changes, if any), archives the one it supersedes, and links them.
/// An unlocked scheme is edited in place instead (`NOT_LOCKED`). One transaction; both audited.
export async function newSchemeVersion(
  tenant: TenantCtx,
  actorUserId: string,
  id: string,
  changes: { name?: unknown; totalMax?: unknown; examMax?: unknown; examName?: unknown; components?: SchemeInputComponents },
): Promise<AcademicResult<{ scheme: SchemeView }>> {
  const { tenantId } = tenant;
  return tenant.run(async (tx) => {
    const old = await findVisible(tx, tenant, id);
    if (!old) return refuse("NOT_FOUND");
    if (old.archivedAt) return refuse("ARCHIVED");
    if (!old.lockedAt) return refuse("NOT_LOCKED");
    const before = toScheme(old);
    const name = changes.name === undefined ? old.name : cleanName(changes.name, SCHEME_NAME_MAX);
    if (!name) return refuse("INVALID_NAME");
    const parsed = parseScheme({
      totalMax: changes.totalMax === undefined ? before.totalMax : changes.totalMax,
      examMax: changes.examMax === undefined ? before.examMax : changes.examMax,
      examName: changes.examName === undefined ? before.examName : changes.examName,
      components: changes.components ?? before.components,
    });
    if (!parsed.ok) return refuse("SCHEME_INVALID", parsed.detail);
    await lockSchemes(tx, tenantId);
    // checked BEFORE the first write: a refusal after it would commit the predecessor's archiving without a successor
    if (name !== old.name && (await tx.assessmentScheme.findFirst({ where: { tenantId, name, archivedAt: null }, select: { id: true } })))
      return refuse("NAME_TAKEN");
    // the predecessor leaves the "live" set FIRST, so the one-live-per-scope and unique-name indexes admit its successor
    const archived = await tx.assessmentScheme.updateMany({ where: { id, tenantId, archivedAt: null }, data: { archivedAt: new Date() } });
    if (archived.count !== 1) return refuse("WRONG_STATE"); // nothing was written yet
    const created = await tx.assessmentScheme.create({
      data: {
        tenantId,
        classGroupId: old.classGroupId,
        name,
        totalMax: parsed.value.totalMax,
        examMax: parsed.value.examMax,
        examName: parsed.value.examName,
        version: old.version + 1,
        supersedesId: id,
      },
    });
    await tx.assessmentComponent.createMany({
      data: parsed.value.components.map((component) => ({ tenantId, schemeId: created.id, ...component })),
    });
    await auditAcademic(
      tx,
      tenantId,
      actorUserId,
      "AssessmentScheme",
      "ASSESSMENT_SCHEME_NEW_VERSION",
      created.id,
      { supersedes: id, version: old.version, ...asRecord(before) },
      {
        version: old.version + 1,
        name,
        totalMax: parsed.value.totalMax,
        examMax: parsed.value.examMax,
        examName: parsed.value.examName,
        components: parsed.value.components.map((c) => ({ name: c.name, maxScore: c.maxScore })),
      },
    );
    return {
      ok: true,
      scheme: toScheme(await tx.assessmentScheme.findUniqueOrThrow({ where: { id: created.id }, include: SCHEME_INCLUDE })),
    };
  });
}

/// What a scheme that is still in use is used by, in the words of the refusal.
type SchemeUse = { classes: string[]; sessions: string[]; marks: number; locked: boolean; fallback: boolean };

/// What still depends on a scheme somebody wants to archive, or null when nothing does (task 0091). A result does not name its scheme, so the marks themselves are read: those BUILT FROM PARTS (every scheme
/// has parts; the one mark out of 100 of a school with no scheme has none) of the pupils of the classes that are entered under this scheme now.
///   - Another scheme would take over (a class's own scheme, while the school has a default): in use while this scheme, or the version it replaced, has been used and a session that is not over holds such marks.
///   - Nothing would take over: in use while any session that is not archived holds such marks, a closed one too (it can be reopened), so no class with marks is left without a scheme.
/// Called under the scheme lock, so a save of marks in progress has finished and the next one waits.
async function schemeUse(tx: Tx, tenantId: string, scheme: SchemeRow): Promise<SchemeUse | null> {
  const fallback =
    scheme.classGroupId !== null &&
    (await tx.assessmentScheme.findFirst({ where: { tenantId, classGroupId: null, archivedAt: null }, select: { id: true } })) !== null;
  if (fallback && scheme.lockedAt === null && scheme.supersedesId === null) return null;
  const [groups, allSessions] = await Promise.all([
    tx.classGroup.findMany({
      where: {
        tenantId,
        archivedAt: null,
        ...(scheme.classGroupId !== null ? { id: scheme.classGroupId } : { schemes: { none: { archivedAt: null } } }),
      },
      select: { id: true, name: true, campus: { select: { name: true } } },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }, { id: "asc" }],
    }),
    tx.academicSession.findMany({
      where: { tenantId, archivedAt: null },
      select: { id: true, label: true, status: true, closeAt: true },
      orderBy: [{ startDate: "desc" }, { id: "asc" }],
    }),
  ]);
  const sessions = fallback ? allSessions.filter((session) => effectiveStatus(session) !== "CLOSED") : allSessions;
  if (groups.length === 0 || sessions.length === 0) return null;
  // The pupil's class is their place in the period's own session; the statuses are those of a pupil who is, or finished, there (as on the report-cards list).
  const rows = await tx.$queryRaw<{ classGroupId: string; sessionId: string; marks: number }[]>`
    SELECT a."classGroupId", e."sessionId", count(*)::int AS marks
    FROM "Result" r
    JOIN "AcademicPeriod" p ON p."tenantId" = r."tenantId" AND p."id" = r."periodId" AND p."archivedAt" IS NULL
    JOIN "StudentEnrollment" e ON e."tenantId" = r."tenantId" AND e."studentId" = r."studentId" AND e."sessionId" = p."sessionId"
      AND e."status" IN ('ACTIVE', 'PROMOTED', 'REPEATED', 'ALUMNI')
    JOIN "ClassArm" a ON a."tenantId" = e."tenantId" AND a."id" = e."classArmId"
    WHERE r."tenantId" = ${tenantId}
      AND p."sessionId" = ANY(${sessions.map((session) => session.id)}::text[])
      AND a."classGroupId" = ANY(${groups.map((group) => group.id)}::text[])
      AND r."componentScores" IS NOT NULL AND r."componentScores" <> '[]'::jsonb
    GROUP BY a."classGroupId", e."sessionId"`;
  if (rows.length === 0) return null;
  const usedGroups = new Set(rows.map((row) => row.classGroupId));
  const usedSessions = new Set(rows.map((row) => row.sessionId));
  return {
    classes: groups.filter((group) => usedGroups.has(group.id)).map((g) => (g.campus ? `${g.name} (${g.campus.name})` : g.name)),
    // Two campuses may each have a session of the same name.
    sessions: [...new Set(sessions.filter((session) => usedSessions.has(session.id)).map((session) => session.label))],
    marks: rows.reduce((sum, row) => sum + row.marks, 0),
    locked: scheme.lockedAt !== null,
    fallback,
  };
}

/// Archives a scheme nothing uses. Refused (`SCHEME_IN_USE`, naming the classes, the sessions and the number of marks) while marks depend on it: a change to how marks are built is a new version, and a
/// class that has marks never moves to another way of building them by itself. Safe to repeat.
export async function archiveScheme(
  tenant: TenantCtx,
  actorUserId: string,
  id: string,
): Promise<AcademicResult<{ scheme: SchemeView; changed: boolean }>> {
  const { tenantId } = tenant;
  return tenant.run(async (tx) => {
    await lockSchemes(tx, tenantId); // before the read: a save in progress may be locking this scheme
    const current = await findVisible(tx, tenant, id);
    if (!current) return refuse("NOT_FOUND");
    if (current.archivedAt) return { ok: true, scheme: toScheme(current), changed: false };
    const use = await schemeUse(tx, tenantId, current);
    if (use) return refuse("SCHEME_IN_USE", use);
    const done = await tx.assessmentScheme.updateMany({ where: { id, tenantId, archivedAt: null }, data: { archivedAt: new Date() } });
    if (done.count !== 1) return refuse("WRONG_STATE");
    await auditAcademic(
      tx,
      tenantId,
      actorUserId,
      "AssessmentScheme",
      "ASSESSMENT_SCHEME_ARCHIVED",
      id,
      { archived: false },
      { archived: true },
    );
    return {
      ok: true,
      scheme: toScheme(await tx.assessmentScheme.findUniqueOrThrow({ where: { id }, include: SCHEME_INCLUDE })),
      changed: true,
    };
  });
}

/// Brings an archived scheme back for its class, or as the school's default (task 0091). Safe to repeat. Refused when it cannot be live again: a newer version took its place, its class is archived, its
/// class (or the school) already has another live scheme, or another live scheme has its name. Checked under the lock every scheme edit takes; marks already entered are not touched.
export async function restoreScheme(
  tenant: TenantCtx,
  actorUserId: string,
  id: string,
): Promise<AcademicResult<{ scheme: SchemeView; changed: boolean }>> {
  const { tenantId } = tenant;
  return tenant.run(async (tx) => {
    await lockSchemes(tx, tenantId);
    const current = await findVisible(tx, tenant, id);
    if (!current) return refuse("NOT_FOUND");
    const before = toScheme(current);
    if (!before.archived) return { ok: true, scheme: before, changed: false };
    const cannot = (problem: string, detail: Record<string, unknown> = {}) => refuse("SCHEME_CANNOT_RESTORE", { problem, ...detail });
    if (before.replacedByVersion !== null) return cannot("SCHEME_REPLACED", { version: before.replacedByVersion });
    const { classGroupId, name } = current;
    if (
      classGroupId !== null &&
      !(await tx.classGroup.findFirst({ where: { id: classGroupId, tenantId, archivedAt: null }, select: { id: true } }))
    )
      return cannot("CLASS_ARCHIVED");
    const holder = await tx.assessmentScheme.findFirst({ where: { tenantId, classGroupId, archivedAt: null }, select: { name: true } });
    if (holder) return cannot("SCOPE_TAKEN", { name: holder.name, className: before.classGroupName });
    if (await tx.assessmentScheme.findFirst({ where: { tenantId, name, archivedAt: null }, select: { id: true } }))
      return cannot("NAME_TAKEN", { name });
    const done = await tx.assessmentScheme.updateMany({ where: { id, tenantId, archivedAt: { not: null } }, data: { archivedAt: null } });
    if (done.count !== 1) return refuse("WRONG_STATE");
    await auditAcademic(
      tx,
      tenantId,
      actorUserId,
      "AssessmentScheme",
      "ASSESSMENT_SCHEME_RESTORED",
      id,
      { archived: true },
      { archived: false },
    );
    return {
      ok: true,
      scheme: toScheme(await tx.assessmentScheme.findUniqueOrThrow({ where: { id }, include: SCHEME_INCLUDE })),
      changed: true,
    };
  });
}

/// Locks a scheme — called (inside the caller's transaction) the first time a result references it. Idempotent; returns whether THIS call locked it.
/// From then on the database refuses any change to it or its components; a change is a new version. Phase 1.4 is its first caller.
export async function lockScheme(tx: Tx, tenantId: string, id: string): Promise<boolean> {
  const done = await tx.assessmentScheme.updateMany({ where: { id, tenantId, lockedAt: null }, data: { lockedAt: new Date() } });
  return done.count === 1;
}

/// The canonical snapshot (JSON + SHA-256) of a scheme as it is now — what a result stores when it locks the scheme.
export async function snapshotOfScheme(tx: Tx, tenantId: string, id: string): Promise<{ json: string; sha256: string } | null> {
  const row = await tx.assessmentScheme.findFirst({ where: { id, tenantId }, include: SCHEME_INCLUDE });
  return row ? snapshotScheme(toScheme(row)) : null;
}

export { toHundredths };
