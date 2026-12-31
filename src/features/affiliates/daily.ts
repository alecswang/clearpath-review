import "server-only";
import { and, eq, lt } from "drizzle-orm";
import { db } from "@/db/client";
import { assets, notifications } from "@/db/schema";
import { notify, SYSTEM } from "@/features/audit/record";
import { lockAsset, reopenAsset } from "@/features/review/workflow";
import { addDays, formatDate, toDateString } from "@/lib/dates";
import { scanAll } from "./scan";

/** Days before an approval ends when the submitter hears about it. */
const REMINDER_DAYS = 14;

/** Runs once a day: ends old approvals, sends reminders and scans every live page. */
export async function runDailyJob(now = new Date()) {
  const ended = await db
    .select({ id: assets.id })
    .from(assets)
    .where(and(eq(assets.status, "approved"), lt(assets.expiresAt, toDateString(now))));
  let expired = 0;
  for (const { id } of ended) {
    try {
      await db.transaction(async (tx) => {
        const asset = await lockAsset(tx, id);
        if (asset.status === "approved")
          await reopenAsset(tx, asset, SYSTEM, "It passed the last day it was OK to use.");
      });
      expired += 1;
    } catch (error) {
      console.error("Couldn't end approval", id, error);
    }
  }
  const reminderDate = toDateString(addDays(now, REMINDER_DAYS));
  const ending = await db
    .select()
    .from(assets)
    .where(and(eq(assets.status, "approved"), eq(assets.expiresAt, reminderDate)));
  await db.transaction(async (tx) => {
    for (const asset of ending) {
      const text = `${asset.title}: OK to use until ${formatDate(reminderDate)}. After that it needs another review`;
      const href = `/assets/${asset.id}`;
      // The job can run twice in a day.
      const [sent] = await tx
        .select({ id: notifications.id })
        .from(notifications)
        .where(
          and(eq(notifications.userId, asset.submitterId), eq(notifications.href, href), eq(notifications.text, text)),
        )
        .limit(1);
      if (!sent) await notify(tx, [asset.submitterId], text, href);
    }
  });
  return { expired, reminders: ending.length, scans: await scanAll(SYSTEM) };
}
