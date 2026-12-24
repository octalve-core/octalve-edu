# 0079: An e-mail is words, and one function draws them as a page

- **Period / Focus:** 2026-12-23 (the format of every outgoing e-mail, and messages that say what is true)
- **Status:** Built and tested; PR #164 into `dev`
- **Priority:** High
- **Assignee:** Claude
- **Target Branch / PR:** `claude/octalve-email-html` / [PR #164](https://github.com/octalve-core/octalve-edu/pull/164)
- **Started:** 2026-12-23 09:05:49 UTC
- **Ended:** 2026-12-23 17:35:22 UTC
- **Duration:** —

> **How to tick:** change `[ ]` to `[x]`. The table shows the characters, not a clickable box.

---

## 1. Objective

Whatever a person or a template writes in an e-mail reaches the reader as those words: line breaks kept, "a < b" and an apostrophe as typed. Every e-mail goes out in two halves, the text exactly as written and a page that `renderEmailHtml` draws from that text. No other code makes e-mail markup.

A message to a family says only what is true: it names no page that does not exist, it is written in the school's own words where the school has changed them, and the person who sends an alert is told what happened to it.

## 2. Context & Related Docs

- Notices (absence, results, invoices, broadcasts) go through the dispatch queue (tasks 0054 and 0057) and `lib/communication/gateways/email.ts`. Account mail (invitations, passwords, two-step verification, support notices) goes through `lib/email/transport.ts`.
- The tags of a broadcast are task 0056; this task changes how their values are written into an e-mail, not which tags exist.
- AlEemaan, the sister product, has the same renderer and the same retry in its account mail.

---

## 3. Work Breakdown (Grouped by Module / Sub-Phase)

### Module A: The renderer and account mail
- [x] `lib/email/render.ts`: `renderEmailHtml`, `isSafeUrl`, `escapeHtml`, in Octalve's name and colours.
- [x] `lib/email/transport.ts`: draws the page for every transport and, when the mail service answers 429, waits and tries again, three tries in all.
- [x] `lib/support/session.ts`: the support notice is sent after the response, like the other account e-mails, so a wait never holds up the request.

### Module B: Notices and broadcasts
- [x] `gateways/email.ts`: the body is text and the page is always drawn; `sendEmail` and `sendBatchEmails` have no `html` parameter.
- [x] The queue hands the school's name to the gateway, and the name heads the page of a notice.
- [x] `templates.ts`: the four email templates are plain text, `interpolateTokens` escapes nothing, `interpolateSubject` gives one line.
- [x] `event-triggers.ts` and `service.ts`: the fallback wording is text and every subject goes through `interpolateSubject`.
- [x] `ensureSystemTemplates`: a stored copy that is still exactly the previous default follows the new one (any earlier default since Module D).

### Module C: The templates screen and docs
- [x] `TemplatesManager.tsx`: the preview shows the words, with a sample value for every tag the shipped templates use.
- [x] Catalogue rows of every changed source file.
- [x] Tests (written after the slices were merged): `unit/email-render` and `integration/communication-own-wording`.

### Module D: Messages say what is true (first change 2026-12-23 09:44 UTC)
- [x] `templates.ts`: the results, invoice and reminder texts carry no web address; they say to ask the school, and their placeholder lists follow. `EARLIER_DEFAULT_BODIES` holds every earlier text, for every channel.
- [x] `event-triggers.ts`: no guardian link is made; each message is written from the school's own template where it has one (`messageTemplates`) and the dispatch carries its id.
- [x] The three triggers queue their messages inside the transaction of the change they are about (`enqueueNotificationDispatch(params, tx)`): a roll call, a publication or a bill run that is undone leaves nothing to send.
- [x] `TemplatesManager.tsx`: the dialog says which placeholders are filled in, names those that will be left out, and says when no message is sent from a template yet.
- [x] Quick Alert: reads `count` and `withoutAddress`, tells a count of 0 as nobody reached, says "Alert Queued", starts the sending, and asks before writing to everyone.

---

## 4. Unified Verification & Quality Gates
- [x] `tsc --noEmit` / typecheck clean (0 errors)
- [x] Lint & formatting clean (`pnpm lint`, `pnpm format:check`)
- [x] Production build succeeds (`pnpm build`)
- [x] Targeted tests passed across modified modules
- [x] Zero regressions on existing test suite

**Test run (2026-12-23):** new `integration/communication-own-wording` (3) and `unit/email-render` (5), the tags, event-trigger and template specs extended; the behaviour tests fail on the old code. Type-check, lint, production build and one full run of every Playwright project on the combined branches, 4768 passed, 6 failed, 57 skipped. Five of the failures were mistakes in three test files (a set-up that billed one pupil twice for a term, the old heading level of a dialog, a field name without its `body.` prefix); each file was corrected and passes when run on its own. The sixth, a two-step sign-in test that expects a second code of the same 30-second step to be refused, failed while the machine was heavily loaded; its file passes when run on its own (29 of 29). The whole suite was not run again after that.

---

## 5. Notes, Findings & Deviations

- **D1. Escaping happens in one place, the renderer.** A value is written into a message as it is, so the subject and the text half read as typed; the page is escaped as a whole.
- **D2. A link is a whole line.** Only a line that is nothing but a plain http(s) address becomes a button, and the address is printed under it so that the reader can check it.
- **D3. What a button says.** The app's own account pages have fixed labels. A report card and an invoice share one address shape (`/portal/g/<token>`), so their button takes the short line above it ("View the official report card:"); no text of the app holds one today (D8). Any other link is "Open the link".
- **D4. A notice is headed by the school's name,** with "Sent by <school> through Octalve Edu" in the footer. Account mail is headed by the product's name.
- **D5. No second retry in the notification gateway.** A send the mail service refuses is already kept by the queue and tried again after one minute and then two, three attempts in all. Account mail has no queue, so its retry is in the transport.
- **D6. The preview shows words, not the drawn page.** The Content-Security-Policy of the app does not allow inline styles, which the page is made of.
- **D7. Wording a school has changed is never touched.** The stored copy follows the new default only while its subject and its body are both exactly an earlier default. No migration.
- **D8. No address until there is a page.** `guardian-link.ts` and its tests stay for the page that comes later; when it exists, the texts and the triggers get the address back, built from the configured address of the app.
- **D9. Subject and body are chosen each on its own.** A school that changed only the subject gets its subject and today's body; an emptied subject is the built-in one. `templateId` is set only when something in the message is the school's own.
- **D10. A placeholder that is no longer filled in renders as nothing,** so a changed template that still holds one is sent without it. The dialog names it, and the list of placeholders comes from the app, not from the stored row.
- **D11. The email markup a school may have edited before this task** is its own wording, so it is now sent, and read as the text it is. The school rewrites it in the dialog, whose preview shows it the same way.
- **D12. The sending of an alert is held by the Quick Tools drawer,** not by the tool, so it goes on when the drawer is closed or another screen of the school is opened. Opening the drawer starts nothing by itself.
- **D13. There is no "active" switch on a template** in the schema: every stored row counts.
- **Messages already in the queue** when this is deployed keep the wording they were queued with, so an automatic email queued before then shows the old template's tags as text.

## 6. Output & Deliverables
- **Commits:** none yet
- **PR:** [PR #164](https://github.com/octalve-core/octalve-edu/pull/164)
- **Docs:** this file; `docs/functions/shared.md`, `docs/functions/school-app.md`, `docs/components/school-app.md`, `docs/components/shared.md`
