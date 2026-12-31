"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { and, eq, inArray, isNull, ne, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import { assets, comments, findings, rules, settings, users, versions } from "@/db/schema";
import { scanPagesOf } from "@/features/affiliates/scan";
import { notify, record, SYSTEM } from "@/features/audit/record";
import { finishPrecheck, refreshRisk, startPrecheck } from "@/features/precheck/service";
import { locateQuote } from "@/features/precheck/text";
import { getVisitor } from "@/features/precheck/usage";
import { nextInQueue } from "@/features/queue/queries";
import { canView } from "@/lib/access";
import { runAction, type ActionResult } from "@/lib/action-result";
import { StaleError, UserError } from "@/lib/errors";
import { isReviewer, requireActor } from "@/lib/session";
import { plural } from "@/lib/utils";
import type { Role } from "@/lib/types";
import { pickReviewer, recordAssignment } from "./assign";
import type { ReviewTimes } from "./due-date";
import { isFastLane } from "./rules-of-review";
import {
  holdRules,
  decide,
  editAndApprove,
  lockAsset,
  moveAsset,
  readReviewState,
  reopenAsset,
  reviewerIds,
  reviewTimes,
} from "./workflow";

const REVIEWERS: Role[] = ["reviewer", "lead"];
const EVERYONE: Role[] = ["marketer", "affiliate", "reviewer", "lead"];

function valid<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new UserError(result.error.issues[0].message);
  return result.data;
}

const refresh = () => revalidatePath("/", "layout");

/** Gives an asset to a reviewer, or to nobody. Anyone who reviews can do this, so work isn't stuck when someone is away. */
export async function assignAsset(assetId: string, reviewerId: string | null): Promise<ActionResult> {
  return runAction(async () => {
    const user = await requireActor(REVIEWERS);
    await db.transaction(async (tx) => {
      const asset = await lockAsset(tx, assetId);
      if (asset.status !== "in_review") throw new UserError("This ad isn't under review.");
      if (asset.reviewerId === reviewerId) return;
      const [reviewer] = reviewerId
        ? await tx
            .select()
            .from(users)
            .where(and(eq(users.id, reviewerId), inArray(users.role, REVIEWERS)))
        : [];
      if (reviewerId && !reviewer) throw new UserError("Choose a reviewer from the list.");
      if (reviewer && reviewer.id === asset.submitterId)
        throw new UserError(`${reviewer.name} submitted this ad, so someone else has to review it.`);
      await tx.update(assets).set({ reviewerId }).where(eq(assets.id, assetId));
      const own = reviewerId === user.id;
      await record(tx, {
        actor: user,
        assetId,
        type: !reviewer ? "released" : own ? "claimed" : "assigned",
        summary: !reviewer
          ? "Removed the reviewer"
          : own
            ? "Took the review"
            : `Assigned the review to ${reviewer.name}`,
        internal: true,
      });
      if (reviewer && !own)
        await notify(tx, [reviewer.id], `${user.name} assigned you ${asset.title}`, `/assets/${assetId}`);
    });
    refresh();
    return undefined;
  });
}

const times = z.object({
  reviewDays: z
    .number("Enter a number.")
    .int("Use whole numbers.")
    .min(1, "Give a normal review at least 1 day.")
    .max(30, "Keep reviews to 30 days or less."),
  reopenedDays: z
    .number("Enter a number.")
    .int("Use whole numbers.")
    .min(1, "Give a reopened ad at least 1 day.")
    .max(30, "Keep reviews to 30 days or less."),
  shortestHours: z
    .number("Enter a number.")
    .int("Use whole numbers.")
    .min(1, "Give a reviewer at least 1 hour.")
    .max(72, "Keep the least time to 72 hours or less."),
});

/** Sets how long reviews may take. Ads already in the queue keep their due date. */
export async function saveReviewTimes(input: ReviewTimes): Promise<ActionResult> {
  return runAction(async () => {
    const user = await requireActor(["lead"]);
    const after = valid(times, input);
    await db.transaction(async (tx) => {
      const before = await reviewTimes(tx);
      await tx.update(settings).set(after);
      await record(tx, {
        actor: user,
        type: "review_times_changed",
        summary: "Changed how long reviews may take",
        data: { before, after },
      });
    });
    refresh();
    return undefined;
  });
}

/** Turns new ads on or off for a reviewer. Turning them off hands that person's waiting ads to the others. */
export async function setTakesAds(
  reviewerId: string,
  takesAds: boolean,
): Promise<ActionResult<{ moved: number; stuck: number }>> {
  return runAction(async () => {
    const user = await requireActor(["lead"]);
    const result = await db.transaction(async (tx) => {
      const [person] = await tx
        .update(users)
        .set({ takesAds })
        .where(and(eq(users.id, reviewerId), inArray(users.role, REVIEWERS), ne(users.takesAds, takesAds)))
        .returning();
      if (!person) return { moved: 0, stuck: 0 };
      await record(tx, {
        actor: user,
        type: takesAds ? "reviewer_available" : "reviewer_away",
        summary: `${person.name} ${takesAds ? "takes" : "stopped taking"} new ads`,
      });
      if (takesAds) {
        // While nobody was taking ads, they piled up with no reviewer or with someone who's away. The first person back gets them.
        const [other] = await tx
          .select({ id: users.id })
          .from(users)
          .where(and(inArray(users.role, REVIEWERS), eq(users.takesAds, true), ne(users.id, reviewerId)))
          .limit(1);
        if (other) return { moved: 0, stuck: 0 };
      }
      let count = 0;
      // Ads the lead took on personally stay with the lead.
      const away = tx
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.role, "reviewer"), eq(users.takesAds, false)));
      const waiting = await tx
        .select()
        .from(assets)
        .where(
          and(
            takesAds
              ? or(isNull(assets.reviewerId), inArray(assets.reviewerId, away))
              : eq(assets.reviewerId, reviewerId),
            eq(assets.status, "in_review"),
          ),
        )
        .orderBy(assets.id)
        .for("update");
      for (const asset of waiting) {
        const next = await pickReviewer(tx, asset.submitterId);
        if (!next) break;
        await tx.update(assets).set({ reviewerId: next.id }).where(eq(assets.id, asset.id));
        await recordAssignment(tx, asset.id, next);
        await notify(
          tx,
          [next.id],
          `${asset.title} is now yours to review.${takesAds ? "" : ` ${person.name} isn't taking ads`}`,
          `/assets/${asset.id}`,
        );
        count += 1;
      }
      return { moved: count, stuck: takesAds ? 0 : waiting.length - count };
    });
    refresh();
    return result;
  });
}

/** Lets a submitter take back an ad that isn't needed anymore. The record stays. */
export async function withdrawAsset(assetId: string, rev: number): Promise<ActionResult> {
  return runAction(async () => {
    const user = await requireActor(["marketer", "affiliate"]);
    await db.transaction(async (tx) => {
      const asset = await lockAsset(tx, assetId, rev, user);
      await moveAsset(
        tx,
        asset,
        "withdrawn",
        { decidedAt: new Date(), reopenedReason: null },
        { actor: user, type: "withdrawn", summary: `Withdrew version ${asset.currentVersion}` },
      );
      if (asset.status === "in_review")
        await notify(tx, [asset.reviewerId], `${asset.title}: withdrawn by ${user.name}`, `/assets/${assetId}`);
    });
    await scanPagesOf([assetId], SYSTEM);
    refresh();
    return undefined;
  });
}

const findingChange = z.object({
  findingId: z.uuid(),
  /** The answer on the person's screen, so two reviewers can't overwrite each other. */
  from: z.enum(["confirmed", "dismissed", "open"]),
  to: z.enum(["confirmed", "dismissed", "open"]),
  reason: z.string().trim().max(1000).optional(),
  suggestion: z.string().trim().max(4000).optional(),
});

export async function answerFinding(input: z.infer<typeof findingChange>): Promise<ActionResult> {
  return runAction(async () => {
    const user = await requireActor(REVIEWERS);
    const change = valid(findingChange, input);
    if (change.to === "dismissed" && !change.reason)
      throw new UserError("Say why you're dismissing it. The reason goes in the history.");
    await db.transaction(async (tx) => {
      const [target] = await tx
        .select({ assetId: findings.assetId })
        .from(findings)
        .where(eq(findings.id, change.findingId));
      const asset = target && (await lockAsset(tx, target.assetId));
      // Read after the lock, because someone else may have answered while this waited.
      const [found] = await tx.select().from(findings).where(eq(findings.id, change.findingId));
      if (!asset || !found)
        throw new StaleError("The pre-check ran again and replaced this finding. Here's the latest.");
      if (asset.status !== "in_review" || asset.currentVersion !== found.versionNumber)
        throw new UserError("This version isn't under review anymore.");
      if (found.status !== change.from)
        throw new StaleError("Another reviewer just answered this finding. Here's the latest.");
      await tx
        .update(findings)
        .set({
          status: change.to,
          dismissReason: change.to === "dismissed" ? change.reason : null,
          suggestion: change.to === "confirmed" && change.suggestion ? change.suggestion : found.suggestion,
          handledById: change.to === "open" ? null : user.id,
          handledAt: change.to === "open" ? null : new Date(),
        })
        .where(eq(findings.id, found.id));
      const [rule] = await tx.select({ title: rules.problem }).from(rules).where(eq(rules.id, found.ruleId));
      const label = `"${rule?.title ?? found.ruleId}"`;
      await record(tx, {
        actor: user,
        assetId: asset.id,
        type:
          change.to === "confirmed"
            ? "finding_confirmed"
            : change.to === "dismissed"
              ? "finding_dismissed"
              : "finding_reopened",
        summary:
          change.to === "confirmed"
            ? `Confirmed the finding ${label}`
            : change.to === "dismissed"
              ? `Dismissed the finding ${label}: ${change.reason}`
              : `Reopened the finding ${label}`,
        data: { findingId: found.id, ruleId: found.ruleId, version: found.versionNumber },
        internal: true,
      });
      await refreshRisk(tx, asset.id);
    });
    refresh();
    return undefined;
  });
}

const newFinding = z.object({
  assetId: z.string(),
  ruleId: z.string().min(1, "Choose the rule."),
  severity: z.enum(["high", "medium", "low"]),
  quote: z.string().trim().max(2000),
  explanation: z.string().trim().min(5, "Explain the problem in a few words.").max(2000),
});

/** Lets a reviewer add a problem the pre-check missed. */
export async function addFinding(input: z.infer<typeof newFinding>): Promise<ActionResult> {
  return runAction(async () => {
    const user = await requireActor(REVIEWERS);
    const item = valid(newFinding, input);
    await db.transaction(async (tx) => {
      const asset = await lockAsset(tx, item.assetId);
      if (asset.status !== "in_review") throw new UserError("This ad isn't under review.");
      const [rule] = await tx.select().from(rules).where(eq(rules.id, item.ruleId));
      if (!rule) throw new UserError("Choose the rule.");
      const [version] = await tx
        .select()
        .from(versions)
        .where(and(eq(versions.assetId, asset.id), eq(versions.number, asset.currentVersion)));
      const place = item.quote ? locateQuote(version.body, item.quote) : null;
      if (item.quote && !place)
        throw new UserError("Those words aren't in the copy. Copy them exactly, or leave the box empty.");
      await tx.insert(findings).values({
        assetId: asset.id,
        versionNumber: version.number,
        ruleId: rule.id,
        source: "reviewer",
        severity: item.severity,
        quote: place?.quote ?? null,
        start: place?.start ?? null,
        end: place?.end ?? null,
        explanation: item.explanation,
        suggestion: null,
        status: "confirmed",
        handledById: user.id,
        handledAt: new Date(),
      });
      await record(tx, {
        actor: user,
        assetId: asset.id,
        type: "finding_added",
        summary: `Added a finding the pre-check missed: "${rule.problem}"`,
        internal: true,
      });
      await refreshRisk(tx, asset.id);
    });
    refresh();
    return undefined;
  });
}

const newComment = z.object({
  assetId: z.string(),
  body: z.string().trim().min(1, "Write a comment first.").max(4000, "Keep comments under 4,000 characters."),
  seen: z.array(z.uuid()).max(500),
  internal: z.boolean(),
});

export async function addComment(input: z.infer<typeof newComment>): Promise<ActionResult> {
  return runAction(async () => {
    const user = await requireActor(EVERYONE);
    const comment = valid(newComment, input);
    const fromReviewer = isReviewer(user);
    const internal = fromReviewer && comment.internal;
    await db.transaction(async (tx) => {
      const asset = await lockAsset(tx, comment.assetId);
      if (!canView(user, asset)) throw new UserError("That ad doesn't exist.");
      await tx.insert(comments).values({
        assetId: asset.id,
        versionNumber: asset.currentVersion,
        authorId: user.id,
        body: comment.body,
        internal,
        needsReview: !fromReviewer && asset.status === "in_review",
      });
      await record(tx, {
        actor: user,
        assetId: asset.id,
        type: "commented",
        summary: internal ? "Added an internal note" : "Added a comment",
        data: { text: comment.body },
        internal,
      });
      if (internal) return;
      // Answering the submitter means the replies on the reviewer's screen have been read. One that just arrived hasn't.
      if (fromReviewer && comment.seen.length)
        await tx
          .update(comments)
          .set({ needsReview: false })
          .where(
            and(eq(comments.assetId, asset.id), inArray(comments.id, comment.seen), eq(comments.needsReview, true)),
          );
      const others = fromReviewer ? [asset.submitterId] : asset.reviewerId ? [asset.reviewerId] : await reviewerIds(tx);
      await notify(tx, others, `${user.name} commented on ${asset.title}`, `/assets/${asset.id}`);
    });
    refresh();
    return undefined;
  });
}

/** Marks only the replies that were on the reviewer's screen, so one that just arrived still gets read. */
export async function markRepliesRead(assetId: string, commentIds: string[]): Promise<ActionResult> {
  return runAction(async () => {
    const user = await requireActor(REVIEWERS);
    const ids = valid(z.array(z.uuid()).min(1).max(500), commentIds);
    await db.transaction(async (tx) => {
      const asset = await lockAsset(tx, assetId);
      const read = await tx
        .update(comments)
        .set({ needsReview: false })
        .where(and(eq(comments.assetId, asset.id), inArray(comments.id, ids), eq(comments.needsReview, true)))
        .returning({ id: comments.id });
      if (read.length)
        await record(tx, {
          actor: user,
          assetId: asset.id,
          type: "commented",
          summary: `Marked ${plural(read.length, "reply", "replies")} read`,
          internal: true,
        });
    });
    refresh();
    return undefined;
  });
}

const expiry = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the last day it's OK to use.");

const approvedUse = z.discriminatedUnion("duration", [
  z.object({ duration: z.literal("once") }),
  z.object({ duration: z.literal("ongoing"), expiresAt: expiry }),
]);

const decision = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("approve"),
    assetId: z.string(),
    rev: z.number().int(),
    note: z.string().trim().max(4000),
    use: approvedUse,
  }),
  z.object({
    type: z.literal("request_changes"),
    assetId: z.string(),
    rev: z.number().int(),
    note: z.string().trim().min(5, "Tell the submitter what to change.").max(8000),
    confirmed: z.array(z.uuid()).max(500),
  }),
  z.object({
    type: z.literal("reject"),
    assetId: z.string(),
    rev: z.number().int(),
    note: z.string().trim().min(5, "Tell the submitter why.").max(4000),
  }),
]);

const queueOrder = z.array(z.string().max(40)).max(300);

/** Saves a decision and returns the next asset to review. */
export async function decideAsset(
  input: z.infer<typeof decision>,
  order: string[] = [],
): Promise<ActionResult<{ nextId: string | null }>> {
  return runAction(async () => {
    const user = await requireActor(REVIEWERS);
    const choice = valid(decision, input);
    await db.transaction(async (tx) => {
      await holdRules(tx);
      const asset = await lockAsset(tx, choice.assetId, choice.rev);
      if (choice.type === "request_changes") {
        const now = await tx
          .select({ id: findings.id })
          .from(findings)
          .where(
            and(
              eq(findings.assetId, asset.id),
              eq(findings.versionNumber, asset.currentVersion),
              eq(findings.status, "confirmed"),
            ),
          );
        if (now.length !== choice.confirmed.length || now.some((f) => !choice.confirmed.includes(f.id)))
          throw new StaleError(
            "Someone changed which findings are confirmed while you had this open. Check your message, then send it again.",
          );
      }
      await decide(tx, asset, user, {
        type: choice.type,
        note: choice.note || null,
        use: choice.type === "approve" ? choice.use : null,
      });
    });
    // An ad that was approved before may be on a partner's page, which now has to come down or show the new version.
    await scanPagesOf([choice.assetId], SYSTEM);
    refresh();
    return { nextId: await nextInQueue(user.id, valid(queueOrder, order)) };
  });
}

const edited = z.object({
  assetId: z.string(),
  rev: z.number().int(),
  body: z.string().trim().min(10, "The copy is too short.").max(20_000),
  note: z.string().trim().max(4000),
  use: approvedUse,
});

export async function approveWithEdits(
  input: z.infer<typeof edited>,
  order: string[] = [],
): Promise<ActionResult<{ nextId: string | null }>> {
  return runAction(async () => {
    const user = await requireActor(REVIEWERS);
    const change = valid(edited, input);
    await db.transaction(async (tx) => {
      await holdRules(tx);
      const asset = await lockAsset(tx, change.assetId, change.rev);
      await editAndApprove(tx, asset, user, { body: change.body, note: change.note || null, use: change.use });
    });
    await scanPagesOf([change.assetId], SYSTEM);
    refresh();
    return { nextId: await nextInQueue(user.id, valid(queueOrder, order)) };
  });
}

const batch = z.object({
  items: z
    .array(z.object({ id: z.string(), rev: z.number().int() }))
    .min(1, "Select at least one ad.")
    .max(50),
  expiresAt: expiry,
});

/** Approves the low-risk assets a reviewer picked. Each one is checked and recorded on its own. */
export async function approveFastLane(
  input: z.infer<typeof batch>,
): Promise<ActionResult<{ approved: number; skipped: string[] }>> {
  return runAction(async () => {
    const user = await requireActor(REVIEWERS);
    const { items, expiresAt } = valid(batch, input);
    let approved = 0;
    const skipped: string[] = [];
    for (const item of items) {
      try {
        await db.transaction(async (tx) => {
          await holdRules(tx);
          const asset = await lockAsset(tx, item.id, item.rev);
          if (!isFastLane(await readReviewState(tx, asset))) throw new UserError("It now needs a closer look.");
          await decide(tx, asset, user, {
            type: "approve",
            note: null,
            use: asset.duration === "once" ? { duration: "once" } : { duration: "ongoing", expiresAt },
            inGroup: true,
          });
        });
        approved += 1;
      } catch (error) {
        if (!(error instanceof UserError)) throw error;
        skipped.push(item.id);
      }
    }
    await scanPagesOf(
      items.map((item) => item.id),
      SYSTEM,
    );
    refresh();
    return { approved, skipped };
  });
}

/** Runs the pre-check again on assets under review. Used for retries, outdated checks and imports. */
export async function rerunPrechecks(assetIds: string[]): Promise<ActionResult<{ count: number }>> {
  return runAction(async () => {
    await requireActor(REVIEWERS);
    const ids = valid(z.array(z.string()).min(1).max(20, "Run up to 20 at a time."), assetIds);
    const visitor = await getVisitor();
    const waiting = await db.transaction(async (tx) => {
      // Locked, so an ad can't be approved while its check starts over.
      const rows = await tx
        .select({ id: assets.id })
        .from(assets)
        .where(and(inArray(assets.id, ids), eq(assets.status, "in_review")))
        .orderBy(assets.id)
        .for("update");
      for (const { id } of rows) await startPrecheck(tx, id, { waitForClaude: true });
      return rows;
    });
    if (waiting.length === 0) throw new UserError("None of these are under review.");
    after(async () => {
      const queue = waiting.map((asset) => asset.id);
      const worker = async () => {
        for (let id = queue.shift(); id; id = queue.shift())
          await finishPrecheck(id, visitor).catch((error) => console.error("Pre-check failed", id, error));
      };
      await Promise.all(Array.from({ length: 5 }, worker));
    });
    refresh();
    return { count: waiting.length };
  });
}

export async function sendBackToQueue(assetId: string, reason: string): Promise<ActionResult> {
  return runAction(async () => {
    const user = await requireActor(REVIEWERS);
    const why = valid(z.string().trim().min(5, "Say why it needs another look.").max(500), reason);
    await db.transaction(async (tx) => reopenAsset(tx, await lockAsset(tx, assetId), user, why));
    await scanPagesOf([assetId], SYSTEM);
    refresh();
    return undefined;
  });
}
