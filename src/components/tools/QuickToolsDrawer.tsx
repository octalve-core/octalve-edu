"use client";

import { useState, useEffect, useRef } from "react";
import { Role } from "@prisma/client";
import { CalculatorTool } from "./calculator/CalculatorTool";
import { PaymentRecorderTool } from "./payments/PaymentRecorderTool";
import { PaymentLinkTool } from "./payments/PaymentLinkTool";
import { QuickBroadcastTool } from "./broadcast/QuickBroadcastTool";
import { QuickNotesTool } from "./QuickNotesTool";
import { useQueuePump } from "@/components/communication/useQueuePump";
import { CalculatorIcon, ReceiptIcon, QrCodeIcon, MegaphoneIcon, FileTextIcon, XIcon } from "@/components/ui/icons";
import { placeName, type ShellSchool } from "@/components/shell/nav";
import { canRecordPayment } from "@/lib/finance/payment-access";
import type { QuickToolId } from "./types";

interface QuickToolsDrawerProps {
  open: boolean;
  onClose: () => void;
  userId: string;
  /// The place in view, or null outside a school.
  school: ShellSchool | null;
  initialTool?: QuickToolId;
}

export function QuickToolsDrawer({ open, onClose, userId, school, initialTool = "calculator" }: QuickToolsDrawerProps) {
  const userRole = school?.role;
  const schoolCode = school?.address;
  // A tool is offered only when the API behind it does not always refuse this person.
  const canRecordPayments = school !== null && canRecordPayment(school);
  const canSendBroadcast = userRole === Role.ADMIN || userRole === Role.CAMPUS_ADMIN;
  // Not a campus administrator: starting an online payment is not theirs (`canPayOnline`).
  const canGeneratePaymentLinks = userRole === Role.ADMIN || userRole === Role.TEACHING_STAFF;

  const [selectedTool, setSelectedTool] = useState<QuickToolId | null>(null);

  // Sends what Quick Alert queues. It lives here and not in the tool, so that closing the drawer or changing tool does not stop an alert half-way.
  const pump = useQueuePump(schoolCode ?? "", { resumeOnOpen: false });

  const tools = [
    {
      id: "calculator" as const,
      name: "Calculator",
      icon: CalculatorIcon,
      available: true,
    },
    {
      id: "payment-recorder" as const,
      name: "Record Payment",
      icon: ReceiptIcon,
      available: canRecordPayments,
    },
    {
      id: "payment-link" as const,
      name: "Pay Link & QR",
      icon: QrCodeIcon,
      available: canGeneratePaymentLinks,
    },
    {
      id: "broadcast" as const,
      name: "Quick Alert",
      icon: MegaphoneIcon,
      available: canSendBroadcast,
    },
    {
      id: "scratchpad" as const,
      name: "Scratchpad",
      icon: FileTextIcon,
      available: true,
    },
  ].filter((t) => t.available);

  // The tool that was asked for or chosen, if this role has it in the school in view (which can change while the drawer stays mounted), else the calculator.
  const wantedTool = selectedTool ?? initialTool;
  const activeTool = tools.some((t) => t.id === wantedTool) ? wantedTool : "calculator";

  // A native modal <dialog>, as components/ui/Dialog uses: focus is held inside, Escape closes it (only the topmost, when a tool opens one over it) and closing puts focus back.
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      aria-label="Quick Tools"
      // A dialog opened over the drawer reports its closing here too: only the drawer's own counts. And the browser reports a closing a moment later: when the drawer has been opened again by
      // then, the report is about the time before.
      onClose={(e) => {
        if (e.target === e.currentTarget && !e.currentTarget.open) onClose();
      }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none border-0 bg-transparent p-0 text-fg backdrop:bg-black/50 backdrop:backdrop-blur-xs"
    >
      {/* The key: what somebody has half written in a tool belongs to the place they wrote it at, and is not carried to another one by the browser's Back button. */}
      {open && (
        <div
          key={schoolCode ?? "no school"}
          className="flex h-full w-full items-end justify-center sm:items-center sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <div
            className="relative flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-3xl border-t border-line bg-surface shadow-2xl transition-all sm:max-h-[85vh] sm:max-w-md sm:rounded-3xl sm:border"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Mobile drag handle bar */}
            <div className="flex items-center justify-center pt-2.5 sm:hidden">
              <div className="h-1 w-10 rounded-full bg-line" />
            </div>

            {/* Drawer Header & Tabs */}
            <div className="border-b border-line px-5 pt-3 pb-3">
              <div className="flex items-center justify-between">
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-fg">Quick Tools</h2>
                  {school?.campus && <p className="mt-0.5 text-xs wrap-break-word text-fg-muted">At {placeName(school)}</p>}
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-fg-muted hover:bg-surface-2 hover:text-fg transition-colors"
                  aria-label="Close Quick Tools"
                >
                  <XIcon className="h-4 w-4" />
                </button>
              </div>

              {/* Tool Tab Bar */}
              <div className="mt-3 flex gap-1 rounded-xl bg-surface-2 p-1">
                {tools.map((t) => {
                  const Icon = t.icon;
                  const selected = activeTool === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setSelectedTool(t.id)}
                      className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition-all ${
                        selected ? "bg-surface text-fg shadow-xs ring-1 ring-line" : "text-fg-muted hover:text-fg"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{t.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Active Tool Body */}
            <div className="flex-1 overflow-y-auto p-5">
              {activeTool === "calculator" && <CalculatorTool />}
              {activeTool === "payment-recorder" && <PaymentRecorderTool schoolCode={schoolCode} userId={userId} />}
              {activeTool === "payment-link" && <PaymentLinkTool schoolCode={schoolCode} />}
              {activeTool === "broadcast" && (
                <QuickBroadcastTool schoolCode={schoolCode} ownCampusOnly={userRole === Role.CAMPUS_ADMIN} pump={pump} />
              )}
              {activeTool === "scratchpad" && <QuickNotesTool userId={userId} />}
            </div>
          </div>
        </div>
      )}
    </dialog>
  );
}
