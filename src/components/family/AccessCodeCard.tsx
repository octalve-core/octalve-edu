"use client";

import { useEffect, useState } from "react";
import { failureText } from "@/components/academics/useApi";
import { getJson, reasonOf, sendJson } from "@/components/auth/postJson";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import type { CodeStatus, Slip } from "@/lib/family/codes";
import { Slips } from "./Slips";

// The access code of one pupil or guardian (task 0108): how it stands, a new one, stopping it. Shown to the school's administrators; the API decides.

export function AccessCodeCard({
  schoolCode,
  kind,
  id,
  name,
  onChanged,
}: {
  schoolCode: string;
  kind: "students" | "guardians";
  id: string;
  name: string;
  onChanged?: () => void;
}) {
  const url = `/api/v1/schools/${schoolCode}/people/${kind}/${encodeURIComponent(id)}/access-code`;
  const [status, setStatus] = useState<CodeStatus | null>(null);
  const [slip, setSlip] = useState<Slip | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void getJson(url, controller.signal).then((reply) => {
      if (controller.signal.aborted) return;
      setStatus(reply.ok ? (reply.data as unknown as CodeStatus) : null);
    });
    return () => controller.abort();
  }, [url, reload]);

  async function act(method: "POST" | "DELETE") {
    setBusy(true);
    setProblem(null);
    const reply = await sendJson(url, method);
    setBusy(false);
    if (!reply.ok) return setProblem(failureText(reply.status, reasonOf(reply, "That didn't work.")));
    if (method === "POST") setSlip(reply.data as unknown as Slip);
    setReload((n) => n + 1);
    onChanged?.();
  }

  // Nothing to say where codes are off and this person never had one, or signs in with a real account.
  if (!status || status.state === "account" || (!status.enabled && status.state === "none")) return null;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-fg-muted">
      <p>
        {status.state === "none" && "No access code."}
        {status.code &&
          (status.code.current ? `Access code for ${status.code.term}.` : `Access code ended (it was for ${status.code.term}).`)}
        {!status.enabled && " Codes are turned off, so it does not work."}
      </p>
      <div className="flex flex-wrap gap-2">
        {status.enabled && (
          <Button
            variant="secondary"
            loading={busy}
            aria-label={`${status.code ? "New" : "Make an"} access code for ${name}`}
            onClick={() => void act("POST")}
          >
            {status.code ? "New code" : "Make access code"}
          </Button>
        )}
        {status.code && (
          <Button variant="ghost" disabled={busy} aria-label={`Stop the access code of ${name}`} onClick={() => void act("DELETE")}>
            Stop code
          </Button>
        )}
      </div>
      {problem && (
        <Alert variant="error" className="w-full">
          {problem}
        </Alert>
      )}
      <Dialog open={slip !== null} onClose={() => setSlip(null)} title="Access code" description="The code before it has stopped.">
        {slip && <Slips slips={[slip]} schoolCode={schoolCode} />}
      </Dialog>
    </div>
  );
}
