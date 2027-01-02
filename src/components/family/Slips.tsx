"use client";

import { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/Button";
import type { Slip } from "@/lib/family/codes";

// The slips of access codes, on screen and printed (task 0108). A code is shown here once: closing loses it, and only a new one can be made.

const subscribe = () => () => {};

function SlipCard({ slip, signInAt }: { slip: Slip; signInAt: string }) {
  return (
    <li className="break-inside-avoid rounded-xl border border-line p-3 text-sm">
      <p className="break-words font-semibold">{slip.name}</p>
      <ul className="text-xs">
        {slip.pupils.map((pupil) => (
          <li key={pupil.admissionNo} className="break-words">
            {pupil.name}: admission number <span className="font-mono font-semibold">{pupil.admissionNo}</span>
          </li>
        ))}
      </ul>
      {slip.code ? (
        <>
          <p className="mt-2">
            Access code: <span className="font-mono text-lg font-bold tracking-wider">{slip.code}</span>
          </p>
          <p className="break-all text-xs">Sign in at {signInAt}</p>
          <p className="text-xs">For: {slip.term}. Keep it private: whoever has it can see what you see.</p>
        </>
      ) : (
        <p className="mt-2 text-xs">{slip.note}</p>
      )}
    </li>
  );
}

export function Slips({ slips, schoolCode }: { slips: Slip[]; schoolCode: string }) {
  const origin = useSyncExternalStore(
    subscribe,
    () => window.location.origin,
    () => "",
  );
  // The address is the school's own, never a campus post's.
  const signInAt = `${origin}/family/${schoolCode.split("~")[0]}`;
  return (
    <div className="space-y-3">
      <ul className="max-h-[50vh] space-y-2 overflow-y-auto text-fg" tabIndex={0} aria-label="Access slips">
        {slips.map((slip, i) => (
          <SlipCard key={i} slip={slip} signInAt={signInAt} />
        ))}
      </ul>
      <p className="text-xs text-fg-muted">Print or copy these now: a code is not shown again.</p>
      <Button type="button" variant="primary" onClick={() => window.print()}>
        Print
      </Button>
      {origin &&
        createPortal(
          <ul id="slip-print" aria-hidden="true">
            {slips.map((slip, i) => (
              <SlipCard key={i} slip={slip} signInAt={signInAt} />
            ))}
          </ul>,
          document.body,
        )}
    </div>
  );
}
