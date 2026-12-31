import { describe, expect, it } from "vitest";
import { compareText } from "./compare-text";

const before = (from: string, to: string) =>
  compareText(from, to)
    .filter((p) => !p.added)
    .map((p) => p.value)
    .join("");
const after = (from: string, to: string) =>
  compareText(from, to)
    .filter((p) => !p.removed)
    .map((p) => p.value)
    .join("");

describe("compareText", () => {
  it("marks single words when a sentence barely changed", () => {
    const parts = compareText("Rates start at 8.99% APR today.", "Rates start at 9.49% APR today.");
    expect(parts.find((p) => p.removed)?.value).toContain("8.99");
    expect(parts.some((p) => !p.added && !p.removed && p.value.includes("APR today"))).toBe(true);
  });
  it("shows a rewritten sentence whole", () => {
    const parts = compareText(
      "Borrow for 60 months. Apply now.",
      "Example: a $10,000 loan with a 36-month term. Apply now.",
    );
    expect(parts.map((p) => [p.value.trim(), Boolean(p.removed), Boolean(p.added)])).toEqual([
      ["Borrow for 60 months.", true, false],
      ["Example: a $10,000 loan with a 36-month term.", false, true],
      ["Apply now.", false, false],
    ]);
  });
  it("never loses text", () => {
    for (const [a, b] of [
      ["One.\n\nTwo! Three", "One. Two?\nFour"],
      ["", "New."],
      ["...", "Hi"],
      ["  a  b ", "a b"],
    ]) {
      expect(before(a, b)).toBe(a);
      expect(after(a, b)).toBe(b);
    }
  });
});
