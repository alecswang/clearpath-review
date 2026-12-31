"use server";

import { createHash, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import { uploads, versions } from "@/db/schema";
import { pageAddress, readLivePage } from "@/features/affiliates/scan";
import { notify } from "@/features/audit/record";
import { readTextFromFile } from "@/features/precheck/claude-checks";
import { runCodeChecks } from "@/features/precheck/code-checks";
import { claudePart, finishPrecheck, loadRulebook } from "@/features/precheck/service";
import { claimClaudeCall, getVisitor } from "@/features/precheck/usage";
import { isRush } from "@/features/review/due-date";
import { createAsset, createNextVersion, lockAsset, reviewerIds, reviewTimes } from "@/features/review/workflow";
import { runAction, type ActionResult } from "@/lib/action-result";
import { ClaudeUnavailable, claudeIsConfigured } from "@/lib/claude";
import { UserError } from "@/lib/errors";
import { requireActor, type CurrentUser } from "@/lib/session";
import { saveFile } from "@/lib/storage";
import type { FindingDraft, Role, Severity } from "@/lib/types";
import { plural } from "@/lib/utils";
import { MAX_ROWS } from "./csv";
import {
  assetCopy,
  assetDetails,
  detectFileType,
  MAX_COPY,
  MAX_FILE_BYTES,
  draftToCheck,
  newAsset,
  RUSH_REASON_NEEDED,
  type DraftToCheck,
  type NewAssetInput,
} from "./validation";

const SUBMITTERS: Role[] = ["marketer", "affiliate"];

function valid<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new UserError(result.error.issues[0].message);
  return result.data;
}

async function checkUploadOwner(uploadId: string | null, user: CurrentUser): Promise<void> {
  if (!uploadId) return;
  const [upload] = await db.select({ ownerId: uploads.ownerId }).from(uploads).where(eq(uploads.id, uploadId));
  if (upload?.ownerId !== user.id) throw new UserError("The uploaded file is missing. Upload it again.");
}

export interface UploadResult {
  uploadId: string;
  fileName: string;
  text: string;
  /** Set when the words couldn't be read, so the submitter types them in. */
  problem: string | null;
}

export async function uploadFile(form: FormData): Promise<ActionResult<UploadResult>> {
  return runAction(async () => {
    const user = await requireActor(SUBMITTERS);
    const file = form.get("file");
    if (!(file instanceof File)) throw new UserError("Choose a file first.");
    if (file.size === 0) throw new UserError("That file is empty. Choose another one.");
    if (file.size > MAX_FILE_BYTES) throw new UserError("That file is over 4 MB. Try a smaller one.");
    const data = Buffer.from(await file.arrayBuffer());
    const mimeType = detectFileType(data);
    if (!mimeType) throw new UserError("Use a PNG, JPG, WebP or PDF file.");

    const id = randomUUID();
    const fileName = file.name.slice(0, 200);
    await saveFile(id, data, mimeType);
    await db.insert(uploads).values({
      id,
      ownerId: user.id,
      storageKey: id,
      sha256: createHash("sha256").update(data).digest("hex"),
      fileName,
      mimeType,
      size: data.length,
    });

    let text = "";
    let problem: string | null = null;
    if (!claudeIsConfigured()) problem = "Claude isn't connected, so type the ad's words below.";
    else if (!(await claimClaudeCall(await getVisitor())))
      problem = "Today's limit for reading files is used up, so type the ad's words below.";
    else {
      try {
        text = (await readTextFromFile({ data, mimeType })).slice(0, MAX_COPY);
        if (!text) problem = "No words were found in this file. Type them below if there are any.";
      } catch (error) {
        if (!(error instanceof ClaudeUnavailable)) throw error;
        problem = `${error.message} Type the ad's words below.`;
      }
    }
    return { uploadId: id, fileName, text, problem };
  });
}

export async function readWebPage(address: string): Promise<ActionResult<string>> {
  return runAction(async () => {
    await requireActor(SUBMITTERS);
    return (await readLivePage(await pageAddress(valid(z.string().max(2000), address)))).slice(0, 5 * MAX_COPY);
  });
}

export interface DraftCheck {
  findings: (FindingDraft & { ruleTitle: string; citation: string })[];
  problem: string | null;
}

/** The pre-check a submitter runs before sending anything. Nothing is saved. */
export async function checkDraft(input: DraftToCheck): Promise<ActionResult<DraftCheck>> {
  return runAction(async () => {
    const user = await requireActor(SUBMITTERS);
    const draft = valid(draftToCheck, input);
    await checkUploadOwner(draft.uploadId, user);
    const context = {
      product: draft.product,
      channel: draft.channel,
      audience: draft.audience,
      isAffiliate: user.affiliateId !== null,
    };
    const book = await loadRulebook(draft.product);
    const codeFindings = runCodeChecks(draft.body, context, book.rules, book.rates);
    const claude = await claudePart({
      text: draft.body,
      context,
      uploadId: draft.uploadId,
      book,
      codeFindings,
      visitor: await getVisitor(),
    });
    const order: Record<Severity, number> = { high: 0, medium: 1, low: 2 };
    const ruleById = new Map(book.rules.map((rule) => [rule.id, rule]));
    return {
      findings: [...codeFindings, ...claude.findings]
        .sort((a, b) => order[a.severity] - order[b.severity])
        .map((f) => ({ ...f, ruleTitle: ruleById.get(f.ruleId)!.problem, citation: ruleById.get(f.ruleId)!.citation })),
      problem: claude.problem,
    };
  });
}

export async function submitAsset(input: NewAssetInput): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const user = await requireActor(SUBMITTERS);
    const draft = valid(newAsset, input);
    await checkUploadOwner(draft.uploadId, user);
    if (isRush(draft.launchDate, (await reviewTimes()).reviewDays)) {
      if (!draft.rushReason) throw new UserError(RUSH_REASON_NEEDED);
    } else draft.rushReason = null;
    const visitor = await getVisitor();
    const id = await db.transaction(async (tx) => {
      const { id: assetId, reviewerId } = await createAsset(tx, draft, user);
      await notify(
        tx,
        reviewerId ? [reviewerId] : await reviewerIds(tx),
        `New ad to review: ${draft.title}`,
        `/assets/${assetId}`,
      );
      return assetId;
    });
    after(() => finishPrecheck(id, visitor));
    revalidatePath("/", "layout");
    return { id };
  });
}

const resubmission = assetCopy.extend({
  launchDate: assetDetails.shape.launchDate,
  rushReason: assetDetails.shape.rushReason,
  assetId: z.string(),
  rev: z.number().int(),
  changeNote: z.string().trim().max(1000),
});

export async function submitNextVersion(input: z.infer<typeof resubmission>): Promise<ActionResult> {
  return runAction(async () => {
    const user = await requireActor(SUBMITTERS);
    const next = valid(resubmission, input);
    const visitor = await getVisitor();
    await db.transaction(async (tx) => {
      const asset = await lockAsset(tx, next.assetId, next.rev, user);
      // Only a new date needs a reason. One that got close while the ad went back and forth doesn't.
      if (
        next.launchDate !== asset.launchDate &&
        !next.rushReason &&
        isRush(next.launchDate, (await reviewTimes(tx)).reviewDays)
      )
        throw new UserError(RUSH_REASON_NEEDED);
      if (next.uploadId) {
        // The file can be a new upload, or the one already on this asset.
        const [used] = await tx
          .select({ id: versions.id })
          .from(versions)
          .where(and(eq(versions.assetId, asset.id), eq(versions.uploadId, next.uploadId)))
          .limit(1);
        if (!used) await checkUploadOwner(next.uploadId, user);
      }
      await createNextVersion(
        tx,
        asset,
        {
          body: next.body,
          sourceUrl: next.sourceUrl,
          uploadId: next.uploadId,
          changeNote: next.changeNote || null,
          launchDate: next.launchDate,
          rushReason: next.rushReason || asset.rushReason,
        },
        user,
      );
    });
    after(() => finishPrecheck(next.assetId, visitor));
    revalidatePath("/", "layout");
    return undefined;
  });
}

/** What the code checks find in each row, so problems show up before the import. High-severity ones only. */
export async function checkRows(input: NewAssetInput[]): Promise<ActionResult<string[][]>> {
  return runAction(async () => {
    const user = await requireActor(SUBMITTERS);
    const rows = valid(z.array(newAsset).max(MAX_ROWS), input);
    const books = new Map(
      await Promise.all(
        [...new Set(rows.map((r) => r.product))].map(
          async (product) => [product, await loadRulebook(product)] as const,
        ),
      ),
    );
    return rows.map((row) => {
      const { rules, rates } = books.get(row.product)!;
      const problem = new Map(rules.map((rule) => [rule.id, rule.problem]));
      const found = runCodeChecks(
        row.body,
        { product: row.product, channel: row.channel, audience: row.audience, isAffiliate: user.affiliateId !== null },
        rules,
        rates,
      );
      return [...new Set(found.filter((f) => f.severity === "high").map((f) => problem.get(f.ruleId)!))];
    });
  });
}

/** Imports rows from the old Excel tracker. All rows are saved together, or none are. */
export async function importAssets(input: NewAssetInput[]): Promise<ActionResult<{ count: number }>> {
  return runAction(async () => {
    const user = await requireActor(SUBMITTERS);
    const { reviewDays } = await reviewTimes();
    const rows = valid(z.array(newAsset).min(1, "There are no rows to import.").max(MAX_ROWS), input).map((row) => {
      const rush = isRush(row.launchDate, reviewDays);
      if (rush && !row.rushReason) throw new UserError(`${row.title}: ${RUSH_REASON_NEEDED}`);
      return { ...row, rushReason: rush ? row.rushReason : null, uploadId: null, sourceUrl: null };
    });
    await db.transaction(async (tx) => {
      const given = new Map<string | null, number>();
      for (const row of rows) {
        const { reviewerId } = await createAsset(tx, row, user, { imported: true });
        given.set(reviewerId, (given.get(reviewerId) ?? 0) + 1);
      }
      for (const [reviewerId, n] of given) {
        await notify(
          tx,
          reviewerId ? [reviewerId] : await reviewerIds(tx),
          `${user.name} imported ${plural(n, "ad")}${reviewerId ? " for you to review" : ""}`,
          reviewerId ? "/queue?reviewer=mine" : "/queue",
        );
      }
    });
    revalidatePath("/", "layout");
    return { count: rows.length };
  });
}
