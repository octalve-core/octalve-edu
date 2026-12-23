"use client";

import Link from "next/link";
import { AlertTriangleIcon } from "@/components/ui/icons";
import { Button } from "@/components/ui/Button";

// What a page inside the signed-in shell shows when it breaks: the shell stays, and the person can try again or leave. It never prints the error's own words (they are for the log); `digest` is
// Next's short code for a server error, the same one the server log carries.
export default function PageError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <div className="mx-auto max-w-xl py-10 text-center sm:py-16">
      <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-danger-bg text-danger-icon">
        <AlertTriangleIcon className="h-7 w-7" />
      </span>
      <div role="alert">
        <h1 className="mt-6 text-2xl font-bold tracking-tight text-fg">Something went wrong on this page</h1>
        <p className="mt-2 text-base text-fg-muted">
          Try again. If you were saving something, check whether it was saved before you enter it a second time.
        </p>
      </div>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <Button onClick={() => retry()}>Try again</Button>
        <Link
          href="/dashboard"
          className="inline-flex min-h-11 items-center justify-center rounded-xl border border-line-strong bg-surface px-4 py-3 text-sm font-semibold text-fg transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          Go to your dashboard
        </Link>
      </div>
      {error.digest && <p className="mt-6 text-xs text-fg-muted">If it keeps happening, report this code: {error.digest}</p>}
    </div>
  );
}
