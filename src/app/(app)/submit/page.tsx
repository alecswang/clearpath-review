import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/layout";
import { ImportCsv } from "@/features/intake/import-csv";
import { earlierAd } from "@/features/intake/queries";
import { SubmitForm } from "@/features/intake/submit-form";
import { reviewTimes } from "@/features/review/workflow";
import { approvedWording } from "@/features/rules/queries";
import { addDays, toDateString, today } from "@/lib/dates";
import { requirePageUser } from "@/lib/session";

export const metadata: Metadata = { title: "Submit" };
export const maxDuration = 300;

export default async function SubmitPage({ searchParams }: PageProps<"/submit">) {
  const user = await requirePageUser(["marketer", "affiliate"]);
  const { from } = await searchParams;
  const [wording, times, start] = await Promise.all([
    approvedWording(),
    reviewTimes(),
    typeof from === "string" ? earlierAd(from, user) : null,
  ]);
  return (
    <>
      <PageHeader
        title="Submit an ad"
        action={<ImportCsv reviewDays={times.reviewDays} templateDate={toDateString(addDays(new Date(), 30))} />}
      />
      <SubmitForm
        key={`${user.id}-${start?.id ?? "new"}`}
        userId={user.id}
        start={start}
        minDate={today()}
        reviewDays={times.reviewDays}
        isAffiliate={user.affiliateId !== null}
        wording={wording}
      />
    </>
  );
}
