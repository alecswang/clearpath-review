import { notAllowedLive } from "@/features/affiliates/scan";
import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { buttonStyle } from "@/components/ui/button-style";
import { LivePage, WatchPage } from "@/features/affiliates/live-pages";
import { HistoryList } from "@/features/audit/history-list";
import { NextVersionForm } from "@/features/intake/next-version-form";
import { listReviewers } from "@/features/queue/queries";
import { RiskScore } from "@/features/queue/risk-score";
import { AddFinding } from "@/features/review/add-finding";
import { Comments } from "@/features/review/comments";
import { DecisionBar } from "@/features/review/decision-bar";
import { draftFeedback } from "@/features/review/feedback";
import { BackToQueue, CopyText, ReviewerPicker, SendBack, Withdraw } from "@/features/review/header-actions";
import { PrecheckStatus } from "@/features/review/precheck-status";
import { reviewTimes } from "@/features/review/workflow";
import { getAssetDetail } from "@/features/review/queries";
import { ReviewerFeedback } from "@/features/review/reviewer-feedback";
import { ReviewWorkspace } from "@/features/review/review-workspace";
import { approvalWindow, approvalBlockers, isFinished, LIVE_PAGE_REASON } from "@/features/review/rules-of-review";
import { VersionCompare } from "@/features/review/version-compare";
import { daysUntil, describeAge, describeDue, formatDate, today } from "@/lib/dates";
import { requirePageUser } from "@/lib/session";
import { AUDIENCE_LABEL, CHANNEL_LABEL, DURATION_LABEL, PRODUCT_LABEL } from "@/lib/types";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Ad" };
export const maxDuration = 300;

const backLink = "mb-3 inline-flex items-center gap-1 text-sm font-semibold text-accent hover:underline";

const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <div>
    <dt className="text-xs text-muted">{label}</dt>
    <dd className="flex min-h-7 items-center text-sm font-semibold">{children}</dd>
  </div>
);

export default async function AssetPage({ params, searchParams }: PageProps<"/assets/[id]">) {
  const user = await requirePageUser();
  const [detail, times] = await Promise.all([getAssetDetail((await params).id, user), reviewTimes()]);
  if (!detail) notFound();
  const { asset, reviewing, versions, findings, precheck } = detail;
  const version = versions.find((v) => v.number === asset.currentVersion)!;
  const previous = versions.find((v) => v.number === asset.currentVersion - 1);
  const underReview = asset.status === "in_review";
  const canAnswer = reviewing && underReview;
  const closed = asset.status === "rejected" || asset.status === "withdrawn";
  const lastDecision = detail.decisions.at(-1);
  const overdue = underReview && asset.dueAt !== null && asset.dueAt < new Date();
  const now = new Date();

  const unread = detail.comments.filter((c) => c.needsReview).length;
  const confirmed = findings.filter((f) => f.status === "confirmed");
  const blockers = canAnswer
    ? approvalBlockers(
        {
          status: asset.status,
          submitterId: asset.submitterId,
          findings,
          repliesToRead: unread,
          mode: precheck.mode,
          outdated: precheck.outdated,
        },
        user.id,
      )
    : [];
  const mayRevise = !reviewing && asset.status === "changes_requested";
  // A live page notification leads to a tab in there.
  const openHistory = (await searchParams).show === "pages";
  const reviewers = canAnswer ? await listReviewers() : [];
  const lastRequest = detail.decisions.findLast(
    (d) => d.type === "request_changes" && d.versionNumber === asset.currentVersion - 1,
  );
  const stillThere = findings.filter((f) => f.carriedOver && f.status !== "dismissed").length;
  const pageIssues = detail.placements.flatMap(({ issue }) => (issue?.kind === "changed" ? [issue] : []));
  const wrongPages = pageIssues.length;
  const one = wrongPages === 1;
  // After a rate change a page can say exactly what was approved and still be wrong.
  const pageProblem = `${one ? "A live page" : `${wrongPages} live pages`} ${
    notAllowedLive(asset)
      ? `still ${one ? "shows" : "show"} this ad.`
      : pageIssues.some((issue) => issue.wording)
        ? `${one ? "doesn't" : "don't"} match the copy you approved.`
        : `${one ? "breaks" : "break"} today's rules or rates.`
  }`;
  // One strip says it all when the ad came back because of that page.
  const sentBackForPage = canAnswer && wrongPages > 0 && Boolean(asset.reopenedReason?.startsWith(LIVE_PAGE_REASON));
  const finished = isFinished(asset);

  const pages = asset.affiliateId && asset.approvedVersion && (
    <div>
      {detail.placements.length === 0 && <p className="mb-4 text-sm">No live pages added yet.</p>}
      <div className="divide-y divide-line">
        {detail.placements.map(({ placement, issue }) => (
          <LivePage
            key={placement.id}
            canAct={reviewing}
            adStatus={asset.status}
            page={{
              id: placement.id,
              url: placement.url,
              status: placement.lastStatus,
              scanned: placement.lastScannedAt && describeAge(placement.lastScannedAt),
              issue,
            }}
          />
        ))}
      </div>
      {asset.status === "approved" && (
        <div className="mt-4 border-t border-line pt-4">
          <WatchPage assets={[{ id: asset.id, title: asset.title }]} />
        </div>
      )}
    </div>
  );
  const changes = previous && <VersionCompare from={previous} to={version} />;
  const commentViews = detail.comments.map((c) => ({
    id: c.id,
    author: c.author,
    body: c.body,
    internal: c.internal,
    needsReview: c.needsReview,
    age: describeAge(c.createdAt),
  }));

  const expiry = approvalWindow(asset.launchDate);
  const workspace = (
    <ReviewWorkspace
      key={`${asset.id}-${asset.currentVersion}`}
      body={version.body}
      file={version.file}
      findings={findings}
      fixed={detail.fixed}
      canAnswer={canAnswer}
      listFindings={!mayRevise}
      multipleVersions={asset.currentVersion > 1}
      findingsTitle={reviewing ? "Findings" : "Marked by the reviewer"}
      findingsEmpty={
        reviewing
          ? underReview
            ? precheck.mode === "code_only" && !precheck.outdated
              ? "The code checks found nothing"
              : ""
            : "No findings on this version"
          : ""
      }
      status={
        canAnswer && (
          <PrecheckStatus
            assetId={asset.id}
            mode={precheck.mode}
            reason={precheck.reason}
            outdated={precheck.outdated}
            count={findings.length}
            canRun
          />
        )
      }
      addFinding={canAnswer && <AddFinding assetId={asset.id} rules={detail.rules} />}
      changes={changes}
      pages={pages}
      history={<HistoryList events={detail.events} versions={versions} />}
      below={!mayRevise && <Comments assetId={asset.id} comments={commentViews} reviewing={reviewing} />}
    />
  );
  return (
    <>
      {reviewing ? (
        <BackToQueue className={backLink}>
          <ArrowLeft className="size-4" aria-hidden /> Queue
        </BackToQueue>
      ) : (
        <Link href="/assets" className={backLink}>
          <ArrowLeft className="size-4" aria-hidden /> My ads
        </Link>
      )}
      <header className="mb-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="min-w-0 text-2xl font-bold tracking-tight wrap-anywhere">{asset.title}</h1>
            <StatusBadge status={asset.status} />
            {asset.currentVersion > 1 && <Badge>Version {asset.currentVersion}</Badge>}
          </div>
          {reviewing && asset.status === "approved" && <SendBack assetId={asset.id} />}
          {!reviewing && (underReview || asset.status === "changes_requested") && (
            <Withdraw assetId={asset.id} rev={asset.rev} />
          )}
          {!reviewing && (asset.status === "approved" || closed) && (
            <div className="flex flex-wrap gap-2">
              {asset.status === "approved" && !finished && !version.file && <CopyText text={version.body} />}
              <Link href={`/submit?from=${asset.id}`} className={buttonStyle()}>
                Start a new ad from this
              </Link>
            </div>
          )}
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 sm:flex sm:flex-wrap sm:gap-x-8">
          {canAnswer && (
            <Fact label="Risk">
              <RiskScore score={asset.riskScore} reasons={asset.riskReasons} pending={precheck.mode === "running"} />
            </Fact>
          )}
          {underReview && asset.dueAt && (
            <Fact label="Decision due">
              <span className={cn(overdue && "text-high")}>{describeDue(asset.dueAt, now)}</span>
            </Fact>
          )}
          {asset.launchDate && <Fact label="Launch">{formatDate(asset.launchDate)}</Fact>}
          <Fact label="How long it runs">{DURATION_LABEL[asset.duration]}</Fact>
          <Fact label="Product">{PRODUCT_LABEL[asset.product]}</Fact>
          <Fact label="Where it runs">{CHANNEL_LABEL[asset.channel]}</Fact>
          <Fact label="Who sees it">{AUDIENCE_LABEL[asset.audience]}</Fact>
          <Fact label="Submitted by">
            {detail.submitterName}
            {detail.affiliateName && ` (${detail.affiliateName})`}
          </Fact>
          {canAnswer ? (
            <Fact label="Reviewer">
              <ReviewerPicker
                assetId={asset.id}
                reviewerId={asset.reviewerId}
                reviewers={reviewers.filter((r) => r.id !== asset.submitterId)}
                userId={user.id}
              />
            </Fact>
          ) : (
            detail.reviewerName && <Fact label="Reviewer">{detail.reviewerName}</Fact>
          )}
          {asset.status === "approved" && asset.expiresAt && (
            <Fact label="OK to use until">
              <span className={cn(daysUntil(asset.expiresAt) <= 14 && "text-medium")}>
                {formatDate(asset.expiresAt)}
              </span>
            </Fact>
          )}
        </dl>
        {asset.reopenedReason && !sentBackForPage && (
          <p className="mt-3 rounded-md bg-medium-soft px-4 py-2.5 text-sm">
            <strong>Back in the queue.</strong> {asset.reopenedReason}
          </p>
        )}
        {canAnswer && wrongPages > 0 && (
          <p className="mt-3 rounded-md bg-high-soft px-4 py-2.5 text-sm">
            <strong>{pageProblem}</strong> See the Live pages tab before you decide.
            {sentBackForPage && ` ${asset.reopenedReason!.replace(LIVE_PAGE_REASON, "Reason given: ")}`}
          </p>
        )}
        {asset.rushReason && underReview && (
          <p className="mt-3 rounded-md bg-medium-soft px-4 py-2.5 text-sm">
            <strong>Why it can&apos;t wait:</strong> {asset.rushReason}
          </p>
        )}
        {version.changeNote && underReview && (
          <p className="mt-3 rounded-md bg-accent-soft px-4 py-2.5 text-sm">
            <strong>What changed:</strong> {version.changeNote}
          </p>
        )}
        {canAnswer && lastRequest?.note && (
          <details className="mt-3 rounded-md border border-line bg-surface px-4 py-2.5 text-sm">
            <summary className="cursor-pointer font-semibold">
              Changes requested on version {lastRequest.versionNumber}
              {detail.fixed.length + stillThere > 0 && `: ${detail.fixed.length} fixed, ${stillThere} still there`}
            </summary>
            <p className="mt-2 whitespace-pre-wrap">{lastRequest.note}</p>
          </details>
        )}
        {!underReview && !mayRevise && lastDecision?.note && (
          <div className="mt-3 rounded-md border border-line bg-surface px-4 py-3 text-sm">
            <strong>{lastDecision.by} wrote:</strong>
            <p className="mt-1 whitespace-pre-wrap">{lastDecision.note}</p>
          </div>
        )}
        {!reviewing && underReview && (
          <p className="mt-3 rounded-md bg-accent-soft px-4 py-2.5 text-sm">
            {detail.reviewerName ? `${detail.reviewerName} is reviewing your ad.` : "Your ad is in the queue."}{" "}
            You&apos;ll get a notification when there&apos;s a decision or a question.
          </p>
        )}
        {!reviewing && finished && (
          <p className="mt-3 rounded-md bg-accent-soft px-4 py-2.5 text-sm">
            <strong>This one-time ad has already run.</strong> To use it again, start a new ad from it.
          </p>
        )}
        {!reviewing && asset.status === "approved" && lastDecision?.reviewerEdited && (
          <p className="mt-3 rounded-md bg-good-soft px-4 py-2.5 text-sm">
            <strong>Approved with edits.</strong> Use this version. Open &ldquo;What changed&rdquo; to see the edits.
          </p>
        )}
      </header>

      {mayRevise && (
        <div className="mb-8">
          <NextVersionForm
            reviewDays={times.reviewDays}
            assetId={asset.id}
            rev={asset.rev}
            nextNumber={asset.currentVersion + 1}
            minDate={today()}
            // A launch date that has passed starts empty, so the submitter picks a new one.
            details={{
              duration: asset.duration,
              title: asset.title,
              product: asset.product,
              channel: asset.channel,
              audience: asset.audience,
              launchDate: asset.launchDate && daysUntil(asset.launchDate) >= 0 ? asset.launchDate : "",
            }}
            copy={{
              body: version.body,
              sourceUrl: version.sourceUrl,
              uploadId: version.uploadId,
              fileName: version.file?.name ?? null,
            }}
            feedback={
              <ReviewerFeedback
                from={lastDecision?.by ?? "the reviewer"}
                // The drafted message repeats the list below it, so it only shows once someone changed it.
                note={lastDecision?.note === draftFeedback(findings) ? "" : (lastDecision?.note ?? "")}
                toFix={findings}
                comments={<Comments assetId={asset.id} comments={commentViews} reviewing={false} inside />}
              />
            }
          />
        </div>
      )}

      {mayRevise ? (
        <details id="past-version" open={openHistory} className="scroll-mt-20 rounded-lg border border-line bg-surface">
          <summary className="cursor-pointer px-4 py-3 font-bold">Version {asset.currentVersion} and history</summary>
          <div className="border-t border-line">{workspace}</div>
        </details>
      ) : (
        workspace
      )}

      {canAnswer && (
        <DecisionBar
          key={`decide-${asset.id}-${asset.currentVersion}`}
          assetId={asset.id}
          rev={asset.rev}
          version={asset.currentVersion}
          body={version.body}
          isFile={version.file !== null}
          blockers={blockers}
          openOther={findings.filter((f) => f.status === "open" && f.severity !== "high").length}
          hasReplies={unread > 0}
          confirmed={confirmed.map((f) => f.id)}
          toFix={findings
            .filter((f) => f.status !== "dismissed")
            .map((f) => ({ id: f.id, title: f.ruleTitle, explanation: f.explanation, suggestion: f.suggestion }))}
          feedback={draftFeedback(confirmed)}
          defaultExpiry={expiry.usual}
          minExpiry={expiry.first}
          maxExpiry={expiry.last}
          duration={asset.duration}
          ownWork={asset.submitterId === user.id}
        />
      )}
    </>
  );
}
