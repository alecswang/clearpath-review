import "server-only";
import { createHash } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db, type Transaction } from "@/db/client";
import { assets, comments, decisions, findings, settings, uploads, users, versions } from "@/db/schema";
import { notify, record, type Actor, type EventType } from "@/features/audit/record";
import { sameProblem } from "@/features/precheck/compare";
import { runCodeChecks } from "@/features/precheck/code-checks";
import { contextOf, loadRulebook, precheckStates, refreshRisk, startPrecheck } from "@/features/precheck/service";
import { locateQuote } from "@/features/precheck/text";
import { canView } from "@/lib/access";
import { addBusinessDays, formatDate } from "@/lib/dates";
import { keepOrPickReviewer, pickReviewer, recordAssignment } from "./assign";
import { dueDate, isRush, type ReviewTimes } from "./due-date";
import { StaleError, UserError } from "@/lib/errors";
import type { AssetStatus, Audience, Channel, DecisionType, Duration, Product } from "@/lib/types";
import { STATUS_LABEL } from "@/lib/types";
import { approvalBlockers, approvalWindow, canMove, DECISION_STATUS, stillBlocksAfterEdit } from "./rules-of-review";

export type AssetRow = typeof assets.$inferSelect;

/** How long reviews may take right now. */
export async function reviewTimes(reader: Pick<Transaction, "select"> = db): Promise<ReviewTimes> {
  const [times] = await reader
    .select({
      reviewDays: settings.reviewDays,
      reopenedDays: settings.reopenedDays,
      shortestHours: settings.shortestHours,
    })
    .from(settings);
  return times;
}

/** Holds the rules and rates still while an approval is saved. Take this lock before the ad's own, as a rate change does. */
export async function holdRules(tx: Transaction): Promise<void> {
  await tx.select().from(settings).for("share");
}

/** Locks the asset. If the person's screen is out of date, stops with a clear message. */
export async function lockAsset(
  tx: Transaction,
  assetId: string,
  expectedRev?: number,
  viewer?: Parameters<typeof canView>[0],
): Promise<AssetRow> {
  const [asset] = await tx.select().from(assets).where(eq(assets.id, assetId)).for("update");
  if (!asset || (viewer && !canView(viewer, asset))) throw new UserError("That ad doesn't exist.");
  if (expectedRev !== undefined && asset.rev !== expectedRev) {
    throw new StaleError(
      `Someone changed this ad while you had it open. It's now marked "${STATUS_LABEL[asset.status]}", and nothing you did was saved.`,
      asset.status !== "in_review",
    );
  }
  return asset;
}

/** The only place an asset's status changes. Checks the move and writes the audit trail with it. */
export async function moveAsset(
  tx: Transaction,
  asset: AssetRow,
  to: AssetStatus,
  change: Partial<typeof assets.$inferInsert>,
  event: { actor: Actor; type: EventType; summary: string; data?: Record<string, unknown> },
): Promise<void> {
  if (!canMove(asset.status, to)) throw new UserError("That step isn't possible from the ad's current status.");
  await tx
    .update(assets)
    .set({ ...change, status: to, rev: asset.rev + 1 })
    .where(eq(assets.id, asset.id));
  await record(tx, { ...event, assetId: asset.id, data: { from: asset.status, to, ...event.data } });
}

export async function reviewerIds(tx: Transaction): Promise<string[]> {
  const rows = await tx
    .select({ id: users.id })
    .from(users)
    .where(inArray(users.role, ["reviewer", "lead"]));
  return rows.map((r) => r.id);
}

async function fingerprintOf(tx: Transaction, body: string, uploadId: string | null): Promise<string> {
  let file = "";
  if (uploadId) {
    const [upload] = await tx.select({ sha256: uploads.sha256 }).from(uploads).where(eq(uploads.id, uploadId));
    if (!upload) throw new UserError("The uploaded file is missing. Upload it again.");
    file = upload.sha256;
  }
  return createHash("sha256")
    .update(JSON.stringify([body, file]))
    .digest("hex");
}

export async function addVersion(
  tx: Transaction,
  input: {
    assetId: string;
    number: number;
    body: string;
    sourceUrl: string | null;
    uploadId: string | null;
    changeNote: string | null;
    createdById: string;
    submittedAt?: Date;
  },
): Promise<string> {
  const fingerprint = await fingerprintOf(tx, input.body, input.uploadId);
  await tx.insert(versions).values({ ...input, fingerprint });
  return fingerprint;
}

export interface NewAsset {
  title: string;
  product: Product;
  channel: Channel;
  audience: Audience;
  launchDate: string | null;
  duration: Duration;
  rushReason: string | null;
  body: string;
  sourceUrl: string | null;
  uploadId: string | null;
}

export async function createAsset(
  tx: Transaction,
  input: NewAsset,
  submitter: { id: string; name: string; affiliateId: string | null },
  options: { imported?: boolean } = {},
): Promise<{ id: string; reviewerId: string | null }> {
  const [{ number }] = await tx.execute<{ number: string }>(sql`select nextval('asset_number_seq') as number`);
  const id = `CP-${number}`;
  const now = new Date();
  const reviewer = await pickReviewer(tx, submitter.id);
  await tx.insert(assets).values({
    id,
    title: input.title,
    product: input.product,
    channel: input.channel,
    audience: input.audience,
    launchDate: input.launchDate,
    duration: input.duration,
    affiliateId: submitter.affiliateId,
    submitterId: submitter.id,
    reviewerId: reviewer?.id,
    rushReason: input.rushReason,
    status: "in_review",
    submittedAt: now,
    roundStartedAt: now,
    dueAt: dueDate(now, input.launchDate, await reviewTimes(tx)),
  });
  const fingerprint = await addVersion(tx, {
    assetId: id,
    number: 1,
    body: input.body,
    sourceUrl: input.sourceUrl,
    uploadId: input.uploadId,
    changeNote: null,
    createdById: submitter.id,
  });
  await startPrecheck(
    tx,
    id,
    options.imported
      ? { waitForClaude: false, reason: "Imported. Run the pre-check from the queue." }
      : { waitForClaude: true },
  );
  await record(tx, {
    actor: submitter,
    type: options.imported ? "imported" : "submitted",
    assetId: id,
    summary: options.imported ? "Imported from a CSV file" : "Submitted version 1",
    data: { version: 1, fingerprint },
  });
  if (reviewer) await recordAssignment(tx, id, reviewer);
  return { id, reviewerId: reviewer?.id ?? null };
}

export async function createNextVersion(
  tx: Transaction,
  asset: AssetRow,
  {
    launchDate,
    rushReason,
    ...input
  }: {
    rushReason: string | null;
    body: string;
    sourceUrl: string | null;
    uploadId: string | null;
    changeNote: string | null;
    launchDate: string | null;
  },
  actor: { id: string; name: string },
): Promise<void> {
  if (asset.status !== "changes_requested")
    throw new UserError("You can send a new version once a reviewer asks for changes.");
  const [previous] = await tx
    .select()
    .from(versions)
    .where(and(eq(versions.assetId, asset.id), eq(versions.number, asset.currentVersion)));
  const number = asset.currentVersion + 1;
  const now = new Date();
  const fingerprint = await addVersion(tx, { ...input, assetId: asset.id, number, createdById: actor.id });
  if (fingerprint === previous.fingerprint && launchDate === asset.launchDate)
    throw new UserError("Nothing changed since the last version. Edit the copy before you resubmit.");
  const times = await reviewTimes(tx);
  const reviewer = await keepOrPickReviewer(tx, asset);
  await moveAsset(
    tx,
    asset,
    "in_review",
    {
      reviewerId: reviewer?.id ?? null,
      rushReason: launchDate && isRush(launchDate, times.reviewDays, now) ? rushReason : null,
      currentVersion: number,
      roundStartedAt: now,
      launchDate,
      dueAt: dueDate(now, launchDate, times),
      decidedAt: null,
      reopenedReason: null,
    },
    {
      actor,
      type: "resubmitted",
      summary: `Submitted version ${number}${launchDate && launchDate !== asset.launchDate ? `, launching ${formatDate(launchDate)}` : ""}`,
      data: { version: number, fingerprint },
    },
  );
  if (reviewer && reviewer.id !== asset.reviewerId) await recordAssignment(tx, asset.id, reviewer);
  await startPrecheck(tx, asset.id, { waitForClaude: true });
  await notify(
    tx,
    reviewer ? [reviewer.id] : await reviewerIds(tx),
    `${asset.title}: version ${number} is ready to review`,
    `/assets/${asset.id}`,
  );
}

export async function readReviewState(tx: Transaction, asset: AssetRow) {
  const current = await tx
    .select()
    .from(findings)
    .where(and(eq(findings.assetId, asset.id), eq(findings.versionNumber, asset.currentVersion)));
  const waiting = await tx
    .select({ id: comments.id })
    .from(comments)
    .where(and(eq(comments.assetId, asset.id), eq(comments.needsReview, true)));
  const check = (await precheckStates([asset.id], tx)).get(asset.id);
  return {
    status: asset.status,
    submitterId: asset.submitterId,
    findings: current,
    repliesToRead: waiting.length,
    mode: check?.mode ?? ("code_only" as const),
    outdated: check?.outdated ?? true,
    riskScore: asset.riskScore,
    reopened: asset.reopenedReason !== null,
  };
}

/** How long an approval lasts. A one-time ad ends with its launch, so it needs no end date. */
export type ApprovedUse = { duration: "once" } | { duration: "ongoing"; expiresAt: string };

const DECISION_EVENT = { approve: "approved", request_changes: "changes_requested", reject: "rejected" } as const;

export async function decide(
  tx: Transaction,
  asset: AssetRow,
  reviewer: { id: string; name: string },
  input: { type: DecisionType; note: string | null; use: ApprovedUse | null; inGroup?: boolean },
): Promise<void> {
  if (asset.submitterId === reviewer.id) throw new UserError("You submitted this ad, so someone else has to decide.");
  if (input.type === "approve") {
    const blockers = approvalBlockers(await readReviewState(tx, asset), reviewer.id);
    if (blockers.length) throw new StaleError(blockers.join(" "));
  }
  await saveDecision(tx, asset, reviewer, { ...input, reviewerEdited: false });
}

async function saveDecision(
  tx: Transaction,
  asset: AssetRow,
  reviewer: { id: string; name: string },
  input: {
    type: DecisionType;
    note: string | null;
    use: ApprovedUse | null;
    reviewerEdited: boolean;
    inGroup?: boolean;
  },
): Promise<void> {
  if (input.use?.duration === "ongoing") {
    const { first, last } = approvalWindow(asset.launchDate);
    if (input.use.expiresAt < first)
      throw new UserError(
        asset.launchDate === first
          ? `This ad launches ${formatDate(first)}. Choose that day or later.`
          : "The last day has to be after today.",
      );
    if (input.use.expiresAt > last)
      throw new UserError(`An approval can last up to a year. Choose ${formatDate(last)} or earlier.`);
  }
  const [version] = await tx
    .select()
    .from(versions)
    .where(and(eq(versions.assetId, asset.id), eq(versions.number, asset.currentVersion)));
  const now = new Date();
  await tx.insert(decisions).values({
    assetId: asset.id,
    versionNumber: version.number,
    reviewerId: reviewer.id,
    type: input.type,
    note: input.note,
    fingerprint: version.fingerprint,
    reviewerEdited: input.reviewerEdited,
    roundStartedAt: asset.roundStartedAt,
    createdAt: now,
  });
  const summary = {
    approve: `Approved version ${version.number}${input.reviewerEdited ? " after editing it" : ""}${input.inGroup ? " together with others" : ""}${input.use?.duration === "once" ? " for one-time use" : input.use ? `, OK to use until ${formatDate(input.use.expiresAt)}` : ""}`,
    request_changes: `Requested changes to version ${version.number}`,
    reject: `Rejected version ${version.number}`,
  }[input.type];
  await moveAsset(
    tx,
    asset,
    DECISION_STATUS[input.type],
    {
      // Whoever decides carries on with the ad, so a new version goes to the person who asked for it.
      reviewerId: reviewer.id,
      decidedAt: now,
      reopenedReason: null,
      ...(input.type === "approve"
        ? {
            approvedVersion: version.number,
            duration: input.use?.duration,
            expiresAt: input.use?.duration === "ongoing" ? input.use.expiresAt : null,
          }
        : {}),
    },
    {
      actor: reviewer,
      type: DECISION_EVENT[input.type],
      summary,
      data: { version: version.number, fingerprint: version.fingerprint, note: input.note },
    },
  );
  const outcome = {
    approve: input.reviewerEdited ? "approved with a reviewer's edits" : "approved",
    request_changes: "needs changes",
    reject: "rejected",
  }[input.type];
  await notify(tx, [asset.submitterId], `${asset.title}: ${outcome}`, `/assets/${asset.id}`);
}

/** Saves a reviewer's edit as a new version and approves it, unless a high-severity problem remains. */
export async function editAndApprove(
  tx: Transaction,
  asset: AssetRow,
  reviewer: { id: string; name: string },
  input: { body: string; note: string | null; use: ApprovedUse },
): Promise<void> {
  if (asset.status !== "in_review") throw new UserError("This ad isn't waiting for a decision.");
  if (asset.submitterId === reviewer.id) throw new UserError("You submitted this ad, so someone else has to decide.");
  const state = await readReviewState(tx, asset);
  if (state.mode === "running") throw new StaleError("The pre-check is still running.");
  if (state.repliesToRead) throw new StaleError("Read the submitter's replies first.");
  const [version] = await tx
    .select()
    .from(versions)
    .where(and(eq(versions.assetId, asset.id), eq(versions.number, asset.currentVersion)));
  if (version.uploadId)
    throw new UserError("This ad is a file, so its words can't be edited here. Request changes instead.");
  if (version.body === input.body) throw new UserError("You didn't change the copy. Use Approve instead.");

  const book = await loadRulebook(asset.product, tx);
  const dismissed = state.findings.filter((f) => f.status === "dismissed");
  const fromCode = runCodeChecks(input.body, contextOf(asset), book.rules, book.rates).filter(
    (f) =>
      (f.severity === "high" ||
        state.findings.some(
          (c) => c.status === "confirmed" && c.ruleId === f.ruleId && c.quote?.toLowerCase() === f.quote?.toLowerCase(),
        )) &&
      !dismissed.some((d) => sameProblem(d, f)),
  );
  const carried = state.findings.filter((f) =>
    stillBlocksAfterEdit({ ...f, stillInCopy: f.quote !== null && locateQuote(input.body, f.quote) !== null }),
  );
  const problems = [...fromCode, ...carried];
  if (problems.length)
    throw new UserError(`Your edit isn't saved yet. Still to fix: ${problems.map((p) => p.explanation).join(" ")}`);

  const number = asset.currentVersion + 1;
  await addVersion(tx, {
    assetId: asset.id,
    number,
    body: input.body,
    sourceUrl: version.sourceUrl,
    uploadId: null,
    changeNote: "Edited by the reviewer",
    createdById: reviewer.id,
  });
  await tx.update(assets).set({ currentVersion: number }).where(eq(assets.id, asset.id));
  await startPrecheck(tx, asset.id, { waitForClaude: false, reason: "The reviewer edited this version by hand." });
  // The reviewer has just answered these by editing, so they don't carry on to the approved version.
  await tx
    .delete(findings)
    .where(
      and(
        eq(findings.assetId, asset.id),
        eq(findings.versionNumber, number),
        eq(findings.carriedOver, true),
        sql`${findings.source} <> 'code'`,
        sql`${findings.quote} is null`,
      ),
    );
  await refreshRisk(tx, asset.id);
  await saveDecision(tx, { ...asset, currentVersion: number }, reviewer, {
    type: "approve",
    note: input.note,
    use: input.use,
    reviewerEdited: true,
  });
}

/** Sends an approved asset back to the queue, for example after a rate change. */
export async function reopenAsset(tx: Transaction, asset: AssetRow, actor: Actor, reason: string): Promise<void> {
  if (asset.status !== "approved")
    throw new StaleError("This ad isn't approved anymore, so there's nothing to send back.");
  const now = new Date();
  const reviewer = await keepOrPickReviewer(tx, asset);
  await moveAsset(
    tx,
    asset,
    "in_review",
    {
      reviewerId: reviewer?.id ?? null,
      reopenedReason: reason,
      roundStartedAt: now,
      dueAt: addBusinessDays(now, (await reviewTimes(tx)).reopenedDays),
      decidedAt: null,
    },
    { actor, type: "reopened", summary: `Sent back to the queue. ${reason}` },
  );
  if (reviewer && reviewer.id !== asset.reviewerId) await recordAssignment(tx, asset.id, reviewer);
  await startPrecheck(tx, asset.id, {
    waitForClaude: false,
    reason: "Reopened. Run the pre-check again if the copy changes.",
  });
  await notify(
    tx,
    [asset.submitterId, ...(reviewer ? [reviewer.id] : await reviewerIds(tx))],
    `${asset.title}: back in the queue. ${reason}`,
    `/assets/${asset.id}`,
  );
}
