"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { schoolCodeOf } from "@/lib/tenant/address";

// Sends a broadcast's waiting messages in the background (task 0058). The database holds the queue; this only asks the server, again and again, to send "the next batch" and shows how far it
// got. It starts when a broadcast has just been queued, and when the Communication screen opens with messages due (a broadcast cut off by a closed tab or a lost connection). Two screens doing
// it at once is safe: the server hands each row to one call only. Same hook as AlEemaan's (task 0063), for this app's routes, with the "will be tried again" count its senders have.
// Quick Alert uses it too, held by the Quick Tools drawer; there only an alert just queued starts it (`resumeOnOpen: false`), so opening a screen does not.
// The queue is the SCHOOL's. Somebody who holds a role at each of several campuses (ADR 0019) can switch campus while an alert is being sent: it goes on, at the address it was started from,
// because at the other campus they may not be allowed to send. Another school starts from nothing.

export type Progress = { total: number; done: number; sent: number; failed: number; retrying: number };
export type PumpState =
  | { phase: "idle" }
  | ({ phase: "sending" } & Progress)
  /// `unreachable`: the server did not answer (or refused). `elsewhere`: it answered, but every call found nothing to claim, because another screen is sending the rest.
  | ({ phase: "paused"; reason: "unreachable" | "elsewhere" } & Progress)
  | ({ phase: "done"; firstError: string | null } & Progress);

const PAUSE_MS = 200;
const RETRY_MS = 2000;
const GIVE_UP_AFTER = 3;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type Batch = { claimed: number; sent: number; failed: number; retrying: number; remaining: number; firstError: string | null };

const queueUrl = (schoolCode: string) => `/api/v1/schools/${encodeURIComponent(schoolCode)}/communication/queue`;

async function nextBatch(schoolCode: string): Promise<Batch | null> {
  try {
    const res = await fetch(`${queueUrl(schoolCode)}/next`, { method: "POST" });
    if (!res.ok) {
      await res.text().catch(() => "");
      return null;
    }
    return (await res.json()).data as Batch;
  } catch {
    return null;
  }
}

async function dueCount(schoolCode: string): Promise<number> {
  try {
    const res = await fetch(queueUrl(schoolCode));
    if (!res.ok) {
      await res.text().catch(() => "");
      return 0;
    }
    return Number((await res.json()).data?.pending ?? 0);
  } catch {
    return 0;
  }
}

/// `address`: the place in view, as an address names it (lib/tenant/address.ts).
export function useQueuePump(address: string, { resumeOnOpen = true }: { resumeOnOpen?: boolean } = {}) {
  const schoolCode = schoolCodeOf(address);
  const [state, setState] = useState<PumpState>({ phase: "idle" });
  const running = useRef(false);
  /// More was queued while a call was under way: what that call says is left may not count it, so one more call is made.
  const more = useRef(false);
  const addressRef = useRef(address);
  const alive = useRef(true);

  const run = useCallback(async (start: Progress) => {
    if (running.current) {
      more.current = true;
      return;
    }
    running.current = true;
    const from = addressRef.current;
    const sameSchool = () => schoolCodeOf(addressRef.current) === schoolCodeOf(from);
    const totals = { ...start };
    let firstError: string | null = null;
    let failures = 0;
    let idle = 0;
    setState({ phase: "sending", ...totals });
    while (alive.current && sameSchool()) {
      more.current = false;
      const batch = await nextBatch(from);
      if (!alive.current || !sameSchool()) break;
      if (!batch) {
        failures += 1;
        if (failures >= GIVE_UP_AFTER) {
          setState({ phase: "paused", reason: "unreachable", ...totals });
          break;
        }
        await sleep(RETRY_MS);
        continue;
      }
      failures = 0;
      totals.sent += batch.sent;
      totals.failed += batch.failed;
      totals.retrying += batch.retrying;
      totals.done += batch.claimed;
      totals.total = Math.max(totals.total, totals.done + batch.remaining);
      firstError = firstError ?? batch.firstError;
      if (batch.remaining === 0 && !more.current) {
        setState({ phase: "done", firstError, ...totals });
        break;
      }
      // another screen is sending the rest: look again a few times, then stop
      idle = batch.claimed === 0 ? idle + 1 : 0;
      if (idle >= 5) {
        setState({ phase: "paused", reason: "elsewhere", ...totals });
        break;
      }
      setState({ phase: "sending", ...totals });
      await sleep(batch.claimed === 0 ? RETRY_MS : PAUSE_MS);
    }
    running.current = false;
  }, []);

  /// Carry on with whatever is due for this school (when the screen opens, and from "Try again").
  const resume = useCallback(async () => {
    const pending = await dueCount(addressRef.current);
    if (pending > 0 && alive.current) void run({ total: pending, done: 0, sent: 0, failed: 0, retrying: 0 });
  }, [run]);

  /// A broadcast has just been queued for `total` people: send it now.
  const begin = useCallback((progress: Progress) => void run(progress), [run]);

  useEffect(() => {
    addressRef.current = address;
  }, [address]);

  useEffect(() => {
    alive.current = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a new school starts from nothing, then looks for what is due
    setState({ phase: "idle" });
    if (resumeOnOpen) void resume();
    return () => {
      alive.current = false;
    };
  }, [schoolCode, resume, resumeOnOpen]);

  const dismiss = useCallback(() => setState({ phase: "idle" }), []);
  return { state, begin, resume, dismiss };
}
