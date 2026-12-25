"use client";

import { useId, useState } from "react";
import { Role, AnnouncementStatus } from "@prisma/client";
import type { NoticeChoices } from "@/lib/announcements/reach";
import { sameRoles } from "@/lib/announcements/rules";
import type { AnnouncementDto } from "@/lib/announcements/service";
import { Dialog } from "@/components/ui/Dialog";

export interface AnnouncementComposerModalProps {
  schoolCode: string;
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  initialAnnouncement?: AnnouncementDto | null;
  /// Whom this member may address a notice to: a campus administrator's always belong to their campus (no "All Campuses" choice), a teacher's to a class they teach.
  choices: NoticeChoices;
}

const TARGETABLE_ROLES: { role: Role; label: string }[] = [
  { role: Role.STUDENT, label: "Students" },
  { role: Role.PARENT, label: "Parents" },
  { role: Role.TEACHING_STAFF, label: "Teachers" },
  { role: Role.NON_TEACHING_STAFF, label: "Non-teaching Staff" },
  { role: Role.ADMIN, label: "Administrators" },
];
/// The roles that belong to a class; a notice to one reaches nobody else.
const CLASS_ROLES: Role[] = [Role.STUDENT, Role.PARENT, Role.TEACHING_STAFF];
/// What no role chosen means.
const EVERYONE: Record<NoticeChoices["reach"], string> = {
  SCHOOL: "School-wide Broadcast",
  CAMPUS: "Everyone at the Campus",
  CLASSES: "Everyone in the Class",
};

export function AnnouncementComposerModal({
  schoolCode,
  isOpen,
  onClose,
  onSaved,
  initialAnnouncement,
  choices,
}: AnnouncementComposerModalProps) {
  const uid = useId();
  const { reach, campuses, classes } = choices;
  const toClasses = reach === "CLASSES";
  const before = initialAnnouncement ?? null;
  // A notice being edited may be addressed to more than this member can choose now, or to a class archived since. Its own campus and class stay on offer, as they are.
  const campusKept = before !== null && (before.campusId === null ? reach === "CAMPUS" : !campuses.some((c) => c.id === before.campusId));
  const classKept = before !== null && (before.classArmId === null ? toClasses : !classes.some((c) => c.id === before.classArmId));
  const roles = TARGETABLE_ROLES.filter(({ role }) => !toClasses || CLASS_ROLES.includes(role) || before?.targetRoles.includes(role));

  const [title, setTitle] = useState(initialAnnouncement?.title ?? "");
  const [body, setBody] = useState(initialAnnouncement?.body ?? "");
  const [targetRoles, setTargetRoles] = useState<Role[]>(initialAnnouncement?.targetRoles ?? []);
  const [campusId, setCampusId] = useState<string>(before ? (before.campusId ?? "") : reach === "CAMPUS" ? (campuses[0]?.id ?? "") : "");
  const [classArmId, setClassArmId] = useState<string>(
    before ? (before.classArmId ?? "") : toClasses && classes.length === 1 ? classes[0].id : "",
  );
  const [status, setStatus] = useState<AnnouncementStatus>(initialAnnouncement?.status ?? AnnouncementStatus.PUBLISHED);
  const [isPinned, setIsPinned] = useState<boolean>(initialAnnouncement?.isPinned ?? false);
  const [expiresAt, setExpiresAt] = useState<string>(initialAnnouncement?.expiresAt ? initialAnnouncement.expiresAt.slice(0, 10) : "");

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const toggleRole = (role: Role) => {
    setTargetRoles((prev) => (prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role]));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) {
      setError("Please provide both a title and content body.");
      return;
    }

    setSaving(true);
    setError(null);

    // Of an audience that is already there only what was changed is sent: the server judges a notice's audience when it changes. A teacher's notice has the campus of its class.
    const audience = before
      ? {
          ...(sameRoles(targetRoles, before.targetRoles) ? {} : { targetRoles }),
          ...(campusId === (before.campusId ?? "") ? {} : { campusId: campusId || null }),
          ...(classArmId === (before.classArmId ?? "") ? {} : { classArmId: classArmId || null }),
        }
      : { targetRoles, classArmId: classArmId || null, ...(toClasses ? {} : { campusId: campusId || null }) };

    const payload = {
      title: title.trim(),
      body: body.trim(),
      ...audience,
      status,
      isPinned,
      expiresAt: expiresAt || null, // the day itself: the server keeps the notice until that day ends
    };

    try {
      const url = initialAnnouncement
        ? `/api/v1/schools/${schoolCode}/announcements/${initialAnnouncement.id}`
        : `/api/v1/schools/${schoolCode}/announcements`;
      const method = initialAnnouncement ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error?.message || "Failed to save announcement.");
      }

      onSaved();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error saving announcement.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!initialAnnouncement) return;
    if (!confirm("Are you sure you want to delete this announcement?")) return;

    setDeleting(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/schools/${schoolCode}/announcements/${initialAnnouncement.id}`, { method: "DELETE" });
      if (!res.ok) {
        const json = await res.json();
        throw new Error(json.error?.message || "Failed to delete announcement.");
      }
      onSaved();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error deleting announcement.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      title={before ? "Edit Announcement" : toClasses ? "Create Class Notice" : "Create Broadcast Notice"}
    >
      {error && <div className="mt-4 rounded-xl border border-danger-line bg-danger-bg p-3 text-sm text-danger-text">{error}</div>}

      <form onSubmit={handleSave} className="mt-4 space-y-4">
        <div>
          <label htmlFor={`${uid}-title-field`} className="block text-xs font-medium text-fg-muted">
            Announcement Title
          </label>
          <input
            id={`${uid}-title-field`}
            type="text"
            required
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. End of Term Examination Schedule Released"
            className="mt-1 w-full rounded-xl border border-line bg-field px-3 py-2 text-sm text-fg"
          />
        </div>

        <div>
          <label htmlFor={`${uid}-body`} className="block text-xs font-medium text-fg-muted">
            Notice Content
          </label>
          <textarea
            id={`${uid}-body`}
            required
            rows={4}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Enter the full message for students, parents, or staff..."
            className="mt-1 w-full rounded-xl border border-line bg-field px-3 py-2 text-sm text-fg"
          />
        </div>

        <div>
          <p id={`${uid}-roles`} className="block text-xs font-medium text-fg-muted mb-1.5">
            Target Audience Roles (Empty = {EVERYONE[reach]})
          </p>
          <div role="group" aria-labelledby={`${uid}-roles`} className="flex flex-wrap gap-2">
            {roles.map(({ role, label }) => {
              const checked = targetRoles.includes(role);
              return (
                <button
                  key={role}
                  type="button"
                  aria-pressed={checked}
                  onClick={() => toggleRole(role)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                    checked ? "bg-brand-strong text-white shadow-xs" : "border border-line bg-field text-fg-muted hover:text-fg"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <div className={toClasses ? "" : "grid grid-cols-2 gap-3"}>
          {!toClasses && (
            <div>
              <label htmlFor={`${uid}-campus`} className="block text-xs font-medium text-fg-muted">
                Campus{reach === "CAMPUS" ? "" : " (Optional)"}
              </label>
              <select
                id={`${uid}-campus`}
                value={campusId}
                onChange={(e) => setCampusId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-line bg-field px-3 py-2 text-sm text-fg"
              >
                {campusKept && <option value={before?.campusId ?? ""}>{before?.campusName ?? "All Campuses"} (as it is now)</option>}
                {reach === "SCHOOL" && <option value="">All Campuses</option>}
                {campuses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label htmlFor={`${uid}-arm`} className="block text-xs font-medium text-fg-muted">
              {toClasses ? "Class" : "Class Arm (Optional)"}
            </label>
            <select
              id={`${uid}-arm`}
              value={classArmId}
              onChange={(e) => setClassArmId(e.target.value)}
              required={toClasses && !classKept}
              className="mt-1 w-full rounded-xl border border-line bg-field px-3 py-2 text-sm text-fg"
            >
              {classKept && <option value={before?.classArmId ?? ""}>{before?.classArmName ?? "No single class"} (as it is now)</option>}
              {!toClasses && <option value="">All Class Arms</option>}
              {toClasses && !classKept && (
                <option value="" disabled>
                  Choose a class
                </option>
              )}
              {classes.map((arm) => (
                <option key={arm.id} value={arm.id}>
                  {arm.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor={`${uid}-status`} className="block text-xs font-medium text-fg-muted">
              Status
            </label>
            <select
              id={`${uid}-status`}
              value={status}
              onChange={(e) => setStatus(e.target.value as AnnouncementStatus)}
              className="mt-1 w-full rounded-xl border border-line bg-field px-3 py-2 text-sm text-fg"
            >
              <option value={AnnouncementStatus.PUBLISHED}>Published</option>
              <option value={AnnouncementStatus.DRAFT}>Draft</option>
              <option value={AnnouncementStatus.ARCHIVED}>Archived</option>
            </select>
          </div>

          <div>
            <label htmlFor={`${uid}-expires`} className="block text-xs font-medium text-fg-muted">
              Expires On (Optional)
            </label>
            <input
              id={`${uid}-expires`}
              type="date"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
              className="mt-1 w-full rounded-xl border border-line bg-field px-3 py-2 text-sm text-fg"
            />
          </div>
        </div>

        <div className="flex items-center gap-2 pt-1">
          <input
            type="checkbox"
            id={`${uid}-pinned`}
            checked={isPinned}
            onChange={(e) => setIsPinned(e.target.checked)}
            className="h-4 w-4 rounded border-line"
          />
          <label htmlFor={`${uid}-pinned`} className="text-xs font-medium text-fg">
            Pin to top of school feed
          </label>
        </div>

        <div className="mt-6 flex items-center justify-between border-t border-line pt-4">
          {initialAnnouncement ? (
            <button
              type="button"
              onClick={handleDelete}
              disabled={deleting || saving}
              className="rounded-xl border border-danger-line px-4 py-2 text-xs font-medium text-danger-text hover:bg-danger-bg disabled:opacity-50"
            >
              {deleting ? "Deleting..." : "Delete Notice"}
            </button>
          ) : (
            <div />
          )}

          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-line px-4 py-2 text-xs font-medium text-fg hover:bg-surface-2"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || deleting}
              className="rounded-xl bg-brand-strong px-4 py-2 text-xs font-medium text-white hover:bg-brand-strong-hover disabled:opacity-50"
            >
              {saving ? "Saving..." : before ? "Update Notice" : toClasses ? "Post to Class" : "Broadcast Notice"}
            </button>
          </div>
        </div>
      </form>
    </Dialog>
  );
}
