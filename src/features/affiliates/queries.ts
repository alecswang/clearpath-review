import "server-only";
import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/db/client";
import { affiliates, assets, issues, placements, versions } from "@/db/schema";
import { issueKey, sideBySide } from "./compare-page";
import { notAllowedLive } from "./scan";

/** What a page with an open issue needs to show. An ad that was turned down has to come off the page entirely, so there's nothing to compare. */
function issueView(
  issue: typeof issues.$inferSelect | null | undefined,
  asset: typeof assets.$inferSelect,
  approvedBody: string | null,
) {
  if (!issue) return null;
  const { id, kind, summary, missing, violations, liveText } = issue;
  const wording =
    kind === "changed" && !notAllowedLive(asset) && liveText && approvedBody
      ? sideBySide(liveText, approvedBody, missing, violations)
      : null;
  // After a rate change the page can still say exactly what was approved. Two equal columns would explain nothing.
  const differs = wording && [...wording.approved, ...wording.page].some((line) => line.differs);
  return { id, key: issueKey(issue, approvedBody ?? ""), kind, summary, violations, wording: differs ? wording : null };
}
export type IssueView = NonNullable<ReturnType<typeof issueView>>;

const approvedVersion = and(eq(versions.assetId, assets.id), eq(versions.number, assets.approvedVersion));

export async function listAffiliates() {
  const [people, pages, open, all] = await Promise.all([
    db.select().from(affiliates).orderBy(asc(affiliates.name)),
    db
      .select({ placement: placements, asset: assets, approvedBody: versions.body })
      .from(placements)
      .innerJoin(assets, eq(assets.id, placements.assetId))
      .leftJoin(versions, approvedVersion)
      .where(isNull(placements.removedAt))
      .orderBy(desc(placements.createdAt)),
    db.select().from(issues).orderBy(desc(issues.createdAt)),
    db
      .select({ id: assets.id, title: assets.title, affiliateId: assets.affiliateId, status: assets.status })
      .from(assets),
  ]);
  return people.map((affiliate) => {
    const mine = pages.filter((p) => p.placement.affiliateId === affiliate.id);
    const ids = new Set(mine.map((p) => p.placement.id));
    const theirs = open.filter((i) => ids.has(i.placementId));
    return {
      affiliate,
      pages: mine.map((p) => ({
        ...p,
        issue: issueView(
          theirs.find((i) => i.placementId === p.placement.id && i.status === "open"),
          p.asset,
          p.approvedBody,
        ),
      })),
      closedIssues: theirs.filter((i) => i.status === "resolved").length,
      approvedAssets: all.filter((a) => a.affiliateId === affiliate.id && a.status === "approved"),
    };
  });
}

export async function listPlacements(assetId: string) {
  const rows = await db
    .select({ placement: placements, issue: issues, asset: assets, approvedBody: versions.body })
    .from(placements)
    .innerJoin(assets, eq(assets.id, placements.assetId))
    .leftJoin(versions, approvedVersion)
    .leftJoin(issues, and(eq(issues.placementId, placements.id), eq(issues.status, "open")))
    .where(and(eq(placements.assetId, assetId), isNull(placements.removedAt)))
    .orderBy(asc(placements.createdAt));
  return rows.map(({ placement, issue, asset, approvedBody }) => ({
    placement,
    issue: issueView(issue, asset, approvedBody),
  }));
}
