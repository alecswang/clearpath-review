import type { Metadata } from "next";
import { buttonStyle } from "@/components/ui/button";
import { Card, EmptyState, PageHeader } from "@/components/ui/layout";
import { BarList, ColumnChart } from "@/features/dashboard/charts";
import { getDashboard } from "@/features/dashboard/queries";
import { compare, Stat } from "@/features/dashboard/stat";
import { ResetDemo } from "@/features/shell/reset-demo";
import { requirePageUser } from "@/lib/session";

export const metadata: Metadata = { title: "Dashboard" };
export const maxDuration = 300;

const percent = (n: number) => `${Math.round(n * 100)}%`;
const oneDecimal = (n: number) => n.toFixed(1);
const time = (hours: number) => (hours < 48 ? `${Math.round(hours)} hours` : `${(hours / 24).toFixed(1)} days`);
const show = (value: number | null, format: (n: number) => string) => (value === null ? "None yet" : format(value));
const shortDate = (date: Date) => new Intl.DateTimeFormat("en-US", { month: "numeric", day: "numeric", timeZone: "America/Los_Angeles" }).format(date);

export default async function DashboardPage() {
  const user = await requirePageUser(["reviewer", "lead"]);
  const { current, previous, weeks, waiting, overdue, backlog, laterViolations, rules } = await getDashboard();
  return (
    <>
      <PageHeader title="Dashboard" description="Numbers cover the last 4 weeks unless they say otherwise. The history is sample data." action={<a href="/api/audit" className={buttonStyle()} download>Export audit trail</a>} />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,5fr)]">
        <Card>
          <Stat main label="Decisions per reviewer per week" value={oneDecimal(current.perReviewerPerWeek)} change={compare(current.perReviewerPerWeek, previous.perReviewerPerWeek, oneDecimal, true)} meaning="The main measure of the team's throughput." />
          <div className="border-t border-line">
            <Stat label="Approved ads later found in violation" value={show(laterViolations, (n) => `${(n * 100).toFixed(1)}%`)} meaning="All time. If this climbs, the team is going too fast." />
          </div>
        </Card>
        <Card className="min-w-0 p-5">
          <h2 className="mb-4 font-bold">Decisions each week, last 8 weeks</h2>
          <ColumnChart unit="decisions" data={weeks.map((w) => ({ label: shortDate(w.from), value: w.decisions }))} />
          <p className="mt-9 text-[0.8125rem] text-muted">Each label is the first day of the week.</p>
        </Card>
      </div>

      <h2 className="mt-8 mb-3 text-lg font-bold">What drives it</h2>
      <Card className="grid divide-line max-lg:divide-y sm:grid-cols-2 lg:grid-cols-4 lg:divide-x">
        <Stat label="Median time to decision" value={show(current.medianHours, time)} change={compare(current.medianHours, previous.medianHours, time, false)} meaning="From when a version is sent to the decision." />
        <Stat label="Approved on the first try" value={show(current.firstPassRate, percent)} change={compare(current.firstPassRate, previous.firstPassRate, percent, true)} meaning="No changes requested and no reviewer edits." />
        <Stat label="Versions per approval" value={show(current.versionsPerApproval, oneDecimal)} change={compare(current.versionsPerApproval, previous.versionsPerApproval, oneDecimal, false)} meaning="Fewer means less back and forth." />
        <Stat label="Overdue right now" value={show(overdue, percent)} meaning={`${Math.round((overdue ?? 0) * waiting)} of ${waiting} assets in the queue.`} />
      </Card>

      <div className="mt-8 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,5fr)]">
        <Card className="min-w-0 p-5">
          <h2 className="mb-4 font-bold">How long the queue has waited</h2>
          <BarList data={backlog.map((b) => ({ label: b.label, value: b.count }))} />
        </Card>
        <Card className="min-w-0">
          <div className="px-5 pt-5 pb-3">
            <h2 className="font-bold">Problems that come up most</h2>
            <p className="text-[0.8125rem] text-muted">Last 8 weeks. If reviewers often dismiss one, its check needs work. If they often confirm it, teach marketers about it.</p>
          </div>
          {rules.length === 0 ? <EmptyState title="No findings yet" /> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-y border-line text-left text-[0.8125rem] text-muted"><th className="px-5 py-2 font-semibold">Problem</th><th className="px-3 py-2 text-right font-semibold max-sm:hidden">Findings</th><th className="px-3 py-2 text-right font-semibold">Confirmed</th><th className="px-3 py-2 text-right font-semibold">Dismissed</th><th className="px-5 py-2 text-right font-semibold max-sm:hidden">Waiting</th></tr></thead>
                <tbody>
                  {rules.map((r) => (
                    <tr key={r.ruleId} className="border-b border-line last:border-0">
                      <td className="px-5 py-2.5">{r.title}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums max-sm:hidden">{r.found}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{r.confirmed}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{r.dismissed}{r.dismissedShare !== null && <span className="text-muted"> ({percent(r.dismissedShare)})</span>}</td>
                      <td className="px-5 py-2.5 text-right tabular-nums max-sm:hidden">{r.found - r.confirmed - r.dismissed}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
      {user.role === "lead" && <ResetDemo />}
    </>
  );
}
