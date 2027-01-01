"use client";

import { useState } from "react";
import { NETWORK_ERROR, RATE_LIMITED, SESSION_ENDED, sendJson } from "@/components/auth/postJson";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { displayName, type Member } from "./model";

/// A campus administrator ends the role of somebody whose main role is elsewhere (ADR 0019): it says what ends and what stays.
export function EndRoleDialog({
  member,
  onClose,
  schoolCode,
  onDone,
}: {
  member: Member | null;
  onClose: () => void;
  schoolCode: string;
  /// `lessons`: how many lessons of that campus still name them.
  onDone: (member: Member, lessons: number) => void;
}) {
  return (
    <Dialog
      open={member !== null}
      onClose={onClose}
      title={member ? `End ${displayName(member)}’s role at ${member.campusName ?? "this campus"}?` : "End role"}
    >
      {member && <EndRoleBody key={member.userId} member={member} onClose={onClose} schoolCode={schoolCode} onDone={onDone} />}
    </Dialog>
  );
}

function EndRoleBody({
  member,
  onClose,
  schoolCode,
  onDone,
}: {
  member: Member;
  onClose: () => void;
  schoolCode: string;
  onDone: (member: Member, lessons: number) => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const campus = member.campusName ?? "this campus";

  async function confirm() {
    if (pending) return;
    setPending(true);
    setError(null);
    const reply = await sendJson(`/api/v1/schools/${schoolCode}/members/${member.userId}/posts/${member.campusId}`, "DELETE");
    setPending(false);
    if (reply.ok || reply.status === 404) return onDone(member, Number(reply.data?.lessons ?? 0)); // a role that is gone already is what was asked for
    if (reply.status === 401) setError(SESSION_ENDED);
    else if (reply.status === 429) setError(RATE_LIMITED);
    else if (reply.status === 0) setError(NETWORK_ERROR);
    else setError(reply.message ?? "We couldn't end their role. Please try again.");
  }

  return (
    <div className="space-y-4">
      <p className="text-sm leading-relaxed text-fg-2">
        They lose access to {campus} on their next request and keep the rest of their work at the school. The subjects they teach at{" "}
        {campus} are taken off them. Lessons stay on the timetable until you give them to somebody else. Nothing they did is deleted.
      </p>
      {error && <Alert variant="error">{error}</Alert>}
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button variant="ghost" onClick={onClose} disabled={pending} data-initial-focus>
          Cancel
        </Button>
        <Button variant="danger" onClick={confirm} loading={pending}>
          {pending ? "Ending…" : "End role"}
        </Button>
      </div>
    </div>
  );
}
