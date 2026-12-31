import { describe, expect, it } from "vitest";
import {
  approvalWindow,
  approvalBlockers,
  canMove,
  isFastLane,
  isFinished,
  stillBlocksAfterEdit,
  type ReviewState,
} from "./rules-of-review";

const clean: ReviewState = {
  status: "in_review",
  submitterId: "maya",
  findings: [],
  repliesToRead: 0,
  mode: "full",
  outdated: false,
};
const fast = { ...clean, riskScore: 0, outdated: false, reopened: false };

describe("asset moves", () => {
  it("allows the normal path and refuses the rest", () => {
    expect(canMove("in_review", "approved")).toBe(true);
    expect(canMove("changes_requested", "in_review")).toBe(true);
    expect(canMove("changes_requested", "approved")).toBe(false);
    expect(canMove("rejected", "in_review")).toBe(false);
    expect(canMove("changes_requested", "withdrawn")).toBe(true);
    expect(canMove("approved", "withdrawn")).toBe(false);
  });
});

describe("approvalBlockers", () => {
  it("lets a clean asset through", () => expect(approvalBlockers(clean, "dana")).toEqual([]));
  it("asks for a new pre-check after the rules or rates change", () =>
    expect(approvalBlockers({ ...clean, outdated: true }, "dana")).toHaveLength(1));
  it("stops people deciding on their own work", () => expect(approvalBlockers(clean, "maya")).toHaveLength(1));
  it("waits for high-severity findings, replies and the pre-check", () => {
    const state: ReviewState = {
      ...clean,
      findings: [
        { severity: "high", status: "open" },
        { severity: "high", status: "confirmed" },
        { severity: "medium", status: "open" },
      ],
      repliesToRead: 2,
      mode: "running",
    };
    expect(approvalBlockers(state, "dana")).toHaveLength(4);
  });
  it("accepts dismissed findings", () => {
    expect(approvalBlockers({ ...clean, findings: [{ severity: "high", status: "dismissed" }] }, "dana")).toEqual([]);
  });
});

describe("isFastLane", () => {
  it("takes clean, low-risk, fully checked assets", () => expect(isFastLane(fast)).toBe(true));
  it("refuses anything uncertain", () => {
    expect(isFastLane({ ...fast, mode: "code_only" })).toBe(false);
    expect(isFastLane({ ...fast, outdated: true })).toBe(false);
    expect(isFastLane({ ...fast, reopened: true })).toBe(false);
    expect(isFastLane({ ...fast, riskScore: 21 })).toBe(false);
    expect(isFastLane({ ...fast, findings: [{ severity: "low", status: "open" }] })).toBe(false);
  });
});

describe("confirmed findings", () => {
  it("block approval at any severity until they're fixed or dismissed", () => {
    expect(approvalBlockers({ ...clean, findings: [{ severity: "low", status: "confirmed" }] }, "dana")).toHaveLength(
      1,
    );
    expect(approvalBlockers({ ...clean, findings: [{ severity: "medium", status: "open" }] }, "dana")).toEqual([]);
  });
});

describe("stillBlocksAfterEdit", () => {
  const finding = {
    source: "ai" as const,
    severity: "high" as const,
    status: "confirmed" as const,
    quote: "nobody is turned down",
    stillInCopy: true,
  };
  it("blocks while the words remain", () => expect(stillBlocksAfterEdit(finding)).toBe(true));
  it("clears once they're gone", () => expect(stillBlocksAfterEdit({ ...finding, stillInCopy: false })).toBe(false));
  it("needs an answer when there are no words to look for", () => {
    expect(stillBlocksAfterEdit({ ...finding, quote: null, status: "open" })).toBe(true);
    expect(stillBlocksAfterEdit({ ...finding, quote: null })).toBe(false);
  });
});

describe("isFinished", () => {
  const now = new Date("2027-01-10T20:00:00Z");
  const sent = {
    status: "approved" as const,
    duration: "once" as const,
    launchDate: "2027-01-09",
    decidedAt: new Date("2027-01-05T20:00:00Z"),
  };
  it("is true the day after a one-time ad launches", () => {
    expect(isFinished(sent, now)).toBe(true);
    expect(isFinished({ ...sent, launchDate: "2027-01-10" }, now)).toBe(false);
  });
  it("counts from the approval when that came after the launch date", () =>
    expect(isFinished({ ...sent, decidedAt: now }, now)).toBe(false));
  it("is never true for ongoing or unapproved ads", () => {
    expect(isFinished({ ...sent, duration: "ongoing" }, now)).toBe(false);
    expect(isFinished({ ...sent, status: "in_review" }, now)).toBe(false);
  });
});

describe("approvalWindow", () => {
  it("covers the launch and lasts up to a year from then", () => {
    expect(approvalWindow(null, "2026-12-30")).toEqual({
      first: "2026-12-31",
      usual: "2027-06-28",
      last: "2027-12-30",
    });
    expect(approvalWindow("2026-12-01", "2026-12-30").first).toBe("2026-12-31");
    expect(approvalWindow("2027-01-06", "2026-12-30")).toMatchObject({ first: "2027-01-06", last: "2028-01-06" });
  });
});
