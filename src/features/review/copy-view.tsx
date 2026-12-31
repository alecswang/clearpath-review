"use client";

import { ExternalLink } from "lucide-react";
import { Fragment } from "react";
import type { FindingStatus, Severity } from "@/lib/types";
import { cn } from "@/lib/utils";

export interface Mark {
  id: string;
  number: number;
  start: number | null;
  end: number | null;
  severity: Severity;
  status: FindingStatus;
}

const MARK: Record<Severity, string> = {
  high: "bg-high-soft decoration-high",
  medium: "bg-medium-soft decoration-medium",
  low: "bg-low-soft decoration-low",
};

/** Cuts the copy wherever a mark starts or ends, so overlapping marks still show. */
export function splitCopy(text: string, marks: Mark[]): { text: string; mark: Mark | null; first: boolean }[] {
  const placed = marks.filter(
    (m): m is Mark & { start: number; end: number } =>
      m.start !== null && m.end !== null && m.start < m.end && m.end <= text.length,
  );
  const cuts = [...new Set([0, text.length, ...placed.flatMap((m) => [m.start, m.end])])].sort((a, b) => a - b);
  const seen = new Set<string>();
  return cuts.slice(0, -1).map((start, i) => {
    const end = cuts[i + 1];
    // Where marks overlap, the shortest one wins because it's the most specific.
    const mark =
      placed.filter((m) => m.start <= start && m.end >= end).sort((a, b) => a.end - a.start - (b.end - b.start))[0] ??
      null;
    const first = mark !== null && !seen.has(mark.id);
    if (mark) seen.add(mark.id);
    return { text: text.slice(start, end), mark, first };
  });
}

export function CopyView({
  body,
  marks,
  active,
  onPick,
}: {
  body: string;
  marks: Mark[];
  active: string | null;
  onPick: (id: string) => void;
}) {
  return (
    <div className="font-copy text-[1.0625rem] leading-[1.75] break-words whitespace-pre-wrap">
      {splitCopy(body, marks).map((piece, i) =>
        piece.mark ? (
          <mark
            key={i}
            data-finding={piece.mark.id}
            onClick={() => onPick(piece.mark!.id)}
            className={cn(
              "cursor-pointer rounded-sm text-ink underline decoration-2 underline-offset-4",
              MARK[piece.mark.severity],
              active === piece.mark.id && "outline-2 outline-offset-1 outline-ink",
            )}
          >
            {piece.first && (
              <button
                type="button"
                aria-label={`Go to finding ${piece.mark.number}`}
                className="mr-1 inline-grid size-5 place-items-center rounded-full bg-ink align-[0.1em] font-sans text-[0.6875rem] leading-none font-bold text-white no-underline"
              >
                {piece.mark.number}
              </button>
            )}
            {piece.text}
          </mark>
        ) : (
          <Fragment key={i}>{piece.text}</Fragment>
        ),
      )}
    </div>
  );
}

export function FileView({ file }: { file: { id: string; name: string; mimeType: string } }) {
  const src = `/files/${file.id}`;
  return (
    <figure>
      {file.mimeType === "application/pdf" ? (
        <iframe src={src} title={file.name} className="h-[32rem] w-full rounded border border-line bg-subtle" />
      ) : (
        // A plain img, because these files are private and served through a permission check.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={`The uploaded ad, ${file.name}. Its words are listed below.`}
          className="w-full rounded border border-line bg-subtle"
        />
      )}
      <figcaption className="mt-2 flex flex-wrap justify-between gap-2 text-[0.8125rem] text-muted">
        <span>{file.name}</span>
        <a
          href={src}
          target="_blank"
          rel="noreferrer"
          className="flex items-center gap-1 font-semibold text-accent hover:underline"
        >
          Open at full size <ExternalLink className="size-3.5" aria-hidden />
        </a>
      </figcaption>
    </figure>
  );
}
