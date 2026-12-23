import type { ComponentType } from "react";
import type { Role } from "@prisma/client";

/// The quick tools, by the name an address asks for one with (`?tool=`).
export const QUICK_TOOL_IDS = ["calculator", "payment-recorder", "payment-link", "broadcast", "scratchpad"] as const;

export type QuickToolId = (typeof QUICK_TOOL_IDS)[number];

/// The tool `?tool=` asks for; null when it names none.
export const quickToolFrom = (asked: unknown): QuickToolId | null => QUICK_TOOL_IDS.find((id) => id === asked) ?? null;

/// Does the tool work on a school's records? Such a tool opens only inside a school; the calculator and the scratchpad work anywhere.
export const needsSchool = (tool: QuickToolId): boolean => tool !== "calculator" && tool !== "scratchpad";

export interface QuickToolDefinition {
  id: QuickToolId;
  name: string;
  shortName: string;
  description: string;
  icon: ComponentType<{ className?: string }>;
  requiredRoles?: Role[];
  badge?: string;
}
