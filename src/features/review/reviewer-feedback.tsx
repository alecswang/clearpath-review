import type { ReactNode } from "react";
import { SeverityBadge } from "@/components/ui/badge";
import { Card } from "@/components/ui/layout";
import type { FindingView } from "./queries";

/** Everything the reviewer asked for in one place: the message, the problems and the conversation. */
export function ReviewerFeedback({
  from,
  note,
  toFix,
  comments,
}: {
  from: string;
  note: string;
  toFix: FindingView[];
  comments: ReactNode;
}) {
  return (
    <Card>
      <h2 className="border-b border-line px-4 py-3 font-bold">From {from}</h2>
      {note && <p className="px-4 py-3 text-sm whitespace-pre-wrap">{note}</p>}
      {toFix.length > 0 && (
        <section className={note ? "border-t border-line" : undefined}>
          <h3 className="px-4 pt-3 text-sm font-bold">
            To fix <span className="font-normal text-muted">{toFix.length}</span>
          </h3>
          <ol className="divide-y divide-line">
            {toFix.map((f) => (
              <li key={f.id} className="px-4 py-3 text-sm">
                <p className="flex flex-wrap items-center gap-2">
                  <strong>{f.ruleTitle}</strong> <SeverityBadge severity={f.severity} />
                </p>
                <p className="mt-1">{f.explanation}</p>
                {f.suggestion && (
                  <p className="mt-2 border-l-2 border-accent pl-3">
                    <strong>Fix: </strong>
                    {f.suggestion}
                  </p>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}
      {comments}
    </Card>
  );
}
