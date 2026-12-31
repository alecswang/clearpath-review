"use client";

import { useEffect, useRef } from "react";
import { CircleAlert, CircleCheck, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { SeverityBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/layout";
import { plural } from "@/lib/utils";
import type { DraftCheck } from "./actions";
import { addWording } from "./add-wording";
import { useUndo } from "./use-undo";

export function PrecheckPanel({
  result,
  stale,
  busy,
  disclosures,
  copy,
  onCopy,
}: {
  result: DraftCheck | null;
  /** The ad changed after this result. */
  stale: boolean;
  busy: boolean;
  disclosures: { id: string; title: string; useWhen: string; body: string }[];
  copy: string;
  onCopy: (copy: string) => void;
}) {
  const offerUndo = useUndo(copy);
  const insert = (wording: { id: string; body: string }) => {
    const next = addWording(copy, wording);
    if (!next.changed) return void toast.info(next.did);
    onCopy(next.copy);
    offerUndo(next.did, next.copy, () => onCopy(copy));
  };
  const top = useRef<HTMLDivElement>(null);
  // On a phone the results sit below the form, so finishing a check would look like nothing happened.
  useEffect(() => {
    if (result && top.current && top.current.getBoundingClientRect().top > window.innerHeight * 0.75)
      top.current.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [result]);
  return (
    <div ref={top} className="scroll-mt-20 space-y-5 lg:sticky lg:top-20">
      <Card data-tour={result && !busy ? "results" : undefined}>
        <h2 className="border-b border-line px-4 py-3 font-bold">Pre-check</h2>
        <div aria-live="polite">
          {busy ? (
            <p className="p-4 text-sm text-muted">Checking the ad. This can take up to 30 seconds.</p>
          ) : !result ? (
            <p className="flex gap-3 p-4 text-sm text-muted">
              <ShieldCheck className="size-5 shrink-0 text-accent" aria-hidden />{" "}
              <span>Problems show up here after you check the ad.</span>
            </p>
          ) : (
            <>
              {stale && (
                <p className="border-b border-line bg-medium-soft px-4 py-2 text-sm">
                  You changed something since this check.
                </p>
              )}
              {result.problem && (
                <p className="flex gap-2 border-b border-line bg-medium-soft px-4 py-2 text-sm">
                  <CircleAlert className="mt-0.5 size-4 shrink-0 text-medium" aria-hidden />
                  <span>
                    <strong>Code checks only.</strong> {result.problem} You can still submit.
                  </span>
                </p>
              )}
              {result.findings.length === 0 ? (
                <p className="flex gap-2 p-4 text-sm">
                  <CircleCheck className="size-5 shrink-0 text-good" aria-hidden />{" "}
                  {result.problem ? "The code checks found nothing." : "Nothing found."}
                </p>
              ) : (
                <>
                  <p className="border-b border-line px-4 py-2.5 text-sm text-muted">
                    {plural(result.findings.length, "thing")} to look at
                  </p>
                  <ul className="divide-y divide-line">
                    {result.findings.map((f, i) => (
                      <li key={i} className="px-4 py-3 text-sm">
                        <p className="flex flex-wrap items-center gap-2">
                          <strong>{f.ruleTitle}</strong> <SeverityBadge severity={f.severity} />
                        </p>
                        {f.quote && <p className="mt-1 font-copy text-base">&ldquo;{f.quote}&rdquo;</p>}
                        <p className="mt-1">{f.explanation}</p>
                        {f.suggestion && (
                          <p className="mt-2 border-l-2 border-accent pl-3">
                            <strong>Fix: </strong>
                            {f.suggestion}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </>
          )}
        </div>
      </Card>
      {disclosures.length > 0 && (
        <Card>
          <details>
            <summary className="px-4 py-3 font-bold">Approved wording</summary>
            <ul className="divide-y divide-line border-t border-line">
              {disclosures.map((d) => (
                <li key={d.id} className="px-4 py-3 text-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold">{d.title}</p>
                      <p className="text-[0.8125rem] text-muted">{d.useWhen}</p>
                    </div>
                    <Button size="small" onClick={() => insert(d)}>
                      Add to copy
                    </Button>
                  </div>
                  <p className="mt-1.5 font-copy">{d.body}</p>
                </li>
              ))}
            </ul>
          </details>
        </Card>
      )}
    </div>
  );
}
