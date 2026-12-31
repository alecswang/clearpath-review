"use client";

import { Bot, Check, CircleHelp, Eye, Undo2, UserRound } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Badge, SeverityBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/field";
import { Saving } from "@/components/ui/saving";
import { useAction } from "@/components/use-action";
import { cn } from "@/lib/utils";
import { answerFinding } from "./actions";
import type { FindingView } from "./queries";

const QUICK_REASONS = ["Not a problem in context", "Covered elsewhere in the ad", "Approved exception"];

export function FindingCard({
  finding,
  number,
  active,
  canAnswer,
  showChange,
  onPick,
  onNext,
}: {
  finding: FindingView;
  number: number;
  active: boolean;
  canAnswer: boolean;
  /** Label the finding as new or still there. Only useful from version 2 on. */
  showChange: boolean;
  onPick: () => void;
  /** Moves on to the next open finding, for people working by keyboard. */
  onNext: () => boolean;
}) {
  const { busy, run } = useAction();
  const [mode, setMode] = useState<"view" | "dismiss" | "edit">("view");
  const [reason, setReason] = useState("");
  const [fix, setFix] = useState(finding.suggestion ?? "");
  const ref = useRef<HTMLLIElement>(null);
  const byKey = useRef(false);
  const answered = useRef(false);

  // The button that was pressed is gone once the answer shows, so the next one in the card takes the focus.
  useEffect(() => {
    if (answered.current && document.activeElement === document.body)
      ref.current?.querySelector<HTMLElement>("[data-answer]")?.focus({ preventScroll: true });
    answered.current = false;
  }, [finding.status]);

  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [active]);

  const answer = (to: "confirmed" | "dismissed" | "open", extra: { reason?: string; suggestion?: string } = {}) =>
    run(
      () => answerFinding({ findingId: finding.id, from: finding.status, to, ...extra }),
      () => {
        // By keyboard, the focus goes on to the next open finding, if there is one.
        answered.current = !(byKey.current && onNext());
        setMode("view");
        setReason("");
        byKey.current = false;
      },
    );

  const waitingForKey = active && canAnswer && finding.status === "open" && mode === "view" && !busy;
  useEffect(() => {
    if (!waitingForKey) return;
    const onKey = (event: KeyboardEvent) => {
      if (
        event.repeat ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        !(event.target instanceof Element) ||
        event.target.closest("input, textarea, select, [role=dialog]") ||
        document.querySelector("[role=dialog]")
      )
        return;
      if (event.key !== "c" && event.key !== "d") return;
      event.preventDefault();
      byKey.current = true;
      if (event.key === "c") answer("confirmed");
      else setMode("dismiss");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const cancel = () => {
    if (busy) return;
    const opener = `[data-opens="${mode}"]`;
    requestAnimationFrame(() => ref.current?.querySelector<HTMLElement>(opener)?.focus({ preventScroll: true }));
    setFix(finding.suggestion ?? "");
    setMode("view");
    byKey.current = false;
  };
  const onEscape = (event: { key: string }) => event.key === "Escape" && cancel();
  const settled = finding.status === "dismissed";

  return (
    <li
      ref={ref}
      data-finding-card={finding.id}
      data-status={finding.status}
      className={cn("scroll-my-32 border-b border-line last:border-0", active && "bg-accent-soft/50")}
    >
      <div className="p-4">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={onPick}
            aria-label={`Show finding ${number} in the copy`}
            className={cn(
              "mt-px grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold",
              settled ? "bg-low-soft text-low" : "bg-ink text-white",
            )}
          >
            {number}
          </button>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h3 className={cn("font-semibold", settled && "text-muted line-through")}>{finding.ruleTitle}</h3>
              <SeverityBadge severity={finding.severity} />
              {showChange && !settled && (
                <Badge tone={finding.carriedOver ? "medium" : "accent"}>
                  {finding.carriedOver ? "Still there" : "New"}
                </Badge>
              )}
            </div>

            {settled ? (
              <p className="mt-1 text-sm text-muted">Dismissed: {finding.dismissReason}</p>
            ) : (
              <>
                <p className="mt-1 text-sm">{finding.explanation}</p>
                {finding.fromImage && (
                  <p className="mt-1 flex items-center gap-1.5 text-[0.8125rem] text-medium">
                    <Eye className="size-3.5" aria-hidden /> Seen in the image. Check it by eye.
                  </p>
                )}
                {!finding.fromImage && finding.quote && finding.start === null && (
                  <p className="mt-1 text-[0.8125rem] text-medium">
                    Location not confirmed: &ldquo;{finding.quote}&rdquo;
                  </p>
                )}
                {mode !== "edit" && finding.suggestion && (
                  <p className="mt-2 border-l-2 border-accent pl-3 text-sm">
                    <span className="font-semibold">Fix: </span>
                    {finding.suggestion}
                  </p>
                )}
              </>
            )}

            {mode === "edit" && (
              <Saving when={busy}>
                <form
                  className="mt-2"
                  onKeyDown={onEscape}
                  onSubmit={(e) => {
                    e.preventDefault();
                    answer("confirmed", { suggestion: fix });
                  }}
                >
                  <label htmlFor={`fix-${finding.id}`} className="text-sm font-semibold">
                    Suggested fix
                  </label>
                  <Textarea
                    id={`fix-${finding.id}`}
                    rows={3}
                    value={fix}
                    onChange={(e) => setFix(e.target.value)}
                    className="mt-1"
                    autoFocus
                  />
                  <div className="mt-2 flex gap-2">
                    <Button type="submit" size="small" look="primary" busy={busy} disabled={!fix.trim()}>
                      Confirm with this fix
                    </Button>
                    <Button size="small" look="quiet" onClick={cancel}>
                      Cancel
                    </Button>
                  </div>
                </form>
              </Saving>
            )}

            {mode === "dismiss" && (
              <Saving when={busy}>
                <form
                  className="mt-3"
                  onKeyDown={onEscape}
                  onSubmit={(e) => {
                    e.preventDefault();
                    answer("dismissed", { reason });
                  }}
                >
                  <label htmlFor={`why-${finding.id}`} className="text-sm font-semibold">
                    Why isn&apos;t this a problem?
                  </label>
                  <Input
                    id={`why-${finding.id}`}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    className="mt-1"
                    autoFocus
                    required
                    maxLength={1000}
                  />
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {QUICK_REASONS.map((r) => (
                      <button
                        key={r}
                        type="button"
                        disabled={busy}
                        onClick={() => setReason(r)}
                        className="rounded-full border border-line-strong px-2.5 py-1 text-xs hover:bg-subtle"
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                  <div className="mt-3 flex gap-2">
                    <Button type="submit" size="small" look="primary" busy={busy} disabled={!reason.trim()}>
                      Dismiss
                    </Button>
                    <Button size="small" look="quiet" onClick={cancel}>
                      Cancel
                    </Button>
                  </div>
                </form>
              </Saving>
            )}

            {mode === "view" && (
              <div className="mt-3 -ml-9 flex flex-wrap items-center gap-1 sm:ml-0 sm:gap-2">
                {canAnswer && finding.status === "open" && (
                  <>
                    <Button
                      size="small"
                      busy={busy}
                      onClick={() => answer("confirmed")}
                      data-tour="confirm"
                      data-answer
                    >
                      <Check className="size-3.5" aria-hidden /> Confirm
                    </Button>
                    <Button size="small" disabled={busy} data-opens="dismiss" onClick={() => setMode("dismiss")}>
                      Dismiss
                    </Button>
                    <Button
                      size="small"
                      look="quiet"
                      disabled={busy}
                      data-opens="edit"
                      onClick={() => {
                        setFix(finding.suggestion ?? "");
                        setMode("edit");
                      }}
                    >
                      Edit fix
                    </Button>
                  </>
                )}
                {canAnswer && finding.status !== "open" && (
                  <>
                    {finding.status === "confirmed" && (
                      <Badge tone="good">
                        <Check className="size-3" aria-hidden /> Confirmed
                      </Badge>
                    )}
                    <Button size="small" look="quiet" busy={busy} data-answer onClick={() => answer("open")}>
                      <Undo2 className="size-3.5" aria-hidden /> Undo
                    </Button>
                  </>
                )}
                <details className="group ml-auto text-[0.8125rem] open:ml-0 open:w-full">
                  <summary className="flex min-h-10 list-none px-1 sm:min-h-8 items-center gap-1 text-muted hover:text-ink [&::-webkit-details-marker]:hidden">
                    <CircleHelp className="size-3.5" aria-hidden /> Why
                  </summary>
                  <div className="rounded-md bg-subtle p-3">
                    <p>{finding.ruleDescription}</p>
                    <p className="mt-1">
                      {finding.citationUrl ? (
                        <a
                          href={finding.citationUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="font-semibold text-accent underline"
                        >
                          {finding.citation}
                        </a>
                      ) : (
                        <span className="font-semibold">{finding.citation}</span>
                      )}
                    </p>
                    <p className="mt-1 flex items-center gap-1.5 text-muted">
                      {finding.source === "ai" ? (
                        <Bot className="size-3.5" aria-hidden />
                      ) : finding.source === "reviewer" ? (
                        <UserRound className="size-3.5" aria-hidden />
                      ) : (
                        <Check className="size-3.5" aria-hidden />
                      )}
                      {finding.source === "ai"
                        ? "Claude flagged this. Use your judgment."
                        : finding.source === "reviewer"
                          ? "A reviewer added this."
                          : "A code check found this."}
                    </p>
                  </div>
                </details>
              </div>
            )}
          </div>
        </div>
      </div>
    </li>
  );
}
