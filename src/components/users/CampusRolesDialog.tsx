"use client";

import { useRef, useState, type FormEvent } from "react";
import { FACTOR_FORMAT_ERROR, SecondFactorField, factorPayload, type FactorMode } from "@/components/auth/SecondFactorField";
import { NETWORK_ERROR, RATE_LIMITED, SESSION_ENDED, sendJson } from "@/components/auth/postJson";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { CheckboxField } from "@/components/ui/CheckboxField";
import { Dialog } from "@/components/ui/Dialog";
import { PasswordField } from "@/components/ui/PasswordField";
import { SelectField } from "@/components/ui/SelectField";
import { ROLE_LABELS } from "@/lib/roles";
import {
  PERMISSION_OPTIONS,
  POST_ROLE_NAMES,
  canHoldPermissions,
  displayName,
  lessonsNote,
  permissionLabel,
  type CampusOption,
  type Member,
  type PermissionName,
  type PostRoleName,
} from "./model";

/// What the person is at each campus of the school besides their main one (ADR 0019), for a school administrator: all of it saved together or not at all. Only what changed is sent. The server
/// decides; its refusals are shown beside the campus they are about.
export function CampusRolesDialog({
  member,
  onClose,
  schoolCode,
  campuses,
  hasMfa,
  onSaved,
}: {
  member: Member | null;
  onClose: () => void;
  schoolCode: string;
  campuses: CampusOption[];
  /// Whether the person using the page has two-step verification: they prove who they are with a code, or else with their password.
  hasMfa: boolean;
  onSaved: (member: Member, summary: string) => void;
}) {
  return (
    <Dialog
      open={member !== null}
      onClose={onClose}
      title={member ? `Campuses and roles for ${displayName(member)}` : "Campuses and roles"}
      description="What they are at each campus. It takes effect on their next request. No email is sent."
      wide
    >
      {member && (
        <RolesForm
          key={member.userId}
          member={member}
          onClose={onClose}
          schoolCode={schoolCode}
          campuses={campuses}
          hasMfa={hasMfa}
          onSaved={onSaved}
        />
      )}
    </Dialog>
  );
}

type Choice = { role: PostRoleName | ""; permissions: PermissionName[] };
const NO_ROLE: Choice = { role: "", permissions: [] };
const inOrder = (permissions: readonly PermissionName[]) =>
  PERMISSION_OPTIONS.map((option) => option.value).filter((value) => permissions.includes(value));
/// A role that can hold no extra permissions has none, whatever was ticked before it was chosen.
const settled = (choice: Choice): Choice => ({
  role: choice.role,
  permissions: choice.role !== "" && canHoldPermissions(choice.role) ? inOrder(choice.permissions) : [],
});
const sameChoice = (a: Choice, b: Choice) => JSON.stringify(settled(a)) === JSON.stringify(settled(b));

function RolesForm({
  member,
  onClose,
  schoolCode,
  campuses,
  hasMfa,
  onSaved,
}: {
  member: Member;
  onClose: () => void;
  schoolCode: string;
  campuses: CampusOption[];
  hasMfa: boolean;
  onSaved: (member: Member, summary: string) => void;
}) {
  const name = displayName(member);
  const heldAt = (campusId: string): Choice => {
    const post = member.posts.find((held) => held.campusId === campusId);
    return post ? { role: post.role, permissions: post.permissions } : NO_ROLE;
  };
  // The campuses they work at come first, then the others by name.
  const others = campuses.filter((campus) => campus.id !== member.campusId);
  const listed = [...others.filter((campus) => heldAt(campus.id).role !== ""), ...others.filter((campus) => heldAt(campus.id).role === "")];

  const [choices, setChoices] = useState<Record<string, Choice>>(() => Object.fromEntries(listed.map((c) => [c.id, heldAt(c.id)])));
  const [open, setOpen] = useState<string | null>(null); // the campus whose extra permissions are being chosen
  const [mode, setMode] = useState<FactorMode>("code");
  const [proof, setProof] = useState("");
  const [proofError, setProofError] = useState<string | null>(null);
  const [campusErrors, setCampusErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  const deactivated = member.status === "deactivated";
  const changed = listed.filter((campus) => !sameChoice(choices[campus.id]!, heldAt(campus.id)));
  const promotedAt = changed.filter((campus) => choices[campus.id]!.role === "CAMPUS_ADMIN" && heldAt(campus.id).role !== "CAMPUS_ADMIN");
  const needsProof = promotedAt.length > 0;

  const choose = (campusId: string, next: Partial<Choice>) => {
    setChoices((current) => ({ ...current, [campusId]: { ...current[campusId]!, ...next } }));
    setCampusErrors((current) => ({ ...current, [campusId]: "" }));
    setFormError(null);
  };
  /// Puts focus on the first field that is refused, once it says so.
  const focusRefused = () => requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || changed.length === 0) return;
    setFormError(null);
    setProofError(null);
    setCampusErrors({});

    let stepUp: { type: "totp" | "recovery" | "password"; value: string } | undefined;
    if (needsProof) {
      const problem = hasMfa ? (factorPayload(mode, proof) ? null : FACTOR_FORMAT_ERROR[mode]) : proof ? null : "Enter your password.";
      if (problem) {
        setProofError(problem);
        focusRefused();
        return;
      }
      // the password goes exactly as it was typed
      stepUp = hasMfa ? { type: mode === "code" ? "totp" : "recovery", value: proof.trim() } : { type: "password", value: proof };
    }

    const posts = changed.map((campus) => {
      const { role, permissions } = settled(choices[campus.id]!);
      return { campusId: campus.id, role: role || null, ...(role !== "" && canHoldPermissions(role) ? { permissions } : {}) };
    });
    setPending(true);
    const reply = await sendJson(`/api/v1/schools/${schoolCode}/members/${member.userId}/posts`, "PATCH", {
      posts,
      ...(stepUp ? { stepUp } : {}),
    });
    setPending(false);

    if (reply.ok) {
      const nameOf = (id: string) => campuses.find((campus) => campus.id === id)?.name ?? "a campus";
      const saved = changed.map((campus) => {
        const { role } = choices[campus.id]!;
        return `${campus.name}: ${role === "" ? "no role" : ROLE_LABELS[role]}`;
      });
      const nothingAt = (reply.data!.approvesNothingAt as string[]).map(nameOf);
      const left = (reply.data!.lessonsLeft as { campusId: string; lessons: number }[]).map(({ campusId, lessons }) => ({
        campus: nameOf(campusId),
        lessons,
      }));
      return onSaved(
        member,
        `Saved for ${name}. ${saved.join("; ")}.${
          nothingAt.length > 0
            ? ` They can't approve results at ${nothingAt.join(" or ")} yet: choose what they approve on Settings, under results approval.`
            : ""
        }${lessonsNote(left)}`,
      );
    }

    // A code that was right is spent even when the change is then refused, so it is asked for again; what was chosen stays.
    setProof("");
    const refused: Record<string, string> = {};
    for (const problem of reply.details ?? []) {
      const at = /^body\.posts\.(\d+)\./.exec(problem.path);
      if (at && posts[Number(at[1])]) refused[posts[Number(at[1])]!.campusId] = problem.message;
    }
    const aboutProof = reply.details?.find((problem) => problem.path === "body.stepUp.value")?.message;
    if (Object.keys(refused).length > 0) setCampusErrors(refused);
    else if (aboutProof) setProofError(reply.message ?? aboutProof);
    else if (reply.status === 401) setFormError(SESSION_ENDED);
    else if (reply.status === 429) setFormError(reply.message ?? RATE_LIMITED);
    else if (reply.status === 0) setFormError(NETWORK_ERROR);
    else setFormError(reply.message ?? "We couldn't save that change. Please try again.");
    focusRefused();
  }

  return (
    <form ref={formRef} onSubmit={submit} noValidate className="space-y-5">
      <p className="rounded-xl border border-line bg-surface-2 p-3 text-sm text-fg-2">
        {member.campusName ? (
          <>
            <span className="font-semibold text-fg">Main campus: {member.campusName}</span>, {ROLE_LABELS[member.role]}. It opens first when
            they sign in, and links in emails open it. Change it with Edit.
          </>
        ) : (
          <>
            <span className="font-semibold text-fg">Main role: {ROLE_LABELS[member.role]}</span>, no specific campus. Change it with Edit.
          </>
        )}
      </p>
      {deactivated && <Alert variant="info">They are deactivated. You can end roles here. Reactivate them to give new ones.</Alert>}
      {listed.length === 0 && <p className="text-sm text-fg-muted">The school has no other campus.</p>}

      <ul className="divide-y divide-line">
        {listed.map((campus) => {
          const choice = choices[campus.id]!;
          const held = heldAt(campus.id);
          const ending = held.role !== "" && choice.role === "";
          const canHold = choice.role !== "" && canHoldPermissions(choice.role);
          const choosing = open === campus.id;
          const chosen = inOrder(choice.permissions);
          return (
            <li key={campus.id} className="space-y-2 py-4 first:pt-0 last:pb-0">
              <SelectField
                label={campus.name}
                value={choice.role}
                onChange={(e) => choose(campus.id, { role: e.target.value as Choice["role"] })}
                options={[
                  { value: "", label: "No role here" },
                  ...POST_ROLE_NAMES.filter((role) => !deactivated || role === held.role).map((role) => ({
                    value: role,
                    label: ROLE_LABELS[role],
                  })),
                ]}
                error={campusErrors[campus.id] || null}
                disabled={pending || (deactivated && held.role === "")}
              />
              {ending && (
                <p className="text-xs text-fg-muted">
                  They lose access to {campus.name} on their next request. The subjects they teach there are taken off them. Lessons stay on
                  the timetable until you give them to somebody else. Nothing they did there is deleted.
                </p>
              )}
              {canHold && !deactivated && (
                <div>
                  <p className="flex flex-wrap items-center gap-x-3 text-sm text-fg-2">
                    <span>
                      Extra permissions:{" "}
                      {chosen.length === 0 ? "none" : chosen.map((permission) => permissionLabel(permission).toLowerCase()).join(", ")}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      aria-expanded={choosing}
                      aria-label={`${choosing ? "Close" : "Choose"} the extra permissions at ${campus.name}`}
                      onClick={() => setOpen(choosing ? null : campus.id)}
                      disabled={pending}
                    >
                      {choosing ? "Close" : "Choose"}
                    </Button>
                  </p>
                  {choosing && (
                    <fieldset disabled={pending} className="mt-1">
                      <legend className="sr-only">Extra permissions at {campus.name}</legend>
                      {PERMISSION_OPTIONS.map((option) => (
                        <div key={option.value}>
                          <CheckboxField
                            label={option.label}
                            checked={choice.permissions.includes(option.value)}
                            onChange={(e) =>
                              choose(campus.id, {
                                permissions: e.target.checked
                                  ? [...choice.permissions, option.value]
                                  : choice.permissions.filter((permission) => permission !== option.value),
                              })
                            }
                            aria-describedby={`post-help-${campus.id}-${option.value}`}
                          />
                          <p id={`post-help-${campus.id}-${option.value}`} className="-mt-1 ml-8 text-xs text-fg-muted">
                            {option.help}
                          </p>
                        </div>
                      ))}
                    </fieldset>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {needsProof && (
        <fieldset disabled={pending} className="space-y-3 rounded-xl border border-line p-4">
          <legend className="px-1 text-sm font-semibold text-fg">Confirm it is you</legend>
          <p className="text-sm text-fg-2">
            {name} will be able to change the people, classes, payments and notices of{" "}
            {promotedAt.map((campus) => campus.name).join(" and ")}.
          </p>
          {hasMfa ? (
            <>
              <SecondFactorField mode={mode} value={proof} onChange={setProof} error={proofError} disabled={pending} />
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setMode(mode === "code" ? "recovery" : "code");
                  setProof("");
                  setProofError(null);
                }}
              >
                {mode === "code" ? "Use a recovery code instead" : "Use your authenticator app instead"}
              </Button>
            </>
          ) : (
            <PasswordField
              label="Your password"
              name="password"
              autoComplete="current-password"
              value={proof}
              onChange={(e) => setProof(e.target.value)}
              error={proofError}
              disabled={pending}
            />
          )}
        </fieldset>
      )}

      {formError && <Alert variant="error">{formError}</Alert>}
      <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-fg-muted" aria-live="polite">
          {changed.length === 0 ? "No changes yet" : `${changed.length} ${changed.length === 1 ? "change" : "changes"}`}
        </p>
        <div className="flex flex-col-reverse gap-3 sm:flex-row">
          <Button variant="ghost" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" loading={pending} disabled={changed.length === 0}>
            {pending ? "Saving…" : "Save"}
          </Button>
        </div>
      </div>
    </form>
  );
}
