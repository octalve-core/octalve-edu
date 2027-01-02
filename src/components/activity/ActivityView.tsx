"use client";

import { useState, type FormEvent } from "react";
import { failureText, useApi } from "@/components/academics/useApi";
import { getJson } from "@/components/auth/postJson";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { SelectField } from "@/components/ui/SelectField";
import { TextField } from "@/components/ui/TextField";
import type { ActivityItem } from "@/lib/activity/service";

type Filters = { action: string; actor: string; from: string; to: string };
const NONE: Filters = { action: "", actor: "", from: "", to: "" };

type Page = { items: ActivityItem[]; actions?: { action: string; label: string }[] };

const address = (schoolCode: string, filters: Filters, after?: string) => {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) if (value.trim()) query.set(key, value.trim());
  if (after) query.set("after", after);
  const text = query.toString();
  return `/api/v1/schools/${schoolCode}/activity${text ? `?${text}` : ""}`;
};

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

export function ActivityView({ schoolCode }: { schoolCode: string }) {
  const [draft, setDraft] = useState<Filters>(NONE);
  const [applied, setApplied] = useState<Filters>(NONE);
  const path = address(schoolCode, applied);
  const { reply, error, fresh } = useApi(path);
  // The pages after the first, kept under the address they belong to so that a new search drops them.
  const [more, setMore] = useState<{ path: string; items: ActivityItem[]; next: string | null } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);

  const first = fresh && reply ? (reply.data as unknown as Page) : null;
  const extra = more && more.path === path ? more : null;
  const items = first ? [...first.items, ...(extra?.items ?? [])] : [];
  const next = extra ? extra.next : ((reply?.meta?.nextCursor as string | null | undefined) ?? null);

  // The kinds of action come with a first page; kept, so that the list of them does not empty while the next search is on its way.
  const actions = (reply?.data as unknown as Page | undefined)?.actions ?? [];

  async function loadMore() {
    if (!next) return;
    setLoadingMore(true);
    setMoreError(null);
    const answer = await getJson(address(schoolCode, applied, next));
    setLoadingMore(false);
    if (!answer.ok) return setMoreError(failureText(answer.status, answer.message));
    const page = answer.data as unknown as Page;
    setMore({ path, items: [...(extra?.items ?? []), ...page.items], next: (answer.meta?.nextCursor as string | null) ?? null });
  }

  function search(event: FormEvent) {
    event.preventDefault();
    setMore(null);
    setApplied(draft);
  }

  return (
    <div className="space-y-5">
      <form className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4" onSubmit={search} aria-label="Search the activity log">
        <SelectField
          label="Kind of action"
          value={draft.action}
          options={[{ value: "", label: "Every kind" }, ...actions.map((a) => ({ value: a.action, label: a.label }))]}
          onChange={(e) => setDraft({ ...draft, action: e.target.value })}
        />
        <TextField label="Person" value={draft.actor} maxLength={200} onChange={(e) => setDraft({ ...draft, actor: e.target.value })} />
        <TextField label="From" type="date" value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })} />
        <TextField label="To" type="date" value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} />
        <div className="flex gap-3 sm:col-span-2 lg:col-span-4">
          <Button type="submit" variant="primary">
            Search
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setDraft(NONE);
              setMore(null);
              setApplied(NONE);
            }}
          >
            Clear
          </Button>
        </div>
      </form>

      {error && <Alert variant="error">{error}</Alert>}
      <p role="status" className="text-sm text-fg-muted">
        {!first
          ? error
            ? ""
            : "Loading…"
          : items.length === 0
            ? "Nothing matches."
            : `${items.length} shown${next ? ", and there are more" : ""}.`}
      </p>

      {items.length > 0 && (
        <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
          {items.map((item) => (
            <li key={item.id} className="min-w-0 space-y-1 p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h2 className="text-sm font-semibold text-fg">{item.label}</h2>
                <time dateTime={item.at} className="text-xs text-fg-muted">
                  {when(item.at)}
                </time>
              </div>
              <p className="text-sm break-words text-fg-2">
                {item.actor}
                {item.target.name ? ` · ${item.target.name}` : ""}
              </p>
              {item.reason && <p className="text-sm break-words text-fg-muted">Reason: {item.reason}</p>}
              {(item.before !== null || item.after !== null) && (
                <details className="text-xs text-fg-muted">
                  <summary className="min-h-11 cursor-pointer py-3 font-semibold text-brand-fg">What changed</summary>
                  <dl className="space-y-2">
                    {item.before !== null && (
                      <div>
                        <dt className="font-semibold">Before</dt>
                        <dd className="break-all whitespace-pre-wrap">{JSON.stringify(item.before, null, 2)}</dd>
                      </div>
                    )}
                    {item.after !== null && (
                      <div>
                        <dt className="font-semibold">After</dt>
                        <dd className="break-all whitespace-pre-wrap">{JSON.stringify(item.after, null, 2)}</dd>
                      </div>
                    )}
                  </dl>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}

      {moreError && <Alert variant="error">{moreError}</Alert>}
      {first && next && (
        <Button type="button" variant="secondary" loading={loadingMore} onClick={loadMore}>
          Show more
        </Button>
      )}
    </div>
  );
}
