import { describe, expect, it } from "vitest";
import {
  assetsInViolation,
  backlogByAge,
  median,
  overdueShare,
  periodMetrics,
  repeatProblems,
  ruleQuality,
  weeklyDecisions,
  type DecisionRow,
} from "./metrics";

const now = new Date("2026-12-30T12:00:00Z");
const ago = (hours: number) => new Date(now.getTime() - hours * 3_600_000);
const row = (over: Partial<DecisionRow>): DecisionRow => ({
  assetId: "A",
  reviewerId: "dana",
  type: "approve",
  versionNumber: 1,
  reviewerEdited: false,
  roundStartedAt: ago(10),
  createdAt: ago(5),
  ...over,
});

describe("metrics", () => {
  it("finds the median", () => {
    expect(median([])).toBeNull();
    expect(median([9, 1, 5])).toBe(5);
    expect(median([1, 3])).toBe(2);
  });
  it("measures a period", () => {
    const rows = [
      row({}),
      row({ assetId: "B", type: "request_changes", createdAt: ago(8) }),
      row({ assetId: "B", versionNumber: 2, createdAt: ago(2), roundStartedAt: ago(3), reviewerId: "lee" }),
      row({ assetId: "C", reviewerEdited: true, versionNumber: 2 }),
      row({ assetId: "OLD", createdAt: ago(24 * 20) }),
    ];
    const m = periodMetrics(rows, ago(24 * 14), now);
    expect(m.decisions).toBe(4);
    expect(m.perReviewerPerWeek).toBe(1);
    expect(m.medianHours).toBe(3.5);
    expect(m.firstPassRate).toBeCloseTo(1 / 3);
    expect(m.versionsPerApproval).toBeCloseTo(5 / 3);
  });
  it("has no rates when nothing happened", () => {
    expect(periodMetrics([], ago(24), now)).toMatchObject({
      decisions: 0,
      medianHours: null,
      firstPassRate: null,
      versionsPerApproval: null,
    });
  });
  it("groups weeks and backlog ages without gaps", () => {
    expect(weeklyDecisions([row({}), row({ createdAt: ago(24 * 8) })], now, 3).map((w) => w.decisions)).toEqual([
      0, 1, 1,
    ]);
    expect(
      backlogByAge(
        [ago(1), ago(24), ago(80), ago(400)].map((roundStartedAt) => ({ roundStartedAt })),
        now,
      ).map((b) => b.count),
    ).toEqual([1, 1, 1, 1]);
  });
  it("counts overdue assets, later violations and dismissals", () => {
    expect(overdueShare([{ dueAt: ago(1) }, { dueAt: ago(-1) }], now)).toBe(0.5);
    expect(
      assetsInViolation(
        [
          { assetId: "A", createdAt: ago(5) },
          { assetId: "A", createdAt: ago(9) },
          { assetId: "B", createdAt: ago(30) },
        ],
        ago(24),
        now,
      ),
    ).toBe(1);
    expect(
      ruleQuality([
        { ruleId: "R", status: "dismissed", inQueue: true },
        { ruleId: "R", status: "confirmed", inQueue: true },
        { ruleId: "R", status: "open", inQueue: true },
        { ruleId: "R", status: "open", inQueue: false },
      ])[0],
    ).toMatchObject({ found: 3, waiting: 1, dismissedShare: 0.5 });
  });
});

describe("repeatProblems", () => {
  it("puts whoever is sent back most first, with the problem they repeat", () => {
    const by = (who: string, ...types: ("approve" | "request_changes")[]) => types.map((type) => ({ who, type }));
    const rows = repeatProblems(
      [
        ...by("Maya", "approve", "approve", "request_changes"),
        ...by("LoanScout", "request_changes", "request_changes", "approve"),
        ...by("New", "request_changes"),
      ],
      [
        { who: "LoanScout", ruleId: "A" },
        { who: "LoanScout", ruleId: "B" },
        { who: "LoanScout", ruleId: "B" },
      ],
    );
    expect(rows.map((r) => r.who)).toEqual(["LoanScout", "Maya"]);
    expect(rows[0]).toMatchObject({ decisions: 3, topRule: { id: "B", count: 2 } });
    expect(rows[1].topRule).toBeNull();
  });
});
