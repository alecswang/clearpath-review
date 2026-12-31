import Papa from "papaparse";

/** A cell that starts with one of these runs as a formula in Excel, so it gets a leading quote mark. */
const safeCell = (value: string) => (/^[=+\-@\t\r]/.test(value) ? `'${value}` : value);

export function auditCsv(
  events: {
    id: number;
    createdAt: Date;
    actorName: string;
    assetId: string | null;
    type: string;
    summary: string;
    data: Record<string, unknown>;
  }[],
): string {
  return Papa.unparse(
    events.map((e) => ({
      number: e.id,
      time_utc: e.createdAt.toISOString(),
      person: safeCell(e.actorName),
      asset: e.assetId ?? "",
      action: e.type,
      summary: safeCell(e.summary),
      version: typeof e.data.version === "number" ? e.data.version : "",
      content_fingerprint: typeof e.data.fingerprint === "string" ? e.data.fingerprint : "",
      details: safeCell(JSON.stringify(e.data)),
    })),
  );
}
