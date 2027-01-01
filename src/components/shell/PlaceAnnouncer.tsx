"use client";

import { useState } from "react";
import { ROLE_LABELS } from "@/lib/roles";
import { useShell } from "./ShellProvider";
import { placeName } from "./nav";

/// Tells a screen reader that the person has moved from one of their places to another. The page itself often looks and is called the same there (one overview to the next), so nothing else would
/// say it. Silent when a page first loads and on a move inside one place. Not `role="status"`: that is the page's own, for what an action did.
export function PlaceAnnouncer() {
  const { school } = useShell();
  const [at, setAt] = useState(school?.address ?? null);
  const [text, setText] = useState("");
  if (school && school.address !== at) {
    setAt(school.address);
    if (at !== null) setText(`You are now at ${placeName(school)}, as ${ROLE_LABELS[school.role]}.`);
  }
  return (
    <p aria-live="polite" className="sr-only">
      {text}
    </p>
  );
}
