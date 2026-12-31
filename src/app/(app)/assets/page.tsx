import type { Metadata } from "next";
import Link from "next/link";
import { StatusBadge } from "@/components/ui/badge";
import { buttonStyle } from "@/components/ui/button-style";
import { Card, EmptyState, PageHeader } from "@/components/ui/layout";
import { Input } from "@/components/ui/field";
import { listMine } from "@/features/queue/queries";
import { daysUntil, formatDate } from "@/lib/dates";
import { requirePageUser } from "@/lib/session";
import { cn, plural } from "@/lib/utils";
import { isFinished } from "@/features/review/rules-of-review";
import { CHANNEL_LABEL, PRODUCT_LABEL } from "@/lib/types";

export const metadata: Metadata = { title: "My ads" };

const TABS = [
  { id: "open", label: "Open", statuses: ["in_review", "changes_requested"] },
  { id: "approved", label: "Approved", statuses: ["approved"] },
  { id: "closed", label: "Closed", statuses: ["rejected", "withdrawn"] },
];

export default async function MyAssetsPage({ searchParams }: PageProps<"/assets">) {
  const user = await requirePageUser(["marketer", "affiliate"]);
  const all = await listMine(user);
  const { show, q } = await searchParams;
  const search = typeof q === "string" ? q.trim() : "";
  const tab = TABS.find((t) => t.id === show) ?? TABS[0];
  const found = all.filter(({ asset, body }) =>
    `${asset.id} ${asset.title} ${PRODUCT_LABEL[asset.product]} ${CHANNEL_LABEL[asset.channel]} ${body}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  const items = found.filter((item) => tab.statuses.includes(item.asset.status));
  // The approvals that end soonest need attention first.
  if (tab.id === "approved")
    items.sort((a, b) => (a.asset.expiresAt ?? "9999").localeCompare(b.asset.expiresAt ?? "9999"));
  return (
    <>
      <PageHeader
        title={user.affiliateName ? `${user.affiliateName}'s ads` : "My ads"}
        action={
          <Link href="/submit" className={buttonStyle({ look: "primary" })}>
            Submit an ad
          </Link>
        }
      />
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-x-4 border-b border-line px-2">
          <nav aria-label="Status" className="flex">
            {TABS.map((t) => (
              <Link
                key={t.id}
                href={`/assets?${new URLSearchParams({ show: t.id, ...(search && { q: search }) })}`}
                aria-current={t === tab ? "page" : undefined}
                className={cn(
                  "flex h-11 items-center border-b-2 px-3 text-sm font-semibold",
                  t === tab ? "border-accent text-accent-dark" : "border-transparent text-muted hover:text-ink",
                )}
              >
                {t.label}&nbsp;
                <span className="font-normal tabular-nums">
                  {found.filter((item) => t.statuses.includes(item.asset.status)).length}
                </span>
              </Link>
            ))}
          </nav>
          <form className="w-full p-2 sm:w-60 sm:py-1.5" role="search">
            <input type="hidden" name="show" value={tab.id} />
            <Input
              type="search"
              name="q"
              key={`${tab.id}-${search}`}
              defaultValue={search}
              aria-label="Search my ads"
              placeholder="Search, then press Enter"
              className="h-9"
            />
          </form>
        </div>
        {items.length === 0 && (
          <EmptyState title={search ? `Nothing matches "${search}"` : "Nothing here"}>
            {search
              ? "The numbers on the tabs show where there are matches."
              : tab.id === "closed"
                ? "Rejected and withdrawn ads show up here."
                : tab.id === "approved"
                  ? "Approved ads show up here."
                  : "Ads you submit show up here with their status."}
          </EmptyState>
        )}
        <ul>
          {items.map(({ asset, reviewerName }) => (
            <li
              key={asset.id}
              className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 border-b border-line px-4 py-3 last:border-0 hover:bg-subtle/60 md:grid-cols-[minmax(0,1fr)_10rem_16rem]"
            >
              <div className="min-w-0">
                <Link
                  href={`/assets/${asset.id}`}
                  className="font-semibold wrap-anywhere hover:text-accent hover:underline"
                >
                  {asset.title}
                </Link>
                <p className="text-[0.8125rem] text-muted">
                  {asset.id} · {PRODUCT_LABEL[asset.product]} · {CHANNEL_LABEL[asset.channel]}
                  {asset.currentVersion > 1 && ` · Version\u00a0${asset.currentVersion}`}
                </p>
              </div>
              <div>
                <StatusBadge status={asset.status} />
              </div>
              <p className="col-span-2 text-[0.8125rem] text-muted md:col-span-1">
                {asset.status === "in_review" &&
                  asset.dueAt &&
                  (asset.dueAt < new Date()
                    ? `Late. ${reviewerName ?? "A reviewer"} was due to decide by ${formatDate(asset.dueAt)}`
                    : `${reviewerName ?? "A reviewer"} decides by ${formatDate(asset.dueAt)}`)}
                {asset.status === "changes_requested" && "Fix it and send a new version"}
                {asset.status === "approved" &&
                  asset.expiresAt &&
                  (daysUntil(asset.expiresAt) <= 14 ? (
                    <strong className="text-medium">
                      {daysUntil(asset.expiresAt) <= 0
                        ? "Last day to use it"
                        : `OK to use for ${plural(daysUntil(asset.expiresAt), "more day")}`}
                    </strong>
                  ) : (
                    `OK to use until ${formatDate(asset.expiresAt)}`
                  ))}
                {asset.status === "approved" &&
                  asset.duration === "once" &&
                  (isFinished(asset)
                    ? "One time, finished"
                    : `One time${asset.launchDate ? `, launches ${formatDate(asset.launchDate)}` : ""}`)}
              </p>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
