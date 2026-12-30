import card from "@rulebook/card.json";
import disclosureData from "@rulebook/disclosures.json";
import loan from "@rulebook/loan.json";
import mortgage from "@rulebook/mortgage.json";
import rateSheetData from "@rulebook/rate-sheet.json";
import shared from "@rulebook/shared.json";
import type { Product, RateSheetTerms, Rule } from "@/lib/types";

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

/** Fills placeholders such as {aprMin} with today's numbers. */
export function fillDisclosure(body: string, terms: RateSheetTerms): string {
  return body.replace(/\{(\w+)\}/g, (whole, key: string) => {
    const value = terms[key as keyof RateSheetTerms];
    return value === undefined ? whole : String(value);
  });
}
