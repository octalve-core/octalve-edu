import { NETWORK_ERROR, RATE_LIMITED, SESSION_ENDED, reasonOf, type Reply } from "@/components/auth/postJson";
import { parseSchoolAddress, schoolCodeOf } from "@/lib/tenant/address";

// The rules of the payments kept in this browser until they can be sent (the storage is indexed-db.ts): whose they are, which are sent, what is sent and what an answer means. Pure: no
// storage, no network.

export interface PendingPaymentRecord {
  id: string;
  /// Who took the payment. Absent on a payment kept before this was stored: nobody's until a person says it is theirs, and never sent before that.
  userId?: string;
  /// Where it was taken, as an address names it (lib/tenant/address.ts): the school, and the campus of the role it was taken in when that is not the person's main role. It is sent to that address,
  /// so the role that took the money is the one that records it.
  schoolCode: string;
  invoiceId: string;
  studentId: string;
  studentName: string;
  invoiceNo: string;
  amount: number;
  /// One of the API's channels ("cash", "pos", "bank_transfer"). A payment kept by an earlier version has the same words in capitals: `apiChannel` reads both.
  channel: string;
  receiptNo: string;
  note?: string;
  createdAt: number;
  /// `pending`: waits to be sent. `syncing`: being sent. `failed`: the school's records refused it (`errorMessage`), and only a person sends it again.
  status: "pending" | "syncing" | "failed";
  errorMessage?: string;
}

export type PaymentChannel = "cash" | "pos" | "bank_transfer";

export const CHANNEL_LABELS: Record<PaymentChannel, string> = {
  cash: "Cash",
  pos: "POS terminal",
  bank_transfer: "Direct bank transfer",
};

/// The channel as the API spells it, whichever way it was stored.
export const apiChannel = (stored: string): string => stored.toLowerCase();

export const channelLabel = (stored: string): string => CHANNEL_LABELS[apiChannel(stored) as PaymentChannel] ?? stored;

export type Ownership = "mine" | "unowned" | "other";

export const ownershipOf = (item: PendingPaymentRecord, userId: string): Ownership =>
  !item.userId ? "unowned" : item.userId === userId ? "mine" : "other";

/// Whether a payment was taken in the school an address is in, at whichever of its campuses.
export const isOfSchool = (item: Pick<PendingPaymentRecord, "schoolCode">, address: string): boolean =>
  schoolCodeOf(item.schoolCode) === schoolCodeOf(address);

/// Where a payment was taken, for somebody with more than one place in the school; null when there is nothing to tell apart. `places` are the person's own, as the shell has them.
export function takenAt(
  item: Pick<PendingPaymentRecord, "schoolCode">,
  places: readonly { address: string; campus: string | null }[],
): string | null {
  const place = places.find((one) => one.address === item.schoolCode);
  if (place) return place.campus ? `Taken at ${place.campus}.` : null;
  return parseSchoolAddress(item.schoolCode)?.campusId ? "Taken at a campus where you no longer have a role." : null;
}

/// Which kept payments are sent now: this person's, for this school, at whichever of its campuses they took them. A refused one is left out unless it is the one asked for (`only`), so the same
/// refusal is not repeated on every connection.
export function paymentsToSend(
  items: readonly PendingPaymentRecord[],
  { userId, schoolCode, only }: { userId: string; schoolCode: string; only?: string },
): PendingPaymentRecord[] {
  return items.filter(
    (item) => isOfSchool(item, schoolCode) && ownershipOf(item, userId) === "mine" && (only ? item.id === only : item.status !== "failed"),
  );
}

const SYNC_NOTE = "[Synced from offline receipt]";
/// The API's longest note, and the longest a person may type so that the words above still fit behind it.
const NOTE_MAX = 255;
export const TYPED_NOTE_MAX = NOTE_MAX - SYNC_NOTE.length - 1;

/// The body of `POST .../finance/invoices/[id]/manual-payment` for a kept payment.
export const manualPaymentBody = (item: PendingPaymentRecord) => ({
  amount: item.amount,
  channel: apiChannel(item.channel),
  receiptNo: item.receiptNo,
  note: item.note ? `${item.note.slice(0, TYPED_NOTE_MAX)} ${SYNC_NOTE}` : SYNC_NOTE,
});

/// What an answer means for the payment that was sent. `waiting`: the payment itself was not judged (no connection, the session ended, too many requests, a server fault), so it is sent again
/// later; `stop` says the next one would get the same answer. `refused`: the school's records will not take it as it is, and a person has to look at it.
export type SendOutcome = { kind: "recorded" } | { kind: "waiting"; reason: string; stop: boolean } | { kind: "refused"; reason: string };

export function sendOutcome(reply: Reply): SendOutcome {
  if (reply.ok) return { kind: "recorded" };
  if (reply.status === 0) return { kind: "waiting", reason: NETWORK_ERROR, stop: true };
  if (reply.status === 401) return { kind: "waiting", reason: SESSION_ENDED, stop: true };
  if (reply.status === 429) return { kind: "waiting", reason: RATE_LIMITED, stop: true };
  if (reply.status >= 500) return { kind: "waiting", reason: "The server could not record it just now.", stop: false };
  if (reply.status === 404) return { kind: "refused", reason: "The invoice was not found, or you may not record a payment on it." };
  const reason = reasonOf(reply, "The payment was refused.");
  // A payment whose answer was lost on the way back is on the invoice already, under this receipt number.
  if (reply.status === 409) return { kind: "refused", reason: `${reason} If this payment is already on the invoice, remove it here.` };
  return { kind: "refused", reason };
}
