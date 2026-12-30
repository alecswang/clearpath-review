import "server-only";
import { eq, gte, ne } from "drizzle-orm";
import { db } from "@/db/client";
import { assets, decisions, findings, issues, rules } from "@/db/schema";
import { addDays } from "@/lib/dates";
import { backlogByAge, overdueShare, periodMetrics, ruleQuality, violationShare, weeklyDecisions } from "./metrics";

export const PERIOD_DAYS = 28;
const WEEKS_SHOWN = 8;

export async function getDashboard(now = new Date()) {
  const start = addDays(now, -PERIOD_DAYS);
  const before = addDays(start, -PERIOD_DAYS);
  const [decided, waiting, found, ruleRows, issueRows] = await Promise.all([
    db.select({ assetId: decisions.assetId, reviewerId: decisions.reviewerId, type: decisions.type, versionNumber: decisions.versionNumber, reviewerEdited: decisions.reviewerEdited, roundStartedAt: decisions.roundStartedAt, createdAt: decisions.createdAt }).from(decisions),
    db.select({ dueAt: assets.dueAt, roundStartedAt: assets.roundStartedAt }).from(assets).where(eq(assets.status, "in_review")),
    db.select({ ruleId: findings.ruleId, status: findings.status }).from(findings).where(gte(findings.createdAt, before)),
    db.select({ id: rules.id, title: rules.problem }).from(rules),
    db.select({ assetId: issues.assetId, violations: issues.violations }).from(issues).where(ne(issues.kind, "unreachable")),
  ]);
  const titles = new Map(ruleRows.map((r) => [r.id, r.title]));
  return {
    current: periodMetrics(decided, start, now),
    previous: periodMetrics(decided, before, start),
    weeks: weeklyDecisions(decided, now, WEEKS_SHOWN),
    waiting: waiting.length,
    overdue: overdueShare(waiting, now),
    backlog: backlogByAge(waiting, now),
    laterViolations: violationShare(decided.filter((d) => d.type === "approve").map((d) => d.assetId), issueRows.filter((i) => i.violations.length > 0).map((i) => i.assetId)),
    rules: ruleQuality(found).slice(0, 8).map((r) => ({ ...r, title: titles.get(r.ruleId) ?? r.ruleId })),
  };
}
