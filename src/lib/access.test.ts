import { describe, expect, it } from "vitest";
import { canView } from "./access";

const asset = { submitterId: "nina", affiliateId: "loanscout" };

describe("canView", () => {
  it("keeps affiliates out of each other's ads", () => {
    expect(canView({ id: "nina", role: "affiliate", affiliateId: "loanscout" }, asset)).toBe(true);
    expect(canView({ id: "omar", role: "affiliate", affiliateId: "cardwise" }, asset)).toBe(false);
    expect(canView({ id: "omar", role: "affiliate", affiliateId: null }, { ...asset, affiliateId: null })).toBe(false);
  });
  it("limits marketers to their own work and lets reviewers see all", () => {
    expect(canView({ id: "maya", role: "marketer", affiliateId: null }, asset)).toBe(false);
    expect(
      canView({ id: "maya", role: "marketer", affiliateId: null }, { submitterId: "maya", affiliateId: null }),
    ).toBe(true);
    expect(canView({ id: "dana", role: "reviewer", affiliateId: null }, asset)).toBe(true);
  });
});
