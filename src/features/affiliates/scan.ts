import "server-only";
import { headers } from "next/headers";
import { and, desc, eq, inArray, isNotNull, isNull, notLike, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { assets, decisions, disclosures, issues, placements, rateSheets, samplePages, versions } from "@/db/schema";
import { notify, record, type Actor } from "@/features/audit/record";
import { contextOf, loadRulebook } from "@/features/precheck/service";
import { reviewerIds } from "@/features/review/workflow";
import { fetchPageText, parsePublicUrl } from "@/lib/safe-fetch";
import { UserError } from "@/lib/errors";
import type { AssetStatus } from "@/lib/types";
import { comparePage, describeDifference, issueKey, stillShows, type PageComparison } from "./compare-page";

export const SAMPLE_PREFIX = "/sites/";

/** The same errors show on the submit form, where pasting or uploading is an option. Here it isn't. */
export const pageError = (message: string) => message.replace(/ (?:Check the address|Upload the file).*/, "");

/** The sample affiliate sites live inside this app, so their addresses are kept as paths. */
export async function pageAddress(typed: string): Promise<string> {
  const text = typed.trim();
  if (text.startsWith(SAMPLE_PREFIX)) return text;
  const host = (await headers()).get("host");
  const [, typedHost, path] = /^(?:https?:\/\/)?([^/]+)(\/[^?#]*)/i.exec(text) ?? [];
  if (typedHost && typedHost === host && path.startsWith(SAMPLE_PREFIX)) return path;
  return parsePublicUrl(text).toString();
}

/** Sample sites live inside this app, so they're read from the database instead of over the internet. */
export async function readLivePage(url: string): Promise<string> {
  if (!url.startsWith(SAMPLE_PREFIX)) return fetchPageText(url);
  const [page] = await db
    .select()
    .from(samplePages)
    .where(eq(samplePages.slug, url.slice(SAMPLE_PREFIX.length)));
  if (!page) throw new UserError("That sample page doesn't exist.");
  return `${page.siteName}\n${page.headline}\n${page.showChanged ? page.changedBody : page.approvedBody}`;
}

const TURNED_DOWN: AssetStatus[] = ["changes_requested", "rejected", "withdrawn"];
/** Turned down after its approval, or waiting with a new version because of that. */
export const notAllowedLive = (
  asset: Pick<typeof assets.$inferSelect, "status" | "currentVersion" | "approvedVersion">,
) =>
  TURNED_DOWN.includes(asset.status) ||
  (asset.status === "in_review" && asset.currentVersion !== asset.approvedVersion);

/** "accepted" means the page differs in a way a reviewer already said is fine. */
export type ScanResult = "match" | "accepted" | "changed" | "unreachable";

/** The rates in force when the live version was approved. */
async function ratesAtApproval({ id, product, approvedVersion }: typeof assets.$inferSelect) {
  const [approval] = await db
    .select({ at: decisions.createdAt })
    .from(decisions)
    .where(and(eq(decisions.assetId, id), eq(decisions.versionNumber, approvedVersion!), eq(decisions.type, "approve")))
    .orderBy(desc(decisions.createdAt))
    .limit(1);
  const sheets = await db
    .select()
    .from(rateSheets)
    .where(eq(rateSheets.product, product))
    .orderBy(desc(rateSheets.version));
  return (sheets.find((sheet) => approval && sheet.createdAt <= approval.at) ?? sheets.at(-1))?.terms;
}

/** Scans the pages of these ads, for example after a rate change. */
export async function scanPagesOf(assetIds: string[], actor: Actor): Promise<void> {
  if (assetIds.length === 0) return;
  const rows = await db
    .select({ id: placements.id })
    .from(placements)
    .where(and(inArray(placements.assetId, assetIds), isNull(placements.removedAt)));
  for (const { id } of rows) await scanPlacement(id, actor).catch((error) => console.error("Scan failed", id, error));
}

/** Reads one live page, compares it with the approved version, and opens or updates an issue. */
export async function scanPlacement(placementId: string, actor: Actor): Promise<ScanResult> {
  const [row] = await db
    .select({ placement: placements, asset: assets, body: versions.body })
    .from(placements)
    .innerJoin(assets, eq(assets.id, placements.assetId))
    .innerJoin(versions, and(eq(versions.assetId, assets.id), eq(versions.number, assets.approvedVersion)))
    .where(and(eq(placements.id, placementId), isNull(placements.removedAt)));
  if (!row) throw new UserError("That page isn't being watched anymore.");
  const { placement, asset, body } = row;

  let page: string | null = null;
  let problem = "";
  try {
    page = await readLivePage(placement.url);
  } catch (error) {
    if (!(error instanceof UserError)) throw error;
    problem = pageError(error.message);
  }

  let comparison: PageComparison | null = null;
  if (page !== null) {
    const book = await loadRulebook(asset.product);
    comparison = comparePage(page, body, contextOf(asset), book.rules, book.rates, await ratesAtApproval(asset));
    // An ad that was turned down after its approval has to come off the page, even word for word.
    if (notAllowedLive(asset)) {
      const standard = await db
        .select({ body: disclosures.body })
        .from(disclosures)
        .where(notLike(disclosures.body, "%{%"));
      const showing = stillShows(
        body,
        comparison.missing,
        standard.map((d) => d.body),
      );
      comparison = { matches: !showing, missing: [], violations: showing ? comparison.violations : [] };
      problem = "The page still shows this ad, which isn't approved anymore.";
    }
  }
  const result: "match" | "changed" | "unreachable" =
    comparison === null ? "unreachable" : comparison.matches ? "match" : "changed";
  const summary = problem || describeDifference(comparison!);

  return db.transaction(async (tx): Promise<ScanResult> => {
    // Locking the placement keeps two scans from opening the same issue twice.
    const [locked] = await tx.select().from(placements).where(eq(placements.id, placementId)).for("update");
    if (!locked || locked.removedAt) return result;
    await tx
      .update(placements)
      .set({ lastStatus: result, lastScannedAt: new Date() })
      .where(eq(placements.id, placementId));
    const [open] = await tx
      .select()
      .from(issues)
      .where(and(eq(issues.placementId, placementId), eq(issues.status, "open")));

    if (result === "match") {
      if (!open) return result;
      await tx
        .update(issues)
        .set({
          status: "resolved",
          resolution: notAllowedLive(asset)
            ? "The ad is off the page."
            : "The live page matches the approved copy again.",
          resolvedAt: new Date(),
        })
        .where(eq(issues.id, open.id));
      await record(tx, {
        actor,
        assetId: asset.id,
        type: "issue_resolved",
        summary: notAllowedLive(asset)
          ? "The ad is off the live page"
          : "The live page matches the approved copy again",
        data: { url: placement.url },
      });
      return result;
    }
    // A page that stops loading doesn't erase what an earlier scan found on it.
    if (result === "unreachable" && open && open.kind !== "unreachable") return result;
    const details = {
      kind: result,
      summary,
      liveText: page,
      missing: comparison?.missing ?? [],
      violations: comparison?.violations ?? [],
    };
    if (open) {
      await tx.update(issues).set(details).where(eq(issues.id, open.id));
      return result;
    }
    // A reviewer already said this same difference is fine. That goes with the approval, so whoever reviews the ad again sees it.
    const [closed] = await tx
      .select()
      .from(issues)
      .where(and(eq(issues.placementId, placementId), isNotNull(issues.resolvedById)))
      .orderBy(desc(issues.resolvedAt))
      .limit(1);
    if (asset.status === "approved" && closed && issueKey(closed, body) === issueKey(details, body)) {
      await tx.update(placements).set({ lastStatus: "accepted" }).where(eq(placements.id, placementId));
      return "accepted";
    }
    await tx.insert(issues).values({ placementId, assetId: asset.id, ...details });
    await record(tx, {
      actor,
      assetId: asset.id,
      type: "issue_opened",
      summary: `Opened an issue on a live page. ${summary}`,
      data: { url: placement.url, violations: details.violations },
    });
    const news = `Live page issue on ${asset.title}: ${summary}`;
    await notify(tx, await reviewerIds(tx), news, `/live-ads#page-${placementId}`);
    // Submitters can't open Live ads. They see their page beside the ad, or under it when the ad was sent back.
    await notify(tx, [asset.submitterId], news, `/assets/${asset.id}?show=pages#past-version`);
    return result;
  });
}

/** Scans every watched page, a few at a time. */
export async function scanAll(actor: Actor): Promise<Record<ScanResult, number>> {
  const rows = await db
    .select({ id: placements.id })
    .from(placements)
    .innerJoin(assets, eq(assets.id, placements.assetId))
    // An ad that lost its approval can still be live, so its pages stay watched.
    .where(and(isNotNull(assets.approvedVersion), isNull(placements.removedAt)))
    .orderBy(sql`${placements.lastScannedAt} asc nulls first`)
    .limit(100);
  const totals: Record<ScanResult, number> = { match: 0, accepted: 0, changed: 0, unreachable: 0 };
  const waiting = rows.map((r) => r.id);
  const worker = async () => {
    for (let id = waiting.shift(); id; id = waiting.shift()) {
      try {
        totals[await scanPlacement(id, actor)] += 1;
      } catch (error) {
        console.error("Scan failed", id, error);
        totals.unreachable += 1;
      }
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  return totals;
}
