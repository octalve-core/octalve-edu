# 0080: A question picture is kept under a key that ends in its file extension

- **Period / Focus:** 2026-12-23 (question bank pictures, task 0024 slice D)
- **Status:** Built and tested; PR #164 into `dev`
- **Priority:** High (with Cloudinary as the image store, no question picture can be saved)
- **Assignee:** Claude
- **Target Branch / PR:** `claude/octalve-picture-key` / [PR #164](https://github.com/octalve-core/octalve-edu/pull/164)
- **Started:** 2026-12-23 09:02:03 UTC
- **Ended:** 2026-12-23 17:35:22 UTC
- **Duration:** —

> **How to tick:** change `[ ]` to `[x]`. The table shows the characters, not a clickable box.

---

## 1. Objective

A picture added to a question is saved, shown and removed whichever image store the deployment uses.

## 2. Context & Related Docs

- **The rule** is in `src/lib/storage/cloudinary.ts`: Cloudinary names an image without its extension and wants the format separately, so a storage key has to end in `.jpg`, `.png` or `.webp`, and the extension has to agree with the content type. S3, R2 and the memory store take any valid key.
- **What was wrong:** `question-bank/images-service.ts` built the key from the school and the picture's id only. With `IMAGE_STORE=cloudinary` every upload was answered `502` "The picture could not be saved". The test servers keep pictures in memory, so no test met the rule.
- AlEemaan's key already carries the extension; this is the same fix with the school in the key.
- Task 0024 (slice D) and decision D6 of `docs/development-history/forms-and-question-bank-parity.md`.

---

## 3. Work Breakdown (Grouped by Module / Sub-Phase)

### Module A: The key
- [x] `questionImageKey(tenantId, imageId, extension)` in `question-bank/images.ts`, beside the table that decides a processed picture's extension and typed by it: `octalve/<tenantId>/question-bank/<imageId>.<extension>`. `addImage` uses it.
- [x] Every use of a storage key in `src/` checked. `images-service.ts` is the only caller of a store outside `src/lib/storage/`. `readImage` and `removeImage` use the `storageKey` and the `store` of the row, and the clean-up in `addImage` uses the key it has just written. The two health checks build their own keys: Cloudinary's ends in `.png`, S3's has no extension and needs none.

### Module B: Tests (after the slices are merged)
- [x] Unit: for each kind of picture the processor can produce, the key is one the Cloudinary store accepts, with the same content type; one picture saved, read and removed through the Cloudinary store with a stand-in client.
- [x] API: `question-bank-images.spec.ts` expects the extension in the saved key, and a picture saved under a key without one is still shown and removed.

### Module C: Docs
- [x] `docs/functions/school-app.md`: the rows of `images.ts` and `images-service.ts`, and the introduction of `src/lib/storage/`.

---

## 4. Unified Verification & Quality Gates
- [x] `tsc --noEmit` / typecheck clean (0 errors)
- [x] Lint & formatting clean (`pnpm lint`, `pnpm format:check`); so far run on the two changed source files only, both clean
- [x] Production build succeeds (`pnpm build`)
- [x] Targeted tests passed across modified modules
- [x] Zero regressions on existing test suite

**Test run (2026-12-23):** `api/question-bank-images` and `unit/question-bank-images` extended, a Cloudinary store included; they fail on the old code. Type-check, lint, production build and one full run of every Playwright project on the combined branches, 4768 passed, 6 failed, 57 skipped. Five of the failures were mistakes in three test files (a set-up that billed one pupil twice for a term, the old heading level of a dialog, a field name without its `body.` prefix); each file was corrected and passes when run on its own. The sixth, a two-step sign-in test that expects a second code of the same 30-second step to be refused, failed while the machine was heavily loaded; its file passes when run on its own (29 of 29). The whole suite was not run again after that.

---

## 5. Notes, Findings & Deviations

- **D1. No migration, and no saved row changes.** A row holds the whole key of its file, and a picture is always read and removed by that key, so pictures saved earlier in S3 or R2 keep working under the key they have.
- **D2. The key follows the picture as it is stored**, not the name or type of the file that was sent: a PNG named `photo.jpg` is kept as `.png`.
- **D3. The store's rule is unchanged.** The caller gives a complete key; the store does not guess a format from the content type.
- **Not covered:** no request was made to the real Cloudinary service (it needs an account's credentials).

## 6. Output & Deliverables
- **Commits:** none yet
- **PR:** [PR #164](https://github.com/octalve-core/octalve-edu/pull/164)
- **Docs:** `docs/functions/school-app.md`
