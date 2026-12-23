import type { Tx } from "@/lib/tenant/for-tenant";
import { ITEM_SELECT, factsOf, type ItemRow } from "@/lib/question-bank/items-common";
import { staffMaySee } from "@/lib/question-bank/rules";
import { loadViewer } from "@/lib/question-bank/viewer";

/// The bank questions a person names as the source of their own work (a practice set, a quiz), by id. A copy carries the text and the answer, so only the questions the bank itself shows
/// that person count (`staffMaySee`, read in the caller's transaction). Null when any id is not one of them; the caller answers that as "no such question", the same for a hidden question as
/// for one that does not exist.
export async function bankSources(
  tx: Tx,
  params: { tenantId: string; userId: string; ids: readonly string[] },
): Promise<ReadonlyMap<string, ItemRow> | null> {
  const wanted = [...new Set(params.ids)];
  if (wanted.length === 0) return new Map();
  const rows = await tx.questionBankItem.findMany({ where: { tenantId: params.tenantId, id: { in: wanted } }, select: ITEM_SELECT });
  const viewer = await loadViewer(tx, params.tenantId, params.userId);
  const now = new Date();
  const shown = rows.filter((row) => staffMaySee(viewer, factsOf(row), now));
  return shown.length === wanted.length ? new Map(shown.map((row) => [row.id, row])) : null;
}
