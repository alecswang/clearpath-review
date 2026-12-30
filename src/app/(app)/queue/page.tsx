import type { Metadata } from "next";
import Link from "next/link";
import { buttonStyle } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/layout";
import { listDecided, listQueue, nextInQueue } from "@/features/queue/queries";
import { QueueBoard } from "@/features/queue/queue-board";
import { toRow } from "@/features/queue/to-row";
import { addDays, toDateString } from "@/lib/dates";
import { requirePageUser } from "@/lib/session";
import { plural } from "@/lib/utils";

export const metadata: Metadata = { title: "Queue" };
export const maxDuration = 300;

export default async function QueuePage() {
  const user = await requirePageUser(["reviewer", "lead"]);
  const [waiting, decided, nextId] = await Promise.all([listQueue(), listDecided(), nextInQueue(user.id)]);
  const rows = waiting.map((item) => toRow(item, user.id));
  const overdue = rows.filter((r) => r.overdue).length;
  return (
    <>
      <PageHeader
        title="Queue"
        description={`${plural(rows.length, "asset")} to review${overdue ? `, ${overdue} overdue` : ""}. Soonest due first.`}
        action={nextId && <Link href={`/assets/${nextId}`} className={buttonStyle({ look: "primary" })}>Review the next asset</Link>}
      />
      <QueueBoard waiting={rows} decided={decided.map((item) => toRow(item, user.id))} defaultExpiry={toDateString(addDays(new Date(), 180))} />
    </>
  );
}
