import "server-only";
import { and, eq, lte } from "drizzle-orm";
import { db } from "@/db/client";
import { assets } from "@/db/schema";
import { notify, SYSTEM } from "@/features/audit/record";
import { lockAsset, reopenAsset } from "@/features/review/workflow";
import { addDays, formatDate, toDateString } from "@/lib/dates";
import { scanAll } from "./scan";

/** Days before an approval ends when the submitter hears about it. */
const REMINDER_DAYS = 14;

/** Runs once a day: ends old approvals, sends reminders and scans every live page. */
export async function runDailyJob(now = new Date()) {
  const ended = await db.select({ id: assets.id }).from(assets).where(and(eq(assets.status, "approved"), lte(assets.expiresAt, toDateString(now))));
  let expired = 0;
  for (const { id } of ended) {
    try {
      await db.transaction(async (tx) => {
        const asset = await lockAsset(tx, id);
        if (asset.status === "approved") await reopenAsset(tx, asset, SYSTEM, "It passed the last day it was OK to use.");
      });
      expired += 1;
    } catch (error) {
      console.error("Couldn't end approval", id, error);
    }
  }
  const reminderDate = toDateString(addDays(now, REMINDER_DAYS));
  const ending = await db.select().from(assets).where(and(eq(assets.status, "approved"), eq(assets.expiresAt, reminderDate)));
  await db.transaction(async (tx) => {
    for (const asset of ending) await notify(tx, [asset.submitterId], `${asset.title}: OK to use until ${formatDate(reminderDate)}. After that it needs another review`, `/assets/${asset.id}`);
  });
  return { expired, reminders: ending.length, scans: await scanAll(SYSTEM) };
}
