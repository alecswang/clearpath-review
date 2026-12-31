import type {
  AssetStatus,
  DecisionType,
  Duration,
  FindingSource,
  FindingStatus,
  PrecheckMode,
  Severity,
} from "@/lib/types";
import { addDays, toDateString } from "@/lib/dates";
import { plural } from "@/lib/utils";
import { LOW_RISK_MAX } from "@/features/precheck/risk";

/** Starts the reason when an ad goes back to the queue because of its live page. */
export const LIVE_PAGE_REASON = "Live page issue: ";

/** Every move an asset can make. Anything not listed is refused. */
const MOVES: Record<AssetStatus, AssetStatus[]> = {
  in_review: ["approved", "changes_requested", "rejected", "withdrawn"],
  changes_requested: ["in_review", "withdrawn"],
  approved: ["in_review"],
  rejected: [],
  withdrawn: [],
};
export const canMove = (from: AssetStatus, to: AssetStatus) => MOVES[from].includes(to);

export const DECISION_STATUS: Record<DecisionType, AssetStatus> = {
  approve: "approved",
  request_changes: "changes_requested",
  reject: "rejected",
};

export interface ReviewState {
  status: AssetStatus;
  submitterId: string;
  findings: { severity: Severity; status: FindingStatus }[];
  repliesToRead: number;
  mode: PrecheckMode;
  /** The rules or rates changed after the pre-check ran. */
  outdated: boolean;
}

/** Why this person can't approve yet. An empty list means they can. */
export function approvalBlockers(state: ReviewState, reviewerId: string): string[] {
  const blockers: string[] = [];
  if (state.status !== "in_review") blockers.push("This ad isn't waiting for a decision.");
  if (state.submitterId === reviewerId) blockers.push("You submitted this ad, so someone else has to decide.");
  if (state.mode === "running") blockers.push("The pre-check is still running.");
  else if (state.outdated) blockers.push("The rules or rates changed since the pre-check. Run it again.");
  const high = state.findings.filter((f) => f.severity === "high");
  const open = high.filter((f) => f.status === "open").length;
  const confirmed = state.findings.filter((f) => f.status === "confirmed").length;
  if (open)
    blockers.push(`${plural(open, "high-severity finding")} still ${open === 1 ? "needs" : "need"} your answer.`);
  if (confirmed)
    blockers.push(
      `${plural(confirmed, "finding")} ${confirmed === 1 ? "is" : "are"} confirmed, so the copy has to change first.`,
    );
  if (state.repliesToRead)
    blockers.push(
      `${plural(state.repliesToRead, "reply", "replies")} from the submitter ${state.repliesToRead === 1 ? "is" : "are"} unread.`,
    );
  return blockers;
}

/** The queue's "No problems found" filter, and approving several at once, are only for assets with nothing left to answer and a finished pre-check. A person still approves them. */
export function isFastLane(state: ReviewState & { riskScore: number; reopened: boolean }): boolean {
  return (
    state.status === "in_review" &&
    state.mode === "full" &&
    !state.outdated &&
    !state.reopened &&
    state.riskScore <= LOW_RISK_MAX &&
    state.repliesToRead === 0 &&
    state.findings.every((f) => f.status === "dismissed")
  );
}

/** After a reviewer edits the copy: which earlier findings still stand in the way. */
export function stillBlocksAfterEdit(finding: {
  source: FindingSource;
  severity: Severity;
  status: FindingStatus;
  quote: string | null;
  stillInCopy: boolean;
}): boolean {
  if (finding.status === "dismissed" || (finding.severity !== "high" && finding.status !== "confirmed")) return false;
  // Code checks run again on the new copy, so only judgment findings are carried here.
  if (finding.source === "code") return false;
  if (finding.quote) return finding.stillInCopy;
  // Nothing to look for in the copy. Accepting the finding and then editing is the reviewer saying it's fixed.
  return finding.status === "open";
}

/** A one-time ad is finished once its launch day is over. Nobody has to review it again. Late approvals count from the approval. */
export function isFinished(
  asset: { status: AssetStatus; duration: Duration; launchDate: string | null; decidedAt: Date | null },
  now = new Date(),
): boolean {
  if (asset.status !== "approved" || asset.duration !== "once" || !asset.launchDate) return false;
  const approvedOn = asset.decidedAt ? toDateString(asset.decidedAt) : asset.launchDate;
  return (approvedOn > asset.launchDate ? approvedOn : asset.launchDate) < toDateString(now);
}

/** The days an ongoing approval can end on. It has to cover the launch, and lasts a year at most. */
export function approvalWindow(
  launchDate: string | null,
  today = toDateString(new Date()),
): { first: string; usual: string; last: string } {
  const startsLater = launchDate !== null && launchDate > today;
  const start = new Date(`${startsLater ? launchDate : today}T20:00:00Z`);
  const plus = (days: number) => toDateString(addDays(start, days));
  return { first: startsLater ? launchDate : plus(1), usual: plus(180), last: plus(365) };
}
