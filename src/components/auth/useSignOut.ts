"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { countUnsentPayments } from "@/lib/offline/indexed-db";
import { broadcastSignOut } from "./authChannel";

/// The one sign-out routine, shared by every place that offers it (the top-bar button, the
/// profile menu, the phone "More" sheet): ask the server to end the session, tell the other
/// tabs, and go to /login (the plain address: whoever signs in next here did not ask for this
/// page). A failure is reported, never swallowed, and leaves the person signed in — they must not
/// believe they signed out of a shared computer when they didn't.
/// With `userId`, a person who has payments on this device that are not in the school's records yet is told so first (`question`), and the next press signs them out: the payments stay on the
/// device, and only that person can send them.
export function useSignOut(userId?: string) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unsent, setUnsent] = useState(0);

  // The number told is only right until a payment is sent, removed or added: then the question is asked afresh.
  useEffect(() => {
    const ask = () => setUnsent(0);
    window.addEventListener("octalve-offline-sync-changed", ask);
    return () => window.removeEventListener("octalve-offline-sync-changed", ask);
  }, []);

  async function signOut() {
    setPending(true);
    setError(null);
    if (userId && unsent === 0) {
      // A browser store that cannot be read never keeps a person signed in.
      const count = await countUnsentPayments(userId).catch(() => 0);
      if (count > 0) {
        setUnsent(count);
        setPending(false);
        return;
      }
    }
    try {
      const res = await fetch("/api/v1/auth/logout", { method: "POST", credentials: "same-origin" });
      if (!res.ok) throw new Error(`logout failed: ${res.status}`);
      broadcastSignOut();
      router.replace("/login");
      router.refresh();
    } catch {
      setPending(false);
      setError("Couldn't sign you out. Please try again.");
    }
  }

  const question =
    unsent === 0
      ? null
      : unsent === 1
        ? "1 payment you recorded on this device is not in the school's records yet. It stays on this device until you sign in here again."
        : `${unsent} payments you recorded on this device are not in the school's records yet. They stay on this device until you sign in here again.`;

  return { signOut, pending, error, question };
}
