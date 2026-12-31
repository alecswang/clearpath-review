import type { DecisionType, FindingStatus } from "@/lib/types";

const HOUR = 3_600_000;
const WEEK = 7 * 24 * HOUR;

export interface DecisionRow {
  assetId: string;
  reviewerId: string;
  type: DecisionType;
  versionNumber: number;
  reviewerEdited: boolean;
  roundStartedAt: Date;
  createdAt: Date;
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

const share = (part: number, whole: number) => (whole === 0 ? null : part / whole);

/** Metrics for decisions made from `from` up to `to`. */
export function periodMetrics(all: DecisionRow[], from: Date, to: Date) {
  const decided = all.filter((d) => d.createdAt >= from && d.createdAt < to);
  const weeks = (to.getTime() - from.getTime()) / WEEK;
  const reviewers = new Set(decided.map((d) => d.reviewerId)).size;

  const firstDecision = new Map<string, DecisionRow>();
  const firstApproval = new Map<string, DecisionRow>();
  for (const d of [...all].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())) {
    if (!firstDecision.has(d.assetId)) firstDecision.set(d.assetId, d);
    if (d.type === "approve" && !firstApproval.has(d.assetId)) firstApproval.set(d.assetId, d);
  }
  const inPeriod = (d: DecisionRow) => d.createdAt >= from && d.createdAt < to;
  const firsts = [...firstDecision.values()].filter(inPeriod);
  const approvals = [...firstApproval.values()].filter(inPeriod);

  return {
    decisions: decided.length,
    perReviewerPerWeek: reviewers ? decided.length / reviewers / weeks : 0,
    medianHours: median(decided.map((d) => (d.createdAt.getTime() - d.roundStartedAt.getTime()) / HOUR)),
    firstPassRate: share(firsts.filter((d) => d.type === "approve" && !d.reviewerEdited).length, firsts.length),
    versionsPerApproval: approvals.length
      ? approvals.reduce((sum, d) => sum + d.versionNumber, 0) / approvals.length
      : null,
  };
}

/** Decisions in each of the last `count` weeks, oldest first. */
export function weeklyDecisions(all: DecisionRow[], now: Date, count: number): { from: Date; decisions: number }[] {
  return Array.from({ length: count }, (_, i) => {
    const to = new Date(now.getTime() - (count - 1 - i) * WEEK);
    const from = new Date(to.getTime() - WEEK);
    return { from, decisions: all.filter((d) => d.createdAt > from && d.createdAt <= to).length };
  });
}

export function overdueShare(waiting: { dueAt: Date | null }[], now: Date): number | null {
  return share(waiting.filter((a) => a.dueAt !== null && a.dueAt < now).length, waiting.length);
}

export function backlogByAge(waiting: { roundStartedAt: Date }[], now: Date): { label: string; count: number }[] {
  const days = waiting.map((a) => (now.getTime() - a.roundStartedAt.getTime()) / (24 * HOUR));
  const between = (min: number, max: number) => days.filter((d) => d >= min && d < max).length;
  return [
    { label: "Under 1 day", count: between(-Infinity, 1) },
    { label: "1 to 3 days", count: between(1, 3) },
    { label: "3 to 7 days", count: between(3, 7) },
    { label: "Over 7 days", count: between(7, Infinity) },
  ];
}

/** Approved assets where a live page was found in violation from `from` up to `to`. Keeps speed from looking like success on its own. */
export function assetsInViolation(found: { assetId: string; createdAt: Date }[], from: Date, to: Date): number {
  return new Set(found.filter((i) => i.createdAt >= from && i.createdAt < to).map((i) => i.assetId)).size;
}

/** Findings nobody answered before the ad was decided or replaced are left out, so the columns add up. */
export function ruleQuality(rows: { ruleId: string; status: FindingStatus; inQueue: boolean }[]) {
  const byRule = new Map<string, { found: number; confirmed: number; dismissed: number; waiting: number }>();
  for (const { ruleId, status, inQueue } of rows) {
    if (status === "open" && !inQueue) continue;
    const entry = byRule.get(ruleId) ?? { found: 0, confirmed: 0, dismissed: 0, waiting: 0 };
    entry.found += 1;
    if (status === "confirmed") entry.confirmed += 1;
    if (status === "dismissed") entry.dismissed += 1;
    if (status === "open") entry.waiting += 1;
    byRule.set(ruleId, entry);
  }
  return [...byRule]
    .map(([ruleId, n]) => ({ ruleId, ...n, dismissedShare: share(n.dismissed, n.confirmed + n.dismissed) }))
    .sort((a, b) => b.found - a.found);
}

/** Who gets sent back most often, and the problem they repeat. Shows where a short conversation would save review rounds. */
export function repeatProblems(
  decided: { who: string; type: DecisionType }[],
  confirmed: { who: string; ruleId: string }[],
  atLeast = 3,
) {
  return [...new Set(decided.map((d) => d.who))]
    .map((who) => {
      const theirs = decided.filter((d) => d.who === who);
      const byRule = new Map<string, number>();
      for (const f of confirmed) if (f.who === who) byRule.set(f.ruleId, (byRule.get(f.ruleId) ?? 0) + 1);
      const [top] = [...byRule].sort((a, b) => b[1] - a[1]);
      return {
        who,
        decisions: theirs.length,
        sentBack: theirs.filter((d) => d.type !== "approve").length / theirs.length,
        topRule: top ? { id: top[0], count: top[1] } : null,
      };
    })
    .filter((row) => row.decisions >= atLeast)
    .sort((a, b) => b.sentBack - a.sentBack);
}
