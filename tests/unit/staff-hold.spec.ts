import { test, expect } from "@playwright/test";
import { staffHold, staffStandingRow } from "@/lib/standing/rules";

// What keeps a member of staff from being let back in by Reactivate, Restore or an invitation (task 0086).

const TODAY = "2026-12-23";
const held = (standing: string, until: string | null = null) => ({ standing, standingUntil: until ? new Date(until) : null });

test("a suspension or a termination on either row holds the person, a termination first", () => {
  expect(staffHold(TODAY, held("SUSPENDED"), held("ACTIVE"))).toBe("SUSPENDED");
  expect(staffHold(TODAY, held("ACTIVE"), held("SUSPENDED"))).toBe("SUSPENDED");
  expect(staffHold(TODAY, null, held("TERMINATED"))).toBe("TERMINATED");
  expect(staffHold(TODAY, held("SUSPENDED"), held("TERMINATED"))).toBe("TERMINATED");
});

test("a suspension holds through its last day, and an ended one holds nobody", () => {
  expect(staffHold(TODAY, held("SUSPENDED", TODAY), null)).toBe("SUSPENDED");
  expect(staffHold(TODAY, held("SUSPENDED", "2026-12-22"), held("ACTIVE"))).toBeNull();
  expect(staffHold(TODAY, held("ACTIVE"), held("ACTIVE"))).toBeNull();
  expect(staffHold(TODAY, null, undefined)).toBeNull();
});

test("the row that says how a person stands is the one that holds them, then a stored ended suspension, then the membership", () => {
  const ended = held("SUSPENDED", "2026-12-01");
  expect(staffStandingRow(TODAY, held("ACTIVE"), ended)).toBe(ended);
  const member = held("ACTIVE");
  expect(staffStandingRow(TODAY, member, held("ACTIVE"))).toBe(member);
});
