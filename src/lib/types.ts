export type Role = "marketer" | "affiliate" | "reviewer" | "lead";
export type Product = "loan" | "card" | "mortgage";
export type Channel = "email" | "landing_page" | "social" | "display" | "direct_mail" | "sms";
export type Audience = "general" | "existing" | "prescreened";
export type AssetStatus = "in_review" | "changes_requested" | "approved" | "rejected" | "withdrawn";
export type DecisionType = "approve" | "request_changes" | "reject";
export type Severity = "high" | "medium" | "low";
export type FindingSource = "code" | "ai" | "reviewer";
export type FindingStatus = "open" | "confirmed" | "dismissed";
/** "full" means code checks and Claude both finished. Claude is still working on "running", and didn't finish on "code_only". */
export type PrecheckMode = "full" | "code_only" | "running";
export type RuleScope = "all" | "affiliate" | "prescreened";

export interface RiskReason {
  label: string;
  points: number;
}

/** Used by phrase rules, which a compliance lead can edit in the app. */
export interface RuleParams {
  phrases?: string[];
}

export interface RateSheetTerms {
  aprMin: number;
  aprMax: number;
  amountMin?: number;
  amountMax?: number;
  termMinMonths?: number;
  termMaxMonths?: number;
  originationFeeMin?: number;
  originationFeeMax?: number;
  annualFee?: number;
  introApr?: number;
  introMonths?: number;
}

export interface Rule {
  id: string;
  title: string;
  problem: string;
  description: string;
  products: Product[];
  scope: RuleScope;
  kind: "code" | "ai";
  checkName: string | null;
  params: RuleParams;
  severity: Severity;
  basis: "law" | "policy";
  citation: string;
  citationUrl: string | null;
  suggestion: string;
  wordingId: string | null;
  enabled: boolean;
}

/** What a check needs to know about an asset besides its text. */
export interface AssetContext {
  product: Product;
  channel: Channel;
  audience: Audience;
  isAffiliate: boolean;
}

/** A finding before it is saved. */
export interface FindingDraft {
  ruleId: string;
  source: FindingSource;
  severity: Severity;
  quote: string | null;
  start: number | null;
  end: number | null;
  fromImage: boolean;
  explanation: string;
  suggestion: string | null;
}

export const PRODUCT_LABEL: Record<Product, string> = {
  loan: "Personal loan",
  card: "Credit card",
  mortgage: "Mortgage prequalification",
};

export const CHANNEL_LABEL: Record<Channel, string> = {
  email: "Email",
  landing_page: "Landing page",
  social: "Social post",
  display: "Display ad",
  direct_mail: "Direct mail",
  sms: "Text message",
};

export type Duration = "once" | "ongoing";

export const DURATION_LABEL: Record<Duration, string> = {
  once: "One time",
  ongoing: "Ongoing",
};

/** The usual answer for each place an ad runs. The submitter and the reviewer can both change it. */
export const USUAL_DURATION: Record<Channel, Duration> = {
  email: "once",
  social: "once",
  direct_mail: "once",
  sms: "once",
  landing_page: "ongoing",
  display: "ongoing",
};

export const AUDIENCE_LABEL: Record<Audience, string> = {
  general: "General public",
  existing: "Existing customers",
  prescreened: "Prescreened list",
};

export const STATUS_LABEL: Record<AssetStatus, string> = {
  in_review: "In review",
  changes_requested: "Changes requested",
  approved: "Approved",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
};

export const ROLE_LABEL: Record<Role, string> = {
  marketer: "Marketer",
  affiliate: "Affiliate",
  reviewer: "Reviewer",
  lead: "Compliance lead",
};

export const SEVERITY_ORDER: Record<Severity, number> = { high: 0, medium: 1, low: 2 };
