import type { FindingDraft, FindingSource, FindingStatus } from "@/lib/types";
import { locateQuote } from "./text";

export interface EarlierFinding extends FindingDraft {
  status: FindingStatus;
  dismissReason: string | null;
}

export interface MergedFinding extends FindingDraft {
  status: FindingStatus;
  dismissReason: string | null;
  carriedOver: boolean;
}

const normal = (quote: string | null) => (quote ?? "").toLowerCase().replace(/\s+/g, " ").trim();
const sameQuote = (a: { quote: string | null }, b: { quote: string | null }) => normal(a.quote) === normal(b.quote);

/**
 * True when a dismissed finding still covers this one. Code words its explanation the same way each time,
 * so new wording means the problem changed, such as a second missing notice. Claude's wording varies, so its quote decides.
 */
export const sameProblem = (dismissed: FindingDraft, now: FindingDraft) =>
  dismissed.ruleId === now.ruleId &&
  sameQuote(dismissed, now) &&
  (now.source !== "code" || dismissed.explanation === now.explanation);

/** Pairs findings about the same problem. Exact quotes pair first, then any left under the same rule. */
function pairFindings<
  A extends { ruleId: string; quote: string | null },
  B extends { ruleId: string; quote: string | null },
>(earlier: A[], current: B[]): Map<B, A> {
  const pairs = new Map<B, A>();
  const left = new Set(earlier);
  for (const matches of [sameQuote, () => true]) {
    for (const item of current) {
      if (pairs.has(item)) continue;
      const match = [...left].find((other) => other.ruleId === item.ruleId && matches(other, item));
      if (match) {
        pairs.set(item, match);
        left.delete(match);
      }
    }
  }
  return pairs;
}

/**
 * Builds the findings for a new version.
 * - A problem that is still there keeps its place and is marked as carried over.
 * - A finding the reviewer dismissed stays dismissed if the problem is exactly the same.
 * - A finding from Claude or a reviewer isn't dropped just because it wasn't reported again.
 *   It stays while its words are still in the copy.
 */
export function mergeFindings(
  earlier: EarlierFinding[],
  drafts: FindingDraft[],
  text: string,
  claudeRan: boolean,
): MergedFinding[] {
  const pairs = pairFindings(earlier, drafts);
  const paired = new Set(pairs.values());

  const merged = drafts.map((draft): MergedFinding => {
    const match = pairs.get(draft);
    const stillDismissed = match?.status === "dismissed" && sameProblem(match, draft);
    return {
      ...draft,
      status: stillDismissed ? "dismissed" : "open",
      dismissReason: stillDismissed ? match.dismissReason : null,
      carriedOver: match !== undefined && match.status !== "dismissed",
    };
  });

  for (const item of earlier) {
    if (paired.has(item) || item.source === "code" || item.status === "dismissed") continue;
    const place = item.quote ? locateQuote(text, item.quote) : null;
    const stillApplies = item.quote ? place !== null || item.fromImage : keepsWithoutQuote(item.source, claudeRan);
    if (!stillApplies) continue;
    merged.push({
      ...item,
      quote: place?.quote ?? item.quote,
      start: place?.start ?? null,
      end: place?.end ?? null,
      status: "open",
      dismissReason: null,
      carriedOver: true,
    });
  }
  return merged;
}

/** With no quote to look for, only a new look can clear a finding: Claude for its own, a person for a reviewer's. */
const keepsWithoutQuote = (source: FindingSource, claudeRan: boolean) => source === "reviewer" || !claudeRan;

/** Earlier findings that no longer appear. Dismissed ones were never problems, so they don't count. */
export function fixedFindings<A extends { ruleId: string; quote: string | null; status: FindingStatus }>(
  earlier: A[],
  current: { ruleId: string; quote: string | null }[],
): A[] {
  const real = earlier.filter((f) => f.status !== "dismissed");
  const stillThere = new Set(pairFindings(real, current).values());
  return real.filter((f) => !stillThere.has(f));
}
