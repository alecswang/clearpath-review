import Papa from "papaparse";
import {
  AUDIENCE_LABEL,
  CHANNEL_LABEL,
  DURATION_LABEL,
  PRODUCT_LABEL,
  USUAL_DURATION,
  type Channel,
} from "@/lib/types";
import { isRush } from "@/features/review/due-date";
import { fieldErrors, newAsset, type NewAssetInput } from "./validation";

export const CSV_COLUMNS = ["title", "product", "channel", "audience", "launch_date", "copy"] as const;
/** Can be left out of the file. The usual answer for the channel is used instead. */
export const DURATION_COLUMN = "one_time_or_ongoing";
/** Only needed for ads that launch too soon for a normal review. */
export const REASON_COLUMN = "why_it_cant_wait";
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

/** Excel saves dates as 1/15/2027 or 1/15/27, so those are read too. */
function readDate(value: string): string {
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})$/.exec(value.trim());
  return us ? `${us[3].padStart(4, "20")}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}` : value.trim();
}

/** In a file there's nothing to choose, so each problem says what the cell should hold. */
function explain(field: string, message: string, raw: Record<string, string>): string {
  const cell = (name: string) => (raw[name]?.trim() ? `"${raw[name].trim().slice(0, 40)}" isn't` : "It's empty, not");
  const labels = (options: Record<string, string>) => Object.values(options).join(", ");
  if (field === "product") return `Product: ${cell("product")} one of ${labels(PRODUCT_LABEL)}.`;
  if (field === "channel") return `Channel: ${cell("channel")} one of ${labels(CHANNEL_LABEL)}.`;
  if (field === "audience") return `Audience: ${cell("audience")} one of ${labels(AUDIENCE_LABEL)}.`;
  if (field === "duration")
    return `${DURATION_COLUMN}: ${cell(DURATION_COLUMN)} one of ${labels(DURATION_LABEL)}. If the ad's copy has a comma, put quotation marks around the whole cell.`;
  if (field === "launchDate" && !message.includes("past"))
    return `Launch date: ${cell("launch_date")} a date like 1/15/2027.`;
  return message;
}

/** Excel on Windows often saves a CSV in its older encoding, which would turn curly quotes and dashes into boxes. */
export function readCsvBytes(data: ArrayBuffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(data);
  } catch {
    return new TextDecoder("windows-1252").decode(data);
  }
}

export function parseTracker(file: string, reviewDays: number): { rows: CsvRow[]; error: string | null } {
  const parsed = Papa.parse<Record<string, string>>(file.replace(/^\uFEFF/, ""), {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => h.trim().toLowerCase().replace(/\s+/g, "_"),
  });
  const missing = CSV_COLUMNS.filter((c) => !parsed.meta.fields?.includes(c));
  if (missing.length)
    return {
      rows: [],
      error: `The file is missing ${missing.length === 1 ? "this column" : "these columns"}: ${missing.join(", ")}.`,
    };
  const quote = parsed.errors.find((e) => e.type === "Quotes");
  if (quote)
    return {
      rows: [],
      error: `Row ${(quote.row ?? 0) + 1} has a quotation mark that doesn't close properly. Put quotation marks around the whole cell, and double any inside it.`,
    };
  if (parsed.data.length === 0) return { rows: [], error: "The file has no rows." };
  if (parsed.data.length > MAX_ROWS)
    return { rows: [], error: `Import up to ${MAX_ROWS} rows at a time. This file has ${parsed.data.length}.` };

  const rows = parsed.data.map((raw, index): CsvRow => {
    const channel = pick(raw.channel ?? "", CHANNEL_LABEL);
    const result = newAsset.safeParse({
      title: raw.title ?? "",
      product: pick(raw.product ?? "", PRODUCT_LABEL),
      channel,
      duration: raw[DURATION_COLUMN]?.trim()
        ? pick(raw[DURATION_COLUMN], DURATION_LABEL)
        : (USUAL_DURATION[channel as Channel] ?? "ongoing"),
      audience: pick(raw.audience ?? "", AUDIENCE_LABEL),
      launchDate: readDate(raw.launch_date ?? ""),
      rushReason: raw[REASON_COLUMN]?.trim() || null,
      body: raw.copy ?? "",
      sourceUrl: null,
      uploadId: null,
    });
    // Without quotation marks, a comma in the ad would cut off the rest of its words.
    const split = "__parsed_extra" in raw;
    const needsReason = result.success && !result.data.rushReason && isRush(result.data.launchDate, reviewDays);
    return {
      line: index + 2,
      title: raw.title?.trim() || "Untitled",
      asset: result.success && !split && !needsReason ? result.data : null,
      problems: split
        ? ["This row has more cells than the header. Put quotation marks around any cell that has a comma in it."]
        : needsReason
          ? [`It launches too soon for a normal review. Say why it can't wait in a ${REASON_COLUMN} column.`]
          : result.success
            ? []
            : Object.entries(fieldErrors(result.error)).map(([field, message]) => explain(field, message, raw)),
    };
  });
  return { rows, error: null };
}
