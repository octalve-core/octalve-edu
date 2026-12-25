import type { Page } from "@playwright/test";
import { expect } from "../support/fixtures";

/// Where a signed-in person lands: the front door sends someone with exactly one school straight into it
/// (`/schools/<code>`), a platform administrator with none to `/platform`, and everyone else stays on `/dashboard` (a picker, or "ask your administrator").
export const HOME_URL = /\/(dashboard|platform|schools\/[a-z0-9-]+)$/;

/// Alerts in the page's <main>. Next.js also renders its own (empty)
/// `<next-route-announcer role="alert">` outside <main>, so a bare
/// getByRole("alert") is ambiguous.
export const alerts = (page: Page) => page.getByRole("main").getByRole("alert");

/// The alert containing `text` (a page can show several, e.g. the HTTP warning plus an error).
export const alertWith = (page: Page, text: string | RegExp) => alerts(page).filter({ hasText: text });

export const emailField = (page: Page) => page.getByLabel("Email address", { exact: true });
export const passwordField = (page: Page) => page.getByLabel("Password", { exact: true });
export const signInButton = (page: Page) => page.getByRole("button", { name: "Sign in", exact: true });
/// The "Keep me signed in on this device" checkbox (unchecked by default).
export const keepSignedInBox = (page: Page) => page.getByLabel("Keep me signed in on this device");

export async function fillCredentials(page: Page, email: string, password: string) {
  await emailField(page).fill(email);
  await passwordField(page).fill(password);
}

/// `remember: true` ticks "Keep me signed in" first (a persistent cookie + the long policy);
/// the default leaves it as the screen does — unchecked (a session cookie + a 12-hour cap).
export async function signInThroughUi(page: Page, user: { email: string; password: string }, opts: { remember?: boolean } = {}) {
  await page.goto("/login");
  await fillCredentials(page, user.email, user.password);
  if (opts.remember) await keepSignedInBox(page).check();
  await signInButton(page).click();
  await expect(page).toHaveURL(HOME_URL, { timeout: 15_000 }); // a bcrypt compare and two server renders: past the default 5 s on a cold server of a busy machine
}

/// For a person with one school: signed in and on that school's page. `signInThroughUi` alone can resolve on /dashboard, before it has gone on to the
/// school, and a test about coming back to a page has to know which page the person was on.
export async function signInToSchool(page: Page, user: { email: string; password: string }) {
  await signInThroughUi(page, user);
  await expect(page).toHaveURL(/\/schools\/[a-z0-9-]+$/);
}

/// Resolves once React has hydrated the page: a button that is clickable but not yet hydrated swallows the click (the More sheet "never opens",
/// the account menu does nothing) - the cause of an intermittent failure in tests that click straight after sign-in. React attaches its props to
/// every hydrated DOM node under a `__reactProps$…` key, so the signal is a real one, not a sleep.
export async function waitForHydration(page: Page) {
  await page.waitForFunction(() => {
    const button = document.querySelector("button");
    return button !== null && Object.keys(button).some((key) => key.startsWith("__reactProps$"));
  });
}

/// Signs out through whatever this repo's signed-in screens offer: a "Sign out" button in the header
/// (Octalve Edu, until its app shell arrives with §0.5.2) or the account menu of the app shell
/// (AlEemaan; on a phone too — the avatar menu is in the top bar at every width).
export async function signOut(page: Page) {
  const direct = page.getByRole("button", { name: "Sign out" });
  const menu = page.getByRole("button", { name: /^Account menu for/ });
  await expect(direct.or(menu)).toBeVisible();
  // Right after sign-in the page is still hydrating and prefetching the pages its links lead to; a menu opened under that can be replaced before the click lands on its button ("element was
  // detached from the DOM, retrying" until the test timed out). So wait until the page is quiet, and if the menu closes under the click, open it again.
  await waitForHydration(page);
  await page.waitForLoadState("networkidle");
  await expect(async () => {
    if (!(await direct.isVisible()) && (await menu.isVisible())) await menu.click({ timeout: 3000 });
    await direct.click({ timeout: 3000 });
  }).toPass({ timeout: 30_000 });
}

// --- Two-step verification (plan §0.5.D) -------------------------------------------------------------------
export const codeField = (page: Page) => page.getByLabel("Authentication code");
export const recoveryField = (page: Page) => page.getByLabel("Recovery code");
export const verifyButton = (page: Page) => page.getByRole("button", { name: "Verify", exact: true });
export const mfaHeading = (page: Page) => page.getByRole("heading", { level: 1, name: "Two-step verification" });

/// Signs in through BOTH steps: password, then a code (`{ code }`) or a recovery code (`{ recoveryCode }`).
export async function signInWithSecondFactor(
  page: Page,
  user: { email: string; password: string },
  factor: { code: string } | { recoveryCode: string },
  opts: { remember?: boolean } = {},
) {
  await page.goto("/login");
  await fillCredentials(page, user.email, user.password);
  if (opts.remember) await keepSignedInBox(page).check();
  await signInButton(page).click();
  await expect(mfaHeading(page)).toBeVisible();
  if ("recoveryCode" in factor) {
    await page.getByRole("button", { name: "Use a recovery code instead" }).click();
    await recoveryField(page).fill(factor.recoveryCode);
  } else {
    await codeField(page).fill(factor.code);
  }
  await verifyButton(page).click();
  await expect(page).toHaveURL(HOME_URL);
}

/// Requests the page makes to the login API, for "did it send anything?" checks.
export function trackLoginRequests(page: Page) {
  const requests: string[] = [];
  page.on("request", (req) => {
    if (req.url().endsWith("/api/v1/auth/login")) requests.push(req.method());
  });
  return requests;
}
