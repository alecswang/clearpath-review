import "server-only";
import { asc } from "drizzle-orm";
import { db } from "@/db/client";
import { disclosures } from "@/db/schema";
import type { Product } from "@/lib/types";
import { fillDisclosure, wordingScope } from "./rulebook";
import { currentRates } from "./service";
import type { Wording } from "./wording";

/** Approved wording with today's rates filled in, for each product it applies to. */
export async function approvedWording(): Promise<Wording[]> {
  const [rows, rates] = await Promise.all([
    db.select().from(disclosures).orderBy(asc(disclosures.title)),
    currentRates(),
  ]);
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    useWhen: row.useWhen,
    products: row.products,
    scope: wordingScope(row.id),
    text: Object.fromEntries(
      row.products.map((product) => [product, fillDisclosure(row.body, rates[product].terms, product)]),
    ) as Partial<Record<Product, string>>,
  }));
}
