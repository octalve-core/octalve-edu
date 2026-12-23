import { test, expect } from "@playwright/test";
import { classInSession, currentPlaces } from "@/lib/academics/current-session";
import type { SessionLike } from "@/lib/academics/rules";

// Which session a class roll and a pupil's place belong to, when campuses keep their own calendar (task 0089).

const session = (id: string, campusId: string | null): SessionLike => ({ id, campusId, status: "ACTIVE", closeAt: null, archived: false });

test("a campus's class has a roll when that campus or the school has a session; a class of the whole school when any session runs", () => {
  const north = [session("n", "north")];
  expect(classInSession("north", north)).toBe(true);
  expect(classInSession("south", north)).toBe(false);
  expect(classInSession(null, north)).toBe(true);
  expect(classInSession("south", [session("s", null)])).toBe(true);
  expect(classInSession(null, [])).toBe(false);
});

test("a pupil's place is in their own campus's session, else the school's", () => {
  expect(currentPlaces([session("n", "north"), session("w", null)])).toEqual({
    status: "ACTIVE",
    OR: [
      { sessionId: "n", student: { campusId: "north" } },
      { sessionId: "w", student: { OR: [{ campusId: null }, { campusId: { notIn: ["north"] } }] } },
    ],
  });
});

test("with no session running nobody has a place", () => {
  expect(currentPlaces([])).toEqual({ status: "ACTIVE", OR: [] });
});
