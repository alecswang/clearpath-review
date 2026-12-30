import { runCodeChecks } from "@/features/precheck/code-checks";
import { locateQuote, sentences } from "@/features/precheck/text";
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
  /** Problems on the live page that the approved copy doesn't have. */
  violations: PageViolation[];
}

const EDGE_PUNCTUATION = /^[\s"'\u201c\u201d*\u2022-]+|[\s"'\u201c\u201d*.!?:;,]+$/g;

/**
 * Compares a live page with the approved copy.
 * A hash of the page can't do this, because a site's menus and footers are part of the page.
 * So every approved sentence has to be there, and anything extra goes through the code checks.
 */
export function comparePage(page: string, approved: string, context: AssetContext, rules: Rule[], rates: RateSheetTerms): PageComparison {
  const missing = sentences(approved)
    .map((s) => s.quote)
    .filter((quote) => {
      const core = quote.replace(EDGE_PUNCTUATION, "");
      return core.length > 2 && locateQuote(page, core) === null;
    });
  const key = (f: { ruleId: string; quote: string | null }) => `${f.ruleId}|${(f.quote ?? "").toLowerCase()}`;
  const known = new Set(runCodeChecks(approved, context, rules, rates).map(key));
  const violations = runCodeChecks(page, context, rules, rates)
    .filter((f) => !known.has(key(f)))
    .map(({ ruleId, severity, quote, explanation }) => ({ ruleId, severity, quote, explanation }));
  return { matches: missing.length === 0 && violations.length === 0, missing, violations };
}

export function describeDifference({ missing, violations }: PageComparison): string {
  const parts: string[] = [];
  if (violations.length) parts.push(`${plural(violations.length, "new problem")} on the live page`);
  if (missing.length) parts.push(`${plural(missing.length, "approved sentence")} changed or missing`);
  return `${parts.join(", ")}.`;
}
