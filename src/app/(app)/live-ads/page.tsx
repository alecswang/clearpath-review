import type { Metadata } from "next";
import { Card, PageHeader } from "@/components/ui/layout";
import { LivePage, ScanAll, WatchPage } from "@/features/affiliates/live-pages";
import { listAffiliates } from "@/features/affiliates/queries";
import { describeAge } from "@/lib/dates";
import { requirePageUser } from "@/lib/session";

export const metadata: Metadata = { title: "Live ads" };
export const maxDuration = 300;

export default async function LiveAdsPage() {
  await requirePageUser(["reviewer", "lead"]);
  const groups = await listAffiliates();
  // Pages with an issue come first, and so do the affiliates that have them.
  const sorted = groups
    .map((g) => ({ ...g, pages: [...g.pages].sort((a, b) => Number(Boolean(b.issue)) - Number(Boolean(a.issue))) }))
    .sort((a, b) => b.pages.filter((p) => p.issue).length - a.pages.filter((p) => p.issue).length);
  return (
    <>
      <PageHeader title="Live ads" action={<ScanAll />} />
      <div className="grid gap-5">
        {sorted.map(({ affiliate, pages, approvedAssets }) => (
          <Card key={affiliate.id} className="p-5">
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-3">
              <h2 className="text-lg font-bold">{affiliate.name}</h2>
            </div>
            {pages.length === 0 && <p className="text-sm text-muted">No live pages yet</p>}
            <div className="divide-y divide-line">
              {pages.map(({ placement, asset, issue }) => (
                <LivePage
                  key={placement.id}
                  canAct
                  adStatus={asset.status}
                  page={{
                    id: placement.id,
                    url: placement.url,
                    status: placement.lastStatus,
                    scanned: placement.lastScannedAt && describeAge(placement.lastScannedAt),
                    asset: { id: asset.id, title: asset.title },
                    issue,
                  }}
                />
              ))}
            </div>
            {approvedAssets.length > 0 && (
              <div className="mt-4 border-t border-line pt-4">
                <WatchPage assets={approvedAssets.map(({ id, title }) => ({ id, title }))} />
              </div>
            )}
          </Card>
        ))}
      </div>
    </>
  );
}
