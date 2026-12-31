import { describe, expect, it } from "vitest";
import type { AssetContext } from "@/lib/types";
import { riskLevel, scoreRisk } from "./risk";

const loan: AssetContext = { product: "loan", channel: "email", audience: "general", isAffiliate: false };

describe("scoreRisk", () => {
  it("scores a clean loan ad at zero", () => {
    expect(scoreRisk("Check your rate.", loan, [], "full")).toEqual({ score: 0, reasons: [] });
  });
  it("adds points for each reason, and the reasons sum to the score", () => {
    const { score, reasons } = scoreRisk(
      "8.99% APR",
      { ...loan, product: "mortgage", isAffiliate: true },
      [{ severity: "high", status: "open" }],
      "code_only",
    );
    expect(score).toBe(65);
    expect(reasons.reduce((sum, r) => sum + r.points, 0)).toBe(score);
    expect(riskLevel(score)).toBe("high");
  });
  it("ignores dismissed findings", () => {
    expect(scoreRisk("Hi", loan, [{ severity: "high", status: "dismissed" }], "full").score).toBe(0);
  });
});
