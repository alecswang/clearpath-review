import { formatDateTime } from "@/lib/dates";

interface HistoryEvent {
  id: number;
  actorName: string;
  summary: string;
  createdAt: Date;
  data: Record<string, unknown>;
}

export function HistoryList({ events }: { events: HistoryEvent[] }) {
  return (
    <ol className="space-y-4">
      {[...events].reverse().map((event) => {
        const note = typeof event.data.note === "string" ? event.data.note : null;
        const fingerprint = typeof event.data.fingerprint === "string" ? event.data.fingerprint : null;
        return (
          <li key={event.id} className="border-l-2 border-line pl-4">
            <p className="text-sm"><span className="font-semibold">{event.actorName}</span> · {event.summary}</p>
            <p className="text-[0.8125rem] text-muted">
              {formatDateTime(event.createdAt)}
              {fingerprint && <span title={fingerprint}> · Content fingerprint {fingerprint.slice(0, 10)}</span>}
            </p>
            {note && <p className="mt-1 text-sm whitespace-pre-wrap text-muted">{note}</p>}
          </li>
        );
      })}
    </ol>
  );
}
