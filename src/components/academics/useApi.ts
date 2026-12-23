"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { flushSync } from "react-dom";
import { NETWORK_ERROR, RATE_LIMITED, SESSION_ENDED, getJson, type Reply } from "@/components/auth/postJson";

export const failureText = (status: number, message?: string) =>
  status === 401
    ? SESSION_ENDED
    : status === 429
      ? RATE_LIMITED
      : status === 0
        ? NETWORK_ERROR
        : (message ?? "That didn't work. Please try again in a moment.");

/// Loads one URL and keeps the answer. `reload(true)` resolves when the new answer is IN THE DOM (so an action can wait for its own refresh
/// instead of guessing with a timer). `path = null` loads nothing. An answer to an earlier URL that arrives after the URL has changed is dropped. Until the new answer arrives the last one is
/// still in `reply` (a list keeps its rows while the next page loads): a screen that must not show it under a new choice compares it with the choice, as MarksPanel and AttendancePanel do, or
/// asks `fresh`, which says whether `reply` is the answer to the current `path`.
export function useApi(path: string | null): {
  reply: Reply | null;
  error: string | null;
  loading: boolean;
  fresh: boolean;
  reload: (flush?: boolean) => Promise<void>;
} {
  const [answered, setAnswered] = useState<{ path: string; reply: Reply } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const wanted = useRef(path);
  useEffect(() => {
    wanted.current = path;
  }, [path]);
  const load = useCallback(
    async (signal?: AbortSignal, flush = false) => {
      if (path === null) return;
      const answer = await getJson(path, signal);
      if (signal?.aborted || wanted.current !== path) return;
      const apply = () => {
        if (answer.ok) {
          setAnswered({ path, reply: answer });
          setError(null);
        } else {
          setError(failureText(answer.status, answer.message));
        }
      };
      if (flush) flushSync(apply);
      else apply();
    },
    [path],
  );
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);
  const reload = useCallback((flush = true) => load(undefined, flush), [load]);
  const reply = answered?.reply ?? null;
  return {
    reply,
    error,
    loading: reply === null && error === null && path !== null,
    fresh: answered !== null && answered.path === path,
    reload,
  };
}

/// After a change that may have removed the control that had focus (an archived row, the closed dialog's opener): wait until the list has
/// been refreshed — and is in the DOM — and only then, if focus has fallen to <body>, park it on the section's summary line. No timer.
export function useAfterChange(reload: () => Promise<void>): {
  summaryRef: RefObject<HTMLParagraphElement | null>;
  afterChange: () => Promise<void>;
} {
  const summaryRef = useRef<HTMLParagraphElement>(null);
  const afterChange = useCallback(async () => {
    await reload();
    if (!document.activeElement || document.activeElement === document.body) summaryRef.current?.focus();
  }, [reload]);
  return { summaryRef, afterChange };
}
