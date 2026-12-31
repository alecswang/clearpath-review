import { timingSafeEqual } from "node:crypto";
import { runDailyJob } from "@/features/affiliates/daily";

export const maxDuration = 300;

/** Vercel calls this once a day and sends CRON_SECRET with the request. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (!secret || given.length !== expected.length || !timingSafeEqual(given, expected))
    return new Response("Not found", { status: 404 });
  return Response.json(await runDailyJob());
}
