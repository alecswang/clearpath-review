import "server-only";
import { and, asc, count, desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db/client";
import { affiliates, assets, comments, findings, users, versions } from "@/db/schema";
import { precheckStates, type PrecheckState } from "@/features/precheck/service";
import { isFastLane } from "@/features/review/rules-of-review";
import type { CurrentUser } from "@/lib/session";

const submitter = alias(users, "submitter");
const reviewer = alias(users, "reviewer");

export interface AssetListItem {
  asset: typeof assets.$inferSelect;
  submitterName: string;
  reviewerName: string | null;
  affiliateName: string | null;
  openFindings: { high: number; medium: number; low: number };
  replies: number;
  precheck: PrecheckState;
  fastLane: boolean;
  body: string;
}

async function listAssets(where: SQL | undefined, order: SQL[]): Promise<AssetListItem[]> {
  const rows = await db
    .select({
      asset: assets,
      submitterName: submitter.name,
      reviewerName: reviewer.name,
      affiliateName: affiliates.name,
      body: versions.body,
    })
    .from(assets)
    .innerJoin(versions, and(eq(versions.assetId, assets.id), eq(versions.number, assets.currentVersion)))
    .innerJoin(submitter, eq(submitter.id, assets.submitterId))
    .leftJoin(reviewer, eq(reviewer.id, assets.reviewerId))
    .leftJoin(affiliates, eq(affiliates.id, assets.affiliateId))
    .where(where)
    .orderBy(...order)
    .limit(300);
  const ids = rows.map((r) => r.asset.id);
  if (ids.length === 0) return [];

  const [checks, found, replies] = await Promise.all([
    precheckStates(ids),
    db
      .select({ assetId: findings.assetId, severity: findings.severity, status: findings.status })
      .from(findings)
      .innerJoin(assets, and(eq(assets.id, findings.assetId), eq(assets.currentVersion, findings.versionNumber)))
      .where(inArray(findings.assetId, ids)),
    db
      .select({ assetId: comments.assetId, n: count() })
      .from(comments)
      .where(and(inArray(comments.assetId, ids), eq(comments.needsReview, true)))
      .groupBy(comments.assetId),
  ]);
  const replyCount = new Map(replies.map((r) => [r.assetId, r.n]));

  return rows.map((row) => {
    const mine = found.filter((f) => f.assetId === row.asset.id);
    const active = (severity: string) => mine.filter((f) => f.severity === severity && f.status !== "dismissed").length;
    const precheck = checks.get(row.asset.id) ?? {
      mode: "code_only" as const,
      reason: null,
      createdAt: row.asset.createdAt,
      outdated: true,
    };
    const repliesToRead = replyCount.get(row.asset.id) ?? 0;
    return {
      ...row,
      openFindings: { high: active("high"), medium: active("medium"), low: active("low") },
      replies: repliesToRead,
      precheck,
      fastLane: isFastLane({
        status: row.asset.status,
        submitterId: row.asset.submitterId,
        findings: mine,
        repliesToRead,
        mode: precheck.mode,
        outdated: precheck.outdated,
        riskScore: row.asset.riskScore,
        reopened: row.asset.reopenedReason !== null,
      }),
    };
  });
}

/** Assets waiting for a decision, soonest due first. Equal due dates go by risk. */
export const listQueue = () => listAssets(eq(assets.status, "in_review"), [asc(assets.dueAt), desc(assets.riskScore)]);

export const listDecided = () =>
  listAssets(inArray(assets.status, ["approved", "changes_requested", "rejected", "withdrawn"]), [
    desc(assets.decidedAt),
  ]);

/** What a marketer or affiliate has submitted. Items that need their action come first. */
export function listMine(user: CurrentUser) {
  return listAssets(ownedBy(user), [sql`(${assets.status} = 'changes_requested') desc`, desc(assets.submittedAt)]);
}

const ownedBy = (user: CurrentUser) =>
  user.role === "affiliate" && user.affiliateId
    ? eq(assets.affiliateId, user.affiliateId)
    : eq(assets.submitterId, user.id);

/** How many of someone's ads a reviewer sent back for changes. */
export async function countSentBack(user: CurrentUser): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(assets)
    .where(and(ownedBy(user), eq(assets.status, "changes_requested")));
  return row.n;
}

/** With less time left than this, an ad can go to any reviewer, so none waits on one person. */
const DUE_SOON_MS = 24 * 60 * 60 * 1000;

/** The next ad for a reviewer: theirs or nobody's, then anyone's that is due soon. Follows the list they were working through, then goes by soonest due. */
export async function nextInQueue(reviewerId: string, order: string[] = []): Promise<string | null> {
  const rows = await db
    .select({ id: assets.id, reviewerId: assets.reviewerId, dueAt: assets.dueAt })
    .from(assets)
    .where(and(eq(assets.status, "in_review"), sql`${assets.submitterId} <> ${reviewerId}`))
    .orderBy(asc(assets.dueAt), desc(assets.riskScore));
  const first = (ids: string[]) => order.find((id) => ids.includes(id)) ?? ids[0];
  const own = rows.filter((r) => r.reviewerId === null || r.reviewerId === reviewerId);
  const dueSoon = rows.filter((r) => r.dueAt !== null && r.dueAt.getTime() < Date.now() + DUE_SOON_MS);
  return first(own.map((r) => r.id)) ?? first(dueSoon.map((r) => r.id)) ?? null;
}

/** Everyone who can review, with how many assets each has waiting. */
export async function listReviewers(): Promise<{ id: string; name: string; waiting: number; takesAds: boolean }[]> {
  return db
    .select({ id: users.id, name: users.name, waiting: count(assets.id), takesAds: users.takesAds })
    .from(users)
    .leftJoin(assets, and(eq(assets.reviewerId, users.id), eq(assets.status, "in_review")))
    .where(inArray(users.role, ["reviewer", "lead"]))
    .groupBy(users.id)
    .orderBy(asc(users.name));
}
