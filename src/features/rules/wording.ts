import type { AssetContext, Product, RuleScope } from "@/lib/types";

export interface Wording {
  id: string;
  title: string;
  useWhen: string;
  products: Product[];
  /** Who the wording is for, taken from the rule that asks for it. */
  scope: RuleScope;
  text: Partial<Record<Product, string>>;
}

/** The approved wording that belongs in this ad. Anything else would only get flagged once it's added. */
export function wordingFor(
  wording: Wording[],
  context: Pick<AssetContext, "audience" | "isAffiliate"> & { product: Product | null },
) {
  return wording.flatMap(({ id, title, useWhen, scope, text }) => {
    const body = context.product ? text[context.product] : undefined;
    const fits = scope === "all" || (scope === "affiliate" ? context.isAffiliate : context.audience === "prescreened");
    return body && fits ? [{ id, title, useWhen, body }] : [];
  });
}
