import { createHash } from "node:crypto";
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
  findPhrase(page, core).some(
    ({ start, end }) =>
      /(?:^|[\n.!?:;|\u2022*\u2013\u2014-])[\s"'\u201c\u201d(*]*$/.test(page.slice(Math.max(0, start - 12), start)) &&
      /^[\s"'\u201c\u201d)*]*(?:$|[\n.!?:;,|\u2022])/.test(page.slice(end, end + 12)),
  );

/**
 * Compares a live page with the approved copy.
 * A hash of the page can't do this, because a site's menus and footers are part of the page.
 * So every approved sentence has to be there, and anything extra goes through the code checks.
 */
export function comparePage(
  page: string,
  approved: string,
  context: AssetContext,
  rules: Rule[],
  rates: RateSheetTerms,
  ratesAtApproval = rates,
): PageComparison {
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
const core = (text: string) => text.replace(EDGE_PUNCTUATION, "").replace(/\s+/g, " ").toLowerCase();
const words = (text: string) => new Set(text.split(/[^\p{L}\p{N}$%.]+/u).filter(Boolean));

/** True when a line looks like a rewrite of this sentence. */
function resembles(line: Set<string>, sentence: Set<string>): boolean {
  let shared = 0;
  for (const word of sentence) if (line.has(word)) shared += 1;
  return shared >= 2 && shared >= 0.4 * sentence.size;
}

/** The part of the page that holds the ad, without the menus and footers around it. `around` adds that many lines on each side. */
function adOnPage(
  page: string,
  approved: string,
  missing: string[],
  violations: Pick<PageViolation, "quote">[],
  around = 0,
): (Line & { matters: boolean })[] {
  const wanted = new Set(sentences(approved).map((s) => core(s.quote)));
  const quotes = violations.flatMap((v) => (v.quote ? [core(v.quote)] : [])).filter(Boolean);
  const rewritten = missing.map((m) => words(core(m)));
  const lines = sentences(page).map(({ quote }) => {
    const line = core(quote);
    const same = wanted.has(line);
    const has = same || quotes.length + rewritten.length === 0 ? new Set<string>() : words(line);
    return {
      text: quote,
      differs: !same,
      matters: same || quotes.some((q) => line.includes(q)) || rewritten.some((r) => resembles(has, r)),
    };
  });
  const first = lines.findIndex((l) => l.matters);
  if (first === -1) return [];
  return lines.slice(Math.max(0, first - around), lines.findLastIndex((l) => l.matters) + 1 + around);
}

/** The approved wording and the page's own words, for reading next to each other. */
export function sideBySide(
  page: string,
  approved: string,
  missing: string[],
  violations: Pick<PageViolation, "quote">[],
): { approved: Line[]; page: Line[] } {
  const shown = adOnPage(page, approved, missing, violations);
  return {
    approved: sentences(approved).map(({ quote }) => ({ text: quote, differs: missing.includes(quote) })),
    page: (shown.length > MOST_LINES ? shown.filter((l) => l.matters).slice(0, MOST_LINES) : shown).map(
      ({ text, differs }) => ({ text, differs }),
    ),
  };
}

/**
 * Stands for exactly what's wrong with a page, including what it says instead of the approved words.
 * Two scans with the same key found the same thing, so a reviewer's answer to one covers the other.
 */
export function issueKey(
  issue: { kind: string; summary: string; missing: string[]; violations: PageViolation[]; liveText: string | null },
  approved: string,
): string {
  const said =
    issue.kind === "changed" && issue.liveText
      ? adOnPage(issue.liveText, approved, issue.missing, issue.violations, issue.missing.length).map((l) =>
          core(l.text),
        )
      : [];
  return createHash("sha256")
    .update(
      JSON.stringify([
        issue.kind,
        issue.summary,
        issue.missing,
        issue.violations.map((v) => [v.ruleId, v.quote]),
        said,
      ]),
    )
    .digest("hex");
}

/** True when the ad itself is still on the page. Standard wording, such as "We may earn a commission", can stay there for other reasons. */
export function stillShows(approved: string, missing: string[], standard: string[]): boolean {
  const common = new Set(standard.flatMap((text) => sentences(text).map((s) => core(s.quote))));
  const all = sentences(approved).map((s) => s.quote);
  const own = all.filter((quote) => !common.has(core(quote)) && core(quote).split(" ").length > 3);
  return (own.length ? own : all).some((quote) => !missing.includes(quote));
}

export function describeDifference({ missing, violations }: PageComparison): string {
  const parts: string[] = [];
  if (violations.length) parts.push(`${plural(violations.length, "new problem")} on the live page`);
  if (missing.length) parts.push(`${plural(missing.length, "approved sentence")} changed or missing`);
  return `${parts.join(", ")}.`;
}
