import "server-only";
import { and, asc, count, eq, inArray, ne, sql } from "drizzle-orm";
import type { Transaction } from "@/db/client";
import { assets, users } from "@/db/schema";
import { record, SYSTEM } from "@/features/audit/record";

/** The reviewer with the fewest ads waiting, out of those taking new ones. Null when nobody is. */
export async function pickReviewer(tx: Transaction, submitterId: string): Promise<{ id: string; name: string } | null> {
  // One at a time, so two ads sent together don't both go to the same person.
  await tx.execute(sql`select pg_advisory_xact_lock(728)`);
  const [reviewer] = await tx
    .select({ id: users.id, name: users.name })
    .from(users)
    .leftJoin(assets, and(eq(assets.reviewerId, users.id), eq(assets.status, "in_review")))
    .where(and(inArray(users.role, ["reviewer", "lead"]), eq(users.takesAds, true), ne(users.id, submitterId)))
    .groupBy(users.id, users.name)
    .orderBy(asc(count(assets.id)), asc(users.name))
    .limit(1);
  return reviewer ?? null;
}

/** Keeps the reviewer who already knows the ad, unless they've stopped taking ads. */
export async function keepOrPickReviewer(
  tx: Transaction,
  asset: { reviewerId: string | null; submitterId: string },
): Promise<{ id: string; name: string } | null> {
  if (asset.reviewerId) {
    const [current] = await tx
      .select()
      .from(users)
      .where(and(eq(users.id, asset.reviewerId), eq(users.takesAds, true)));
    if (current) return current;
  }
  return pickReviewer(tx, asset.submitterId);
}

export const recordAssignment = (tx: Transaction, assetId: string, reviewer: { name: string }) =>
  record(tx, {
    actor: SYSTEM,
    assetId,
    type: "assigned",
    summary: `Assigned to ${reviewer.name}, who had the fewest ads waiting`,
    internal: true,
  });
