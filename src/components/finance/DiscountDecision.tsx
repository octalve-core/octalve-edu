"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/TextField";
import { reasonOf, sendJson } from "@/components/auth/postJson";
import { failureText } from "@/components/academics/useApi";

// Approve or refuse one waiting discount (task 0107), for the school invoice and the program invoice screens. The API decides who may; this asks.

export function DiscountDecision({
  url,
  label,
  onDone,
}: {
  url: string;
  /// What is being decided, for the buttons' names: "the ₦2,500 discount".
  label: string;
  onDone: (result: { ok: boolean; message: string }) => void;
}) {
  const [refusing, setRefusing] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  async function decide(body: { decision: "approve" } | { decision: "refuse"; reason: string }) {
    setBusy(true);
    const reply = await sendJson(url, "POST", body);
    setBusy(false);
    const done = body.decision === "approve" ? "The discount was approved and taken off." : "The discount was refused.";
    onDone(
      reply.ok ? { ok: true, message: done } : { ok: false, message: failureText(reply.status, reasonOf(reply, "That didn't work.")) },
    );
  }

  if (!refusing)
    return (
      <div className="flex flex-wrap gap-2 print:hidden">
        <Button
          type="button"
          variant="primary"
          loading={busy}
          onClick={() => void decide({ decision: "approve" })}
          aria-label={`Approve ${label}`}
        >
          Approve
        </Button>
        <Button type="button" variant="secondary" disabled={busy} onClick={() => setRefusing(true)} aria-label={`Refuse ${label}`}>
          Refuse
        </Button>
      </div>
    );

  return (
    <form
      className="space-y-2 print:hidden"
      noValidate
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        if (reason.trim().length >= 3) void decide({ decision: "refuse", reason: reason.trim() });
      }}
    >
      <TextField
        label="Why is it refused?"
        value={reason}
        maxLength={255}
        hint="At least 3 characters"
        autoFocus
        onChange={(e) => setReason(e.target.value)}
      />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" loading={busy} disabled={reason.trim().length < 3}>
          Refuse the discount
        </Button>
        <Button type="button" variant="secondary" disabled={busy} onClick={() => setRefusing(false)}>
          Back
        </Button>
      </div>
    </form>
  );
}
