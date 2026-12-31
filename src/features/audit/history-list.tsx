import { FileView } from "@/features/review/copy-view";
import { formatDateTime } from "@/lib/dates";

interface HistoryEvent {
  id: number;
  actorName: string;
  summary: string;
  createdAt: Date;
  data: Record<string, unknown>;
}

interface PastVersion {
  number: number;
  body: string;
  file: { id: string; name: string; mimeType: string } | null;
}

/** What happened to an ad, newest first. Each version can be read where it was sent. */
export function HistoryList({ events, versions }: { events: HistoryEvent[]; versions: PastVersion[] }) {
  // The first event that names a version is the one that created it.
  const createdBy = new Map(versions.map((v) => [events.find((e) => e.data.version === v.number)?.id, v]));
  return (
    <ol className="space-y-4">
      {[...events].reverse().map((event) => {
        const note = typeof event.data.note === "string" ? event.data.note : null;
        const version = createdBy.get(event.id);
        return (
          <li key={event.id} className="border-l-2 border-line pl-4">
            <p className="text-sm">
              <span className="font-semibold">{event.actorName}</span> · {event.summary}
            </p>
            <p className="text-[0.8125rem] text-muted">{formatDateTime(event.createdAt)}</p>
            {note && <p className="mt-1 text-sm whitespace-pre-wrap text-muted">{note}</p>}
            {version && (
              <details className="mt-1 text-sm">
                <summary className="w-fit cursor-pointer font-semibold text-accent hover:underline">
                  Read version {version.number}
                </summary>
                <div
                  role="region"
                  aria-label={`Version ${version.number}`}
                  className="mt-2 space-y-4 rounded-md border border-line p-4"
                >
                  {version.file && <FileView file={version.file} />}
                  <p className="font-copy text-base leading-relaxed break-words whitespace-pre-wrap">{version.body}</p>
                </div>
              </details>
            )}
          </li>
        );
      })}
    </ol>
  );
}
