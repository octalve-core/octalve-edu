"use client";

import { useState } from "react";
import { failureText } from "@/components/academics/useApi";
import { reasonOf, sendJson } from "@/components/auth/postJson";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import type { Slip } from "@/lib/family/codes";
import { Slips } from "./Slips";

// The access slips of one class (task 0108), for guardians or for pupils, whichever the school gives codes to.

export function ClassSlipsButton({
  schoolCode,
  armId,
  className: classLabel,
  guardians,
  students,
}: {
  schoolCode: string;
  armId: string;
  className: string;
  guardians: boolean;
  students: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [slips, setSlips] = useState<Slip[] | null>(null);
  const [busy, setBusy] = useState<"guardian" | "student" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  if (!guardians && !students) return null;

  async function make(kind: "guardian" | "student") {
    setBusy(kind);
    setProblem(null);
    const reply = await sendJson(`/api/v1/schools/${schoolCode}/academics/arms/${encodeURIComponent(armId)}/access-slips`, "POST", {
      for: kind,
    });
    setBusy(null);
    if (!reply.ok) return setProblem(failureText(reply.status, reasonOf(reply, "The slips couldn't be made.")));
    setSlips(reply.data as unknown as Slip[]);
  }

  return (
    <>
      <Button variant="secondary" onClick={() => (setSlips(null), setProblem(null), setOpen(true))}>
        Access slips…
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={`Access slips for ${classLabel}`}
        description="One code for each family or pupil without an e-mail account."
      >
        {slips ? (
          slips.length ? (
            <Slips slips={slips} schoolCode={schoolCode} />
          ) : (
            <p className="text-sm text-fg-muted">Nobody is in this class this term.</p>
          )
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-fg-muted">
              A pupil gets a new code, and the one before it stops. A guardian who already has a code for this term keeps it.
            </p>
            {problem && <Alert variant="error">{problem}</Alert>}
            <div className="flex flex-wrap gap-2">
              {guardians && (
                <Button loading={busy === "guardian"} disabled={busy !== null} onClick={() => void make("guardian")}>
                  Make guardians&apos; slips
                </Button>
              )}
              {students && (
                <Button variant="secondary" loading={busy === "student"} disabled={busy !== null} onClick={() => void make("student")}>
                  Make pupils&apos; slips
                </Button>
              )}
            </div>
          </div>
        )}
      </Dialog>
    </>
  );
}
