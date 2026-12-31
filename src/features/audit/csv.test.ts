import { describe, expect, it } from "vitest";
import { auditCsv } from "./csv";

describe("auditCsv", () => {
  it("stops text from running as a formula in Excel", () => {
    const csv = auditCsv([
      {
        id: 1,
        createdAt: new Date(0),
        actorName: "Dana",
        assetId: "CP-1",
        type: "commented",
        summary: "=HYPERLINK(1)",
        data: {},
      },
    ]);
    expect(csv).toContain("'=HYPERLINK(1)");
  });
});
