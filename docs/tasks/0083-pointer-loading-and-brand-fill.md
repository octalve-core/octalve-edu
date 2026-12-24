# 0083: Small interface faults: the pointer, the loading state, and white text on the strong brand fill

- **Period / Focus:** 2026-12-23 (three small faults of the shared interface; AlEemaan, the sister product, already answers the first two)
- **Status:** Built and tested; PR #164 into `dev`
- **Priority:** Medium
- **Assignee:** Claude
- **Target Branch / PR:** `claude/octalve-press-and-load` / [PR #164](https://github.com/octalve-core/octalve-edu/pull/164)
- **Started:** 2026-12-23 08:56:51 UTC
- **Ended:** 2026-12-23 17:35:23 UTC
- **Duration:** —

> **How to tick:** change `[ ]` to `[x]`. The table shows the characters, not a clickable box.

---

## 1. Objective

What can be pressed looks like it, a press on a link is answered on the screen at once, and white text on the brand colour sits on the token the palette keeps for it.

## 2. What is wrong

1. **Pointer.** Tailwind 4's base styles leave a button with the arrow cursor. Only the few elements that carry a cursor class of their own show that they can be pressed.
2. **Loading.** No page has a loading state. After a press on a link the page being left stays on the screen, unchanged, until the server has the next one ready.
3. **Brand fill.** `Button.tsx` sets the rule: white text sits on `bg-brand-strong`, and hover darkens. Nine places in seven files used `bg-brand`, six of them with the hover state `bg-brand/90`, which lets the page through.

The measured contrast of white text (WCAG, from `brand.css` and `globals.css`; AA asks 4.5:1). `--brand` and `--brand-strong` are the same indigo in this product and do not change with the theme:

| Fill | Dark | Light |
| --- | --- | --- |
| `--brand` `#4f46e5` | 6.29 | 6.29 |
| `--brand-strong` `#4f46e5` | 6.29 | 6.29 |
| `--brand-strong-hover` `#4338ca` | 7.90 | 7.90 |
| `bg-brand/90` over the page (the former hover) | about 7 | about 5.2 |

So this was **not a contrast failure** here. The token still matters: `brand.css` is the file another brand replaces, and in AlEemaan's palette the plain brand colour is under 4.5:1 with white text while the strong one is over it.

## 3. Decisions

- **D1. One pointer rule in the base layer** of `globals.css`, the same as AlEemaan's: buttons, tabs, summaries, selects, checkboxes, radios, file pickers and the labels of checkboxes and radios show the pointer; a disabled control shows "not allowed". A cursor class on one element is in a later layer and still wins (`cursor-wait` on the sign-out button).
- **D2. The loading state is a boundary in the shell, not a `loading.tsx` file** (`components/shell/PageLoadingBoundary.tsx`, around the page area of `AppShell`). A loading file also wraps the first answer to an address: the server sends a 200 with the placeholder before the page has decided anything, and `forbidden()`, `notFound()` and `redirect()` can no longer set 403, 404 or 307. Every page here decides access itself, so all of them need their real status. The page the browser loaded is therefore drawn without a boundary; the boundary is there from the first move to another page, which has no status of its own.
- **D3. Keyed by the path**, as Next's own loading files are. A new page starts with the placeholder; a change of the query alone (`?section=`) keeps the page on the screen until its next state is ready. The placeholder shows at once for a link the browser has prefetched (in a production build every link on the screen: its route and its title, not its data), and otherwise with the first bytes of the server's answer. `next dev` does not prefetch.
- **D4. The placeholder** has the outline of a page (title and line, cards, a panel), says "Loading the page…" once in a polite `role="status"`, hides its blocks from a screen reader, pulses only under `motion-safe`, and takes the window to its top, where the new page starts. It is not marked `aria-busy`, which asks assistive technology to wait with the announcement.
- **D5. The scrollbar's width stays free in the signed-in app** (`scrollbar-gutter: stable`). The placeholder is shorter than most pages, so without it a desktop scrollbar would go and come back on every move, and the shell would move sideways with it.
- **D6. The logo tiles keep `bg-brand`** (`BrandMark`, `LandingPage`, `AuthShell`): they hold a picture, not text. So do the switch and the status dot, which hold nothing, and the pale tints (`bg-brand/10`).
- **D7. The attendance buttons lose their colour classes** instead of getting new ones: the primary `Button` already has the strong fill, the hover and the disabled look.

## 4. Not in this task

- **Pages outside the shell have no loading state:** `/`, `/login`, `/setup`, `/forgot-password`, `/reset-password`, `/accept-invite`, `/confirm-email`, `/verify`, `/verify/[code]`, `/q/[code]/[token]`, `/video-guide` and `/offline`. They have no shell to keep in place, and several answer with a redirect that needs its status.
- **The first page after sign-in** and every page opened from the address bar: the sign-in button and the browser show the progress of those.
- **Brand colour used as text** (`text-brand`) and the colours of the attendance states are other questions and are not changed.

**Test run (2026-12-23):** new `unit/shell-guards` (3) and `unit/pointer-cursor` (2); the three behaviour guards fail on the old code. Type-check, lint, production build and one full run of every Playwright project on the combined branches, 4768 passed, 6 failed, 57 skipped. Five of the failures were mistakes in three test files (a set-up that billed one pupil twice for a term, the old heading level of a dialog, a field name without its `body.` prefix); each file was corrected and passes when run on its own. The sixth, a two-step sign-in test that expects a second code of the same 30-second step to be refused, failed while the machine was heavily loaded; its file passes when run on its own (29 of 29). The whole suite was not run again after that.

## 5. Build record and tests

Written on the branch (base `fde9633`), before any test, as the maintainer asked for this batch:

- [x] The code of D1 to D7, the catalogue rows and this file.
- [x] `eslint` on the changed source files: 0 errors (2 warnings in `video-guide/page.tsx`, on lines this task does not touch). Prettier clean on the changed files.
- [x] `globals.css` compiled in memory with the project's Tailwind: the pointer rule is in the base layer and every class of the placeholder exists.
- [x] `PageLoadingBoundary` type-checked on its own, and run with the React that Next ships, outside the app: the server's first render holds no boundary and fails as a whole when a page calls `forbidden()`; on the client a move shows the placeholder at once and takes the window to its top, a change of the query does neither, and a page already in the browser's cache shows without it.
- [x] `tsc --noEmit` on the whole project, `pnpm build`.
- [x] Unit guards: the pointer rule; no white text on `bg-brand` outside the logo tiles; no `loading.*` file under `src/app`.
- [ ] Browser test: the placeholder while a slow page is on its way, the shell in place, the top of the window after a move from a scrolled page, reduced motion, a query-only link.
- [x] Existing specs: `tests/e2e` shell, responsive-and-a11y, theme, landing-screens, quick-tools, attendance, communication; `tests/api` landing-router, session-endpoints, tenant-boundary, csp and security-headers (status codes). (they ran in the full run)

**Not seen in a browser yet, and not claimed.** No migration, no environment change.
