import { describe, expect, it } from "vitest";
import { runCodeChecks } from "@/features/precheck/code-checks";
import { fillDisclosure, STARTING_DISCLOSURES, STARTING_RATES, STARTING_RULES } from "@/features/rules/rulebook";
import type { Product } from "@/lib/types";
import { addWording } from "./add-wording";

const wording = (id: string, product: Product, rates = STARTING_RATES[product]) => ({ id, body: fillDisclosure(STARTING_DISCLOSURES.find((d) => d.id === id)!.body, rates, product) });
const ids = (text: string, product: Product, rates = STARTING_RATES[product]) => runCodeChecks(text, { product, channel: "email", audience: "general", isAffiliate: false }, STARTING_RULES, rates).map((f) => f.ruleId);

describe("addWording", () => {
  it("clears an intro rate finding by replacing the line", () => {
    for (const ad of ["0% intro APR. Apply today.", "Introductory offer: 0% on balance transfers. No annual fee.", "New card!\n0% APR for everyone. 0% interest. Apply today."]) {
      expect(ids(ad, "card").length, ad).toBeGreaterThan(0);
      const { copy, did } = addWording(ad, wording("card-intro", "card"));
      expect(ids(copy, "card"), copy).toEqual([]);
      expect(did).toContain("intro rate");
    }
  });
  it("keeps the rest of the ad when it completes the intro rate", () => {
    const add = (ad: string) => addWording(ad, wording("card-intro", "card"));
    const full = "0% intro APR for 15 months, then 19.99% to 29.99% variable APR";
    expect(add("Subject: 0% APR for 15 months\n\nGet 0% APR for 15 months, plus 2% cash back on every purchase. Apply today.").copy).toBe(`Subject: ${full}\n\nGet ${full}, plus 2% cash back on every purchase. Apply today.\n\n$0 annual fee.`);
    expect(add("- 0% APR on purchases for 18 months\n- No annual fee").copy).toBe("- 0% intro APR on purchases for 15 months, then 19.99% to 29.99% variable APR\n- No annual fee");
    expect(add("Earn 2% cash back and pay 0% APR for 15 months! Apply now.").copy).toContain(`Earn 2% cash back and pay ${full}! Apply now.`);
  });
  it("doesn't add wording the ad already has", () => {
    for (const [id, product] of [["card-intro", "card"], ["card-terms", "card"], ["affiliate-disclosure", "loan"]] as const) {
      const once = addWording("The ad.", wording(id, product)).copy;
      expect(addWording(once, wording(id, product))).toMatchObject({ copy: once, changed: false });
    }
  });
  it("puts who pays for the ad first and the rest last", () => {
    expect(addWording("The ad.", wording("affiliate-disclosure", "loan")).copy).toMatch(/link\.\n\nThe ad\.$/);
    expect(addWording("The ad.", wording("approval", "loan")).copy).toMatch(/^The ad\.\n\nNot all/);
  });
});

describe("the representative example", () => {
  it("keeps to the rate sheet when rates change", () => {
    expect(wording("loan-example", "loan").body).toContain("a $10,000 loan with a 36-month term and a 14.99% APR has 36 monthly payments of $346.60");
    expect(wording("mortgage-example", "mortgage").body).toContain("a $300,000 loan with a 30-year term and a 6.75% APR has 360 monthly payments of $1,945.79");
    const rates = { ...STARTING_RATES.loan, aprMin: 16, amountMin: 12_000 };
    const { body } = wording("loan-example", "loan", rates);
    expect(body).toContain("$12,000 loan with a 36-month term and a 16% APR");
    expect(ids(body, "loan", rates)).toEqual([]);
  });
});
