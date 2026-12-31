import { describe, expect, it } from "vitest";
import type { FindingDraft } from "@/lib/types";
import { fixedFindings, mergeFindings, type EarlierFinding } from "./compare";

const draft = (over: Partial<FindingDraft>): FindingDraft => ({
  ruleId: "R1",
  source: "code",
  severity: "high",
  quote: "act now",
  start: 0,
  end: 7,
  fromImage: false,
  explanation: "",
  suggestion: null,
  ...over,
});
const earlier = (over: Partial<EarlierFinding>): EarlierFinding => ({
  ...draft({}),
  status: "open",
  dismissReason: null,
  ...over,
});

describe("mergeFindings", () => {
  it("asks again when a dismissed code finding gets worse", () => {
    const old = [
      earlier({
        source: "code",
        quote: null,
        explanation: "Missing how to opt out.",
        status: "dismissed",
        dismissReason: "It's on the envelope",
      }),
    ];
    expect(
      mergeFindings(old, [draft({ source: "code", quote: null, explanation: "Missing how to opt out." })], "x", true)[0]
        .status,
    ).toBe("dismissed");
    expect(
      mergeFindings(
        old,
        [draft({ source: "code", quote: null, explanation: "Missing how to opt out and a toll-free number." })],
        "x",
        true,
      )[0].status,
    ).toBe("open");
  });
  it("marks a repeated problem as carried over and a new one as new", () => {
    const merged = mergeFindings([earlier({})], [draft({}), draft({ ruleId: "R2" })], "act now", true);
    expect(merged.map((f) => [f.ruleId, f.carriedOver])).toEqual([
      ["R1", true],
      ["R2", false],
    ]);
  });
  it("keeps a dismissal only while the words are the same", () => {
    const old = [earlier({ status: "dismissed", dismissReason: "Has a real end date" })];
    expect(mergeFindings(old, [draft({})], "act now", true)[0]).toMatchObject({
      status: "dismissed",
      dismissReason: "Has a real end date",
    });
    expect(mergeFindings(old, [draft({ quote: "hurry" })], "hurry", true)[0]).toMatchObject({
      status: "open",
      carriedOver: false,
    });
  });
  it("drops a code finding the new copy no longer has", () => {
    expect(mergeFindings([earlier({})], [], "clean copy", true)).toEqual([]);
  });
  it("keeps Claude's finding while its words remain, even if Claude doesn't repeat it", () => {
    const old = [earlier({ source: "ai", quote: "nobody is turned down" })];
    expect(mergeFindings(old, [], "Nobody is turned down here.", true)).toHaveLength(1);
    expect(mergeFindings(old, [], "Not everyone qualifies.", true)).toHaveLength(0);
  });
  it("keeps a finding with no quote until something can clear it", () => {
    const fromClaude = [earlier({ source: "ai", quote: null })];
    expect(mergeFindings(fromClaude, [], "copy", false)).toHaveLength(1);
    expect(mergeFindings(fromClaude, [], "copy", true)).toHaveLength(0);
    expect(mergeFindings([earlier({ source: "reviewer", quote: null })], [], "copy", true)).toHaveLength(1);
  });
});

describe("fixedFindings", () => {
  it("lists real problems that are gone", () => {
    const old = [earlier({}), earlier({ ruleId: "R2" }), earlier({ ruleId: "R3", status: "dismissed" })];
    expect(fixedFindings(old, [draft({ quote: "hurry" })]).map((f) => f.ruleId)).toEqual(["R2"]);
  });
});
