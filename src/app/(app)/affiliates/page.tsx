import type { Metadata } from "next";
import { Card, PageHeader } from "@/components/ui/layout";
import { LivePage, ScanAll, WatchPage } from "@/features/affiliates/live-pages";
import { listAffiliates } from "@/features/affiliates/queries";
import { describeAge } from "@/lib/dates";
import { requirePageUser } from "@/lib/session";
import { plural } from "@/lib/utils";

export const metadata: Metadata = { title: "Affiliates" };
export const maxDuration = 300;

export default async function AffiliatesPage() {
  await requirePageUser(["reviewer", "lead"]);
  const groups = await listAffiliates();
  const open = groups.reduce((sum, g) => sum + g.pages.filter((p) => p.issue).length, 0);
  // Pages with an issue come first, and so do the affiliates that have them.
  const sorted = groups
    .map((g) => ({ ...g, pages: [...g.pages].sort((a, b) => Number(Boolean(b.issue)) - Number(Boolean(a.issue))) }))
    .sort((a, b) => b.pages.filter((p) => p.issue).length - a.pages.filter((p) => p.issue).length);
  return (
    <>
      <PageHeader
        title="Affiliates"
        description="Outside websites that ClearPath pays to bring in customers. ClearPath can be held responsible for what they say, so each live page is compared with the ad you approved. Scans run every day."
        action={<ScanAll />}
      />
      <p className="mb-4 text-sm font-semibold">{open ? `${plural(open, "live page")} ${open === 1 ? "needs" : "need"} attention` : "Every live page matches its approval"}</p>
      <div className="grid items-start gap-5 lg:grid-cols-2">
        {sorted.map(({ affiliate, pages, closedIssues, approvedAssets }) => (
          <Card key={affiliate.id} className="p-5">
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-3">
              <h2 className="text-lg font-bold">{affiliate.name}</h2>
              <p className="text-[0.8125rem] text-muted">{plural(approvedAssets.length, "approved ad")} · {plural(closedIssues, "past issue")}</p>
            </div>
            {pages.length === 0 && <p className="text-sm text-muted">No live pages yet. Add one after an ad is approved.</p>}
            <div className="divide-y divide-line">
              {pages.map(({ placement, asset, issue }) => (
                <LivePage
                  key={placement.id}
                  canAct
                  page={{ id: placement.id, url: placement.url, status: placement.lastStatus, scanned: placement.lastScannedAt && describeAge(placement.lastScannedAt), asset: { id: asset.id, title: asset.title }, issue: issue && { id: issue.id, summary: issue.summary, missing: issue.missing, violations: issue.violations } }}
                />
              ))}
            </div>
            {approvedAssets.length > 0 && <div className="mt-4 border-t border-line pt-4"><WatchPage assets={approvedAssets.map(({ id, title }) => ({ id, title }))} /></div>}
          </Card>
        ))}
      </div>
    </>
  );
}
