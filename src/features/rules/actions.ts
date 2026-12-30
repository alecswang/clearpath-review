"use server";

import { revalidatePath } from "next/cache";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import { rateSheets, rules } from "@/db/schema";
import { record } from "@/features/audit/record";
import { reopenAsset } from "@/features/review/workflow";
import { runAction, type ActionResult } from "@/lib/action-result";
import { UserError } from "@/lib/errors";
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

const percent = z.number("Enter a number.").min(0).max(100);
const whole = z.number("Enter a number.").int("Use whole numbers.").min(0).max(10_000_000);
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
  .refine((t) => (t.termMinMonths ?? 0) <= (t.termMaxMonths ?? Infinity), "The shortest term is above the longest term.")
  .refine((t) => (t.originationFeeMin ?? 0) <= (t.originationFeeMax ?? Infinity), "The lowest fee is above the highest fee.");
const rateChange = z.object({ product: z.enum(["loan", "card", "mortgage"]), terms: termsSchema, version: z.number().int() });

/** Shows what a rate change would do before anyone saves it. */
export async function previewRates(input: z.infer<typeof rateChange>): Promise<ActionResult<{ id: string; title: string; problem: string }[]>> {
  return runAction(async () => {
    await requireActor(["lead"]);
    const { product, terms } = valid(rateChange, input);
    return (await assetsAffectedBy(product, terms)).map(({ asset, problems }) => ({ id: asset.id, title: asset.title, problem: problems[0].explanation }));
  });
}

/** Saves new rates and sends approved assets that no longer match back to the queue. */
export async function saveRates(input: z.infer<typeof rateChange>): Promise<ActionResult<{ reopened: number }>> {
  return runAction(async () => {
    const user = await requireActor(["lead"]);
    const { product, terms, version } = valid(rateChange, input);
    const reopened = await db.transaction(async (tx) => {
      const [current] = await tx.select().from(rateSheets).where(eq(rateSheets.product, product)).orderBy(desc(rateSheets.version)).limit(1).for("update");
      if (current.version !== version) throw new UserError("Someone else changed these rates. Refresh to see them first.");
      const changed = (Object.keys(terms) as (keyof typeof terms)[]).filter((key) => terms[key] !== current.terms[key]);
      if (changed.length === 0) throw new UserError("Nothing changed.");
      await tx.insert(rateSheets).values({ product, version: version + 1, terms, changedById: user.id });
      await bump(tx, "rateSheetVersion");
      const affected = await assetsAffectedBy(product, terms, tx);
      await record(tx, {
        actor: user,
        type: "rates_changed",
        summary: `Changed the ${PRODUCT_LABEL[product].toLowerCase()} rate sheet. ${plural(affected.length, "approved asset")} sent back to the queue`,
        data: { product, before: current.terms, after: terms },
      });
      for (const { asset } of affected) await reopenAsset(tx, asset, user, "The rate sheet changed, so the advertised terms are out of date.");
      return affected.length;
    });
    refresh();
    return { reopened };
  });
}

const ruleChange = z.object({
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
      const editsPhrases = rule.params.phrases !== undefined && change.phrases !== undefined;
      const phrases = editsPhrases ? [...new Set(change.phrases)] : rule.params.phrases;
      if (editsPhrases && phrases!.length === 0) throw new UserError("Keep at least one phrase, or turn the rule off.");
      await tx
        .update(rules)
        .set({ severity: change.severity, enabled: change.enabled, params: phrases ? { phrases } : {}, version: rule.version + 1, updatedAt: new Date() })
        .where(eq(rules.id, rule.id));
      await bump(tx, "rulebookVersion");
      await record(tx, {
        actor: user,
        type: "rule_changed",
        summary: `Changed the rule "${rule.title}"`,
        data: { ruleId: rule.id, before: { severity: rule.severity, enabled: rule.enabled, params: rule.params }, after: { severity: change.severity, enabled: change.enabled, phrases } },
      });
    });
    refresh();
    return undefined;
  });
}
