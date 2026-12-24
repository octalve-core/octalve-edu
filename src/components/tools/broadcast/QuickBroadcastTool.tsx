"use client";

import { useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { SelectField } from "@/components/ui/SelectField";
import { CheckCircle2Icon, MegaphoneIcon, RefreshCwIcon } from "@/components/ui/icons";
import { reasonOf, sendJson } from "@/components/auth/postJson";
import { nobodyMessage, withoutAddressMessage } from "@/components/communication/broadcastReach";
import { SendingProgress } from "@/components/communication/SendingProgress";
import type { useQueuePump } from "@/components/communication/useQueuePump";

interface QuickBroadcastToolProps {
  schoolCode?: string;
  /// A campus administrator reaches their own campus only (the route sees to it), so "everyone" is their campus and the words say so.
  ownCampusOnly?: boolean;
  /// Sends the queued messages, the way the Communication screen does. The drawer holds it, so it goes on when this tool is closed.
  pump: ReturnType<typeof useQueuePump>;
}

const CHANNEL_NAMES = { SMS: "SMS", WHATSAPP: "WhatsApp", EMAIL: "email" } as const;

const URGENCY_PRESETS = [
  {
    title: "Weather / Early Closure",
    body: "Notice: Due to severe weather conditions, school will dismiss early today at 1:00 PM. School buses will depart promptly. Please ensure pickup.",
  },
  {
    title: "Emergency PTA Meeting",
    body: "Urgent Reminder: An emergency Parents-Teachers consultation will hold tomorrow at 10:00 AM in the school main hall. Attendance is mandatory.",
  },
  {
    title: "Fee Payment Deadline",
    body: "Important: School tuition and term fees deadline is approaching. Please settle outstanding balances to ensure uninterrupted academic access.",
  },
  {
    title: "Mid-Term Break",
    body: "Reminder: Mid-term break commences this Friday. School will resume regular academic sessions next Tuesday. Have a restful break.",
  },
];

export function QuickBroadcastTool({ schoolCode, ownCampusOnly = false, pump }: QuickBroadcastToolProps) {
  const [channel, setChannel] = useState<"SMS" | "WHATSAPP" | "EMAIL">("SMS");
  const [audienceRole, setAudienceRole] = useState<"ALL" | "GUARDIAN" | "STAFF">("GUARDIAN");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /// The alert reached nobody: nothing was queued, and what was written is kept.
  const [nobody, setNobody] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [queued, setQueued] = useState<{ count: number; withoutAddress: number } | null>(null);

  const audiences = [
    { value: "GUARDIAN", label: "Guardians & Parents" },
    { value: "STAFF", label: "Teachers & Staff" },
    { value: "ALL", label: ownCampusOnly ? "Everyone on Your Campus" : "Entire School Community" },
  ];
  const audienceLabel = audiences.find((audience) => audience.value === audienceRole)?.label;

  const charCount = body.length;
  const smsSegments = Math.max(1, Math.ceil(charCount / 160));

  const handleApplyPreset = (presetBody: string) => {
    setBody(presetBody);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim()) {
      setError("Please compose your broadcast message before sending.");
      return;
    }
    // a message to everyone is asked about first, as in the Broadcast Composer
    if (audienceRole === "ALL") setConfirmOpen(true);
    else void send();
  };

  const send = async () => {
    setError(null);
    setNobody(null);
    setSubmitting(true);

    const res = await sendJson(`/api/v1/schools/${schoolCode}/communication/broadcast`, "POST", {
      channel,
      audienceRole,
      subject: channel === "EMAIL" ? subject.trim() || "Urgent School Announcement" : undefined,
      body: body.trim(),
    });

    setSubmitting(false);
    setConfirmOpen(false);

    if (!res.ok) {
      setError(reasonOf(res, "The alert could not be queued. Please try again."));
      return;
    }

    const data = res.data as { count?: number; withoutAddress?: number } | undefined;
    const count = data?.count ?? 0;
    const withoutAddress = data?.withoutAddress ?? 0;
    if (count === 0) {
      setNobody(nobodyMessage(channel, withoutAddress));
      return;
    }
    setQueued({ count, withoutAddress });
    pump.begin({ total: count, done: 0, sent: 0, failed: 0, retrying: 0 });
  };

  const resetForm = () => {
    setBody("");
    setSubject("");
    setQueued(null);
    setError(null);
  };

  if (!schoolCode) {
    return (
      <div className="rounded-xl border border-line bg-canvas p-6 text-center text-xs text-fg-muted">
        Select or navigate into a school context to dispatch quick announcements.
      </div>
    );
  }

  const progress = (
    <SendingProgress
      state={pump.state}
      onRetry={() => void pump.resume()}
      onDismiss={pump.dismiss}
      whileSending="You can close Quick Tools and go on working in this school. Keep this browser tab open until it finishes"
    />
  );

  if (queued) {
    return (
      <div className="space-y-4 py-3">
        <div className="text-center" role="status">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400">
            <CheckCircle2Icon className="h-7 w-7" />
          </div>
          <h3 className="mt-4 text-base font-bold text-fg">Alert Queued</h3>
          <p className="mt-1 text-xs text-fg-muted">
            {`Queued by ${CHANNEL_NAMES[channel]} for ${queued.count} recipient${queued.count === 1 ? "" : "s"} (${audienceLabel}).`}
            {queued.withoutAddress > 0 && ` Not included: ${withoutAddressMessage(channel, queued.withoutAddress)}`}
          </p>
        </div>

        {progress}

        <div className="pt-2">
          <Button variant="secondary" onClick={resetForm} className="flex items-center gap-1.5 text-xs mx-auto">
            <RefreshCwIcon className="h-3.5 w-3.5" />
            <span>Send Another Alert</span>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {progress}

      {error && (
        <Alert variant="error">
          <span>{error}</span>
        </Alert>
      )}

      {nobody && (
        <Alert variant="warning">
          <span>{nobody}</span>
        </Alert>
      )}

      {/* Channel and Audience Selectors */}
      <div className="grid grid-cols-2 gap-3">
        <SelectField
          label="Channel"
          value={channel}
          options={[
            { value: "SMS", label: "SMS Message" },
            { value: "WHATSAPP", label: "WhatsApp" },
            { value: "EMAIL", label: "Email" },
          ]}
          onChange={(e) => setChannel(e.target.value as typeof channel)}
        />

        <SelectField
          label="Audience"
          value={audienceRole}
          options={audiences}
          onChange={(e) => setAudienceRole(e.target.value as typeof audienceRole)}
        />
      </div>

      {channel === "EMAIL" && (
        <div>
          <label htmlFor="broadcast-subject" className="block text-xs font-semibold text-fg mb-1">
            Subject Line
          </label>
          <input
            id="broadcast-subject"
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="e.g. Urgent Notice: School Closing Early"
            className="w-full rounded-xl border border-line bg-canvas px-3 py-2 text-xs text-fg focus:border-brand-strong focus:outline-none"
            required
          />
        </div>
      )}

      {/* Quick Urgency Preset Chips */}
      <div>
        <span className="block text-[11px] font-medium text-fg-muted mb-1.5">Urgency Presets:</span>
        <div className="flex flex-wrap gap-1.5">
          {URGENCY_PRESETS.map((p) => (
            <button
              key={p.title}
              type="button"
              onClick={() => handleApplyPreset(p.body)}
              className="rounded-lg border border-line bg-surface px-2 py-1 text-[10px] text-fg hover:bg-surface-2 transition-colors"
            >
              {p.title}
            </button>
          ))}
        </div>
      </div>

      {/* Message Body */}
      <div>
        <div className="flex items-center justify-between mb-1">
          <label htmlFor="broadcast-body" className="block text-xs font-semibold text-fg">
            Message Body
          </label>
          {channel === "SMS" && (
            <span className="text-[10px] font-mono text-fg-muted">
              {charCount} chars · {smsSegments} SMS page{smsSegments > 1 ? "s" : ""}
            </span>
          )}
        </div>
        <textarea
          id="broadcast-body"
          rows={4}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Compose quick urgent broadcast..."
          className="w-full rounded-xl border border-line bg-canvas p-3 text-xs text-fg placeholder:text-fg-muted focus:border-brand-strong focus:outline-none resize-none"
          required
        />
      </div>

      <div className="pt-1">
        <Button
          type="submit"
          variant="primary"
          className="w-full justify-center text-xs font-semibold flex items-center gap-2"
          disabled={submitting}
        >
          <MegaphoneIcon className="h-4 w-4" />
          <span>{submitting ? "Queuing..." : `Send Urgent ${channel}`}</span>
        </Button>
      </div>

      <Dialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title={ownCampusOnly ? "Send to everyone on your campus?" : "Send to the whole school?"}
        description={`This ${CHANNEL_NAMES[channel]} alert goes to every guardian and every member of staff ${ownCampusOnly ? "of your campus" : "in the school"} who has ${channel === "EMAIL" ? "an email address" : "a phone number"} on record.`}
      >
        <div className="space-y-3 text-sm text-fg">
          <p className="max-h-40 overflow-y-auto rounded-lg border border-line bg-surface-2 p-2.5 text-xs break-words whitespace-pre-wrap">
            {body.trim()}
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setConfirmOpen(false)} disabled={submitting} data-initial-focus>
              Cancel
            </Button>
            <Button onClick={() => void send()} loading={submitting}>
              Send to Everyone
            </Button>
          </div>
        </div>
      </Dialog>
    </form>
  );
}
