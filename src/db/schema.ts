import { sql } from "drizzle-orm";
import {
  bigserial,
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type {
  AssetStatus,
  Audience,
  Channel,
  DecisionType,
  Duration,
  FindingSource,
  FindingStatus,
  PrecheckMode,
  Product,
  RateSheetTerms,
  RiskReason,
  Role,
  RuleParams,
  RuleScope,
  Severity,
} from "@/lib/types";

const id = () => uuid("id").primaryKey().defaultRandom();
const at = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const createdAt = () => at("created_at").notNull().defaultNow();

export const affiliates = pgTable("affiliates", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  website: text("website").notNull(),
  createdAt: createdAt(),
});

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  title: text("title").notNull(),
  role: text("role").$type<Role>().notNull(),
  affiliateId: text("affiliate_id").references(() => affiliates.id),
  /** Reviewers only. New ads aren't assigned to someone who is away. */
  takesAds: boolean("takes_ads").notNull().default(true),
});

export const uploads = pgTable("uploads", {
  id: id(),
  ownerId: text("owner_id")
    .notNull()
    .references(() => users.id),
  storageKey: text("storage_key").notNull(),
  sha256: text("sha256").notNull(),
  fileName: text("file_name").notNull(),
  mimeType: text("mime_type").notNull(),
  size: integer("size").notNull(),
  createdAt: createdAt(),
});

export const assets = pgTable(
  "assets",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    product: text("product").$type<Product>().notNull(),
    channel: text("channel").$type<Channel>().notNull(),
    audience: text("audience").$type<Audience>().notNull(),
    affiliateId: text("affiliate_id").references(() => affiliates.id),
    submitterId: text("submitter_id")
      .notNull()
      .references(() => users.id),
    reviewerId: text("reviewer_id").references(() => users.id),
    status: text("status").$type<AssetStatus>().notNull(),
    launchDate: date("launch_date", { mode: "string" }),
    /** A one-time ad is finished after its launch date. An ongoing ad needs an end date and another review. */
    duration: text("duration").$type<Duration>().notNull().default("ongoing"),
    /** Why the ad can't wait for a normal review. Asked only when the launch is close. */
    rushReason: text("rush_reason"),
    dueAt: at("due_at"),
    currentVersion: integer("current_version").notNull().default(1),
    approvedVersion: integer("approved_version"),
    expiresAt: date("expires_at", { mode: "string" }),
    riskScore: integer("risk_score").notNull().default(0),
    riskReasons: jsonb("risk_reasons").$type<RiskReason[]>().notNull().default([]),
    reopenedReason: text("reopened_reason"),
    submittedAt: at("submitted_at").notNull(),
    /** When the current round of review started. Moves forward on each resubmission or reopening. */
    roundStartedAt: at("round_started_at").notNull(),
    decidedAt: at("decided_at"),
    /** Increases on every state change. A stale value means someone else acted first. */
    rev: integer("rev").notNull().default(1),
    isSample: boolean("is_sample").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index("assets_status_idx").on(t.status, t.dueAt), index("assets_submitter_idx").on(t.submitterId)],
);

export const versions = pgTable(
  "versions",
  {
    id: id(),
    assetId: text("asset_id")
      .notNull()
      .references(() => assets.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    body: text("body").notNull(),
    sourceUrl: text("source_url"),
    uploadId: uuid("upload_id").references(() => uploads.id),
    changeNote: text("change_note"),
    /** SHA-256 of the copy and the uploaded file. An approval covers this exact content and nothing else. */
    fingerprint: text("fingerprint").notNull(),
    createdById: text("created_by_id")
      .notNull()
      .references(() => users.id),
    submittedAt: at("submitted_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("versions_asset_number_idx").on(t.assetId, t.number)],
);

export const prechecks = pgTable(
  "prechecks",
  {
    id: id(),
    versionId: uuid("version_id")
      .notNull()
      .references(() => versions.id, { onDelete: "cascade" }),
    mode: text("mode").$type<PrecheckMode>().notNull(),
    reason: text("reason"),
    model: text("model"),
    rulebookVersion: integer("rulebook_version").notNull(),
    rateSheetVersion: integer("rate_sheet_version").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("prechecks_version_idx").on(t.versionId, t.createdAt)],
);

export const findings = pgTable(
  "findings",
  {
    id: id(),
    assetId: text("asset_id")
      .notNull()
      .references(() => assets.id, { onDelete: "cascade" }),
    versionNumber: integer("version_number").notNull(),
    ruleId: text("rule_id").notNull(),
    source: text("source").$type<FindingSource>().notNull(),
    severity: text("severity").$type<Severity>().notNull(),
    quote: text("quote"),
    start: integer("start"),
    end: integer("end"),
    fromImage: boolean("from_image").notNull().default(false),
    explanation: text("explanation").notNull(),
    suggestion: text("suggestion"),
    status: text("status").$type<FindingStatus>().notNull().default("open"),
    /** True when the same problem was already on the previous version. */
    carriedOver: boolean("carried_over").notNull().default(false),
    dismissReason: text("dismiss_reason"),
    handledById: text("handled_by_id").references(() => users.id),
    handledAt: at("handled_at"),
    createdAt: createdAt(),
  },
  (t) => [index("findings_asset_idx").on(t.assetId, t.versionNumber), index("findings_rule_idx").on(t.ruleId)],
);

export const comments = pgTable(
  "comments",
  {
    id: id(),
    assetId: text("asset_id")
      .notNull()
      .references(() => assets.id, { onDelete: "cascade" }),
    versionNumber: integer("version_number").notNull(),
    authorId: text("author_id")
      .notNull()
      .references(() => users.id),
    body: text("body").notNull(),
    internal: boolean("internal").notNull().default(false),
    /** Set on submitter comments until a reviewer marks them read. Approval waits for this. */
    needsReview: boolean("needs_review").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index("comments_asset_idx").on(t.assetId)],
);

export const decisions = pgTable(
  "decisions",
  {
    id: id(),
    assetId: text("asset_id")
      .notNull()
      .references(() => assets.id, { onDelete: "cascade" }),
    versionNumber: integer("version_number").notNull(),
    reviewerId: text("reviewer_id")
      .notNull()
      .references(() => users.id),
    type: text("type").$type<DecisionType>().notNull(),
    note: text("note"),
    /** Copied from the version at the moment of the decision. */
    fingerprint: text("fingerprint").notNull(),
    reviewerEdited: boolean("reviewer_edited").notNull().default(false),
    /** When this round of review started. Used for time to decision. */
    roundStartedAt: at("round_started_at").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("decisions_asset_idx").on(t.assetId), index("decisions_created_idx").on(t.createdAt)],
);

export const rules = pgTable("rules", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  /** The title of a finding under this rule, such as "Promises approval". */
  problem: text("problem").notNull(),
  description: text("description").notNull(),
  products: text("products").array().$type<Product[]>().notNull(),
  scope: text("scope").$type<RuleScope>().notNull(),
  kind: text("kind").$type<"code" | "ai">().notNull(),
  checkName: text("check_name"),
  params: jsonb("params").$type<RuleParams>().notNull().default({}),
  severity: text("severity").$type<Severity>().notNull(),
  basis: text("basis").$type<"law" | "policy">().notNull(),
  citation: text("citation").notNull(),
  citationUrl: text("citation_url"),
  suggestion: text("suggestion").notNull(),
  /** Approved wording that fixes this problem. It's added to the suggestion with today's rates. */
  wordingId: text("wording_id"),
  enabled: boolean("enabled").notNull().default(true),
  version: integer("version").notNull().default(1),
  /** The rulebook version this rule last changed in. */
  changedIn: integer("changed_in").notNull().default(1),
  updatedAt: at("updated_at").notNull().defaultNow(),
});

export const disclosures = pgTable("disclosures", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  products: text("products").array().$type<Product[]>().notNull(),
  body: text("body").notNull(),
  useWhen: text("use_when").notNull(),
});

/** One row per change. The highest version for a product is the one in force. */
export const rateSheets = pgTable(
  "rate_sheets",
  {
    id: id(),
    product: text("product").$type<Product>().notNull(),
    version: integer("version").notNull(),
    terms: jsonb("terms").$type<RateSheetTerms>().notNull(),
    changedById: text("changed_by_id").references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("rate_sheets_product_version_idx").on(t.product, t.version)],
);

/** Single row: which rules and rates are in force, and how long reviews may take. */
export const settings = pgTable("settings", {
  id: integer("id").primaryKey().default(1),
  rulebookVersion: integer("rulebook_version").notNull().default(1),
  rateSheetVersion: integer("rate_sheet_version").notNull().default(1),
  /** See ReviewTimes. */
  reviewDays: integer("review_days").notNull().default(3),
  reopenedDays: integer("reopened_days").notNull().default(1),
  shortestHours: integer("shortest_hours").notNull().default(4),
});

export const placements = pgTable(
  "placements",
  {
    id: id(),
    assetId: text("asset_id")
      .notNull()
      .references(() => assets.id, { onDelete: "cascade" }),
    affiliateId: text("affiliate_id")
      .notNull()
      .references(() => affiliates.id),
    url: text("url").notNull(),
    lastStatus: text("last_status")
      .$type<"never" | "match" | "accepted" | "changed" | "unreachable">()
      .notNull()
      .default("never"),
    lastScannedAt: at("last_scanned_at"),
    /** Set when a reviewer stops watching. The row stays, because its past issues count toward the dashboard. */
    removedAt: at("removed_at"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("placements_asset_url_idx").on(t.assetId, t.url)],
);

export const issues = pgTable(
  "issues",
  {
    id: id(),
    placementId: uuid("placement_id")
      .notNull()
      .references(() => placements.id, { onDelete: "cascade" }),
    assetId: text("asset_id")
      .notNull()
      .references(() => assets.id, { onDelete: "cascade" }),
    kind: text("kind").$type<"changed" | "unreachable">().notNull(),
    summary: text("summary").notNull(),
    liveText: text("live_text"),
    /** Approved sentences that weren't on the live page. */
    missing: text("missing").array().notNull().default([]),
    /** Problems the pre-check found in the live copy that were not in the approved copy. */
    violations: jsonb("violations")
      .$type<{ ruleId: string; severity: Severity; quote: string | null; explanation: string }[]>()
      .notNull()
      .default([]),
    status: text("status").$type<"open" | "resolved">().notNull().default("open"),
    resolution: text("resolution"),
    resolvedById: text("resolved_by_id").references(() => users.id),
    resolvedAt: at("resolved_at"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("issues_one_open_idx")
      .on(t.placementId)
      .where(sql`${t.status} = 'open'`),
    index("issues_asset_idx").on(t.assetId),
  ],
);

/** The audit trail. A database trigger refuses updates and deletes. */
export const events = pgTable(
  "events",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    assetId: text("asset_id"),
    actorId: text("actor_id"),
    actorName: text("actor_name").notNull(),
    type: text("type").notNull(),
    summary: text("summary").notNull(),
    data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
    /** Internal events are hidden from marketers and affiliates. */
    internal: boolean("internal").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index("events_asset_idx").on(t.assetId, t.id)],
);

/** Stand-in affiliate websites, so the live page scan can be tried without a real affiliate. */
export const samplePages = pgTable("sample_pages", {
  slug: text("slug").primaryKey(),
  siteName: text("site_name").notNull(),
  headline: text("headline").notNull(),
  approvedBody: text("approved_body").notNull(),
  changedBody: text("changed_body").notNull(),
  showChanged: boolean("show_changed").notNull().default(false),
});

export const notifications = pgTable(
  "notifications",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    text: text("text").notNull(),
    href: text("href").notNull(),
    readAt: at("read_at"),
    createdAt: createdAt(),
  },
  (t) => [index("notifications_user_idx").on(t.userId, t.createdAt)],
);

export const aiCache = pgTable("ai_cache", {
  key: text("key").primaryKey(),
  result: jsonb("result").notNull(),
  createdAt: createdAt(),
});

/** Claude calls per day. The visitor "*" row holds the total for everyone. */
export const aiUsage = pgTable(
  "ai_usage",
  {
    day: date("day", { mode: "string" }).notNull(),
    visitor: text("visitor").notNull(),
    calls: integer("calls").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.day, t.visitor] })],
);
