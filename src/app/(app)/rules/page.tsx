import { asc } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { Card, PageHeader } from "@/components/ui/layout";
import { db } from "@/db/client";
import { rules as rulesTable } from "@/db/schema";
import { approvedWording } from "@/features/rules/queries";
import { RateSheet } from "@/features/rules/rate-sheet";
import { RuleLibrary } from "@/features/rules/rule-library";
import { currentRates } from "@/features/rules/service";
import { formatDate } from "@/lib/dates";
import { requirePageUser } from "@/lib/session";
import { PRODUCT_LABEL, type Product } from "@/lib/types";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Rules" };

const TABS = [
  { id: "library", label: "Rules and wording" },
  { id: "rates", label: "Rate sheet" },
];

export default async function RulesPage({ searchParams }: PageProps<"/rules">) {
  const user = await requirePageUser(["reviewer", "lead"]);
  const tab = (await searchParams).tab === "rates" ? "rates" : "library";
  const canEdit = user.role === "lead";
  const [rules, wording, rates] = await Promise.all([db.select().from(rulesTable).orderBy(asc(rulesTable.id)), approvedWording(), currentRates()]);
  return (
    <>
      <PageHeader title="Rules" description="What every pre-check looks for, and the rates it compares ads with." />
      <nav aria-label="Rules" className="mb-5 flex border-b border-line">
        {TABS.map((t) => (
          <Link key={t.id} href={t.id === "library" ? "/rules" : "/rules?tab=rates"} aria-current={tab === t.id ? "page" : undefined} className={cn("-mb-px flex h-11 items-center border-b-2 px-3 text-sm font-semibold", tab === t.id ? "border-accent text-accent-dark" : "border-transparent text-muted hover:text-ink")}>{t.label}</Link>
        ))}
      </nav>
      {tab === "rates" ? (
        <>
          <p className="mb-4 max-w-2xl text-sm text-muted">Ads are checked against these numbers. When one changes, approved ads that no longer match go back to the queue.{!canEdit && " Only the compliance lead can change them."}</p>
          <div className="grid items-start gap-5 lg:grid-cols-3">
            {(["loan", "card", "mortgage"] as Product[]).map((product) => (
              <RateSheet key={`${product}-${rates[product].version}`} product={product} terms={rates[product].terms} version={rates[product].version} changed={formatDate(rates[product].changedAt)} canEdit={canEdit} />
            ))}
          </div>
        </>
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,7fr)_minmax(0,4fr)]">
          <RuleLibrary rules={rules} canEdit={canEdit} />
          <Card>
            <div className="border-b border-line px-4 py-3"><h2 className="font-bold">Approved wording</h2><p className="text-[0.8125rem] text-muted">Marketers can add these to their copy with one click. Rates fill in from the rate sheet.</p></div>
            <ul className="divide-y divide-line">
              {wording.map((w) => (
                <li key={w.id} className="px-4 py-3 text-sm">
                  <p className="font-semibold">{w.title}{w.products.length === 1 && <span className="font-normal text-muted"> · {PRODUCT_LABEL[w.products[0]]}</span>}</p>
                  <p className="text-[0.8125rem] text-muted">{w.useWhen}</p>
                  <p className="mt-1 font-copy">{w.text[w.products[0]]}</p>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      )}
    </>
  );
}
