import "../support/env";
import { Permission } from "@prisma/client";
import { test, expect } from "@playwright/test";
import {
  isAnnouncementActive,
  isAnnouncementOut,
  matchesAudience,
  isAnnouncementVisible,
  sameRoles,
  sortAnnouncements,
  canManageAnnouncement,
  Role,
  AnnouncementStatus,
  type AnnouncementLike,
  type ViewerProfile,
  expiryInstant,
} from "@/lib/announcements/rules";
import { createAnnouncementSchema, updateAnnouncementSchema } from "@/lib/announcements/http";
import { noticeReach, type NoticeAuthor } from "@/lib/announcements/reach";
import type { Tx } from "@/lib/tenant/for-tenant";

test.describe("Announcements Pure Rules", () => {
  const fixedNow = new Date("2026-10-15T10:00:00Z");

  test.describe("active window checks", () => {
    test("isAnnouncementActive enforces PUBLISHED status and date boundaries", () => {
      // Draft is never active
      expect(
        isAnnouncementActive(
          {
            status: AnnouncementStatus.DRAFT,
            publishedAt: new Date("2026-10-10T00:00:00Z"),
          },
          fixedNow,
        ),
      ).toBe(false);

      // Future publication date is not active yet
      expect(
        isAnnouncementActive(
          {
            status: AnnouncementStatus.PUBLISHED,
            publishedAt: new Date("2026-10-16T00:00:00Z"),
          },
          fixedNow,
        ),
      ).toBe(false);

      // Published without expiry is active
      expect(
        isAnnouncementActive(
          {
            status: AnnouncementStatus.PUBLISHED,
            publishedAt: new Date("2026-10-10T00:00:00Z"),
          },
          fixedNow,
        ),
      ).toBe(true);

      // Published with unexpired expiry is active
      expect(
        isAnnouncementActive(
          {
            status: AnnouncementStatus.PUBLISHED,
            publishedAt: new Date("2026-10-10T00:00:00Z"),
            expiresAt: new Date("2026-10-20T00:00:00Z"),
          },
          fixedNow,
        ),
      ).toBe(true);

      // Published but already expired is not active
      expect(
        isAnnouncementActive(
          {
            status: AnnouncementStatus.PUBLISHED,
            publishedAt: new Date("2026-10-10T00:00:00Z"),
            expiresAt: new Date("2026-10-14T00:00:00Z"),
          },
          fixedNow,
        ),
      ).toBe(false);
    });
  });

  test.describe("audience matching", () => {
    test("matchesAudience allows school-wide broadcast (empty roles) to any role", () => {
      const broadcast = {
        targetRoles: [],
        campusId: null,
        classArmId: null,
      };

      expect(matchesAudience(broadcast, { userId: "u1", role: Role.STUDENT })).toBe(true);
      expect(matchesAudience(broadcast, { userId: "u2", role: Role.PARENT })).toBe(true);
      expect(matchesAudience(broadcast, { userId: "u3", role: Role.TEACHING_STAFF })).toBe(true);
    });

    test("matchesAudience filters by targeted roles", () => {
      const staffOnly = {
        targetRoles: [Role.TEACHING_STAFF, Role.NON_TEACHING_STAFF],
        campusId: null,
        classArmId: null,
      };

      expect(matchesAudience(staffOnly, { userId: "u1", role: Role.TEACHING_STAFF })).toBe(true);
      expect(matchesAudience(staffOnly, { userId: "u2", role: Role.NON_TEACHING_STAFF })).toBe(true);
      expect(matchesAudience(staffOnly, { userId: "u3", role: Role.STUDENT })).toBe(false);
      expect(matchesAudience(staffOnly, { userId: "u4", role: Role.PARENT })).toBe(false);
    });

    test("matchesAudience filters by campus and class arm", () => {
      const campusSpecific = {
        targetRoles: [],
        campusId: "campus-main",
        classArmId: null,
      };

      expect(matchesAudience(campusSpecific, { userId: "u1", role: Role.STUDENT, campusId: "campus-main" })).toBe(true);
      expect(matchesAudience(campusSpecific, { userId: "u2", role: Role.STUDENT, campusId: "campus-annex" })).toBe(false);

      const armSpecific = {
        targetRoles: [Role.STUDENT, Role.PARENT],
        campusId: "campus-main",
        classArmId: "arm-ss1-a",
      };

      expect(
        matchesAudience(armSpecific, {
          userId: "u1",
          role: Role.STUDENT,
          campusId: "campus-main",
          classArmIds: ["arm-ss1-a"],
        }),
      ).toBe(true);

      expect(
        matchesAudience(armSpecific, {
          userId: "u2",
          role: Role.STUDENT,
          campusId: "campus-main",
          classArmIds: ["arm-ss1-b"],
        }),
      ).toBe(false);
    });
  });

  test.describe("visibility and sorting", () => {
    const sampleItem: AnnouncementLike = {
      id: "a-1",
      status: AnnouncementStatus.PUBLISHED,
      targetRoles: [Role.TEACHING_STAFF],
      campusId: null,
      classArmId: null,
      authorUserId: "author-1",
      isPinned: false,
      publishedAt: new Date("2026-10-10T00:00:00Z"),
      expiresAt: null,
    };

    test("admin can view all announcements regardless of audience or status", () => {
      const adminViewer: ViewerProfile = { userId: "admin-1", role: Role.ADMIN };
      expect(isAnnouncementVisible(sampleItem, adminViewer, fixedNow)).toBe(true);

      const draftItem: AnnouncementLike = { ...sampleItem, status: AnnouncementStatus.DRAFT };
      expect(isAnnouncementVisible(draftItem, adminViewer, fixedNow)).toBe(true);
    });

    test("author can view own announcements even when draft or expired", () => {
      const authorViewer: ViewerProfile = { userId: "author-1", role: Role.TEACHING_STAFF };
      const expiredItem: AnnouncementLike = {
        ...sampleItem,
        expiresAt: new Date("2026-10-12T00:00:00Z"),
      };
      expect(isAnnouncementVisible(expiredItem, authorViewer, fixedNow)).toBe(true);
    });

    test("sortAnnouncements places pinned items first, then descending by publishedAt", () => {
      const items = [
        { isPinned: false, publishedAt: new Date("2026-10-12T10:00:00Z"), title: "Older unpinned" },
        { isPinned: false, publishedAt: new Date("2026-10-14T10:00:00Z"), title: "Newer unpinned" },
        { isPinned: true, publishedAt: new Date("2026-10-11T10:00:00Z"), title: "Older pinned" },
        { isPinned: true, publishedAt: new Date("2026-10-13T10:00:00Z"), title: "Newer pinned" },
      ];

      const sorted = sortAnnouncements(items);
      expect(sorted[0].title).toBe("Newer pinned");
      expect(sorted[1].title).toBe("Older pinned");
      expect(sorted[2].title).toBe("Newer unpinned");
      expect(sorted[3].title).toBe("Older unpinned");
    });

    test("permissions evaluation", () => {
      expect(canManageAnnouncement(sampleItem, { userId: "admin-x", role: Role.ADMIN })).toBe(true);
      expect(canManageAnnouncement(sampleItem, { userId: "author-1", role: Role.TEACHING_STAFF })).toBe(true);
      expect(canManageAnnouncement(sampleItem, { userId: "other-user", role: Role.TEACHING_STAFF })).toBe(false);
    });

    test("an author manages a campus's notice at that campus, or where they teach there; one for the whole school anywhere", () => {
      const author = { userId: "author-1", role: Role.TEACHING_STAFF };
      const ofNorth = { ...sampleItem, campusId: "north", status: AnnouncementStatus.DRAFT };
      for (const [viewer, allowed] of [
        [{ ...author, campusId: "north" }, true],
        [{ ...author, campusId: null }, true],
        [{ ...author, campusId: "south", campusIds: ["north"] }, true],
        [{ ...author, campusId: "south" }, false],
        [{ ...author, campusId: "south", campusIds: ["east"] }, false],
      ] as const) {
        expect(canManageAnnouncement(ofNorth, viewer)).toBe(allowed);
        expect(isAnnouncementVisible(ofNorth, viewer, fixedNow)).toBe(allowed);
        expect(canManageAnnouncement({ ...ofNorth, campusId: null }, viewer)).toBe(true);
      }
    });
  });
});

test.describe("who a notice reaches, and until when (task 0092)", () => {
  const viewer = (over: Partial<ViewerProfile>): ViewerProfile => ({ userId: "u", role: Role.STUDENT, ...over });
  const notice = (campusId: string | null, classArmId: string | null) => ({ targetRoles: [], campusId, classArmId });

  test("a class arm notice reaches a reader who has that arm among theirs", () => {
    expect(matchesAudience(notice(null, "a2"), viewer({ classArmIds: ["a1", "a2"] }))).toBe(true);
    expect(matchesAudience(notice(null, "a2"), viewer({ classArmIds: ["a1"] }))).toBe(false);
    expect(matchesAudience(notice(null, "a2"), viewer({}))).toBe(false);
  });

  test("a campus notice reaches a reader of that campus, by membership or by what they have there", () => {
    expect(matchesAudience(notice("c1", null), viewer({ campusId: "c1" }))).toBe(true);
    expect(matchesAudience(notice("c1", null), viewer({ campusId: null, campusIds: ["c1"] }))).toBe(true);
    expect(matchesAudience(notice("c1", null), viewer({ campusId: "c2", campusIds: ["c3"] }))).toBe(false);
    expect(matchesAudience(notice("c1", null), viewer({}))).toBe(false);
  });

  test("a notice for a campus and an arm needs both, and the role still counts", () => {
    expect(matchesAudience(notice("c1", "a1"), viewer({ campusIds: ["c1"], classArmIds: ["a1"] }))).toBe(true);
    expect(matchesAudience(notice("c1", "a1"), viewer({ classArmIds: ["a1"] }))).toBe(false);
    expect(matchesAudience({ targetRoles: [Role.PARENT], campusId: null, classArmId: "a1" }, viewer({ classArmIds: ["a1"] }))).toBe(false);
  });

  test("an expiry day counts to its end, and a full datetime is kept as given", () => {
    expect(expiryInstant("2026-10-20").toISOString()).toBe("2026-10-20T23:59:59.999Z");
    expect(expiryInstant("2026-10-20T10:00:00+01:00").toISOString()).toBe("2026-10-20T09:00:00.000Z");
    const notice_ = { status: AnnouncementStatus.PUBLISHED, publishedAt: new Date("2026-10-01"), expiresAt: expiryInstant("2026-10-20") };
    expect(isAnnouncementActive(notice_, new Date("2026-10-20T18:00:00Z"))).toBe(true);
    expect(isAnnouncementActive(notice_, new Date("2026-10-21T00:00:00Z"))).toBe(false);
  });

  test("a date is a real day, or a datetime with its offset", () => {
    for (const schema of [createAnnouncementSchema, updateAnnouncementSchema]) {
      const base = schema === createAnnouncementSchema ? { title: "T", body: "B" } : {};
      for (const value of ["2026-02-28", "2028-02-29", "2026-02-28T10:00:00.000Z", "2026-02-28T10:00:00+01:00"]) {
        expect(schema.safeParse({ ...base, expiresAt: value }).success, value).toBe(true);
        expect(schema.safeParse({ ...base, publishedAt: value }).success, value).toBe(true);
      }
      for (const value of [
        "2026-02-30",
        "2026-02-29",
        "2026-02-28junk",
        "2026-02-30T00:00:00Z",
        "2026-02-28T10:00:00",
        "0000-01-01T00:00:00Z",
        "",
      ]) {
        const parsed = schema.safeParse({ ...base, expiresAt: value });
        expect(parsed.success, value).toBe(false);
        expect(parsed.error?.issues[0].message, value).toBe("Use a real date, written YYYY-MM-DD.");
      }
      expect(schema.safeParse({ ...base, expiresAt: null }).success).toBe(true);
      expect(schema.safeParse({ ...base, publishedAt: null }).success).toBe(false);
    }
  });
});

test.describe("whom a member may address a notice to (task 0097)", () => {
  // The classes this person's staff record names: an assignment and a timetable slot.
  const tx = {
    staffRecord: {
      findFirst: async () => ({ assignments: [{ classArmId: "a1" }], timetableSlots: [{ classArmId: "a2" }, { classArmId: "a1" }] }),
    },
    staffPost: { findMany: async () => [] },
  } as unknown as Tx;
  const reachOf = (role: Role, campusId: string | null, permissions: Permission[] = []) =>
    noticeReach(tx, "t", { userId: "u", role, campusId, postCampusId: null, permissions } satisfies NoticeAuthor);
  const publish = [Permission.CAN_PUBLISH_CONTENT];

  test("the school's administrator reaches the whole school, whatever campus their membership names", async () => {
    for (const campusId of [null, "c1"]) expect(await reachOf(Role.ADMIN, campusId)).toEqual({ to: "SCHOOL" });
  });

  test("a campus administrator reaches their campus, and one without a campus nobody", async () => {
    expect(await reachOf(Role.CAMPUS_ADMIN, "c1")).toEqual({ to: "CAMPUS", campusId: "c1" });
    expect(await reachOf(Role.CAMPUS_ADMIN, null)).toBeNull();
  });

  test("staff who may publish reach their campus, or the whole school when they are bound to none; a teacher who may publish does too", async () => {
    for (const role of [Role.NON_TEACHING_STAFF, Role.TEACHING_STAFF]) {
      expect(await reachOf(role, "c1", publish), role).toEqual({ to: "CAMPUS", campusId: "c1" });
      expect(await reachOf(role, null, publish), role).toEqual({ to: "SCHOOL" });
    }
  });

  test("a teacher reaches the classes they teach, and no other permission widens that", async () => {
    for (const permissions of [[], [Permission.CAN_MANAGE_FINANCE]]) {
      const reach = await reachOf(Role.TEACHING_STAFF, "c1", permissions);
      expect(reach).toMatchObject({ to: "CLASSES", campusId: "c1" });
      expect(reach?.to === "CLASSES" && [...reach.classArmIds].sort()).toEqual(["a1", "a2"]);
    }
  });

  test("other staff, pupils and parents write no notices", async () => {
    expect(await reachOf(Role.NON_TEACHING_STAFF, "c1", [Permission.CAN_MANAGE_FINANCE])).toBeNull();
    for (const role of [Role.NON_TEACHING_STAFF, Role.STUDENT, Role.PARENT]) expect(await reachOf(role, "c1"), role).toBeNull();
  });

  test("a pupil of no campus is on every campus's list of a class of the whole school, so a notice to that class at one campus reaches them", () => {
    const viewer = (over: Partial<ViewerProfile>): ViewerProfile => ({ userId: "u", role: Role.STUDENT, classArmIds: ["wide"], ...over });
    const notice = { targetRoles: [], campusId: "c1", classArmId: "wide" };
    expect(matchesAudience(notice, viewer({ openArmIds: ["wide"] }))).toBe(true);
    expect(matchesAudience(notice, viewer({ openArmIds: ["other"] }))).toBe(false);
    expect(matchesAudience(notice, viewer({ campusIds: ["c2"] }))).toBe(false); // a pupil of another campus
    expect(matchesAudience({ ...notice, classArmId: null }, viewer({ openArmIds: ["wide"] }))).toBe(false); // to the campus, not to the class
    expect(matchesAudience({ ...notice, targetRoles: [Role.PARENT] }, viewer({ openArmIds: ["wide"] }))).toBe(false);
  });

  test("a notice is out while it is published and not over, one dated ahead included", () => {
    const now = new Date("2026-12-24T10:00:00Z");
    const out = (status: AnnouncementStatus, expiresAt: string | null) =>
      isAnnouncementOut({ status, expiresAt: expiresAt === null ? null : new Date(expiresAt) }, now);
    expect(out(AnnouncementStatus.PUBLISHED, null)).toBe(true);
    expect(out(AnnouncementStatus.PUBLISHED, "2026-12-24T10:00:01Z")).toBe(true);
    expect(out(AnnouncementStatus.PUBLISHED, "2026-12-24T10:00:00Z")).toBe(false);
    for (const status of [AnnouncementStatus.DRAFT, AnnouncementStatus.ARCHIVED]) expect(out(status, null), status).toBe(false);
  });

  test("two lists of roles are the same in any order and however often a role is named", () => {
    expect(sameRoles([], [])).toBe(true);
    expect(sameRoles([Role.STUDENT, Role.PARENT], [Role.PARENT, Role.STUDENT, Role.PARENT])).toBe(true);
    expect(sameRoles([], [Role.STUDENT])).toBe(false);
    expect(sameRoles([Role.STUDENT, Role.PARENT], [Role.STUDENT])).toBe(false);
  });
});
