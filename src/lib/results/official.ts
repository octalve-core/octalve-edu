// When a report card is not the official one yet, and what it says then (tasks 0038 and 0091): one rule and one sentence for the card on the screen, its print and the PDF file. Pure, so the browser may
// import it.

/// A mark the school has released: published, or published and since locked. These are the marks a pupil or a guardian is shown.
export const isOfficial = (status: string): boolean => status === "PUBLISHED" || status === "LOCKED";

/// Whether the card holds a mark that is not released yet.
export const hasUnofficial = (subjects: readonly { status: string }[]): boolean => subjects.some((s) => !isOfficial(s.status));

export const UNOFFICIAL_NOTICE = "Not official: some of these marks are not yet published.";
