import { Role, AnnouncementStatus } from "@prisma/client";
import { isIsoDate } from "@/lib/academics/rules";

export { Role, AnnouncementStatus };

export interface AnnouncementLike {
  id?: string;
  status: AnnouncementStatus;
  targetRoles: Role[];
  campusId?: string | null;
  classArmId?: string | null;
  authorUserId: string;
  isPinned: boolean;
  publishedAt: Date;
  expiresAt?: Date | null;
}

export interface ViewerProfile {
  userId: string;
  role: Role;
  /// The campus of their membership: the one a campus administrator manages, and one whose notices reach any member.
  campusId?: string | null;
  /// The other campuses and the class arms whose notices reach them, worked out on the server (`noticeViewer` in ./audience.ts).
  campusIds?: readonly string[];
  classArmIds?: readonly string[];
  /// The classes of the whole school in which a pupil of NO campus has their place: a campus's list of the class names that pupil too (`rollPupilsOf`).
  openArmIds?: readonly string[];
}

/// The last moment of an expiry: a day (`YYYY-MM-DD`) counts whole, to its end in UTC, as the app's days are; a full datetime is itself.
export const expiryInstant = (value: string): Date => new Date(isIsoDate(value) ? `${value}T23:59:59.999Z` : value);

/**
 * Checks whether an announcement is currently within its active publication window.
 */
export function isAnnouncementActive(
  announcement: Pick<AnnouncementLike, "status" | "publishedAt" | "expiresAt">,
  now = new Date(),
): boolean {
  if (announcement.status !== AnnouncementStatus.PUBLISHED) {
    return false;
  }

  const pubTime = new Date(announcement.publishedAt).getTime();
  if (pubTime > now.getTime()) {
    return false;
  }

  if (announcement.expiresAt) {
    const expTime = new Date(announcement.expiresAt).getTime();
    if (expTime <= now.getTime()) {
      return false;
    }
  }

  return true;
}

/// Published and not over: its readers have it now, or will on its date.
export function isAnnouncementOut(announcement: Pick<AnnouncementLike, "status" | "expiresAt">, now = new Date()): boolean {
  if (announcement.status !== AnnouncementStatus.PUBLISHED) return false;
  return !announcement.expiresAt || new Date(announcement.expiresAt).getTime() > now.getTime();
}

/// The same roles, in any order and however often each is named.
export function sameRoles(a: readonly Role[], b: readonly Role[]): boolean {
  const [left, right] = [new Set(a), new Set(b)];
  return left.size === right.size && [...left].every((role) => right.has(role));
}

/**
 * Checks whether an announcement's audience targets match the viewer's profile.
 * - Empty targetRoles means school-wide broadcast (matches all roles).
 * - Null campusId means all campuses; a set one must be the campus of the viewer's membership or one of `campusIds`, or the notice is to one of the viewer's `openArmIds`.
 * - Null classArmId means all class arms; a set one must be one of the viewer's `classArmIds`.
 */
export function matchesAudience(
  announcement: Pick<AnnouncementLike, "targetRoles" | "campusId" | "classArmId">,
  viewer: ViewerProfile,
): boolean {
  // 1. Role match
  if (announcement.targetRoles && announcement.targetRoles.length > 0) {
    if (!announcement.targetRoles.includes(viewer.role)) {
      return false;
    }
  }

  // 2. Campus match
  if (announcement.campusId) {
    const ofTheCampus = announcement.campusId === viewer.campusId || viewer.campusIds?.includes(announcement.campusId);
    const onItsClassList = announcement.classArmId && viewer.openArmIds?.includes(announcement.classArmId);
    if (!ofTheCampus && !onItsClassList) {
      return false;
    }
  }

  // 3. Class arm match
  if (announcement.classArmId) {
    if (!viewer.classArmIds?.includes(announcement.classArmId)) {
      return false;
    }
  }

  return true;
}

/// Whether the place its author acts at is one the notice belongs to (ADR 0019). A notice for the whole school belongs to every place; one of a campus to that campus, and to where the author teaches in
/// the role they act in. Somebody bound to no campus belongs to the whole school.
const atItsPlace = (announcement: Pick<AnnouncementLike, "campusId">, author: Pick<ViewerProfile, "campusId" | "campusIds">): boolean =>
  !announcement.campusId ||
  !author.campusId ||
  announcement.campusId === author.campusId ||
  (author.campusIds?.includes(announcement.campusId) ?? false);

/**
 * Determines if an announcement should be visible in a viewer's feed.
 * Admins and authors can always see their own draft/archived announcements.
 * General recipients only see active, audience-matching announcements.
 */
export function isAnnouncementVisible(announcement: AnnouncementLike, viewer: ViewerProfile, now = new Date()): boolean {
  // Admins can see all announcements within the school
  if (viewer.role === Role.ADMIN) {
    return true;
  }

  // A campus administrator manages their campus's announcements, so they see every one of them, drafts and expired ones included
  if (viewer.role === Role.CAMPUS_ADMIN && viewer.campusId && announcement.campusId === viewer.campusId) {
    return true;
  }

  // Authors can always see their own announcements (even drafts or expired), at the campus they are for
  if (viewer.userId && announcement.authorUserId === viewer.userId && atItsPlace(announcement, viewer)) {
    return true;
  }

  // For others: must be active and match audience
  if (!isAnnouncementActive(announcement, now)) {
    return false;
  }

  return matchesAudience(announcement, viewer);
}

/**
 * Sorts announcements: pinned announcements first, then chronologically by publishedAt descending.
 */
export function sortAnnouncements<T extends Pick<AnnouncementLike, "isPinned" | "publishedAt">>(announcements: T[]): T[] {
  return [...announcements].sort((a, b) => {
    if (a.isPinned !== b.isPinned) {
      return a.isPinned ? -1 : 1;
    }
    const aTime = new Date(a.publishedAt).getTime();
    const bTime = new Date(b.publishedAt).getTime();
    return bTime - aTime;
  });
}

/**
 * Evaluates whether a user can edit/delete a given announcement.
 */
export function canManageAnnouncement(
  announcement: Pick<AnnouncementLike, "authorUserId" | "campusId">,
  viewer: Pick<ViewerProfile, "userId" | "role" | "campusId" | "campusIds">,
): boolean {
  if (viewer.role === Role.ADMIN) return true;
  // A campus administrator manages whatever belongs to THEIR campus, whoever wrote it; a school-wide announcement (no campus) is not theirs.
  if (viewer.role === Role.CAMPUS_ADMIN && viewer.campusId && announcement.campusId === viewer.campusId) return true;
  return viewer.userId === announcement.authorUserId && atItsPlace(announcement, viewer);
}
