import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { assets, versions } from "@/db/schema";
import { canView } from "@/lib/access";
import type { CurrentUser } from "@/lib/session";

/** An approved or closed ad's details and words, to start a new ad from. The new ad still gets its own review. */
export async function earlierAd(assetId: string, user: CurrentUser) {
  const [row] = await db
    .select({ asset: assets, body: versions.body })
    .from(assets)
    .innerJoin(versions, and(eq(versions.assetId, assets.id), eq(versions.number, sql`case when ${assets.status} = 'approved' then ${assets.approvedVersion} else ${assets.currentVersion} end`)))
    .where(and(eq(assets.id, assetId), inArray(assets.status, ["approved", "rejected", "withdrawn"])));
  if (!row || !canView(user, row.asset)) return null;
  const { title, product, channel, audience, duration } = row.asset;
  return { id: assetId, title: `${title.slice(0, 110)} copy`, product, channel, audience, duration, body: row.body };
}
export type EarlierAd = NonNullable<Awaited<ReturnType<typeof earlierAd>>>;
