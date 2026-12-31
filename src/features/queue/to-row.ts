import "server-only";
import { describeDue, formatDate } from "@/lib/dates";
import { CHANNEL_LABEL, PRODUCT_LABEL } from "@/lib/types";
import type { AssetListItem } from "./queries";
import type { QueueRow } from "./queue-board";

export function toRow(item: AssetListItem, userId: string): QueueRow {
  const { asset, openFindings } = item;
  const waiting = asset.status === "in_review";
  const now = new Date();
  return {
    id: asset.id,
    rev: asset.rev,
    title: asset.title,
    product: asset.product,
    productLabel: PRODUCT_LABEL[asset.product],
    channelLabel: CHANNEL_LABEL[asset.channel],
    submitter: item.submitterName,
    affiliate: item.affiliateName,
    reviewer: item.reviewerName,
    duration: item.asset.duration,
    launchDate: asset.launchDate,
    body: item.body,
    mine: asset.reviewerId === userId,
    status: asset.status,
    version: asset.currentVersion,
    risk: asset.riskScore,
    riskReasons: asset.riskReasons,
    high: openFindings.high,
    otherFindings: openFindings.medium + openFindings.low,
    replies: item.replies,
    mode: item.precheck.mode,
    outdated: item.precheck.outdated,
    reopened: asset.reopenedReason !== null,
    fastLane: item.fastLane && asset.submitterId !== userId,
    when: waiting && asset.dueAt ? describeDue(asset.dueAt, now) : asset.decidedAt ? formatDate(asset.decidedAt) : "",
    overdue: waiting && asset.dueAt !== null && asset.dueAt < now,
  };
}
