import type { Prisma } from "@prisma/client";
import { cursorMeta, type Cursor } from "@/lib/api/pagination";
import { prisma } from "@/lib/db";
import { readSchoolTimeZone } from "@/lib/school-settings/read";
import type { Tx } from "@/lib/tenant/for-tenant";
import { actionLabel, dayRange, GONE_ACTOR_NAME, redact, SYSTEM_ACTORS } from "./rules";

// Reading a school's audit log (task 0109). The school's administrators only (the route's rule): a row carries no campus, so there is no campus view. Every read of the log is made
// through the school's own tenant context, so row-level security keeps it to this school. Nothing is written. Names only: no e-mail addresses.

export type ActivityFilters = { action?: string; actor?: string; from?: string; to?: string };

export type ActivityItem = {
  id: string;
  at: string;
  action: string;
  label: string;
  actor: string;
  /// The kind of record it is about, and the record's name where it is a person.
  target: { type: string; id: string; name: string | null };
  before: unknown;
  after: unknown;
  reason: string | null;
};

type School = { tenantId: string; run<T>(fn: (tx: Tx) => Promise<T>): Promise<T> };

/// The people in THIS school's log whose name holds the typed words. Looked for among those who appear in it, so a name typed here finds nobody from elsewhere.
async function actorIds(tx: Tx, tenantId: string, text: string): Promise<string[]> {
  const seen = (await tx.auditLog.groupBy({ by: ["actorUserId"], where: { tenantId } })).map((row) => row.actorUserId);
  const people = await prisma.user.findMany({
    where: { id: { in: seen }, name: { contains: text, mode: "insensitive" } },
    select: { id: true },
  });
  const system = seen.filter((id) => SYSTEM_ACTORS[id]?.toLowerCase().includes(text.toLowerCase()));
  return [...people.map((p) => p.id), ...system];
}

export async function listActivity(school: School, filters: ActivityFilters, page: { limit: number; take: number; after: Cursor | null }) {
  const { tenantId } = school;
  const { rows, actions, people, pupils, staff } = await school.run(async (tx) => {
    const where: Prisma.AuditLogWhereInput[] = [{ tenantId }];
    if (filters.action) where.push({ action: filters.action });
    if (filters.actor) where.push({ actorUserId: { in: await actorIds(tx, tenantId, filters.actor) } });
    const range = dayRange(filters.from, filters.to, await readSchoolTimeZone(tx, tenantId));
    if (range) where.push({ createdAt: range });
    if (page.after) {
      const { createdAt, id } = page.after;
      where.push({ OR: [{ createdAt: { lt: createdAt } }, { createdAt, id: { lt: id } }] });
    }
    const rows = await tx.auditLog.findMany({ where: { AND: where }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: page.take });

    const about = (type: string) => [...new Set(rows.filter((r) => r.targetType === type).map((r) => r.targetId))];
    const pupils = await tx.studentRecord.findMany({
      where: { tenantId, id: { in: about("StudentRecord") } },
      select: { id: true, firstName: true, lastName: true },
    });
    const staff = await tx.staffRecord.findMany({
      where: { tenantId, id: { in: about("StaffRecord") } },
      select: { id: true, firstName: true, lastName: true },
    });
    // The kinds of action there are, for the filter: asked for with the first page only.
    const actions = page.after
      ? undefined
      : (await tx.auditLog.groupBy({ by: ["action"], where: { tenantId }, orderBy: { action: "asc" } })).map((a) => ({
          action: a.action,
          label: actionLabel(a.action),
        }));
    // Accounts named by a row: who did it, and an account it was about.
    const ids = [...new Set([...rows.map((r) => r.actorUserId), ...about("User")])];
    const people = await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
    return { rows, actions, people, pupils, staff };
  });

  const { items, meta } = cursorMeta(rows, page.limit);
  const names = new Map<string, string>();
  for (const p of people) if (p.name) names.set(`User:${p.id}`, p.name);
  for (const p of pupils) names.set(`StudentRecord:${p.id}`, `${p.firstName} ${p.lastName}`);
  for (const p of staff) names.set(`StaffRecord:${p.id}`, `${p.firstName} ${p.lastName}`);

  const entries: ActivityItem[] = items.map((r) => ({
    id: r.id,
    at: r.createdAt.toISOString(),
    action: r.action,
    label: actionLabel(r.action),
    actor: SYSTEM_ACTORS[r.actorUserId] ?? names.get(`User:${r.actorUserId}`) ?? GONE_ACTOR_NAME,
    target: { type: r.targetType, id: r.targetId, name: names.get(`${r.targetType}:${r.targetId}`) ?? null },
    before: redact(r.beforeValue) ?? null,
    after: redact(r.afterValue) ?? null,
    reason: r.reason,
  }));

  return { items: entries, actions, meta };
}
