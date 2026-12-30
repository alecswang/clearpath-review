import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui/layout";
import { ImportCsv } from "@/features/intake/import-csv";
import { SubmitForm } from "@/features/intake/submit-form";
import { listMine } from "@/features/queue/queries";
import { approvedWording } from "@/features/rules/queries";
import { addDays, toDateString, today } from "@/lib/dates";
import { requirePageUser } from "@/lib/session";

export const metadata: Metadata = { title: "Submit" };
export const maxDuration = 300;

export default async function SubmitPage() {
  const user = await requirePageUser(["marketer", "affiliate"]);
  const [wording, mine] = await Promise.all([approvedWording(), listMine(user)]);
  const waiting = mine.filter((item) => item.asset.status === "changes_requested");
  return (
    <>
      <PageHeader title="Submit an ad" description="Check it first, fix what comes up, then send it to compliance." action={<ImportCsv templateDate={toDateString(addDays(new Date(), 30))} />} />
      {waiting.length > 0 && (
        <p className="mb-5 rounded-lg border border-medium/30 bg-medium-soft px-4 py-3 text-sm">
          <strong>Waiting for your changes:</strong>{" "}
          {waiting.map((item, i) => <span key={item.asset.id}>{i > 0 && ", "}<Link href={`/assets/${item.asset.id}`} className="font-semibold text-accent-dark underline">{item.asset.title}</Link></span>)}
        </p>
      )}
      <SubmitForm minDate={today()} disclosures={wording} />
    </>
  );
}
