import type { Tx } from "@/lib/tenant/for-tenant";
import { actingRole, classesOfRole, type Actor } from "@/lib/tenant/acting";
import { normalizeLabel } from "@/lib/question-bank/labels";
import type { BankViewer } from "@/lib/question-bank/rules";

/// Everything `rules.ts` needs to know about the person asking, read fresh inside the transaction that changes anything: the role the request acts in (ADR 0019: the
/// active membership's, or that of the post it names, never both), whether they are the school's administrator (an active ADMIN membership), their reviewer rows, and the subjects they teach folded to keys.
///
/// "The subjects they teach" are the person's `StaffSubjectAssignment` rows reached through `StaffRecord.userId`. A `Subject` is a school-wide row with a free-text name, while the
/// bank's `subjectKey` is the normalised name, so a teacher's subjects are the distinct folded names of those rows, for the campus of their staff record (none = the whole
/// school); at a post, of the rows for that campus's classes and the whole school's, for that campus. An archived subject, or an archived staff record, counts as no subject.
///
/// Called inside a transaction when a decision is being taken, so a person removed or deactivated a moment ago is not trusted on a read from before.
export async function loadViewer(tx: Tx, actor: Actor): Promise<BankViewer> {
  const { tenantId, userId, postCampusId } = actor;
  const classGroup = await classesOfRole(tx, actor);
  const [acting, reviewerRows, assignments] = await Promise.all([
    actingRole(tx, actor),
    tx.questionBankReviewer.findMany({
      where: { tenantId, userId },
      select: { campusId: true, scope: true, subjectKey: true, isExamApprover: true },
    }),
    tx.staffSubjectAssignment.findMany({
      where: { tenantId, staffRecord: { userId, archivedAt: null }, subject: { archivedAt: null }, classArm: { classGroup } },
      select: { staffRecord: { select: { campusId: true } }, subject: { select: { name: true } } },
    }),
  ]);

  const seen = new Set<string>();
  const teaches: BankViewer["teaches"][number][] = [];
  for (const row of assignments) {
    const subjectKey = normalizeLabel(row.subject.name);
    if (!subjectKey) continue;
    const campusId = postCampusId ?? row.staffRecord.campusId;
    const id = `${campusId ?? ""}\u0000${subjectKey}`;
    if (seen.has(id)) continue;
    seen.add(id);
    teaches.push({ campusId, subjectKey });
  }

  return {
    userId,
    isSchoolAdmin: acting?.role === "ADMIN",
    memberships: acting ? [acting] : [],
    reviewerRows: reviewerRows.filter((row) => row.campusId === null || !acting?.campusId || row.campusId === acting.campusId),
    teaches,
  };
}
