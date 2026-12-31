import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import type { Transaction } from "@/db/client";
import { db } from "@/db/client";
import { assets, rateSheets, rules, settings, versions } from "@/db/schema";
import { runCodeChecks } from "@/features/precheck/code-checks";
import { contextOf } from "@/features/precheck/service";
import { isFinished } from "@/features/review/rules-of-review";
import type { Product, RateSheetTerms } from "@/lib/types";

/** Approved assets whose copy would no longer match these rates. */
export async function assetsAffectedBy(
  product: Product,
  terms: RateSheetTerms,
  reader: Pick<typeof db, "select"> = db,
) {
  const [rule] = await reader.select().from(rules).where(eq(rules.checkName, "rate_sheet"));
  const rows = await reader
    .select({ asset: assets, body: versions.body })
    .from(assets)
    .innerJoin(versions, and(eq(versions.assetId, assets.id), eq(versions.number, assets.approvedVersion)))
    .where(and(eq(assets.product, product), eq(assets.status, "approved")));
  const [sheet] = await reader
    .select()
    .from(rateSheets)
    .where(eq(rateSheets.product, product))
    .orderBy(desc(rateSheets.version))
    .limit(1);
  const check = (body: string, asset: typeof assets.$inferSelect, rates: RateSheetTerms) =>
    runCodeChecks(body, contextOf(asset), [{ ...rule, enabled: true }], rates);
  return rows
    .map(({ asset, body }) => {
      // A problem that was already there when a reviewer approved the ad isn't caused by this change.
      const before = new Set(check(body, asset, sheet.terms).map((f) => f.quote));
      return { asset, problems: check(body, asset, terms).filter((f) => !before.has(f.quote)) };
    })
    .filter((row) => row.problems.length > 0 && !isFinished(row.asset));
}

/** Moves a counter on and returns its new value. */
export async function bump(tx: Transaction, counter: "rulebookVersion" | "rateSheetVersion"): Promise<number> {
  const [next] = await tx
    .update(settings)
    .set({ [counter]: sql`${settings[counter]} + 1` })
    .returning();
  return next[counter];
}

export async function currentRates(): Promise<
  Record<Product, { terms: RateSheetTerms; version: number; changedAt: Date }>
> {
  const rows = await db
    .selectDistinctOn([rateSheets.product])
    .from(rateSheets)
    .orderBy(rateSheets.product, desc(rateSheets.version));
  return Object.fromEntries(
    rows.map((r) => [r.product, { terms: r.terms, version: r.version, changedAt: r.createdAt }]),
  ) as never;
}
