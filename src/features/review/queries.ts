import "server-only";
import { and, asc, eq, inArray } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db/client";
import {
  affiliates,
  assets,
  comments,
  decisions,
  events,
  findings,
  rules,
  uploads,
  users,
  versions,
} from "@/db/schema";
import { listPlacements } from "@/features/affiliates/queries";
import { fixedFindings } from "@/features/precheck/compare";
import { precheckStates } from "@/features/precheck/service";
import { canView } from "@/lib/access";
import { isReviewer, type CurrentUser } from "@/lib/session";
import { SEVERITY_ORDER } from "@/lib/types";

export async function getAssetDetail(id: string, user: CurrentUser) {
  const submitter = alias(users, "submitter");
  const reviewer = alias(users, "reviewer");
  const [row] = await db
    .select({
      asset: assets,
      submitterName: submitter.name,
      reviewerName: reviewer.name,
      affiliateName: affiliates.name,
    })
    .from(assets)
    .innerJoin(submitter, eq(submitter.id, assets.submitterId))
    .leftJoin(reviewer, eq(reviewer.id, assets.reviewerId))
    .leftJoin(affiliates, eq(affiliates.id, assets.affiliateId))
    .where(eq(assets.id, id));
  if (!row || !canView(user, row.asset)) return null;
  const { asset } = row;
  const reviewing = isReviewer(user);

  const [versionRows, findingRows, commentRows, eventRows, decidedRows, ruleRows, checks, pages] = await Promise.all([
    db
      .select({ version: versions, upload: uploads })
      .from(versions)
      .leftJoin(uploads, eq(uploads.id, versions.uploadId))
      .where(eq(versions.assetId, id))
      .orderBy(asc(versions.number)),
    db
      .select()
      .from(findings)
      .where(
        and(
          eq(findings.assetId, id),
          inArray(findings.versionNumber, [asset.currentVersion, asset.currentVersion - 1]),
        ),
      ),
    db
      .select({ comment: comments, author: users.name })
      .from(comments)
      .innerJoin(users, eq(users.id, comments.authorId))
      .where(eq(comments.assetId, id))
      .orderBy(asc(comments.createdAt)),
    db.select().from(events).where(eq(events.assetId, id)).orderBy(asc(events.id)),
    db
      .select({ decision: decisions, by: users.name })
      .from(decisions)
      .innerJoin(users, eq(users.id, decisions.reviewerId))
      .where(eq(decisions.assetId, id))
      .orderBy(asc(decisions.createdAt)),
    db.select().from(rules),
    precheckStates([id]),
    listPlacements(id),
  ]);

  const decided = decidedRows.map(({ decision, by }) => ({ ...decision, by }));
  const ruleById = new Map(ruleRows.map((rule) => [rule.id, rule]));
  const withRule = (f: (typeof findingRows)[number]) => {
    const rule = ruleById.get(f.ruleId);
    return {
      ...f,
      ruleTitle: rule?.problem ?? f.ruleId,
      ruleDescription: rule?.description ?? "",
      citation: rule?.citation ?? "",
      citationUrl: rule?.citationUrl ?? null,
      basis: rule?.basis ?? "policy",
    };
  };
  const inReadingOrder = (a: (typeof findingRows)[number], b: (typeof findingRows)[number]) =>
    SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] ||
    (a.start ?? Infinity) - (b.start ?? Infinity) ||
    a.id.localeCompare(b.id);

  const current = findingRows.filter((f) => f.versionNumber === asset.currentVersion).sort(inReadingOrder);
  const earlier = findingRows.filter((f) => f.versionNumber === asset.currentVersion - 1).sort(inReadingOrder);
  // Marketers and affiliates see a finding only once a reviewer has confirmed it and sent a decision in this round of review.
  const answered =
    asset.status !== "in_review" &&
    decided.some((d) => d.versionNumber === asset.currentVersion && d.createdAt >= asset.roundStartedAt);
  const visible = reviewing ? current : !answered ? [] : current.filter((f) => f.status === "confirmed");

  return {
    ...row,
    reviewing,
    versions: versionRows.map(({ version, upload }) => ({
      ...version,
      file: upload && { id: upload.id, name: upload.fileName, mimeType: upload.mimeType },
    })),
    findings: visible.map(withRule),
    fixed: reviewing ? fixedFindings(earlier, current).map(withRule) : [],
    comments: commentRows
      .filter((c) => reviewing || !c.comment.internal)
      .map(({ comment, author }) => ({ ...comment, author })),
    events: eventRows.filter((e) => reviewing || !e.internal),
    decisions: decided,
    rules: reviewing
      ? ruleRows
          .filter((r) => r.enabled && r.products.includes(asset.product))
          .map((r) => ({ id: r.id, title: r.problem }))
      : [],
    precheck: checks.get(id) ?? {
      mode: "code_only" as const,
      reason: null,
      createdAt: asset.createdAt,
      outdated: false,
    },
    placements: pages,
  };
}

type AssetDetail = NonNullable<Awaited<ReturnType<typeof getAssetDetail>>>;
export type FindingView = AssetDetail["findings"][number];
