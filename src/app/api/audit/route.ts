import { asc } from "drizzle-orm";
import { db } from "@/db/client";
import { events } from "@/db/schema";
import { auditCsv } from "@/features/audit/csv";
import { today } from "@/lib/dates";
import { getCurrentUser, isReviewer } from "@/lib/session";

export async function GET() {
  const user = await getCurrentUser();
  if (!user || !isReviewer(user)) return new Response("Not found", { status: 404 });
  const rows = await db.select().from(events).orderBy(asc(events.id));
  return new Response(auditCsv(rows), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="clearpath-audit-${today()}.csv"`,
      "cache-control": "private, no-store",
    },
  });
}
