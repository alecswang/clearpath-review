import card from "@rulebook/card.json";
import disclosureData from "@rulebook/disclosures.json";
import loan from "@rulebook/loan.json";
import mortgage from "@rulebook/mortgage.json";
import rateSheetData from "@rulebook/rate-sheet.json";
import shared from "@rulebook/shared.json";
import { dollarsAndCents, monthlyPayment } from "@/lib/loan-math";
import type { Product, RateSheetTerms, Rule, RuleScope } from "@/lib/types";

/** The rules, disclosures and rates the app starts with. The live copies are in the database. */
export const STARTING_RULES = [...shared, ...loan, ...card, ...mortgage] as Rule[];
export const STARTING_RATES = rateSheetData as Record<Product, RateSheetTerms>;
export const STARTING_DISCLOSURES = disclosureData as {
  id: string;
  title: string;
  products: Product[];
  useWhen: string;
  body: string;
}[];

/** Who a piece of wording is for. The rule that asks for it decides. */
export const wordingScope = (id: string): RuleScope =>
  STARTING_RULES.find((rule) => rule.wordingId === id)?.scope ?? "all";

/** A typical loan for each product's example. */
const EXAMPLES: Partial<Record<Product, { amount: number; months: number; apr: number }>> = {
  loan: { amount: 10_000, months: 36, apr: 14.99 },
  mortgage: { amount: 300_000, months: 360, apr: 6.75 },
};
const within = (value: number, min = -Infinity, max = Infinity) => Math.min(Math.max(value, min), max);

/** The example's numbers. They move with the rate sheet, so the example never shows a loan ClearPath doesn't offer. */
function exampleNumbers(product: Product, terms: RateSheetTerms): Record<string, string> {
  const example = EXAMPLES[product];
  if (!example) return {};
  const amount = within(example.amount, terms.amountMin, terms.amountMax);
  const months = within(example.months, terms.termMinMonths, terms.termMaxMonths);
  const apr = within(example.apr, terms.aprMin, terms.aprMax);
  return {
    exampleAmount: `$${amount.toLocaleString("en-US")}`,
    exampleMonths: String(months),
    exampleYears: String(Math.round((months / 12) * 10) / 10),
    exampleApr: String(apr),
    examplePayment: dollarsAndCents(monthlyPayment(amount, apr, months)),
  };
}

/** Fills placeholders such as {aprMin} with today's numbers. */
export function fillDisclosure(body: string, terms: RateSheetTerms, product: Product): string {
  const values: Record<string, string | number | undefined> = { ...terms, ...exampleNumbers(product, terms) };
  return body.replace(/\{(\w+)\}/g, (whole, key: string) => String(values[key] ?? whole));
}
