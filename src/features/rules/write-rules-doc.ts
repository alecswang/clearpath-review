import { writeFile } from "node:fs/promises";
import { PRODUCT_LABEL, type Product, type Rule } from "@/lib/types";
import { STARTING_RULES } from "./rulebook";

/** Writes docs/4-rules.md from rulebook/, so the doc can't drift from the rules. Run: npm run docs:rules */
const SCOPE: Record<Rule["scope"], string> = {
  all: "",
  affiliate: " Affiliate ads only.",
  prescreened: " Prescreened lists only.",
};

const table = (rules: Rule[]) =>
  [
    "| Rule | What it says | Severity | Checked by | Source |",
    "|---|---|---|---|---|",
    ...rules.map(
      (r) =>
        `| ${r.title} | ${r.description}${SCOPE[r.scope]} | ${r.severity} | ${r.kind === "code" ? "Code" : "Claude"} | ${r.citationUrl ? `[${r.citation}](${r.citationUrl})` : r.citation} |`,
    ),
  ].join("\n");

const groups: { title: string; rules: Rule[] }[] = [
  { title: "Every product", rules: STARTING_RULES.filter((r) => r.products.length === 3) },
  ...(Object.keys(PRODUCT_LABEL) as Product[]).map((p) => ({
    title: PRODUCT_LABEL[p],
    rules: STARTING_RULES.filter((r) => r.products.length < 3 && r.products.includes(p)),
  })),
];

await writeFile(
  "docs/4-rules.md",
  `# Rules

This file is generated from \`rulebook/\` by \`npm run docs:rules\`. Edit the JSON, not this page.

The app starts with ${STARTING_RULES.length} rules. Code handles ${STARTING_RULES.filter((r) => r.kind === "code").length} of them because they have a clear trigger. Claude handles the other ${STARTING_RULES.filter((r) => r.kind === "ai").length}, which need judgment, and it also looks for reworded versions of the banned phrases.

The rules summarize the regulations. They help a reviewer and aren't legal advice, and ClearPath's counsel should approve them before real use.

Where the source says "ClearPath policy", I wrote the rule as an example of a company standard and didn't tie it to a specific law.

${groups.map((g) => `## ${g.title}\n\n${table(g.rules)}`).join("\n\n")}

## Two choices to confirm with counsel

- **"APR" as an abbreviation.** 12 CFR 1026.24(c) asks for the term "annual percentage rate". I found official commentary that allows "APR" for open-end credit such as cards, but couldn't confirm the same for loans and mortgages. The app accepts "APR" for all three.
- **An APR alone isn't a trigger for loans.** Under 12 CFR 1026.24(d)(1), the triggers are the down payment, the number of payments or repayment period, a payment amount, and a finance charge amount. A loan ad that only states an APR isn't flagged for missing terms.
`,
);
