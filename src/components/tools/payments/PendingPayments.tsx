"use client";

import { useEffect, useRef, useState } from "react";
import { LiveNotice, type Notice } from "@/components/academics/parts";
import { GENERIC_ERROR } from "@/components/auth/postJson";
import { useShell } from "@/components/shell/ShellProvider";
import { Button } from "@/components/ui/Button";
import { formatNaira } from "@/lib/finance/format";
import { claimPendingPayment, getPendingPayments, removePendingPayment, syncPendingPayments } from "@/lib/offline/indexed-db";
import { channelLabel, ownershipOf, takenAt, type PendingPaymentRecord } from "@/lib/offline/payment-queue";

const count = (n: number) => `${n} payment${n === 1 ? "" : "s"}`;

/// The payments kept in this browser for the school in view: the signed-in person's own, each with where it stands (a refused one with the reason), and those with no owner, which are sent only
/// after the person says they are theirs. Another person's are counted, not shown: they are that person's to send. Nothing is drawn when there are none.
/// Somebody with a role at each of several campuses sees those of all of them here, each with where it was taken: it is recorded in the role they took it in.
export function PendingPayments({ schoolCode, userId }: { schoolCode: string; userId: string }) {
  const { schools } = useShell();
  const [items, setItems] = useState<PendingPaymentRecord[]>([]);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    const load = () => {
      getPendingPayments(schoolCode)
        .then((kept) => {
          if (active) setItems(kept.sort((a, b) => a.createdAt - b.createdAt));
        })
        .catch(() => {});
    };
    load();
    window.addEventListener("octalve-offline-sync-changed", load);
    return () => {
      active = false;
      window.removeEventListener("octalve-offline-sync-changed", load);
    };
  }, [schoolCode]);

  /// Runs one change of the list. The row that was pressed may be gone afterwards, so focus goes to the box, which stays and holds the outcome.
  async function change(work: () => Promise<Notice>) {
    setBusy(true);
    setNotice(null);
    try {
      setNotice(await work());
    } catch {
      setNotice({ variant: "error", text: GENERIC_ERROR });
    }
    setBusy(false);
    setRemoving(null);
    boxRef.current?.focus();
  }

  async function send(only?: string): Promise<Notice> {
    const { synced, failed, stopped } = await syncPendingPayments(schoolCode, only);
    if (stopped) return { variant: "error", text: stopped };
    if (failed > 0) return { variant: "error", text: `${count(failed)} could not be recorded. The reason is with the payment below.` };
    if (synced > 0) return { variant: "success", text: `${count(synced)} recorded in the school's accounts.` };
    return {
      variant: "error",
      text: "There was nothing left to send. If a payment is still listed, reload the page: somebody else may have signed in here since.",
    };
  }

  const mine = items.filter((item) => ownershipOf(item, userId) === "mine");
  const unowned = items.filter((item) => ownershipOf(item, userId) === "unowned");
  const others = items.length - mine.length - unowned.length;
  const listed = [...mine, ...unowned];

  return (
    <div
      ref={boxRef}
      tabIndex={-1}
      role="group"
      aria-label="Payments kept on this device"
      className={items.length === 0 && !notice ? "sr-only" : "space-y-3 focus:outline-none"}
    >
      <LiveNotice notice={notice} />

      {listed.length > 0 && (
        <div className="rounded-xl border border-warn-line bg-surface text-xs">
          <div className="flex items-center justify-between gap-3 rounded-t-xl border-b border-warn-line bg-warn-bg px-3 py-2 text-warn-fg">
            <p className="font-semibold">{count(listed.length)} on this device, not in the school&apos;s accounts yet</p>
            {mine.some((item) => item.status !== "failed") && (
              <Button variant="secondary" className="shrink-0 text-xs" loading={busy} onClick={() => void change(() => send())}>
                Send now
              </Button>
            )}
          </div>

          <ul className="divide-y divide-line px-3">
            {listed.map((item) => {
              const isMine = ownershipOf(item, userId) === "mine";
              const whose = <span className="sr-only"> (the payment of {item.studentName})</span>;
              const where = takenAt(item, schools);
              return (
                <li key={item.id} className="space-y-1.5 py-3">
                  <p className="font-semibold text-fg">
                    {item.studentName} · {formatNaira(item.amount)}
                  </p>
                  <p className="text-fg-muted">
                    {item.invoiceNo} · Receipt {item.receiptNo} · {channelLabel(item.channel)} ·{" "}
                    {new Date(item.createdAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}
                  </p>
                  {where && <p className="text-fg-2">{where}</p>}
                  {!isMine ? (
                    <p className="text-fg-2">
                      This device did not note who took this payment. If it is yours, send it in your name; if it is already recorded,
                      remove it.
                    </p>
                  ) : item.status === "failed" ? (
                    <p className="font-medium text-danger-text">Not recorded: {item.errorMessage ?? "the payment was refused."}</p>
                  ) : (
                    <p className="text-fg-2">
                      {item.status === "syncing" ? "Sending…" : `Waiting to be sent.${item.errorMessage ? ` ${item.errorMessage}` : ""}`}
                    </p>
                  )}

                  {removing === item.id ? (
                    <div className="space-y-2">
                      <p role="alert" className="font-medium text-fg">
                        Remove this payment from this device? If it is not in the school&apos;s accounts, there will be no record of it.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="danger"
                          className="text-xs"
                          disabled={busy}
                          onClick={() =>
                            void change(async () => {
                              await removePendingPayment(item.id);
                              return { variant: "success", text: `The payment of ${item.studentName} was removed from this device.` };
                            })
                          }
                        >
                          Yes, remove it
                        </Button>
                        <Button
                          variant="secondary"
                          className="text-xs"
                          autoFocus
                          onClick={() => {
                            setRemoving(null);
                            boxRef.current?.focus();
                          }}
                        >
                          Keep it
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {!isMine && (
                        <Button
                          variant="secondary"
                          className="text-xs"
                          disabled={busy}
                          onClick={() =>
                            void change(async () => {
                              await claimPendingPayment(item.id, userId);
                              return send(item.id);
                            })
                          }
                        >
                          Send in my name{whose}
                        </Button>
                      )}
                      {isMine && item.status === "failed" && (
                        <Button variant="secondary" className="text-xs" disabled={busy} onClick={() => void change(() => send(item.id))}>
                          Try again{whose}
                        </Button>
                      )}
                      <Button variant="ghost" className="text-xs" disabled={busy} onClick={() => setRemoving(item.id)}>
                        Remove{whose}
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {others > 0 && (
        <p className="text-xs text-fg-muted">
          {count(others)} taken by somebody else on this device {others === 1 ? "waits" : "wait"} for them to sign in here.
        </p>
      )}
    </div>
  );
}
