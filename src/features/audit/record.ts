import "server-only";
import type { Transaction } from "@/db/client";
import { events, notifications } from "@/db/schema";

export interface Actor {
  id: string | null;
  name: string;
}
export const SYSTEM: Actor = { id: null, name: "ClearPath Review" };

export type EventType =
  | "submitted"
  | "imported"
  | "resubmitted"
  | "withdrawn"
  | "claimed"
  | "released"
  | "assigned"
  | "commented"
  | "finding_confirmed"
  | "finding_dismissed"
  | "finding_reopened"
  | "finding_added"
  | "approved"
  | "changes_requested"
  | "rejected"
  | "reopened"
  | "placement_added"
  | "placement_removed"
  | "issue_opened"
  | "issue_resolved"
  | "rule_added"
  | "rule_changed"
  | "rates_changed"
  | "review_times_changed"
  | "reviewer_available"
  | "reviewer_away";

/** Adds a line to the audit trail. Always called inside the transaction that makes the change. */
export async function record(
  tx: Transaction,
  event: {
    actor: Actor;
    type: EventType;
    summary: string;
    assetId?: string;
    data?: Record<string, unknown>;
    internal?: boolean;
  },
): Promise<void> {
  await tx.insert(events).values({
    assetId: event.assetId ?? null,
    actorId: event.actor.id,
    actorName: event.actor.name,
    type: event.type,
    summary: event.summary,
    data: event.data ?? {},
    internal: event.internal ?? false,
  });
}

export async function notify(tx: Transaction, userIds: (string | null)[], text: string, href: string): Promise<void> {
  const ids = [...new Set(userIds.filter((id): id is string => id !== null))];
  if (ids.length) await tx.insert(notifications).values(ids.map((userId) => ({ userId, text, href })));
}
