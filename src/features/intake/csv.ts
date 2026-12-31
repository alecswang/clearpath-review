import Papa from "papaparse";
import { AUDIENCE_LABEL, CHANNEL_LABEL, DURATION_LABEL, PRODUCT_LABEL, USUAL_DURATION, type Channel } from "@/lib/types";
import { fieldErrors, newAsset, type NewAssetInput } from "./validation";

export const CSV_COLUMNS = ["title", "product", "channel", "audience", "launch_date", "copy"] as const;
/** Can be left out of the file. The usual answer for the channel is used instead. */
export const DURATION_COLUMN = "one_time_or_ongoing";
export const MAX_ROWS = 50;

export interface CsvRow {
  line: number;
  title: string;
  asset: NewAssetInput | null;
  problems: string[];
}

/** Accepts "Credit card", "credit_card" or "card" for the same thing. */
function pick<T extends string>(value: string, labels: Record<T, string>): string {
  const simple = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
  const match = (Object.keys(labels) as T[]).find((key) => [simple(key), simple(labels[key])].includes(simple(value)));
  return match ?? value;
}

/** Excel saves dates as 1/15/2027, so both styles are read. */
function readDate(value: string): string {
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value.trim());
  return us ? `${us[3]}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}` : value.trim();
}

export function parseTracker(file: string): { rows: CsvRow[]; error: string | null } {
  const parsed = Papa.parse<Record<string, string>>(file.replace(/^\uFEFF/, ""), {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => h.trim().toLowerCase().replace(/\s+/g, "_"),
  });
  const missing = CSV_COLUMNS.filter((c) => !parsed.meta.fields?.includes(c));
  if (missing.length) return { rows: [], error: `The file is missing ${missing.length === 1 ? "this column" : "these columns"}: ${missing.join(", ")}.` };
  if (parsed.data.length === 0) return { rows: [], error: "The file has no rows." };
  if (parsed.data.length > MAX_ROWS) return { rows: [], error: `Import up to ${MAX_ROWS} rows at a time. This file has ${parsed.data.length}.` };

  const rows = parsed.data.map((raw, index): CsvRow => {
    const channel = pick(raw.channel ?? "", CHANNEL_LABEL);
    const result = newAsset.safeParse({
      title: raw.title ?? "",
      product: pick(raw.product ?? "", PRODUCT_LABEL),
      channel,
      duration: raw[DURATION_COLUMN]?.trim() ? pick(raw[DURATION_COLUMN], DURATION_LABEL) : (USUAL_DURATION[channel as Channel] ?? "ongoing"),
      audience: pick(raw.audience ?? "", AUDIENCE_LABEL),
      launchDate: readDate(raw.launch_date ?? ""),
      body: raw.copy ?? "",
      sourceUrl: null,
      uploadId: null,
    });
    return {
      line: index + 2,
      title: raw.title?.trim() || "Untitled",
      asset: result.success ? result.data : null,
      problems: result.success ? [] : Object.values(fieldErrors(result.error)),
    };
  });
  return { rows, error: null };
}
