import type { Metadata } from "next";
import { buttonStyle } from "@/components/ui/button-style";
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
const shortDate = (date: Date) =>
  new Intl.DateTimeFormat("en-US", { month: "numeric", day: "numeric", timeZone: "America/Los_Angeles" }).format(date);

export default async function DashboardPage() {
  const user = await requirePageUser(["reviewer", "lead"]);
  const { current, previous, weeks, overdue, backlog, violations, rules, submitters } = await getDashboard();
  return (
    <>
      <PageHeader
        title="Dashboard"
        action={
          <a href="/api/audit" className={buttonStyle()} download>
            Export audit trail
          </a>
        }
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,5fr)]">
        <Card data-tour="throughput" className="flex flex-col *:flex-1 *:content-center">
          <Stat
            main
            label="Decisions per reviewer per week"
            value={oneDecimal(current.perReviewerPerWeek)}
            change={compare(current.perReviewerPerWeek, previous.perReviewerPerWeek, oneDecimal, true)}
          />
          <div className="border-t border-line">
            <Stat
              label="Approved ads found in violation, last 4 weeks"
              value={String(violations.current)}
              change={compare(violations.current, violations.previous, String, false)}
            />
          </div>
        </Card>
        <Card className="min-w-0 p-5 pb-12">
          <h2 className="mb-4 font-bold">Decisions each week, last 8 weeks</h2>
          <ColumnChart data={weeks.map((w) => ({ label: shortDate(w.from), value: w.decisions }))} />
        </Card>
      </div>

      <h2 className="mt-8 mb-3 text-lg font-bold">Last 4 weeks</h2>
      <Card className="grid divide-line max-lg:divide-y sm:grid-cols-2 lg:grid-cols-4 lg:divide-x">
        <Stat
          label="Median time to decision"
          value={show(current.medianHours, time)}
          change={compare(current.medianHours, previous.medianHours, time, false)}
        />
        <Stat
          label="Approved on the first try"
          value={show(current.firstPassRate, percent)}
          change={compare(current.firstPassRate, previous.firstPassRate, percent, true)}
        />
        <Stat
          label="Versions per approval"
          value={show(current.versionsPerApproval, oneDecimal)}
          change={compare(current.versionsPerApproval, previous.versionsPerApproval, oneDecimal, false)}
        />
        <Stat label="Overdue right now" value={show(overdue, percent)} />
      </Card>

      <div className="mt-8 grid grid-cols-1 gap-5">
        <Card className="min-w-0 p-5">
          <h2 className="mb-4 font-bold">How long the queue has waited</h2>
          <BarList data={backlog.map((b) => ({ label: b.label, value: b.count }))} />
        </Card>
        <Card className="min-w-0">
          <div className="px-5 pt-5 pb-3">
            <h2 className="font-bold">Most common problems, last 8 weeks</h2>
          </div>
          {rules.length === 0 ? (
            <EmptyState title="No findings yet" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-y border-line text-left text-[0.8125rem] text-muted">
                    <th className="px-5 py-2 font-semibold">Problem</th>
                    <th className="px-3 py-2 text-right font-semibold max-sm:hidden">Findings</th>
                    <th className="px-3 py-2 text-right font-semibold">Confirmed</th>
                    <th className="px-3 py-2 text-right font-semibold">Dismissed</th>
                    <th className="px-5 py-2 text-right font-semibold max-sm:hidden">Waiting</th>
                  </tr>
                </thead>
                <tbody>
                  {rules.map((r) => (
                    <tr key={r.ruleId} className="border-b border-line last:border-0">
                      <td className="px-5 py-2.5">{r.title}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums max-sm:hidden">{r.found}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{r.confirmed}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {r.dismissed}
                        {r.dismissedShare !== null && (
                          <span className="text-muted"> ({percent(r.dismissedShare)})</span>
                        )}
                      </td>
                      <td className="px-5 py-2.5 text-right tabular-nums max-sm:hidden">{r.waiting}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        {submitters.length > 0 && (
          <Card className="min-w-0">
            <h2 className="px-5 pt-5 pb-3 font-bold">Sent back most often, last 8 weeks</h2>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-y border-line text-left text-[0.8125rem] text-muted">
                  <th className="px-5 py-2 font-semibold sm:w-[28%]">Submitter</th>
                  <th className="px-3 py-2 font-semibold sm:w-[38%]">Repeated problem</th>
                  <th className="px-3 py-2 text-right font-semibold max-sm:hidden">Decisions</th>
                  <th className="px-5 py-2 text-right font-semibold">Sent back</th>
                </tr>
              </thead>
              <tbody>
                {submitters.map((s) => (
                  <tr key={s.who} className="border-b border-line last:border-0">
                    <td className="px-5 py-2.5">{s.who}</td>
                    <td className="px-3 py-2.5">
                      {s.topProblem && s.topProblem.count > 1 ? (
                        `${s.topProblem.title} (${s.topProblem.count})`
                      ) : (
                        <span className="text-muted">None</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums max-sm:hidden">{s.decisions}</td>
                    <td className="px-5 py-2.5 text-right tabular-nums">{percent(s.sentBack)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </div>
      {user.role === "lead" && <ResetDemo />}
    </>
  );
}
