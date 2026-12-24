"use client";

import { Button } from "@/components/ui/Button";
import { AlertTriangleIcon } from "@/components/ui/icons";
import { brand } from "@/lib/brand";
import "./globals.css";

// The last resort: what is shown when the root layout, the signed-in shell or a page outside it breaks. It replaces the whole document, so it brings its own <html>, <body> and stylesheet, and
// asks nothing of the shell, the session or the database. Classes only: the Content-Security-Policy refuses an inline style, which is what Next's built-in page is drawn with. The theme is the
// default one (the cookie is read by the root layout, which is not here). It never prints the error's own words.
export default function GlobalError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col">
        <title>{`Something went wrong · ${brand.name}`}</title>
        <main className="flex flex-1 flex-col items-center justify-center px-4 py-12 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-danger-bg text-danger-icon">
            <AlertTriangleIcon className="h-7 w-7" />
          </span>
          <div role="alert" className="max-w-xl">
            <h1 className="mt-6 text-2xl font-bold tracking-tight text-fg">Something went wrong</h1>
            <p className="mt-2 text-base text-fg-muted">
              Try again. If you were saving something, check whether it was saved before you enter it a second time.
            </p>
          </div>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Button onClick={() => retry()}>Try again</Button>
            {/* A plain link on purpose: a full load keeps nothing of what broke. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a
              href="/"
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-line-strong bg-surface px-4 py-3 text-sm font-semibold text-fg transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              Go to the start page
            </a>
          </div>
          {error.digest && <p className="mt-6 text-xs text-fg-muted">If it keeps happening, report this code: {error.digest}</p>}
        </main>
      </body>
    </html>
  );
}
