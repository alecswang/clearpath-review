import { describe, expect, it } from "vitest";
import { splitCopy, type Mark } from "./copy-view";

const mark = (id: string, start: number, end: number): Mark => ({
  id,
  number: 1,
  start,
  end,
  severity: "high",
  status: "open",
});

describe("splitCopy", () => {
  const text = "Guaranteed approval from 7.99% today";
  it("never loses or repeats text, even when marks overlap", () => {
    const pieces = splitCopy(text, [mark("a", 0, 19), mark("b", 11, 30), mark("c", 25, 30)]);
    expect(pieces.map((p) => p.text).join("")).toBe(text);
    expect(
      pieces
        .filter((p) => p.first)
        .map((p) => p.mark!.id)
        .sort(),
    ).toEqual(["a", "b", "c"]);
  });
  it("ignores marks with no place in the copy", () => {
    expect(splitCopy(text, [{ ...mark("a", 0, 1), start: null }, mark("b", 5, 999)])).toEqual([
      { text, mark: null, first: false },
    ]);
  });
});
