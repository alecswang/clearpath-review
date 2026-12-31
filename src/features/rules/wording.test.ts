import { describe, expect, it } from "vitest";
import { runCodeChecks } from "@/features/precheck/code-checks";
import type { Product } from "@/lib/types";
import { fillDisclosure, STARTING_DISCLOSURES, STARTING_RATES, STARTING_RULES, wordingScope } from "./rulebook";
import { wordingFor } from "./wording";

const wording = STARTING_DISCLOSURES.map((d) => ({
  ...d,
  scope: wordingScope(d.id),
  text: Object.fromEntries(d.products.map((p) => [p, fillDisclosure(d.body, STARTING_RATES[p], p)])),
}));
const offered = (product: Product, audience: "general" | "prescreened", isAffiliate: boolean) =>
  wordingFor(wording, { product, audience, isAffiliate });

describe("approved wording", () => {
  it("offers the affiliate sentence only to affiliates, and the opt-out notice only for prescreened lists", () => {
    expect(
      offered("loan", "general", false)
        .map((w) => w.id)
        .sort(),
    ).toEqual(["approval", "loan-example"]);
    expect(offered("loan", "general", true).map((w) => w.id)).toContain("affiliate-disclosure");
    expect(offered("loan", "prescreened", false).map((w) => w.id)).toContain("prescreen-notice");
  });
  it("never offers a sentence that the checks then flag", () => {
    for (const product of ["loan", "card", "mortgage"] as const)
      for (const audience of ["general", "existing", "prescreened"] as const)
        for (const isAffiliate of [false, true])
          for (const { id, body } of wordingFor(wording, { product, audience, isAffiliate })) {
            const flagged = runCodeChecks(
              body,
              { product, audience, isAffiliate, channel: "email" },
              STARTING_RULES,
              STARTING_RATES[product],
            ).filter((f) => f.quote);
            expect(flagged, `${id} in a ${product} ad`).toEqual([]);
          }
  });
});
