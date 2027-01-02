import { expect, test } from "@playwright/test";
import { HIDDEN, actionLabel, dayRange, isCalendarDay, redact } from "@/lib/activity/rules";

test("a value under a name that looks like a secret is hidden, however deep; switches and numbers stay", () => {
  expect(redact({ name: "A", token: "abc", nested: [{ passwordHash: "x", accessCodesForGuardians: true, otp: 4 }] })).toEqual({
    name: "A",
    token: HIDDEN,
    nested: [{ passwordHash: HIDDEN, accessCodesForGuardians: true, otp: 4 }],
  });
});

test("an action's name is read as words", () => {
  expect(actionLabel("MEMBER_ADDED")).toBe("Member added");
});

test("a calendar day is a real one", () => {
  expect(isCalendarDay("2027-02-28")).toBe(true);
  expect(isCalendarDay("2027-02-30")).toBe(false);
  expect(isCalendarDay("02/03/2027")).toBe(false);
});

test("days are the school's own, also far to the east and to the west", () => {
  const range = (zone: string) => {
    const r = dayRange("2027-03-02", "2027-03-02", zone)!;
    return [r.gte!.toISOString(), r.lt!.toISOString()];
  };
  expect(range("UTC")).toEqual(["2027-03-02T00:00:00.000Z", "2027-03-03T00:00:00.000Z"]);
  expect(range("Africa/Lagos")).toEqual(["2027-03-01T23:00:00.000Z", "2027-03-02T23:00:00.000Z"]);
  expect(range("Pacific/Kiritimati")).toEqual(["2027-03-01T10:00:00.000Z", "2027-03-02T10:00:00.000Z"]);
  expect(range("Pacific/Honolulu")).toEqual(["2027-03-02T10:00:00.000Z", "2027-03-03T10:00:00.000Z"]);
  expect(dayRange(undefined, undefined, "UTC")).toBeUndefined();
});
