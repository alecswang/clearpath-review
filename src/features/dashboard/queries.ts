import "server-only";
import { and, eq, gte, isNull, ne, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { affiliates, assets, decisions, findings, issues, rules, users } from "@/db/schema";
import { addDays } from "@/lib/dates";
import {
  assetsInViolation,
  backlogByAge,
  overdueShare,
  periodMetrics,
  repeatProblems,
  ruleQuality,
  weeklyDecisions,
} from "./metrics";

const PERIOD_DAYS = 28;
const WEEKS_SHOWN = 8;

export async function getDashboard(now = new Date()) {
  const start = addDays(now, -PERIOD_DAYS);
  const before = addDays(start, -PERIOD_DAYS);
  const who = sql<string>`coalesce(${affiliates.name}, ${users.name})`;
  const [decided, waiting, found, ruleRows, issueRows, decidedBy, confirmedBy] = await Promise.all([
    db
      .select({
        assetId: decisions.assetId,
        reviewerId: decisions.reviewerId,
        type: decisions.type,
        versionNumber: decisions.versionNumber,
        reviewerEdited: decisions.reviewerEdited,
        roundStartedAt: decisions.roundStartedAt,
        createdAt: decisions.createdAt,
      })
      .from(decisions),
    db
      .select({ dueAt: assets.dueAt, roundStartedAt: assets.roundStartedAt })
      .from(assets)
      .where(eq(assets.status, "in_review")),
    db
      .select({
        ruleId: findings.ruleId,
        status: findings.status,
        inQueue: sql<boolean>`${assets.status} = 'in_review' and ${findings.versionNumber} = ${assets.currentVersion}`,
      })
      .from(findings)
      .innerJoin(assets, eq(assets.id, findings.assetId))
      .where(gte(findings.createdAt, before)),
    db.select({ id: rules.id, title: rules.problem }).from(rules),
    db
      .select({ assetId: issues.assetId, violations: issues.violations, createdAt: issues.createdAt })
      .from(issues)
      .where(and(ne(issues.kind, "unreachable"), isNull(issues.resolvedById))),
    db
      .select({ who, type: decisions.type })
      .from(decisions)
      .innerJoin(assets, eq(assets.id, decisions.assetId))
      .innerJoin(users, eq(users.id, assets.submitterId))
      .leftJoin(affiliates, eq(affiliates.id, assets.affiliateId))
      .where(gte(decisions.createdAt, before)),
    db
      .select({ who, ruleId: findings.ruleId })
      .from(findings)
      .innerJoin(assets, eq(assets.id, findings.assetId))
      .innerJoin(users, eq(users.id, assets.submitterId))
      .leftJoin(affiliates, eq(affiliates.id, assets.affiliateId))
      .where(and(eq(findings.status, "confirmed"), gte(findings.createdAt, before))),
  ]);
  const titles = new Map(ruleRows.map((r) => [r.id, r.title]));
  // Some problems have one rule per product. People know them by name, so they count together.
  const byName = <T extends { ruleId: string }>(rows: T[]) =>
    rows.map((r) => ({ ...r, ruleId: titles.get(r.ruleId) ?? r.ruleId }));
  const inViolation = issueRows.filter((i) => i.violations.length > 0);
  return {
    current: periodMetrics(decided, start, now),
    previous: periodMetrics(decided, before, start),
    weeks: weeklyDecisions(decided, now, WEEKS_SHOWN),
    overdue: overdueShare(waiting, now),
    backlog: backlogByAge(waiting, now),
    violations: {
      current: assetsInViolation(inViolation, start, now),
      previous: assetsInViolation(inViolation, before, start),
    },
    submitters: repeatProblems(decidedBy, byName(confirmedBy))
      .slice(0, 6)
      .map((r) => ({ ...r, topProblem: r.topRule && { title: r.topRule.id, count: r.topRule.count } })),
    rules: ruleQuality(byName(found))
      .slice(0, 8)
      .map((r) => ({ ...r, title: r.ruleId })),
  };
}
