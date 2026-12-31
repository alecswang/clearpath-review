import "server-only";
import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/db/client";
import { affiliates, assets, issues, placements } from "@/db/schema";

export async function listAffiliates() {
  const [people, pages, open, all] = await Promise.all([
    db.select().from(affiliates).orderBy(asc(affiliates.name)),
    db.select({ placement: placements, asset: assets }).from(placements).innerJoin(assets, eq(assets.id, placements.assetId)).where(isNull(placements.removedAt)).orderBy(desc(placements.createdAt)),
    db.select().from(issues).orderBy(desc(issues.createdAt)),
    db.select({ id: assets.id, title: assets.title, affiliateId: assets.affiliateId, status: assets.status }).from(assets),
  ]);
  return people.map((affiliate) => {
    const mine = pages.filter((p) => p.placement.affiliateId === affiliate.id);
    const ids = new Set(mine.map((p) => p.placement.id));
    const theirs = open.filter((i) => ids.has(i.placementId));
    return {
      affiliate,
      pages: mine.map((p) => ({ ...p, issue: theirs.find((i) => i.placementId === p.placement.id && i.status === "open") ?? null })),
      closedIssues: theirs.filter((i) => i.status === "resolved").length,
      approvedAssets: all.filter((a) => a.affiliateId === affiliate.id && a.status === "approved"),
    };
  });
}

export const listPlacements = (assetId: string) =>
  db.select({ placement: placements, issue: issues }).from(placements).leftJoin(issues, and(eq(issues.placementId, placements.id), eq(issues.status, "open"))).where(and(eq(placements.assetId, assetId), isNull(placements.removedAt))).orderBy(asc(placements.createdAt));
