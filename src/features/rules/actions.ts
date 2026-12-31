"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import { rateSheets, rules, settings } from "@/db/schema";
import { scanPagesOf } from "@/features/affiliates/scan";
import { record, SYSTEM } from "@/features/audit/record";
import { reopenAsset } from "@/features/review/workflow";
import { runAction, type ActionResult } from "@/lib/action-result";
import { StaleError, UserError } from "@/lib/errors";
import { requireActor } from "@/lib/session";
import { PRODUCT_LABEL } from "@/lib/types";
import { plural } from "@/lib/utils";
import { assetsAffectedBy, bump } from "./service";

const refresh = () => revalidatePath("/", "layout");

function valid<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new UserError(result.error.issues[0].message);
  return result.data;
}

const percent = z.number("Enter a number.").min(0, "Use 0 or more.").max(100, "A percentage can't be above 100.");
const whole = z
  .number("Enter a number.")
  .int("Use whole numbers.")
  .min(0, "Use 0 or more.")
  .max(10_000_000, "That number is too large.");
const termsSchema = z
  .strictObject({
    aprMin: percent,
    aprMax: percent,
    amountMin: whole.optional(),
    amountMax: whole.optional(),
    termMinMonths: whole.optional(),
    termMaxMonths: whole.optional(),
    originationFeeMin: percent.optional(),
    originationFeeMax: percent.optional(),
    annualFee: whole.optional(),
    introApr: percent.optional(),
    introMonths: whole.optional(),
  })
  .refine((t) => t.aprMin <= t.aprMax, "The lowest APR is above the highest APR.")
  .refine((t) => (t.amountMin ?? 0) <= (t.amountMax ?? Infinity), "The smallest amount is above the largest amount.")
  .refine(
    (t) => (t.termMinMonths ?? 0) <= (t.termMaxMonths ?? Infinity),
    "The shortest term is above the longest term.",
  )
  .refine(
    (t) => (t.originationFeeMin ?? 0) <= (t.originationFeeMax ?? Infinity),
    "The lowest fee is above the highest fee.",
  );
const rateChange = z.object({
  product: z.enum(["loan", "card", "mortgage"]),
  terms: termsSchema,
  version: z.number().int(),
});

/** Shows what a rate change would do before anyone saves it. */
export async function previewRates(
  input: z.infer<typeof rateChange>,
): Promise<ActionResult<{ id: string; title: string; problem: string }[]>> {
  return runAction(async () => {
    await requireActor(["lead"]);
    const { product, terms } = valid(rateChange, input);
    return (await assetsAffectedBy(product, terms)).map(({ asset, problems }) => ({
      id: asset.id,
      title: asset.title,
      problem: problems[0].explanation,
    }));
  });
}

/** Saves new rates and sends approved assets that no longer match back to the queue. */
export async function saveRates(input: z.infer<typeof rateChange>): Promise<ActionResult<{ reopened: number }>> {
  return runAction(async () => {
    const user = await requireActor(["lead"]);
    const { product, terms, version } = valid(rateChange, input);
    const reopened = await db.transaction(async (tx) => {
      // Approvals in progress finish first, so none slips past this change.
      await tx.select().from(settings).for("update");
      const [current] = await tx
        .select()
        .from(rateSheets)
        .where(eq(rateSheets.product, product))
        .orderBy(desc(rateSheets.version))
        .limit(1)
        .for("update");
      if (current.version !== version)
        throw new UserError("Someone else changed these rates. Refresh to see them first.");
      const changed = (Object.keys(terms) as (keyof typeof terms)[]).filter((key) => terms[key] !== current.terms[key]);
      if (changed.length === 0) throw new UserError("Nothing changed.");
      const affected = await assetsAffectedBy(product, terms, tx);
      await tx.insert(rateSheets).values({ product, version: version + 1, terms, changedById: user.id });
      await bump(tx, "rateSheetVersion");
      await record(tx, {
        actor: user,
        type: "rates_changed",
        summary: `Changed the ${PRODUCT_LABEL[product].toLowerCase()} rate sheet. ${plural(affected.length, "approved ad")} sent back to the queue`,
        data: { product, before: current.terms, after: terms },
      });
      for (const { asset } of affected)
        await reopenAsset(tx, asset, user, "The rate sheet changed, so the advertised terms are out of date.");
      return affected.map(({ asset }) => asset.id);
    });
    // Their live pages still show the old rates, so they shouldn't stay marked as matching.
    after(() => scanPagesOf(reopened, SYSTEM));
    refresh();
    return { reopened: reopened.length };
  });
}

const ruleChange = z.object({
  version: z.number().int(),
  id: z.string(),
  severity: z.enum(["high", "medium", "low"]),
  enabled: z.boolean(),
  phrases: z.array(z.string().trim().min(2, "Phrases need at least 2 characters.").max(120)).max(60).optional(),
});

export async function saveRule(input: z.infer<typeof ruleChange>): Promise<ActionResult> {
  return runAction(async () => {
    const user = await requireActor(["lead"]);
    const change = valid(ruleChange, input);
    await db.transaction(async (tx) => {
      const [rule] = await tx.select().from(rules).where(eq(rules.id, change.id)).for("update");
      if (!rule) throw new UserError("That rule doesn't exist.");
      if (rule.version !== change.version)
        throw new StaleError(
          "Someone else changed this rule while you had it open. Close it and open it again to see their change.",
        );
      const editsPhrases = rule.params.phrases !== undefined && change.phrases !== undefined;
      const phrases = editsPhrases ? [...new Set(change.phrases)] : rule.params.phrases;
      if (editsPhrases && phrases!.length === 0) throw new UserError("Keep at least one phrase, or turn the rule off.");
      const changedIn = await bump(tx, "rulebookVersion");
      await tx
        .update(rules)
        .set({
          severity: change.severity,
          enabled: change.enabled,
          params: phrases ? { phrases } : {},
          version: rule.version + 1,
          changedIn,
          updatedAt: new Date(),
        })
        .where(eq(rules.id, rule.id));
      await record(tx, {
        actor: user,
        type: "rule_changed",
        summary: `Changed the rule "${rule.title}"`,
        data: {
          ruleId: rule.id,
          before: { severity: rule.severity, enabled: rule.enabled, params: rule.params },
          after: { severity: change.severity, enabled: change.enabled, phrases },
        },
      });
    });
    refresh();
    return undefined;
  });
}

const newRule = z.object({
  problem: z.string().trim().min(3, "Name the problem.").max(80, "Keep the name under 80 characters."),
  phrases: z
    .array(z.string().trim().min(2, "Phrases need at least 2 characters.").max(120))
    .min(1, "Add at least one phrase to flag.")
    .max(60),
  description: z.string().trim().min(5, "Say why it's a problem.").max(400),
  suggestion: z.string().trim().min(3, "Say what to write instead.").max(400),
  products: z.array(z.enum(["loan", "card", "mortgage"])).min(1),
  severity: z.enum(["high", "medium", "low"]),
});

/** Adds a phrase rule, for example after reviewers keep finding the same problem by hand. */
export async function addRule(input: z.infer<typeof newRule>): Promise<ActionResult> {
  return runAction(async () => {
    const user = await requireActor(["lead"]);
    const { phrases, ...rule } = valid(newRule, input);
    const id = `TEAM-${randomUUID().slice(0, 8).toUpperCase()}`;
    await db.transaction(async (tx) => {
      const changedIn = await bump(tx, "rulebookVersion");
      await tx.insert(rules).values({
        ...rule,
        id,
        changedIn,
        title: rule.problem,
        scope: "all",
        kind: "code",
        checkName: "phrase_forbidden",
        params: { phrases: [...new Set(phrases)] },
        basis: "policy",
        citation: "ClearPath policy",
      });
      await record(tx, {
        actor: user,
        type: "rule_added",
        summary: `Added the rule "${rule.problem}"`,
        data: { ruleId: id, phrases },
      });
    });
    refresh();
    return undefined;
  });
}
