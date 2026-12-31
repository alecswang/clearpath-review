import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { STATUS_LABEL, type AssetStatus, type Severity } from "@/lib/types";

export type Tone = "high" | "medium" | "low" | "good" | "accent";

const TONE: Record<Tone, string> = {
  high: "bg-high-soft text-high",
  medium: "bg-medium-soft text-medium",
  low: "bg-low-soft text-low",
  good: "bg-good-soft text-good",
  accent: "bg-accent-soft text-accent-dark",
};

export const Badge = ({
  tone = "low",
  className,
  children,
}: {
  tone?: Tone;
  className?: string;
  children: ReactNode;
}) => (
  <span
    className={cn(
      "inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-semibold whitespace-nowrap",
      TONE[tone],
      className,
    )}
  >
    {children}
  </span>
);

const STATUS_TONE: Record<AssetStatus, Tone> = {
  in_review: "accent",
  changes_requested: "medium",
  approved: "good",
  rejected: "high",
  withdrawn: "low",
};
export const StatusBadge = ({ status }: { status: AssetStatus }) => (
  <Badge tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Badge>
);

const SEVERITY_LABEL: Record<Severity, string> = { high: "High", medium: "Medium", low: "Low" };
export const SeverityBadge = ({ severity }: { severity: Severity }) => (
  <Badge tone={severity}>{SEVERITY_LABEL[severity]}</Badge>
);
