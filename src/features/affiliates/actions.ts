"use server";

import { revalidatePath } from "next/cache";
import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import { assets, issues, placements, samplePages, versions } from "@/db/schema";
import { record } from "@/features/audit/record";
import { LIVE_PAGE_REASON } from "@/features/review/rules-of-review";
import { lockAsset, reopenAsset } from "@/features/review/workflow";
import { canView } from "@/lib/access";
import { runAction, type ActionResult } from "@/lib/action-result";
import { StaleError, UserError } from "@/lib/errors";
import { requireActor } from "@/lib/session";
import { issueKey } from "./compare-page";
import { pageAddress, pageError, readLivePage, SAMPLE_PREFIX, scanAll, scanPlacement, type ScanResult } from "./scan";

const refresh = () => revalidatePath("/", "layout");

export async function addPlacement(assetId: string, address: string): Promise<ActionResult<{ result: ScanResult }>> {
  return runAction(async () => {
    const user = await requireActor(["affiliate", "reviewer", "lead"]);
    const url = await pageAddress(z.string().max(2000).parse(address));
    // An address with a typo is caught here, before it's watched and reported to reviewers.
    await readLivePage(url).catch((error) => {
      throw error instanceof UserError
        ? new UserError(`${pageError(error.message)} Check the address. The page isn't being watched yet.`)
        : error;
    });
    const id = await db.transaction(async (tx) => {
      const asset = await lockAsset(tx, assetId);
      if (!canView(user, asset)) throw new UserError("That ad doesn't exist.");
      if (!asset.affiliateId) throw new UserError("Only affiliate ads have live pages to watch.");
      if (asset.status !== "approved") throw new UserError("The ad has to be approved before it goes live.");
      const [added] = await tx
        .insert(placements)
        .values({ assetId, affiliateId: asset.affiliateId, url })
        .onConflictDoUpdate({
          target: [placements.assetId, placements.url],
          set: { removedAt: null, lastStatus: "never", lastScannedAt: null },
          setWhere: isNotNull(placements.removedAt),
        })
        .returning({ id: placements.id });
      if (!added) throw new UserError("That page is already being watched.");
      await record(tx, { actor: user, assetId, type: "placement_added", summary: `Started watching ${url}` });
      return added.id;
    });
    const result = await scanPlacement(id, user);
    refresh();
    return { result };
  });
}

/** Only reviewers can stop watching a page, so an affiliate can't hide one that changed. */
export async function removePlacement(placementId: string): Promise<ActionResult> {
  return runAction(async () => {
    const user = await requireActor(["reviewer", "lead"]);
    await db.transaction(async (tx) => {
      const [gone] = await tx
        .update(placements)
        .set({ removedAt: new Date() })
        .where(and(eq(placements.id, z.uuid().parse(placementId)), isNull(placements.removedAt)))
        .returning();
      if (!gone) throw new UserError("That page isn't being watched anymore.");
      await tx
        .update(issues)
        .set({ status: "resolved", resolution: "A reviewer stopped watching the page.", resolvedAt: new Date() })
        .where(and(eq(issues.placementId, gone.id), eq(issues.status, "open")));
      await record(tx, {
        actor: user,
        assetId: gone.assetId,
        type: "placement_removed",
        summary: `Stopped watching ${gone.url}`,
      });
    });
    refresh();
    return undefined;
  });
}

export async function scanOne(placementId: string): Promise<ActionResult<{ result: ScanResult }>> {
  return runAction(async () => {
    const user = await requireActor(["reviewer", "lead"]);
    const result = await scanPlacement(z.uuid().parse(placementId), user);
    refresh();
    return { result };
  });
}

export async function scanEverything(): Promise<ActionResult<Record<ScanResult, number>>> {
  return runAction(async () => {
    const user = await requireActor(["reviewer", "lead"]);
    const totals = await scanAll(user);
    refresh();
    return totals;
  });
}

export async function closeIssue(
  issueId: string,
  seen: string,
  choice: "not_a_problem" | "back_to_queue",
  reason: string,
): Promise<ActionResult> {
  return runAction(async () => {
    const user = await requireActor(["reviewer", "lead"]);
    const why = reason.trim();
    if (why.length < 5) throw new UserError("Add a short reason. It goes in the history.");
    await db.transaction(async (tx) => {
      const [issue] = await tx
        .select()
        .from(issues)
        .where(and(eq(issues.id, z.uuid().parse(issueId)), eq(issues.status, "open")))
        .for("update");
      if (!issue) throw new StaleError("This issue is already closed.");
      const [approved] = await tx
        .select({ body: versions.body })
        .from(assets)
        .innerJoin(versions, and(eq(versions.assetId, assets.id), eq(versions.number, assets.approvedVersion)))
        .where(eq(assets.id, issue.assetId));
      if (issueKey(issue, approved?.body ?? "") !== seen)
        throw new StaleError("The live page changed again while you had this open. Look at what's new, then decide.");
      if (choice === "back_to_queue") {
        // The issue stays open until a scan finds the page fixed, so the next reviewer sees what was wrong.
        await reopenAsset(tx, await lockAsset(tx, issue.assetId), user, `${LIVE_PAGE_REASON}${why}`);
        return;
      }
      const [asset] = await tx
        .select({ status: assets.status })
        .from(assets)
        .where(eq(assets.id, issue.assetId))
        .for("share");
      if (asset.status !== "approved")
        throw new StaleError("This ad isn't approved now, so the issue stays open until the page is fixed.");
      await tx
        .update(issues)
        .set({ status: "resolved", resolution: why, resolvedById: user.id, resolvedAt: new Date() })
        .where(eq(issues.id, issue.id));
      await tx.update(placements).set({ lastStatus: "accepted" }).where(eq(placements.id, issue.placementId));
      await record(tx, {
        actor: user,
        assetId: issue.assetId,
        type: "issue_resolved",
        summary: `Closed a live page issue: ${why}`,
      });
    });
    refresh();
    return undefined;
  });
}

/** Swaps the wording on a sample affiliate site, to show what a scan catches. */
export async function toggleSamplePage(slug: string): Promise<ActionResult> {
  return runAction(async () => {
    await requireActor(["marketer", "affiliate", "reviewer", "lead"]);
    const [page] = await db.select().from(samplePages).where(eq(samplePages.slug, slug));
    if (!page) throw new UserError("That sample page doesn't exist.");
    await db.update(samplePages).set({ showChanged: !page.showChanged }).where(eq(samplePages.slug, slug));
    revalidatePath(`${SAMPLE_PREFIX}${slug}`);
    return undefined;
  });
}
