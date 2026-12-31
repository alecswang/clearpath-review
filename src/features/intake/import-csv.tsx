"use client";

import { FileSpreadsheet } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useAction } from "@/components/use-action";
import { plural } from "@/lib/utils";
import { checkRows, importAssets } from "./actions";
import { CSV_COLUMNS, DURATION_COLUMN, REASON_COLUMN, parseTracker, readCsvBytes, type CsvRow } from "./csv";

export function ImportCsv({ templateDate, reviewDays }: { templateDate: string; reviewDays: number }) {
  const { busy, run } = useAction();
  const checking = useAction();
  const picker = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<CsvRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [found, setFound] = useState<Map<number, string[]>>(new Map());
  const [unchecked, setUnchecked] = useState(false);
  const good = rows.flatMap((r) => (r.asset ? [r.asset] : []));

  const read = async (file: File | undefined) => {
    if (!file) return;
    const parsed = /\.xlsx?$/i.test(file.name)
      ? { rows: [], error: "That's an Excel workbook. In Excel, choose Save As, pick CSV, then choose that file here." }
      : file.size > 1_500_000
        ? { rows: [], error: "That file is too large. Keep it under 1.5 MB." }
        : parseTracker(readCsvBytes(await file.arrayBuffer()), reviewDays);
    setRows(parsed.rows);
    setError(parsed.error);
    setFound(new Map());
    setUnchecked(false);
    const ready = parsed.rows.filter((r) => r.asset);
    if (ready.length)
      checking.run(
        () => checkRows(ready.map((r) => r.asset!)),
        (problems) => setFound(new Map(ready.map((r, i) => [r.line, problems[i]]))),
        () => setUnchecked(true),
      );
  };
  const template = `data:text/csv;charset=utf-8,${encodeURIComponent(`${CSV_COLUMNS.join(",")},${DURATION_COLUMN},${REASON_COLUMN}\nSpring card email,Credit card,Email,General public,${templateDate},"Earn 2% cash back on groceries and gas.",One time,\n`)}`;

  return (
    <>
      <Button
        onClick={() => {
          setRows([]);
          setError(null);
          setOpen(true);
        }}
      >
        <FileSpreadsheet className="size-4" aria-hidden /> Import from Excel
      </Button>
      <Dialog
        busy={busy}
        open={open}
        onOpenChange={setOpen}
        wide
        title="Import from Excel"
        description="Save your tracker as a CSV file, then choose it here."
      >
        <input
          ref={picker}
          type="file"
          accept=".csv,text/csv,.xlsx,.xls"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => {
            void read(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <div className="flex flex-wrap items-center gap-3">
          <Button disabled={checking.busy} onClick={() => picker.current?.click()}>
            {rows.length ? "Choose another file" : "Choose a CSV file"}
          </Button>
          <a
            href={template}
            download="clearpath-tracker-template.csv"
            className="text-sm font-semibold text-accent hover:underline"
          >
            Download the template
          </a>
        </div>
        {error && (
          <p role="alert" className="mt-4 rounded-md bg-high-soft p-3 text-sm text-high">
            {error}
          </p>
        )}
        {rows.length > 0 && (
          <>
            <ul className="mt-4 max-h-72 divide-y divide-line overflow-y-auto rounded-md border border-line">
              {rows.map((row) => (
                <li key={row.line} className="flex flex-wrap justify-between gap-x-4 px-3 py-2 text-sm">
                  <span>
                    <span className="text-muted">Row {row.line}</span> {row.title}
                  </span>
                  {row.problems.length ? (
                    <span className="text-high">{row.problems.join(" ")}</span>
                  ) : found.get(row.line)?.length ? (
                    <span className="text-medium">Likely to be sent back: {found.get(row.line)!.join(", ")}</span>
                  ) : (
                    <span className={unchecked ? "text-muted" : "text-good"}>
                      {unchecked ? "Ready, but the wording wasn\'t checked" : "Ready"}
                    </span>
                  )}
                </li>
              ))}
            </ul>
            <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
              {good.length < rows.length && (
                <p className="text-sm text-muted">
                  {plural(rows.length - good.length, "row")} with problems won&apos;t be imported.
                </p>
              )}
              <Button
                look="primary"
                busy={busy || checking.busy}
                disabled={good.length === 0}
                onClick={() =>
                  run(
                    () => importAssets(good),
                    ({ count }) => {
                      setOpen(false);
                      toast.success(
                        `Imported ${plural(count, "ad")}. ${count === 1 ? "It's" : "They're"} in the review queue.`,
                      );
                    },
                  )
                }
              >
                Import {plural(good.length, "ad")}
              </Button>
            </div>
          </>
        )}
      </Dialog>
    </>
  );
}
