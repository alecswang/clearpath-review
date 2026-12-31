"use client";

import { Popover } from "radix-ui";
import { riskLevel } from "@/features/precheck/risk";
import type { RiskReason } from "@/lib/types";
import { cn } from "@/lib/utils";

const TONE = { low: "bg-good-soft text-good", medium: "bg-medium-soft text-medium", high: "bg-high-soft text-high" };
const LABEL = { low: "Low", medium: "Medium", high: "High" };

export function RiskScore({ score, reasons, pending }: { score: number; reasons: RiskReason[]; pending?: boolean }) {
  const level = riskLevel(score);
  return (
    <Popover.Root>
      <Popover.Trigger
        className={cn(
          "inline-flex min-h-7 items-center gap-1.5 rounded px-2 text-xs font-bold tabular-nums hover:brightness-95",
          TONE[level],
        )}
        aria-label={`${score} ${LABEL[level]} risk, out of 100. Show why`}
      >
        {score} <span className="font-semibold">{LABEL[level]}</span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          collisionPadding={12}
          className="z-50 w-72 rounded-lg border border-line bg-surface p-4 text-sm shadow-lg"
        >
          <p className="font-bold">Why this scored {score}</p>
          {reasons.length === 0 && <p className="mt-1 text-muted">Nothing raised the risk.</p>}
          <ul className="mt-2 space-y-1">
            {reasons.map((reason) => (
              <li key={reason.label} className="flex justify-between gap-3">
                <span>{reason.label}</span>
                <span className="text-muted tabular-nums">+{reason.points}</span>
              </li>
            ))}
          </ul>
          {pending && <p className="mt-2 text-muted">Claude is still checking, so this may go up.</p>}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
