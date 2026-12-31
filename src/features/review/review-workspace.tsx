"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Card, EmptyState } from "@/components/ui/layout";
import { cn } from "@/lib/utils";
import { CopyView, FileView } from "./copy-view";
import { FindingCard } from "./finding-card";
import type { FindingView } from "./queries";

type Tab = "copy" | "changes" | "pages" | "history";

const Key = ({ children }: { children: string }) => (
  <kbd className="rounded border border-line-strong px-1">{children}</kbd>
);

/** Evidence on the left, findings on the right, tied together by number. */
export function ReviewWorkspace({
  body,
  file,
  findings,
  fixed,
  canAnswer,
  listFindings,
  multipleVersions,
  findingsTitle,
  findingsEmpty,
  status,
  addFinding,
  changes,
  pages,
  history,
  below,
}: {
  body: string;
  file: { id: string; name: string; mimeType: string } | null;
  findings: FindingView[];
  fixed: FindingView[];
  canAnswer: boolean;
  /** False when the page already lists the findings somewhere else. The marks in the ad stay. */
  listFindings: boolean;
  multipleVersions: boolean;
  findingsTitle: string;
  findingsEmpty: string;
  status: ReactNode;
  addFinding: ReactNode;
  changes: ReactNode;
  pages: ReactNode;
  history: ReactNode;
  below: ReactNode;
}) {
  const [tab, setTab] = useState<Tab>("copy");
  // A notification about a live page opens that tab, even when the ad is already on the screen.
  const asked = useSearchParams().get("show");
  const [answered, setAnswered] = useState<string | null>(null);
  if (asked !== answered) {
    setAnswered(asked);
    if (asked === "pages" && pages) setTab("pages");
  }
  const [active, setActive] = useState<string | null>(null);

  const pick = useCallback((id: string) => {
    setTab("copy");
    setActive(id);
    requestAnimationFrame(() =>
      document
        .querySelector(`mark[data-finding="${CSS.escape(id)}"]`)
        ?.scrollIntoView({ block: "nearest", behavior: "smooth" }),
    );
  }, []);

  /** For people working by keyboard, the focus moves along with the highlight, so Enter acts on the finding they see lit up. */
  const goTo = useCallback(
    (id: string) => {
      pick(id);
      document
        .querySelector<HTMLElement>(`[data-finding-card="${CSS.escape(id)}"] [data-answer]`)
        ?.focus({ preventScroll: true });
    },
    [pick],
  );

  // J and K move between findings, for reviewers who go through dozens a day.
  useEffect(() => {
    if (!canAnswer) return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (event.metaKey || event.ctrlKey || event.altKey || target.closest("input, textarea, select, [role=dialog]"))
        return;
      const step = event.key === "j" ? 1 : event.key === "k" ? -1 : 0;
      if (!step || findings.length === 0) return;
      const at = findings.findIndex((f) => f.id === active);
      goTo(findings[Math.max(0, Math.min(findings.length - 1, at === -1 ? 0 : at + step))].id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, canAnswer, findings, goTo]);

  const marks = findings
    .filter((f) => f.status !== "dismissed")
    .map((f) => ({
      id: f.id,
      number: findings.indexOf(f) + 1,
      start: f.start,
      end: f.end,
      severity: f.severity,
      status: f.status,
    }));
  // Alone inside the folded history, the ad needs no second column and no frame of its own.
  const beside = listFindings || Boolean(below);
  const tabs: { id: Tab; label: string; show: boolean }[] = [
    { id: "copy", label: "Ad", show: true },
    { id: "changes", label: "What changed", show: Boolean(changes) },
    { id: "pages", label: "Live pages", show: Boolean(pages) },
    { id: "history", label: "History", show: true },
  ];

  return (
    <div className={cn("grid items-start gap-5", beside && "lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]")}>
      <Card
        className={cn(
          "min-w-0",
          beside ? "lg:sticky lg:top-20 lg:flex lg:max-h-[calc(100dvh-11rem)] lg:flex-col" : "border-0",
        )}
      >
        <div role="group" aria-label="Show" className="flex shrink-0 overflow-x-auto border-b border-line px-2">
          {tabs
            .filter((t) => t.show)
            .map((t) => (
              <button
                key={t.id}
                type="button"
                aria-pressed={tab === t.id}
                onClick={() => setTab(t.id)}
                className={cn(
                  "h-11 border-b-2 px-3 text-sm font-semibold whitespace-nowrap",
                  tab === t.id ? "border-accent text-accent-dark" : "border-transparent text-muted hover:text-ink",
                )}
              >
                {t.label}
              </button>
            ))}
        </div>
        <div className="min-h-0 overflow-y-auto p-5 sm:p-7">
          {tab === "copy" && (
            <div className="space-y-6">
              {file && <FileView file={file} />}
              {file && <h2 className="mb-2 text-sm font-bold">Words in the file</h2>}
              <CopyView body={body} marks={marks} active={active} onPick={pick} />
            </div>
          )}
          {tab === "changes" && changes}
          {tab === "pages" && pages}
          {tab === "history" && history}
        </div>
      </Card>

      <div className="min-w-0 space-y-5">
        {listFindings && (canAnswer || findings.length > 0 || findingsEmpty) && (
          <Card data-tour="findings">
            <div className="flex min-h-12 items-center justify-between gap-2 border-b border-line px-4 py-2">
              <h2 className="font-bold">
                {findingsTitle} <span className="font-normal text-muted tabular-nums">{findings.length || ""}</span>
              </h2>
              {addFinding}
            </div>
            {status}
            {findings.length > 0 ? (
              <ul>
                {findings.map((finding, i) => (
                  <FindingCard
                    key={finding.id}
                    finding={finding}
                    number={i + 1}
                    active={active === finding.id}
                    canAnswer={canAnswer}
                    showChange={canAnswer && multipleVersions}
                    onPick={() => pick(finding.id)}
                    onNext={() => {
                      const next = [...findings.slice(i + 1), ...findings.slice(0, i)].find((f) => f.status === "open");
                      if (next) goTo(next.id);
                      return next !== undefined;
                    }}
                  />
                ))}
              </ul>
            ) : (
              findingsEmpty && <EmptyState title={findingsEmpty} />
            )}
            {fixed.length > 0 && (
              <details className="border-t border-line px-4 py-3 text-sm">
                <summary className="font-semibold text-good">{fixed.length} fixed since the last version</summary>
                <ul className="mt-2 space-y-1.5 text-muted">
                  {fixed.map((f) => (
                    <li key={f.id}>
                      {f.ruleTitle}
                      {f.quote && <>: &ldquo;{f.quote}&rdquo;</>}
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {canAnswer && findings.length > 1 && (
              <p className="hidden border-t border-line px-4 py-2 text-xs text-muted lg:block">
                <Key>J</Key> <Key>K</Key> to move, <Key>C</Key> to confirm, <Key>D</Key> to dismiss
              </p>
            )}
          </Card>
        )}
        {below}
      </div>
    </div>
  );
}
