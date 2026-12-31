import { runCodeChecks } from "@/features/precheck/code-checks";
import { findPhrase, sentences } from "@/features/precheck/text";
import type { AssetContext, RateSheetTerms, Rule, Severity } from "@/lib/types";
import { plural } from "@/lib/utils";

export interface PageViolation {
  ruleId: string;
  severity: Severity;
  quote: string | null;
  explanation: string;
}

export interface PageComparison {
  matches: boolean;
  /** Approved sentences that aren't on the live page. */
  missing: string[];
  /** Problems on the live page that weren't in the copy when it was approved. A rate that went out of date since counts. */
  violations: PageViolation[];
}

const EDGE_PUNCTUATION = /^[\s"'\u201c\u201d*\u2022-]+|[\s"'\u201c\u201d*.!?:;,]+$/g;

/** The words have to stand as their own sentence. "29.99% APR" doesn't contain "9.99% APR", and "No approval required" isn't "Approval required". */
const hasSentence = (page: string, core: string) =>
  findPhrase(page, core).some(({ start, end }) => /(?:^|[\n.!?:;|\u2022*\u2013\u2014-])[\s"'\u201c\u201d(*]*$/.test(page.slice(Math.max(0, start - 12), start)) && /^[\s"'\u201c\u201d)*]*(?:$|[\n.!?:;,|\u2022])/.test(page.slice(end, end + 12)));

/**
 * Compares a live page with the approved copy.
 * A hash of the page can't do this, because a site's menus and footers are part of the page.
 * So every approved sentence has to be there, and anything extra goes through the code checks.
 */
export function comparePage(page: string, approved: string, context: AssetContext, rules: Rule[], rates: RateSheetTerms, ratesAtApproval = rates): PageComparison {
  const missing = sentences(approved)
    .map((s) => s.quote)
    .filter((quote) => {
      const core = quote.replace(EDGE_PUNCTUATION, "");
      return core.length > 2 && !hasSentence(page, core);
    });
  const key = (f: { ruleId: string; quote: string | null }) => `${f.ruleId}|${(f.quote ?? "").toLowerCase()}`;
  const known = new Set(runCodeChecks(approved, context, rules, ratesAtApproval).map(key));
  const violations = runCodeChecks(page, context, rules, rates)
    .filter((f) => !known.has(key(f)))
    .map(({ ruleId, severity, quote, explanation }) => ({ ruleId, severity, quote, explanation }));
  return { matches: missing.length === 0 && violations.length === 0, missing, violations };
}

export interface Line {
  text: string;
  /** Approved but gone from the page, or on the page but never approved. */
  differs: boolean;
}

const MOST_LINES = 40;

/** The approved wording and the page's own words, for reading next to each other. Menus and footers around the ad are left out. */
export function sideBySide(page: string, approved: string, missing: string[], violations: PageViolation[]): { approved: Line[]; page: Line[] } {
  const core = (text: string) => text.replace(EDGE_PUNCTUATION, "").replace(/\s+/g, " ").toLowerCase();
  const wanted = new Set(sentences(approved).map((s) => core(s.quote)));
  const quotes = violations.flatMap((v) => (v.quote ? [core(v.quote)] : []));
  const lines = sentences(page).map(({ quote }) => ({ text: quote, differs: !wanted.has(core(quote)), matters: wanted.has(core(quote)) || quotes.some((q) => q !== "" && core(quote).includes(q)) }));
  const first = lines.findIndex((l) => l.matters);
  const last = lines.findLastIndex((l) => l.matters);
  const shown = first === -1 ? [] : lines.slice(first, last + 1);
  return {
    approved: sentences(approved).map(({ quote }) => ({ text: quote, differs: missing.includes(quote) })),
    page: (shown.length > MOST_LINES ? shown.filter((l) => l.matters).slice(0, MOST_LINES) : shown).map(({ text, differs }) => ({ text, differs })),
  };
}

export function describeDifference({ missing, violations }: PageComparison): string {
  const parts: string[] = [];
  if (violations.length) parts.push(`${plural(violations.length, "new problem")} on the live page`);
  if (missing.length) parts.push(`${plural(missing.length, "approved sentence")} changed or missing`);
  return `${parts.join(", ")}.`;
}
