import { describe, expect, it } from "vitest";
import { runCodeChecks } from "@/features/precheck/code-checks";
import { fillDisclosure, STARTING_DISCLOSURES, STARTING_RATES, STARTING_RULES } from "@/features/rules/rulebook";
import type { Product } from "@/lib/types";
import { addWording } from "./add-wording";

const wording = (id: string, product: Product, rates = STARTING_RATES[product]) => ({
  id,
  body: fillDisclosure(STARTING_DISCLOSURES.find((d) => d.id === id)!.body, rates, product),
});
const ids = (text: string, product: Product, rates = STARTING_RATES[product]) =>
  runCodeChecks(
    text,
    { product, channel: "email", audience: "general", isAffiliate: false },
    STARTING_RULES,
    rates,
  ).map((f) => f.ruleId);

describe("addWording", () => {
  it("clears an intro rate finding by replacing the line", () => {
    for (const ad of [
      "0% intro APR. Apply today.",
      "Introductory offer: 0% on balance transfers. No annual fee.",
      "New card!\n0% APR for everyone. 0% interest. Apply today.",
    ]) {
      expect(ids(ad, "card").length, ad).toBeGreaterThan(0);
      const { copy, did } = addWording(ad, wording("card-intro", "card"));
      expect(ids(copy, "card"), copy).toEqual([]);
      expect(did).toContain("intro rate");
    }
  });
  it("adds what the intro rate is missing and leaves the marketer's sentences whole", () => {
    const later = "After that, 19.99% to 29.99% variable APR.";
    const cases: [string, string][] = [
      [
        "Subject: 0% APR for 15 months\n\nGet 0% APR for 15 months, plus 2% cash back on every purchase. Apply today.",
        `Subject: 0% intro APR for 15 months. ${later}\n\nGet 0% intro APR for 15 months, plus 2% cash back on every purchase. ${later} Apply today.\n\n$0 annual fee.`,
      ],
      [
        "- 0% APR on purchases for 15 months\n- No annual fee",
        `- 0% intro APR on purchases for 15 months. ${later}\n- No annual fee`,
      ],
      ["Our intro APR is 0% for 15 months.", `Our intro APR is 0% for 15 months. ${later}\n\n$0 annual fee.`],
      [
        "0% intro APR on purchases for your first 15 months!",
        `0% intro APR on purchases for your first 15 months! ${later}\n\n$0 annual fee.`,
      ],
      ["0% APR (intro) for 15 months.", `0% APR (intro) for 15 months. ${later}\n\n$0 annual fee.`],
      [
        "0% interest on balance transfers. No annual fee.",
        `0% intro APR on balance transfers. The intro period is 15 months. ${later} No annual fee.`,
      ],
      [
        "0% intro APR for 15 months. Then 19.99%-29.99% variable APR.",
        "0% intro APR for 15 months. Then 19.99%-29.99% variable APR.\n\n$0 annual fee.",
      ],
    ];
    for (const [ad, expected] of cases) {
      const { copy } = addWording(ad, wording("card-intro", "card"));
      expect(copy).toBe(expected);
      expect(ids(copy, "card"), copy).toEqual([]);
      expect(addWording(copy, wording("card-intro", "card")).changed, copy).toBe(false);
    }
  });
  it("updates wording from before a rate change", () => {
    const loan = { ...STARTING_RATES.loan, aprMin: 9.49 };
    const card = { ...STARTING_RATES.card, aprMin: 21.24, introMonths: 12 };
    const cases: [string, Product, typeof loan | typeof card, string][] = [
      ["loan-example", "loan", loan, `Check your rate.\n\n${wording("loan-example", "loan").body}`],
      ["card-terms", "card", card, `Meet the card. ${wording("card-terms", "card").body}`],
      ["card-intro", "card", card, wording("card-intro", "card").body],
      [
        "card-intro",
        "card",
        card,
        addWording("Get 0% APR for 12 months. Apply today.", wording("card-intro", "card")).copy,
      ],
    ];
    for (const [id, product, rates, ad] of cases) {
      expect(ids(ad, product, rates).length, ad).toBeGreaterThan(0);
      const { copy, did } = addWording(ad, wording(id, product, rates));
      expect(did).toBe("Updated the old numbers in your copy.");
      expect(ids(copy, product, rates), copy).toEqual([]);
      expect(addWording(copy, wording(id, product, rates)).changed, copy).toBe(false);
    }
    const old = addWording(
      "0% intro APR for 15 months. Then 19.99%-29.99% variable APR. No annual fee.",
      wording("card-intro", "card", card),
    );
    expect(old.copy).toBe("0% intro APR for 12 months. Then 21.24% to 29.99% variable APR. No annual fee.");
    expect(ids(old.copy, "card", card)).toEqual([]);
  });
  it("leaves the marketer's own example and fee alone", () => {
    const own = "Example: a $20,000 loan with a 48-month term and a 12.99% APR has 48 monthly payments of $536.45.";
    expect(addWording(own, wording("loan-example", "loan")).copy).toMatch(
      /^Example: a \$20,000 loan .* \$536\.45\.\n\nAPRs range from/,
    );
    expect(addWording("No annual fee.", wording("card-terms", "card")).copy).toBe(
      "No annual fee.\n\n19.99% to 29.99% variable APR, based on your creditworthiness.",
    );
  });
  it("adds only the sentences that are missing", () => {
    expect(addWording("Check your rate. Not all applicants will be approved.", wording("approval", "loan")).copy).toBe(
      "Check your rate. Not all applicants will be approved.\n\nTerms apply.",
    );
  });
  it("doesn't add wording the ad already has", () => {
    for (const [id, product] of [
      ["card-intro", "card"],
      ["card-terms", "card"],
      ["affiliate-disclosure", "loan"],
    ] as const) {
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
    expect(wording("loan-example", "loan").body).toContain(
      "a $10,000 loan with a 36-month term and a 14.99% APR has 36 monthly payments of $346.60",
    );
    expect(wording("mortgage-example", "mortgage").body).toContain(
      "a $300,000 loan with a 30-year term and a 6.75% APR has 360 monthly payments of $1,945.79",
    );
    const rates = { ...STARTING_RATES.loan, aprMin: 16, amountMin: 12_000 };
    const { body } = wording("loan-example", "loan", rates);
    expect(body).toContain("$12,000 loan with a 36-month term and a 16% APR");
    expect(ids(body, "loan", rates)).toEqual([]);
  });
});
