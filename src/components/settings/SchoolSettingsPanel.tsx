"use client";

import { useMemo, useState } from "react";
import { BillingCycle, DiscountWorkflowMode, FeeCostBearer, RolloverMode, UnsectionedClassApproval } from "@prisma/client";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { SelectField } from "@/components/ui/SelectField";
import { Switch } from "@/components/ui/Switch";
import { AlertTriangleIcon, BuildingIcon, CalendarIcon, CheckIcon, ShieldCheckIcon, SlidersIcon } from "@/components/ui/icons";
import { useApi } from "@/components/academics/useApi";
import { sendJson } from "@/components/auth/postJson";
import { computeSettingsDeltas, type UpdatableSettings } from "@/lib/school-settings/rules";
import type { SchoolSettingsDetail } from "@/lib/school-settings/service";
import { ResultsApprovalPanel } from "./ResultsApprovalPanel";
import { SettingsAuditLog } from "./SettingsAuditLog";
import { StepUpModal } from "./StepUpModal";

/// The names the browser knows, with UTC first (what a school is on until it chooses). The server checks whatever is sent; this is only the list to choose from.
const TIME_ZONES: string[] = (() => {
  try {
    return ["UTC", ...Intl.supportedValuesOf("timeZone").filter((zone) => zone !== "UTC")];
  } catch {
    return [
      "UTC",
      "Africa/Lagos",
      "Africa/Accra",
      "Africa/Nairobi",
      "Africa/Cairo",
      "Asia/Dubai",
      "Asia/Karachi",
      "Asia/Kolkata",
      "Europe/London",
    ];
  }
})();

interface SchoolSettingsPanelProps {
  schoolCode: string;
}

export function SchoolSettingsPanel({ schoolCode }: SchoolSettingsPanelProps) {
  const { reply, loading, error, reload } = useApi(`/api/v1/schools/${schoolCode}/settings`);
  const [activeTab, setActiveTab] = useState<"settings" | "approval" | "audit">("settings");

  // Staged modifications
  const [staged, setStaged] = useState<UpdatableSettings>({});
  const [stepUpOpen, setStepUpOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);

  const detail = reply?.data as SchoolSettingsDetail | undefined;
  const currentSettings = detail?.settings;
  const auditLog = detail?.auditLog ?? [];
  const hasMfa = detail?.hasMfa ?? false;

  // Active settings merged with staged overrides
  const effectiveSettings = useMemo(() => {
    if (!currentSettings) return null;
    return {
      ...currentSettings,
      ...staged,
    };
  }, [currentSettings, staged]);

  // Compute pending deltas
  const pendingDeltas = useMemo(() => {
    if (!currentSettings) return [];
    return computeSettingsDeltas(currentSettings, staged);
  }, [currentSettings, staged]);

  const hasChanges = pendingDeltas.length > 0;

  const handleToggle = (field: keyof UpdatableSettings) => {
    if (!effectiveSettings) return;
    const currentVal = effectiveSettings[field] as boolean;
    const newVal = !currentVal;

    setStaged((prev) => ({
      ...prev,
      [field]: newVal,
    }));
    setSaveSuccess(null);
  };

  const handleSelect = (field: keyof UpdatableSettings, value: string) => {
    setStaged((prev) => ({
      ...prev,
      [field]: value,
    }));
    setSaveSuccess(null);
  };

  const handleReset = () => {
    setStaged({});
    setSaveError(null);
    setSaveSuccess(null);
  };

  const handleConfirmStepUp = async (stepUp: { type: "totp" | "recovery" | "password"; value: string }) => {
    setSaving(true);
    setSaveError(null);

    try {
      const res = await sendJson(`/api/v1/schools/${schoolCode}/settings`, "PATCH", {
        changes: staged,
        stepUp,
      });

      if (!res.ok) {
        setSaveError(res.message || "Failed to update settings. Please check your credentials.");
        setSaving(false);
        return;
      }

      setSaving(false);
      setStepUpOpen(false);
      setStaged({});
      setSaveSuccess("School configuration updated successfully and recorded in audit log.");
      await reload(true);
    } catch {
      setSaveError("A network error occurred while updating settings.");
      setSaving(false);
    }
  };

  if (loading && !detail) {
    return (
      <div className="flex h-64 items-center justify-center rounded-2xl border border-line bg-surface">
        <p className="text-sm text-fg-muted">Loading school configuration...</p>
      </div>
    );
  }

  if (error || !effectiveSettings) {
    return (
      <div className="rounded-2xl border border-line bg-surface p-6">
        <Alert variant="error">{error || "Failed to load school settings."}</Alert>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Tab Navigation */}
      <div className="flex items-center justify-between border-b border-line pb-4">
        <div className="flex gap-2">
          <button
            type="button"
            aria-current={activeTab === "settings" ? "true" : undefined}
            onClick={() => setActiveTab("settings")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors ${
              activeTab === "settings" ? "bg-brand-tint text-brand-fg" : "text-fg-muted hover:bg-surface-2 hover:text-fg"
            }`}
          >
            <SlidersIcon className="h-4 w-4" />
            Configuration
          </button>
          <button
            type="button"
            aria-current={activeTab === "approval" ? "true" : undefined}
            onClick={() => setActiveTab("approval")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors ${
              activeTab === "approval" ? "bg-brand-tint text-brand-fg" : "text-fg-muted hover:bg-surface-2 hover:text-fg"
            }`}
          >
            <CheckIcon className="h-4 w-4" />
            Results approval
          </button>
          <button
            type="button"
            aria-current={activeTab === "audit" ? "true" : undefined}
            onClick={() => setActiveTab("audit")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors ${
              activeTab === "audit" ? "bg-brand-tint text-brand-fg" : "text-fg-muted hover:bg-surface-2 hover:text-fg"
            }`}
          >
            <ShieldCheckIcon className="h-4 w-4" />
            Audit History ({auditLog.length})
          </button>
        </div>

        {hasChanges && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-warn-line bg-warn-bg px-3 py-1 text-xs font-medium text-warn-fg">
            <span className="h-1.5 w-1.5 rounded-full bg-warn-icon" />
            {pendingDeltas.length} unsaved {pendingDeltas.length === 1 ? "change" : "changes"}
          </span>
        )}
      </div>

      {saveSuccess && <Alert variant="success">{saveSuccess}</Alert>}

      {activeTab === "audit" ? (
        <SettingsAuditLog auditLog={auditLog} />
      ) : activeTab === "approval" ? (
        <ResultsApprovalPanel schoolCode={schoolCode} hasMfa={hasMfa} />
      ) : (
        <div className="grid gap-6 md:grid-cols-2">
          {/* Section 1: Academic & Grading Controls */}
          <div className="rounded-2xl border border-line bg-surface p-5 shadow-xs space-y-5">
            <div className="flex items-center gap-3 border-b border-line pb-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-tint text-brand-fg">
                <CalendarIcon className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-fg">Academic & Grading Controls</h3>
                <p className="text-xs text-fg-muted">Examination publishing and student rollover automation</p>
              </div>
            </div>

            <div className="space-y-4">
              {/* Result Approval Required */}
              <div className="flex items-start justify-between gap-4 pt-1">
                <div className="space-y-0.5">
                  <label htmlFor="result-approval-toggle" className="text-xs font-semibold text-fg cursor-pointer">
                    Result Approval Workflow
                  </label>
                  <p className="text-xs text-fg-muted">
                    When enabled, scores must transition from DRAFT &rarr; SUBMITTED &rarr; APPROVED before publishing to parents.
                  </p>
                </div>
                <Switch
                  id="result-approval-toggle"
                  checked={effectiveSettings.resultApprovalRequired}
                  onChange={() => handleToggle("resultApprovalRequired")}
                />
              </div>

              {/* Results of a class that has no section (ADR 0018) */}
              <SelectField
                label="Results of a class with no section"
                value={effectiveSettings.unsectionedClassApproval}
                onChange={(e) => handleSelect("unsectionedClassApproval", e.target.value)}
                options={[
                  { value: UnsectionedClassApproval.GENERAL_OR_CLASS_ONLY, label: "Only a General approver, or one given that class" },
                  { value: UnsectionedClassApproval.ANY_SECTION_APPROVER, label: "Also any approver of a section on the same campus" },
                ]}
                hint="Who may approve the results of a class that is in no section. A General approver, or someone given that class by name, always may. The second choice lets more people approve, so saving it carries the security warning."
              />

              {/* Rollover Mode */}
              <SelectField
                label="Year-End Student Rollover"
                value={effectiveSettings.rolloverMode}
                onChange={(e) => handleSelect("rolloverMode", e.target.value)}
                options={[
                  { value: RolloverMode.ADMIN_CONFIRMED, label: "Admin-Confirmed (Bursar/Admin approves batch)" },
                  { value: RolloverMode.AUTOMATIC, label: "Automatic (Session close triggers student advancement)" },
                ]}
                hint="Governs whether promotion/graduation runs automatically on session closure or requires explicit review."
              />

              {/* The school's own day (the daily practice cap and the daily report limit start at midnight here) */}
              <SelectField
                label="School time zone"
                value={effectiveSettings.timeZone}
                onChange={(e) => handleSelect("timeZone", e.target.value)}
                options={(TIME_ZONES.includes(effectiveSettings.timeZone) ? TIME_ZONES : [effectiveSettings.timeZone, ...TIME_ZONES]).map(
                  (zone) => ({
                    value: zone,
                    label: zone,
                  }),
                )}
                hint="Where the school's day starts. A pupil's daily practice allowance and the number of reports one person may make in a day start again at midnight in this time zone. Until it is chosen, the day is the UTC day."
              />

              {/* Class Auto-Assignment */}
              <div className="flex items-start justify-between gap-4 pt-2">
                <div className="space-y-0.5">
                  <label htmlFor="class-auto-assign-toggle" className="text-xs font-semibold text-fg cursor-pointer">
                    Class Arm Auto-Assignment
                  </label>
                  <p className="text-xs text-fg-muted">
                    Automatically balance and stream enrolled students into class arms based on seat capacity.
                  </p>
                </div>
                <Switch
                  id="class-auto-assign-toggle"
                  checked={effectiveSettings.classAutoAssignment}
                  onChange={() => handleToggle("classAutoAssignment")}
                />
              </div>
            </div>
          </div>

          {/* Section 2: Finance & Invoicing Controls */}
          <div className="rounded-2xl border border-line bg-surface p-5 shadow-xs space-y-5">
            <div className="flex items-center gap-3 border-b border-line pb-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-tint text-brand-fg">
                <BuildingIcon className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-fg">Finance & Billing Workflows</h3>
                <p className="text-xs text-fg-muted">Billing cycles, automated reminders, and cost bearer policies</p>
              </div>
            </div>

            <div className="space-y-4">
              {/* Billing Cycle */}
              <SelectField
                label="Default Billing Cycle"
                value={effectiveSettings.billingCycle}
                onChange={(e) => handleSelect("billingCycle", e.target.value)}
                options={[
                  { value: BillingCycle.PER_TERM, label: "Per Term (Termly invoicing & fee structures)" },
                  { value: BillingCycle.PER_SESSION, label: "Per Session (Annual single session billing)" },
                ]}
                hint="Controls the default frequency for recurring tuition and fee generation."
              />

              {/* Discount / Waiver Workflow */}
              <SelectField
                label="Discount & Waiver Mode"
                value={effectiveSettings.discountWorkflowMode}
                onChange={(e) => handleSelect("discountWorkflowMode", e.target.value)}
                options={[
                  { value: DiscountWorkflowMode.MANUAL_OVERRIDE, label: "Manual Bursar Override (Direct audit log)" },
                  { value: DiscountWorkflowMode.APPROVAL_REQUIRED, label: "Multi-Step Approval Required (Admin sign-off)" },
                ]}
                hint="Governs whether staff can apply fee discounts directly or if administrator sign-off is mandatory."
              />

              {/* Fee Cost Bearer */}
              <SelectField
                label="Payment Gateway Cost Bearer"
                value={effectiveSettings.feeCostBearer}
                onChange={(e) => handleSelect("feeCostBearer", e.target.value)}
                options={[
                  { value: FeeCostBearer.SCHOOL_ABSORBS, label: "School Absorbs (Net deduction from payout)" },
                  { value: FeeCostBearer.PASSED_TO_PARENT, label: "Passed to Parent (Surcharged at checkout)" },
                ]}
                hint="Determines whether Paystack processing and transaction fees are paid by the school or added to the parent's total."
              />

              {/* Automated Fee Reminders */}
              <div className="flex items-start justify-between gap-4 pt-1">
                <div className="space-y-0.5">
                  <label htmlFor="fee-reminder-toggle" className="text-xs font-semibold text-fg cursor-pointer">
                    Automated Fee Reminders
                  </label>
                  <p className="text-xs text-fg-muted">
                    Send automated payment notifications via email and WhatsApp links when invoices approach due date.
                  </p>
                </div>
                <Switch
                  id="fee-reminder-toggle"
                  checked={effectiveSettings.feeReminderEnabled}
                  onChange={() => handleToggle("feeReminderEnabled")}
                />
              </div>
            </div>
          </div>

          {/* Section 3: Security & Architecture (Spans 2 columns) */}
          <div className="rounded-2xl border border-line bg-surface p-5 shadow-xs space-y-5 md:col-span-2">
            <div className="flex items-center gap-3 border-b border-line pb-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-tint text-brand-fg">
                <AlertTriangleIcon className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-fg">Security & Multi-Campus Architecture</h3>
                <p className="text-xs text-fg-muted">Tenant boundaries and privileged identity enforcement</p>
              </div>
            </div>

            <div className="grid gap-6 md:grid-cols-2">
              {/* Teaching Staff MFA */}
              <div className="flex items-start justify-between gap-4 rounded-xl border border-line bg-field/30 p-4">
                <div className="space-y-0.5">
                  <label htmlFor="mfa-teaching-toggle" className="text-xs font-bold text-fg cursor-pointer">
                    Mandatory MFA for Teaching Staff
                  </label>
                  <p className="text-xs text-fg-muted">
                    Requires two-factor authentication (TOTP or recovery codes) before teachers can enter scores or mark attendance.
                  </p>
                </div>
                <Switch
                  id="mfa-teaching-toggle"
                  checked={effectiveSettings.mfaRequiredForTeaching}
                  onChange={() => handleToggle("mfaRequiredForTeaching")}
                />
              </div>

              <div className="flex items-start justify-between gap-4 rounded-xl border border-line bg-field/30 p-4">
                <div className="space-y-0.5">
                  <label htmlFor="mfa-admins-toggle" className="text-xs font-bold text-fg cursor-pointer">
                    Administrators must use two-step verification
                  </label>
                  <p id="mfa-admins-hint" className="text-xs text-fg-muted">
                    Until they set it up, administrators and campus administrators cannot open this school&apos;s pages. Tell them first.
                    {!hasMfa && " To turn this on, set it up on your own account first."}
                  </p>
                </div>
                <Switch
                  id="mfa-admins-toggle"
                  aria-describedby="mfa-admins-hint"
                  checked={effectiveSettings.mfaRequiredForAdmins}
                  disabled={!hasMfa && !effectiveSettings.mfaRequiredForAdmins}
                  onChange={() => handleToggle("mfaRequiredForAdmins")}
                />
              </div>

              <div className="flex items-start justify-between gap-4 rounded-xl border border-line bg-field/30 p-4">
                <div className="space-y-0.5">
                  <label htmlFor="guardian-codes-toggle" className="text-xs font-bold text-fg cursor-pointer">
                    Access codes for guardians
                  </label>
                  <p className="text-xs text-fg-muted">
                    Guardians without an e-mail address can be given a code on paper that opens the portal for their children for the term.
                  </p>
                </div>
                <Switch
                  id="guardian-codes-toggle"
                  checked={effectiveSettings.accessCodesForGuardians}
                  onChange={() => handleToggle("accessCodesForGuardians")}
                />
              </div>

              <div className="flex items-start justify-between gap-4 rounded-xl border border-line bg-field/30 p-4">
                <div className="space-y-0.5">
                  <label htmlFor="student-codes-toggle" className="text-xs font-bold text-fg cursor-pointer">
                    Access codes for pupils
                  </label>
                  <p className="text-xs text-fg-muted">
                    Pupils without an e-mail address can be given a code on paper that opens their own portal for the term.
                  </p>
                </div>
                <Switch
                  id="student-codes-toggle"
                  checked={effectiveSettings.accessCodesForStudents}
                  onChange={() => handleToggle("accessCodesForStudents")}
                />
              </div>

              {/* Multi-Campus */}
              <div className="flex items-start justify-between gap-4 rounded-xl border border-line bg-field/30 p-4">
                <div className="space-y-0.5">
                  <label htmlFor="multi-campus-toggle" className="text-xs font-bold text-fg cursor-pointer">
                    Multi-Campus Mode
                  </label>
                  <p className="text-xs text-fg-muted">
                    Enable branch-level campus division within this single institution, allowing campus-specific filtering.
                  </p>
                </div>
                <Switch
                  id="multi-campus-toggle"
                  checked={effectiveSettings.multiCampusEnabled}
                  onChange={() => handleToggle("multiCampusEnabled")}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Floating Staged Changes Bar */}
      {hasChanges && (
        <div className="sticky bottom-6 z-20 flex items-center justify-between rounded-2xl border border-line bg-surface/95 p-4 shadow-lg backdrop-blur-md">
          <div className="flex items-center gap-2">
            <span className="flex h-2.5 w-2.5 rounded-full bg-brand" />
            <span className="text-sm font-semibold text-fg">
              {pendingDeltas.length} {pendingDeltas.length === 1 ? "setting modified" : "settings modified"}
            </span>
            <span className="text-xs text-fg-muted hidden sm:inline">&mdash; Step-up verification required to apply</span>
          </div>

          <div className="flex items-center gap-3">
            <Button type="button" variant="ghost" onClick={handleReset} disabled={saving}>
              Discard
            </Button>
            <Button
              type="button"
              variant="primary"
              onClick={() => {
                setSaveError(null);
                setStepUpOpen(true);
              }}
              disabled={saving}
            >
              <CheckIcon className="h-4 w-4 mr-1" />
              Review & Save Changes
            </Button>
          </div>
        </div>
      )}

      {/* Step-Up Re-Authentication Modal */}
      <StepUpModal
        open={stepUpOpen}
        onClose={() => setStepUpOpen(false)}
        onConfirm={handleConfirmStepUp}
        hasMfa={hasMfa}
        deltas={pendingDeltas}
        saving={saving}
        error={saveError}
      />
    </div>
  );
}
