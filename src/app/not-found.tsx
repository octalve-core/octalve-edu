import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangleIcon } from "@/components/ui/icons";

export const metadata: Metadata = { title: "Page not found" };

// The 404 view outside the signed-in shell: an address no page answers to, and `notFound()` on a public page. (Inside the shell it is (app)/not-found.tsx.) Written here rather than left to
// Next's built-in page, whose inline <style> the strict CSP refuses. `/` leads on from there: the dashboard for a signed-in person, the landing page for a visitor.
export default function NotFound() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center px-4 py-12 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-surface-2 text-fg-2">
        <AlertTriangleIcon className="h-7 w-7" />
      </span>
      <h1 className="mt-6 text-2xl font-bold tracking-tight text-fg">We couldn&apos;t find that page</h1>
      <p className="mt-2 max-w-xl text-base text-fg-muted">Check the address, or go back to the start page.</p>
      <Link
        href="/"
        className="mt-8 inline-flex min-h-11 items-center justify-center rounded-xl bg-brand-strong px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-brand-strong/25 transition-colors hover:bg-brand-strong-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        Go to the start page
      </Link>
    </main>
  );
}
