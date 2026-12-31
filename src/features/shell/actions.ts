"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { and, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/db/client";
import { assets, notifications, users } from "@/db/schema";
import { precheckSamples, resetSampleData } from "@/db/sample/reset";
import { runAction, type ActionResult } from "@/lib/action-result";
import { UserError } from "@/lib/errors";
import { SECOND_VERSION } from "@/features/tour/second-version";
import { getCurrentUser, homePath, requireActor, signInAs } from "@/lib/session";

/** Visitors share the sample data, so the tour's version 2 may already be decided. Any other one still waiting does the job. */
async function secondVersion(): Promise<string> {
  const waiting = await db
    .select({ id: assets.id })
    .from(assets)
    .where(and(eq(assets.status, "in_review"), gt(assets.currentVersion, 1)))
    .orderBy(assets.id);
  const usual = SECOND_VERSION.split("/").at(-1);
  return waiting.length === 0 || waiting.some((a) => a.id === usual) ? SECOND_VERSION : `/assets/${waiting[0].id}`;
}

/** Picks a demo role. The destination must be a path inside the app. */
export async function chooseRole(userId: string, goTo?: string): Promise<ActionResult> {
  return runAction(async () => {
    const [user] = await db.select().from(users).where(eq(users.id, userId));
    if (!user) throw new UserError("That demo role doesn't exist.");
    await signInAs(user.id);
    revalidatePath("/", "layout");
    if (goTo === SECOND_VERSION) goTo = await secondVersion();
    redirect(goTo && /^\/(?![/\\])/.test(goTo) ? goTo : homePath(user));
  });
}

export async function markNotificationsRead(): Promise<ActionResult> {
  return runAction(async () => {
    const user = await getCurrentUser();
    if (!user) return undefined;
    await db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(and(eq(notifications.userId, user.id), isNull(notifications.readAt)));
    revalidatePath("/", "layout");
    return undefined;
  });
}

export async function resetDemo(): Promise<ActionResult> {
  return runAction(async () => {
    await requireActor(["lead"]);
    await resetSampleData();
    after(precheckSamples);
    revalidatePath("/", "layout");
    return undefined;
  });
}
