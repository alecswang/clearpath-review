import "server-only";
import { createHmac } from "node:crypto";
import { sql } from "drizzle-orm";
import { headers } from "next/headers";
import { db } from "@/db/client";
import { aiUsage } from "@/db/schema";
import { today } from "@/lib/dates";

const limit = (name: string, fallback: number) => {
  const value = Number(process.env[name]);
  return process.env[name] && Number.isInteger(value) && value >= 0 ? value : fallback;
};
const DAILY_LIMIT = () => limit("CLAUDE_DAILY_LIMIT", 200);
const VISITOR_LIMIT = () => limit("CLAUDE_VISITOR_LIMIT", 60);

/** Everyone shares the demo roles, so limits go by a one-way code made from the visitor's IP address. */
export async function getVisitor(): Promise<string> {
  const list = await headers();
  const ip = list.get("x-real-ip") ?? list.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  return createHmac("sha256", process.env.SESSION_SECRET ?? "local")
    .update(ip)
    .digest("hex")
    .slice(0, 24);
}

/** The sample ads are checked after a reset. They count toward the day's total, but they aren't a visitor. */
export const SAMPLE_VISITOR = "sample-data";

/** Counts one Claude call. Returns false when the visitor or the whole demo has used up the day. */
export async function claimClaudeCall(visitor: string): Promise<boolean> {
  const day = today();
  const claim = async (tx: Pick<typeof db, "insert">, who: string, max: number) => {
    if (max === 0) return false;
    const rows = await tx
      .insert(aiUsage)
      .values({ day, visitor: who, calls: 1 })
      .onConflictDoUpdate({
        target: [aiUsage.day, aiUsage.visitor],
        set: { calls: sql`${aiUsage.calls} + 1` },
        setWhere: sql`${aiUsage.calls} < ${max}`,
      })
      .returning({ calls: aiUsage.calls });
    return rows.length > 0;
  };
  class LimitReached extends Error {}
  try {
    await db.transaction(async (tx) => {
      const ok =
        (await claim(tx, visitor, visitor === SAMPLE_VISITOR ? DAILY_LIMIT() : VISITOR_LIMIT())) &&
        (await claim(tx, "*", DAILY_LIMIT()));
      if (!ok) throw new LimitReached();
    });
    return true;
  } catch (error) {
    if (error instanceof LimitReached) return false;
    throw error;
  }
}
