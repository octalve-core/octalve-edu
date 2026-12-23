import { test, expect } from "@playwright/test";
import { ResultStatus } from "@prisma/client";
import { maySendForReview } from "@/lib/results/rules";
import { hasUnofficial, isOfficial, UNOFFICIAL_NOTICE } from "@/lib/results/official";

// Who may send which saved mark, and when a report card says it is not official (task 0091).

const mine = { status: ResultStatus.DRAFT, enteredByStaffId: "u1" };
const theirs = { status: ResultStatus.DRAFT, enteredByStaffId: "u2" };
const nobodys = { status: ResultStatus.DRAFT, enteredByStaffId: null };

test("a draft is sent by the person who entered it, or by the school's administrator", () => {
  const teacher = { role: "TEACHING_STAFF", userId: "u1" };
  expect(maySendForReview(mine, teacher)).toBe(true);
  expect(maySendForReview(theirs, teacher)).toBe(false);
  expect(maySendForReview(nobodys, teacher)).toBe(false);
  expect(maySendForReview(theirs, { role: "CAMPUS_ADMIN", userId: "u1" })).toBe(false);
  for (const draft of [mine, theirs, nobodys]) expect(maySendForReview(draft, { role: "ADMIN", userId: "u1" })).toBe(true);
});

test("a mark that has left draft is not sent again, by anyone", () => {
  for (const status of [ResultStatus.SUBMITTED, ResultStatus.APPROVED, ResultStatus.PUBLISHED, ResultStatus.LOCKED])
    for (const role of ["ADMIN", "TEACHING_STAFF"])
      expect(maySendForReview({ status, enteredByStaffId: "u1" }, { role, userId: "u1" }), `${status} ${role}`).toBe(false);
});

test("a card is official only when every mark on it is published or locked", () => {
  expect([ResultStatus.PUBLISHED, ResultStatus.LOCKED].every(isOfficial)).toBe(true);
  expect([ResultStatus.DRAFT, ResultStatus.SUBMITTED, ResultStatus.APPROVED].some(isOfficial)).toBe(false);
  expect(hasUnofficial([])).toBe(false);
  expect(hasUnofficial([{ status: "LOCKED" }])).toBe(false);
  expect(hasUnofficial([{ status: "LOCKED" }, { status: "APPROVED" }])).toBe(true);
  expect(UNOFFICIAL_NOTICE).toBe("Not official: some of these marks are not yet published.");
});
