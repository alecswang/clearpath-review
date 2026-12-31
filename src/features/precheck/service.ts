import "server-only";
import { createHash } from "node:crypto";
import { and, desc, eq, inArray, isNull, max, ne, sql } from "drizzle-orm";
import { db, type Transaction } from "@/db/client";
import {
  aiCache,
  assets,
  disclosures,
  findings,
  prechecks,
  rateSheets,
  rules as rulesTable,
  settings,
  uploads,
  versions,
} from "@/db/schema";
import { fillDisclosure } from "@/features/rules/rulebook";
import { ClaudeUnavailable, claudeIsConfigured, MODEL, type UploadMime } from "@/lib/claude";
import { readStoredFile } from "@/lib/storage";
import type { AssetContext, FindingDraft, PrecheckMode, Product, RateSheetTerms, Rule } from "@/lib/types";
import { PROMPT_VERSION, runClaudeChecks, toFindings, type ClaudeAnswer } from "./claude-checks";
import { runCodeChecks } from "./code-checks";
import { mergeFindings, sameProblem } from "./compare";
import { scoreRisk } from "./risk";
import { claimClaudeCall } from "./usage";

type Reader = Pick<typeof db, "select" | "selectDistinctOn">;

/** A pre-check that has been "running" longer than this has died, and can be retried. */
const STALLED_AFTER_MS = 3 * 60 * 1000;

export interface Rulebook {
  rules: Rule[];
  rates: RateSheetTerms;
  rulebookVersion: number;
  rateSheetVersion: number;
}

export async function loadRulebook(product: Product, reader: Reader = db): Promise<Rulebook> {
  const ruleRows = await reader.select().from(rulesTable).orderBy(rulesTable.id);
  const wording = new Map((await reader.select().from(disclosures)).map((d) => [d.id, d.body]));
  const [sheet] = await reader
    .select()
    .from(rateSheets)
    .where(eq(rateSheets.product, product))
    .orderBy(desc(rateSheets.version))
    .limit(1);
  const [versionsRow] = await reader.select().from(settings);
  if (!sheet || !versionsRow) throw new Error("The rulebook is empty. Run the database setup.");
  const rules = ruleRows.map((rule) => {
    const body = rule.wordingId ? wording.get(rule.wordingId) : undefined;
    return body ? { ...rule, suggestion: `${rule.suggestion} ${fillDisclosure(body, sheet.terms, product)}` } : rule;
  });
  return { rules, rates: sheet.terms, rulebookVersion: versionsRow.rulebookVersion, rateSheetVersion: sheet.version };
}

export const contextOf = (
  asset: Pick<typeof assets.$inferSelect, "product" | "channel" | "audience" | "affiliateId">,
): AssetContext => ({
  product: asset.product,
  channel: asset.channel,
  audience: asset.audience,
  isAffiliate: asset.affiliateId !== null,
});

export interface ClaudeOutcome {
  findings: FindingDraft[];
  model: string | null;
  /** Why Claude didn't finish. Null when it did. */
  problem: string | null;
}

/** Runs Claude's part, using a saved answer when nothing relevant has changed. Never throws for Claude's own failures. */
export async function claudePart(input: {
  text: string;
  context: AssetContext;
  uploadId: string | null;
  book: Rulebook;
  codeFindings: FindingDraft[];
  visitor: string;
}): Promise<ClaudeOutcome> {
  const { text, context, book, codeFindings } = input;
  const key = createHash("sha256")
    .update(
      JSON.stringify([
        PROMPT_VERSION,
        MODEL,
        text,
        context,
        input.uploadId,
        [...book.rules]
          .sort((a, b) => a.id.localeCompare(b.id))
          .map(({ id, enabled, title, description, kind, params }) => [id, enabled, title, description, kind, params]),
        book.rates,
      ]),
    )
    .digest("hex");
  const finish = (saved: { answer: ClaudeAnswer; model: string }): ClaudeOutcome => ({
    findings: toFindings(saved.answer, text, context, book.rules, codeFindings),
    model: saved.model,
    problem: null,
  });
  const fail = (problem: string): ClaudeOutcome => ({ findings: [], model: null, problem });

  const [hit] = await db.select().from(aiCache).where(eq(aiCache.key, key));
  if (hit) return finish(hit.result as { answer: ClaudeAnswer; model: string });
  if (!claudeIsConfigured()) return fail("Claude isn't connected.");
  if (!(await claimClaudeCall(input.visitor))) return fail("Today's limit for Claude checks is used up.");

  try {
    const result = await runClaudeChecks({
      ...input,
      rules: book.rules,
      rates: book.rates,
      file: await loadFile(input.uploadId),
    });
    await db.insert(aiCache).values({ key, result }).onConflictDoNothing();
    return finish(result);
  } catch (error) {
    if (error instanceof ClaudeUnavailable) return fail(error.message);
    console.error("Pre-check failed", error);
    return fail("Claude's check didn't finish.");
  }
}

async function loadFile(uploadId: string | null) {
  if (!uploadId) return null;
  const [upload] = await db.select().from(uploads).where(eq(uploads.id, uploadId));
  if (!upload) return null;
  return { data: await readStoredFile(upload.storageKey), mimeType: upload.mimeType as UploadMime };
}

/** Saves a pre-check for an asset's current version and refreshes its findings and risk score. */
async function savePrecheck(
  tx: Transaction,
  assetId: string,
  input: {
    drafts: FindingDraft[];
    mode: PrecheckMode;
    reason: string | null;
    model: string | null;
    book: Pick<Rulebook, "rulebookVersion" | "rateSheetVersion">;
  },
): Promise<void> {
  const [asset] = await tx.select().from(assets).where(eq(assets.id, assetId)).for("update");
  const [version] = await tx
    .select()
    .from(versions)
    .where(and(eq(versions.assetId, assetId), eq(versions.number, asset.currentVersion)));

  await tx.insert(prechecks).values({
    versionId: version.id,
    mode: input.mode,
    reason: input.reason,
    model: input.model,
    rulebookVersion: input.book.rulebookVersion,
    rateSheetVersion: input.book.rateSheetVersion,
  });

  const existing = await tx
    .select()
    .from(findings)
    .where(and(eq(findings.assetId, assetId), eq(findings.versionNumber, version.number)));
  const handled = existing.filter((f) => f.handledById !== null || f.source === "reviewer");
  // Findings a reviewer already handled on this version stay as they are.
  await tx
    .delete(findings)
    .where(
      and(
        eq(findings.assetId, assetId),
        eq(findings.versionNumber, version.number),
        isNull(findings.handledById),
        ne(findings.source, "reviewer"),
      ),
    );

  const earlier =
    version.number > 1
      ? await tx
          .select()
          .from(findings)
          .where(and(eq(findings.assetId, assetId), eq(findings.versionNumber, version.number - 1)))
      : [];
  // A second run on the same version must not lose Claude's findings if Claude fails this time.
  const unhandledClaude = existing.filter((f) => f.source === "ai" && f.handledById === null);
  const drafts = input.mode === "full" ? input.drafts : [...input.drafts, ...unhandledClaude];

  const merged = mergeFindings(earlier, drafts, version.body, input.mode === "full");
  const fresh = merged.filter(
    (item) =>
      !handled.some((h) =>
        h.status === "dismissed"
          ? sameProblem(h, item)
          : h.ruleId === item.ruleId && (h.quote ?? "") === (item.quote ?? ""),
      ),
  );
  // A finding that comes back unchanged keeps its id, so a reviewer can answer it while Claude is still checking.
  const before = existing.filter((f) => !handled.includes(f));
  const sameAs = (f: FindingDraft) => {
    const at = before.findIndex(
      (old) => old.ruleId === f.ruleId && old.quote === f.quote && old.start === f.start && old.source === f.source,
    );
    return at === -1 ? undefined : before.splice(at, 1)[0].id;
  };
  if (fresh.length) {
    await tx.insert(findings).values(
      fresh.map((f) => ({
        id: sameAs(f),
        assetId,
        versionNumber: version.number,
        ruleId: f.ruleId,
        source: f.source,
        severity: f.severity,
        quote: f.quote,
        start: f.start,
        end: f.end,
        fromImage: f.fromImage,
        explanation: f.explanation,
        suggestion: f.suggestion,
        status: f.status,
        dismissReason: f.dismissReason,
        carriedOver: f.carriedOver,
      })),
    );
  }
  await refreshRisk(tx, assetId, input.mode);
}

export async function refreshRisk(tx: Transaction, assetId: string, knownMode?: PrecheckMode): Promise<void> {
  const [asset] = await tx.select().from(assets).where(eq(assets.id, assetId));
  const [version] = await tx
    .select()
    .from(versions)
    .where(and(eq(versions.assetId, assetId), eq(versions.number, asset.currentVersion)));
  const current = await tx
    .select()
    .from(findings)
    .where(and(eq(findings.assetId, assetId), eq(findings.versionNumber, asset.currentVersion)));
  let mode = knownMode;
  if (!mode) {
    const [last] = await tx
      .select()
      .from(prechecks)
      .where(eq(prechecks.versionId, version.id))
      .orderBy(desc(prechecks.createdAt))
      .limit(1);
    mode = last?.mode ?? "code_only";
  }
  const { score, reasons } = scoreRisk(version.body, contextOf(asset), current, mode);
  await tx.update(assets).set({ riskScore: score, riskReasons: reasons }).where(eq(assets.id, assetId));
}

/** Runs the code checks right away and saves them, marking Claude's part as running. */
export async function startPrecheck(
  tx: Transaction,
  assetId: string,
  options: { waitForClaude: boolean; reason?: string },
): Promise<void> {
  const [asset] = await tx.select().from(assets).where(eq(assets.id, assetId));
  const [version] = await tx
    .select()
    .from(versions)
    .where(and(eq(versions.assetId, assetId), eq(versions.number, asset.currentVersion)));
  const book = await loadRulebook(asset.product, tx);
  await savePrecheck(tx, assetId, {
    drafts: runCodeChecks(version.body, contextOf(asset), book.rules, book.rates),
    mode: options.waitForClaude ? "running" : "code_only",
    reason: options.reason ?? null,
    model: null,
    book,
  });
}

/** Runs Claude's part and saves the full result. If the asset has moved on to a newer version, the result is dropped. */
export async function finishPrecheck(assetId: string, visitor: string): Promise<void> {
  const [asset] = await db.select().from(assets).where(eq(assets.id, assetId));
  if (!asset) return;
  const [version] = await db
    .select()
    .from(versions)
    .where(and(eq(versions.assetId, assetId), eq(versions.number, asset.currentVersion)));
  const context = contextOf(asset);
  const book = await loadRulebook(asset.product);
  const codeFindings = runCodeChecks(version.body, context, book.rules, book.rates);
  const claude = await claudePart({
    text: version.body,
    context,
    uploadId: version.uploadId,
    book,
    codeFindings,
    visitor,
  });

  await db.transaction(async (tx) => {
    const [now] = await tx
      .select({ current: assets.currentVersion, status: assets.status })
      .from(assets)
      .where(eq(assets.id, assetId))
      .for("update");
    if (!now || now.current !== version.number || now.status !== "in_review") return;
    await savePrecheck(tx, assetId, {
      drafts: [...codeFindings, ...claude.findings],
      mode: claude.problem ? "code_only" : "full",
      reason: claude.problem,
      model: claude.model,
      book,
    });
  });
}

export interface PrecheckState {
  mode: PrecheckMode;
  reason: string | null;
  createdAt: Date;
  /** The rules or rates changed after this pre-check ran. */
  outdated: boolean;
}

/** The latest pre-check for each asset's current version. */
export async function precheckStates(assetIds: string[], reader: Reader = db): Promise<Map<string, PrecheckState>> {
  if (assetIds.length === 0) return new Map();
  const sheets = new Map(
    (
      await reader
        .select({ product: rateSheets.product, version: max(rateSheets.version) })
        .from(rateSheets)
        .groupBy(rateSheets.product)
    ).map((s) => [s.product, s.version]),
  );
  const book = await reader.select({ products: rulesTable.products, changedIn: rulesTable.changedIn }).from(rulesTable);
  /** Another product's rule change doesn't matter here. */
  const rulesChanged = (product: Product, since: number) =>
    book.some((rule) => rule.products.includes(product) && rule.changedIn > since);
  const rows = await reader
    .selectDistinctOn([assets.id], { assetId: assets.id, product: assets.product, precheck: prechecks })
    .from(assets)
    .innerJoin(versions, and(eq(versions.assetId, assets.id), eq(versions.number, assets.currentVersion)))
    .innerJoin(prechecks, eq(prechecks.versionId, versions.id))
    .where(inArray(assets.id, assetIds))
    .orderBy(assets.id, sql`${prechecks.createdAt} desc`);
  return new Map(
    rows.map(({ assetId, product, precheck }) => {
      const stalled = precheck.mode === "running" && Date.now() - precheck.createdAt.getTime() > STALLED_AFTER_MS;
      return [
        assetId,
        {
          mode: stalled ? "code_only" : precheck.mode,
          reason: stalled ? "Claude's check didn't finish." : precheck.reason,
          createdAt: precheck.createdAt,
          outdated:
            rulesChanged(product, precheck.rulebookVersion) || precheck.rateSheetVersion !== sheets.get(product),
        },
      ];
    }),
  );
}
