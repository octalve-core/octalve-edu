import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { test, expect } from "../support/fixtures";
import { removeCreatedTenants, seedInstance } from "../support/db";
import { SAAS_URL } from "../support/env";
import { longInvoiceList } from "../support/invoice-list-world";
import { currentTheme, setTheme } from "../support/theme";
import { signInThroughUi } from "./helpers";

// The Finance page over a list longer than it shows: the four totals are of every invoice, the search and the status filters look through every invoice, and the list is read a
// page at a time; axe (WCAG 2.2 A/AA) and horizontal overflow run in BOTH themes, on a desktop and on a phone.

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
async function checkBothThemes(page: Page, what: string) {
  const initial = await currentTheme(page);
  for (const theme of ["dark", "light"]) {
    await setTheme(page, theme);
    await page.waitForLoadState("networkidle");
    // the theme fades for 150 ms: a scan taken inside it measures a colour between the two themes
    await page.waitForTimeout(250);
    const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
    expect(
      results.violations.map((v) => `${v.id} [${v.impact}] ${v.help}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`),
      `accessibility violations on ${what} [${theme} theme]`,
    ).toEqual([]);
    const { scrollWidth, width } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      width: Math.ceil(Math.min(window.innerWidth, window.visualViewport?.width ?? window.innerWidth)),
    }));
    expect(scrollWidth, `horizontal overflow on ${what} [${theme} theme]`).toBeLessThanOrEqual(width);
  }
  await setTheme(page, initial);
}

test.use({ baseURL: SAAS_URL });
test.describe.configure({ timeout: 180_000 });

test.beforeAll(async () => {
  await seedInstance();
});
test.afterEach(async () => {
  await removeCreatedTenants();
});

test("the totals, the search, the filters and the pages cover every invoice, not only the newest hundred", async ({ page }) => {
  const w = await longInvoiceList("Long List Screen School");
  const oldest = w.rows[0]!;
  await signInThroughUi(page, w.admin.user);
  await page.goto(`/schools/${w.school.code}/finance`);
  await expect(page.getByRole("heading", { level: 1, name: "Finance" })).toBeVisible();

  const invoiced = page.getByText("₦94,000.00", { exact: true });
  for (const total of ["₦94,000.00", "₦15,400.00", "₦78,600.00"]) await expect(page.getByText(total, { exact: true })).toBeVisible();

  const rows = page.getByRole("table", { name: "Invoices" }).getByRole("row");
  const count = page.getByRole("status").filter({ hasText: /invoice/ });
  await expect(count).toHaveText("1–25 of 105 invoices");
  await expect(rows).toHaveCount(26); // the headings and a page of 25
  await checkBothThemes(page, "the first page of a long invoice list");

  const pager = page.getByRole("navigation", { name: "Invoice pages" });
  await pager.getByRole("button", { name: "Next" }).click();
  await expect(count).toHaveText("26–50 of 105 invoices");
  await expect(pager).toContainText("Page 2 of 5");
  await pager.getByRole("button", { name: "Previous" }).click();
  await expect(count).toHaveText("1–25 of 105 invoices");

  const search = page.getByRole("textbox", { name: /Search invoices/ });
  await search.fill(oldest.admissionNo);
  await expect(count).toHaveText("1 invoice");
  await expect(rows.filter({ hasText: oldest.invoiceNo })).toContainText("Adaeze Okonkwo");
  await search.fill("nobody of that name");
  await expect(count).toHaveText("No invoices");
  await expect(page.getByRole("cell", { name: "No matching invoices found." })).toBeVisible();
  await search.fill("");
  await expect(count).toHaveText("1–25 of 105 invoices");

  const paid = page.getByRole("button", { name: "PAID", exact: true });
  await paid.click();
  await expect(paid).toHaveAttribute("aria-pressed", "true");
  await expect(count).toHaveText("1–11 of 11 invoices");
  // the totals are of everything, whatever the list is showing
  await expect(invoiced).toBeVisible();
});
