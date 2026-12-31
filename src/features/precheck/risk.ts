import type { AssetContext, FindingStatus, PrecheckMode, RiskReason, Severity } from "@/lib/types";
import { plural } from "@/lib/utils";
import { paymentAmounts, rateMentions } from "./terms";

export const LOW_RISK_MAX = 20;
const MEDIUM_RISK_MAX = 50;
export type RiskLevel = "low" | "medium" | "high";
export const riskLevel = (score: number): RiskLevel =>
  score <= LOW_RISK_MAX ? "low" : score <= MEDIUM_RISK_MAX ? "medium" : "high";

/** Adds up points for things that make an ad more likely to cause harm. Every point has a reason a reviewer can read. */
export function scoreRisk(
  text: string,
  context: AssetContext,
  findings: { severity: Severity; status: FindingStatus }[],
  mode: PrecheckMode,
): { score: number; reasons: RiskReason[] } {
  const reasons: RiskReason[] = [];
  const active = findings.filter((f) => f.status !== "dismissed");
  const count = (severity: Severity) => active.filter((f) => f.severity === severity).length;

  if (count("high"))
    reasons.push({ label: plural(count("high"), "high-severity finding"), points: Math.min(60, 30 * count("high")) });
  if (count("medium"))
    reasons.push({
      label: plural(count("medium"), "medium-severity finding"),
      points: Math.min(20, 10 * count("medium")),
    });
  if (count("low"))
    reasons.push({ label: plural(count("low"), "low-severity finding"), points: Math.min(6, 3 * count("low")) });
  if (mode === "code_only") reasons.push({ label: "Claude hasn't checked it", points: 10 });
  if (context.product === "mortgage") reasons.push({ label: "Mortgage ad", points: 10 });
  if (context.isAffiliate) reasons.push({ label: "Published by an affiliate", points: 10 });
  if (context.audience === "prescreened") reasons.push({ label: "Prescreened list", points: 10 });
  if (rateMentions(text).length || paymentAmounts(text).length)
    reasons.push({ label: "States a rate or payment", points: 5 });

  return {
    score: Math.min(
      100,
      reasons.reduce((sum, r) => sum + r.points, 0),
    ),
    reasons,
  };
}
