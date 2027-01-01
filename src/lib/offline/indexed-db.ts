import { GENERIC_ERROR, NETWORK_ERROR, SESSION_ENDED, getJson, sendJson } from "@/components/auth/postJson";
import { isOfSchool, manualPaymentBody, paymentsToSend, sendOutcome, type PendingPaymentRecord } from "./payment-queue";

// The version stays 1: a payment's owner is a field of the record, not an index, so a store made by an earlier version opens as it is and keeps every payment in it.
const DB_NAME = "octalve_offline_db";
const DB_VERSION = 1;
const STORE_NAME = "pending_payments";

export function isIndexedDbAvailable(): boolean {
  return typeof window !== "undefined" && "indexedDB" in window;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!isIndexedDbAvailable()) {
      reject(new Error("IndexedDB is not available in this environment"));
      return;
    }

    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
        store.createIndex("schoolCode", "schoolCode", { unique: false });
        store.createIndex("createdAt", "createdAt", { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function notifySyncChanged() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("octalve-offline-sync-changed"));
  }
}

/// Keeps a payment in this browser, under the person who took it.
export async function queueOfflinePayment(
  data: Omit<PendingPaymentRecord, "id" | "createdAt" | "status" | "errorMessage" | "userId"> & { userId: string },
): Promise<PendingPaymentRecord> {
  const db = await openDb();
  const record: PendingPaymentRecord = {
    ...data,
    id: `offline_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
    createdAt: Date.now(),
    status: "pending",
  };

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const req = store.add(record);

    req.onsuccess = () => {
      notifySyncChanged();
      resolve(record);
    };
    req.onerror = () => reject(req.error);
  });
}

/// Every payment kept in this browser, of one school (at whichever campus it was taken) or of all, whoever took it: the caller decides what to show (`ownershipOf`).
export async function getPendingPayments(schoolCode?: string): Promise<PendingPaymentRecord[]> {
  if (!isIndexedDbAvailable()) return [];
  try {
    const db = await openDb();
    return await new Promise<PendingPaymentRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();

      req.onsuccess = () => {
        const results = (req.result as PendingPaymentRecord[]) || [];
        if (schoolCode) {
          resolve(results.filter((r) => isOfSchool(r, schoolCode)));
        } else {
          resolve(results);
        }
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function removePendingPayment(id: string): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const req = store.delete(id);

    req.onsuccess = () => {
      notifySyncChanged();
      resolve();
    };
    req.onerror = () => reject(req.error);
  });
}

/// Changes one kept payment in a single transaction, and says whether it was there. A payment that is no longer there is left alone.
async function changePendingPayment(id: string, change: (record: PendingPaymentRecord) => void): Promise<boolean> {
  if (!isIndexedDbAvailable()) return false;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(id);

    req.onsuccess = () => {
      const record = req.result as PendingPaymentRecord | undefined;
      if (record) {
        change(record);
        const putReq = store.put(record);
        putReq.onsuccess = () => {
          notifySyncChanged();
          resolve(true);
        };
        putReq.onerror = () => reject(putReq.error);
      } else {
        resolve(false);
      }
    };
    req.onerror = () => reject(req.error);
  });
}

export function updatePendingPaymentStatus(id: string, status: PendingPaymentRecord["status"], errorMessage?: string): Promise<boolean> {
  return changePendingPayment(id, (record) => {
    record.status = status;
    if (errorMessage !== undefined) record.errorMessage = errorMessage;
  });
}

/// A person says that a payment with no owner is theirs to send. One that has an owner keeps it.
export function claimPendingPayment(id: string, userId: string): Promise<boolean> {
  return changePendingPayment(id, (record) => {
    if (!record.userId) record.userId = userId;
  });
}

/// How many payments this person took on this device are still not in the school's records, in any school.
export async function countUnsentPayments(userId: string): Promise<number> {
  return (await getPendingPayments()).filter((item) => item.userId === userId).length;
}

export type SyncResult = {
  synced: number;
  failed: number;
  /// Why the run ended early (no connection, the session ended...), in words for the person.
  stopped?: string;
};

let lastRun: Promise<unknown> = Promise.resolve();

/// Sends the kept payments of the signed-in person for this school, one after the other, each to the address it was taken at; with `only`, that one alone, a refused one included. One run at a time in a tab: the page load, the
/// connection coming back, the service worker and the button can all ask at once, and the next run then finds what the first has already sent gone.
export function syncPendingPayments(schoolCode: string, only?: string): Promise<SyncResult> {
  const run = lastRun.then(() => sendPayments(schoolCode, only));
  lastRun = run.catch(() => undefined);
  return run;
}

async function sendPayments(schoolCode: string, only?: string): Promise<SyncResult> {
  const kept = await getPendingPayments(schoolCode);
  // Nothing that could be sent: ask the server nothing (this runs on every page of a school).
  if (!kept.some((item) => item.userId && (only ? item.id === only : item.status !== "failed"))) return { synced: 0, failed: 0 };
  if (!navigator.onLine) return { synced: 0, failed: 0, stopped: NETWORK_ERROR };

  // The server says who is signed in NOW: a payment is recorded under the session that sends it, and another tab may have changed that since this page was drawn.
  const me = await getJson("/api/v1/auth/me");
  const userId = (me.data?.user as { id?: string } | undefined)?.id;
  if (!me.ok || !userId)
    return { synced: 0, failed: 0, stopped: me.status === 401 ? SESSION_ENDED : me.status === 0 ? NETWORK_ERROR : GENERIC_ERROR };

  let synced = 0;
  let failed = 0;
  let stopped: string | undefined;

  for (const item of paymentsToSend(kept, { userId, schoolCode, only })) {
    // Removed by the person, or sent from another tab, since the list was read: it is not sent.
    if (!(await updatePendingPaymentStatus(item.id, "syncing"))) continue;
    const outcome = sendOutcome(
      await sendJson(
        `/api/v1/schools/${item.schoolCode}/finance/invoices/${item.invoiceId}/manual-payment`,
        "POST",
        manualPaymentBody(item),
      ),
    );
    if (outcome.kind === "recorded") {
      await removePendingPayment(item.id);
      synced++;
    } else if (outcome.kind === "refused") {
      await updatePendingPaymentStatus(item.id, "failed", outcome.reason);
      failed++;
    } else {
      await updatePendingPaymentStatus(item.id, "pending", outcome.reason);
      stopped = outcome.reason;
      if (outcome.stop) break;
    }
  }

  return { synced, failed, stopped };
}
