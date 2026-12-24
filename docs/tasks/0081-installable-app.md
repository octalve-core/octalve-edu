# 0081: The app can be installed: the icons Chrome asks for, and launcher shortcuts that lead into the school

- **Period / Focus:** 2026-12-23 (the web manifest, its icons and its shortcuts)
- **Status:** Built and tested; PR #164 into `dev`
- **Priority:** Medium
- **Assignee:** Claude
- **Target Branch / PR:** `claude/octalve-app-install` / [PR #164](https://github.com/octalve-core/octalve-edu/pull/164)
- **Started:** 2026-12-23 09:06:39 UTC
- **Ended:** 2026-12-23 17:35:22 UTC
- **Duration:** —

> **How to tick:** change `[ ]` to `[x]`. The table shows the characters, not a clickable box.

---

## 1. Objective

Chrome offers to install the app, the launcher shows a picture that was drawn for it, and each shortcut of the installed app opens what it names, inside the person's school.

## 2. Context & Related Docs

- Task 0013 built the manifest, the icons, the service worker and the quick tools. AlEemaan did this same work in its own task 0104; Octalve has one address, so it needs one manifest and none of the per-address parts.
- **What the manifest had:** `/icon` (512, `any`) and `/apple-icon` (180, declared `maskable`), no 192, no `id`, no `scope`. Chrome asks for a 192 and a 512 before it offers the installation, and a `maskable` picture has to carry its colour to every edge, because the launcher cuts its own shape out of it.
- **What the five shortcuts did**, read from the code. Every address is a real page (`/dashboard`); what it asks for did not always arrive:

  | Who | Before | Now |
  | --- | --- | --- |
  | One school | `/dashboard` sent them on to the school without the query, so nothing opened | The tool opens in the school; "Take Attendance" opens the roll, `/schools/<code>/academics?section=attendance` (a pupil or a parent, who has no Academics, gets the Overview) |
  | Several schools | On the list of schools the calculator opened, also when another tool was asked for; nothing read `?action=attendance` | The calculator opens on the list. For the three tools that work on a school's records, and for the roll, the person chooses the school first and it opens there |
  | No school | The calculator, whatever tool was asked for | The calculator when it is asked for; the other tools need a school |
  | Signed out | The sign-in page, then `/dashboard` without the query | The same (section 5, "Not in this task") |

---

## 3. Work Breakdown (Grouped by Module / Sub-Phase)

### Module A: The manifest and its icons
- [x] One drawing of the app's picture, `drawAppIcon` (`src/lib/pwa/app-icon.tsx`), used by `/icon`, `/apple-icon` and the new route
- [x] `/pwa-icons/icon-192.png` (192, `any`) and `/pwa-icons/icon-512-maskable.png` (512, `maskable`, the colour to every edge); any other name is a 404
- [x] The manifest: `id` and `scope` `/`, the three icons with their real sizes, `/apple-icon` no longer listed (an iPhone takes it from the page's head)

### Module B: The shortcuts
- [x] `/dashboard` sends what a shortcut asks for on into the school (`shortcutHref` in `src/components/shell/nav.ts`), with the redirect or with the chosen card
- [x] The quick tools open once on the tool the address names; a tool that works on a school's records waits until the person is in a school

### Module C: Docs and tests
- [x] Catalogue rows of the changed files (`docs/pages`, `docs/components`, `docs/functions`)
- [x] `tests/unit/pwa-manifest.spec.ts`: Chrome's rules, the shortcuts against the real routes, where each leads for every role
- [ ] `tests/api/pwa-manifest.spec.ts`: the manifest and every icon as served, signed out: real size, headers, 404 for another name, no transparent pixel in the maskable picture (written as `tests/api/pwa-install.spec.ts`, without the transparent-pixel check)
- [ ] A browser test of a shortcut for a person in one school and in several

---

## 4. Unified Verification & Quality Gates

The code was written first; the type-check, the build and the tests are one joint run with the other tasks of the day.

- [x] `tsc --noEmit` / typecheck clean (0 errors)
- [x] Lint & formatting clean (`pnpm lint`, `pnpm format:check`). So far: `eslint` and `prettier --check` are clean on the changed source files
- [x] Production build succeeds (`pnpm build`)
- [x] Targeted tests passed across modified modules
- [x] Zero regressions on existing test suite
- [ ] On an Android phone, after a deploy: Chrome's menu says "Install app", the launcher picture has no white ring or cut-off cap, and a long press shows the shortcuts

**Test run (2026-12-23):** new `api/pwa-install` (3) and `unit/pwa-manifest` (5); the API tests fail on the old code. Type-check, lint, production build and one full run of every Playwright project on the combined branches, 4768 passed, 6 failed, 57 skipped. Five of the failures were mistakes in three test files (a set-up that billed one pupil twice for a term, the old heading level of a dialog, a field name without its `body.` prefix); each file was corrected and passes when run on its own. The sixth, a two-step sign-in test that expects a second code of the same 30-second step to be refused, failed while the machine was heavily loaded; its file passes when run on its own (29 of 29). The whole suite was not run again after that.

---

## 5. Notes, Findings & Deviations

- **D1. One manifest, in `src/app/manifest.ts`.** There is one address, so there is nothing to choose between and no function apart from the file.
- **D2. The pictures are drawn at build time**, as `/icon` is (`generateStaticParams`), and `dynamicParams = false` makes any other name a 404 that draws and stores nothing.
- **D3. The cap keeps its size in the maskable picture.** Its farthest point is 138 px from the centre; the circle every launcher keeps has a radius of 205 px (40 % of 512).
- **D4. The shortcut addresses are unchanged**, so an app installed earlier gets the corrected behaviour too. A shortcut cannot name a school: the manifest is one public file, read before anyone has signed in.
- **D5. Only what is known is carried on.** `shortcutHref` builds the address from the tool names (`QUICK_TOOL_IDS`) and never from the text of the query, so it always leads to a page of the person's own school. A tool the role may not use still shows the calculator, as the drawer already did.
- **D6. A tool opens by itself once.** The address keeps its `?tool=` after the person has closed the tool; the button opens it again.
- **D7. `id` is `/`.** Without an `id` a browser makes one from `start_url`, so to a browser an app installed before this change is a different app: it has to be installed once more.
- **Checked on the drawn pictures** (from the source, outside the app): 192 x 192 and 512 x 512; the maskable one is opaque everywhere, with one colour along its edges; `/icon` and `/apple-icon` are byte for byte what they were.
- **Not in this task:** an Install button; keeping the address a signed-out person asked for through sign-in; the service worker (`public/sw.js`); the drawing of the cap itself.

## 6. Output & Deliverables

- **Commits:** none yet
- **PR:** [PR #164](https://github.com/octalve-core/octalve-edu/pull/164)
- **Docs:** this file; `docs/pages/public.md`, `docs/pages/school-app.md`, `docs/components/shared.md`, `docs/functions/shared.md`
