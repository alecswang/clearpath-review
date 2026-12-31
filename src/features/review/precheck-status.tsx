"use client";

import { CircleAlert, CircleCheck, LoaderCircle, RotateCcw } from "lucide-react";
import { AutoRefresh } from "@/components/auto-refresh";
import { Button } from "@/components/ui/button";
import { useAction } from "@/components/use-action";
import type { PrecheckMode } from "@/lib/types";
import { rerunPrechecks } from "./actions";

export function PrecheckStatus({
  assetId,
  mode,
  reason,
  outdated,
  count,
  canRun,
}: {
  assetId: string;
  mode: PrecheckMode;
  reason: string | null;
  outdated: boolean;
  count: number;
  canRun: boolean;
}) {
  const { busy, run } = useAction();
  const again = canRun && (
    <Button
      size="small"
      look="quiet"
      className="shrink-0"
      busy={busy}
      onClick={() => run(() => rerunPrechecks([assetId]))}
    >
      <RotateCcw className="size-3.5" aria-hidden /> Run again
    </Button>
  );
  if (mode === "running") {
    return (
      <p role="status" className="flex items-center gap-2 border-b border-line bg-subtle/70 px-4 py-2.5 text-sm">
        <AutoRefresh />
        <LoaderCircle className="size-4 shrink-0 animate-spin text-accent" aria-hidden /> Still checking.
      </p>
    );
  }
  if (outdated) {
    return (
      <div className="flex items-center justify-between gap-2 border-b border-line bg-medium-soft px-4 py-2 text-sm">
        <p>The rules or rates changed after this pre-check.</p>
        {again}
      </div>
    );
  }
  if (mode === "code_only") {
    return (
      <div className="flex items-center justify-between gap-2 border-b border-line bg-medium-soft px-4 py-2 text-sm">
        <p className="flex items-center gap-2">
          <CircleAlert className="size-4 shrink-0 text-medium" aria-hidden />{" "}
          <span>
            <strong>Code checks only.</strong> {reason}
          </span>
        </p>
        {again}
      </div>
    );
  }
  if (count === 0) {
    return (
      <p className="flex items-center gap-2 border-b border-line bg-good-soft px-4 py-2.5 text-sm">
        <CircleCheck className="size-4 shrink-0 text-good" aria-hidden /> No problems found
      </p>
    );
  }
  return null;
}
