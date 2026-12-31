import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { assets, versions } from "@/db/schema";
import { canView } from "@/lib/access";
import type { CurrentUser } from "@/lib/session";

/** An approved ad's details and words, to start a new ad from. The new ad still gets its own review. */
export async function approvedStart(assetId: string, user: CurrentUser) {
  const [row] = await db
    .select({ asset: assets, body: versions.body })
    .from(assets)
    .innerJoin(versions, and(eq(versions.assetId, assets.id), eq(versions.number, assets.approvedVersion)))
    .where(and(eq(assets.id, assetId), eq(assets.status, "approved")));
  if (!row || !canView(user, row.asset)) return null;
  const { title, product, channel, audience, duration } = row.asset;
  return { title: `${title.slice(0, 110)} copy`, product, channel, audience, duration, body: row.body };
}
export type ApprovedStart = NonNullable<Awaited<ReturnType<typeof approvedStart>>>;
