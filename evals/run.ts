import "@/lib/load-env";
import { readFile, writeFile } from "node:fs/promises";
import { runClaudeChecks, toFindings } from "@/features/precheck/claude-checks";
import { runCodeChecks } from "@/features/precheck/code-checks";
import { STARTING_RATES, STARTING_RULES } from "@/features/rules/rulebook";
import { claudeIsConfigured, MODEL } from "@/lib/claude";
import type { FindingDraft } from "@/lib/types";
import { ADS, type LabeledAd } from "./ads";

/** Scores the pre-check on the labeled ads and writes evals/results.json. Costs about one Claude call per ad. */
interface Result {
  ad: LabeledAd;
  code: FindingDraft[];
  all: FindingDraft[];
  error: string | null;
}

async function check(ad: LabeledAd, withClaude: boolean): Promise<Result> {
  const rules = STARTING_RULES.map((rule) => ({ ...rule, enabled: true }));
  const rates = STARTING_RATES[ad.context.product];
  const code = runCodeChecks(ad.text, ad.context, rules, rates);
  if (!withClaude) return { ad, code, all: code, error: null };
  try {
    const file = ad.image ? { data: await readFile(ad.image), mimeType: "image/png" as const } : null;
    const { answer } = await runClaudeChecks({
      text: ad.text,
      context: ad.context,
      rules,
      rates,
      codeFindings: code,
      file,
    });
    return { ad, code, all: [...code, ...toFindings(answer, ad.text, ad.context, rules, code)], error: null };
  } catch (error) {
    return { ad, code, all: code, error: error instanceof Error ? error.message : String(error) };
  }
}

const found = (ad: LabeledAd, findings: FindingDraft[]) =>
  ad.expect.filter((id) => findings.some((f) => f.ruleId === id));
const missed = (ad: LabeledAd, findings: FindingDraft[]) =>
  ad.expect.filter((id) => !findings.some((f) => f.ruleId === id));
const extra = (ad: LabeledAd, findings: FindingDraft[]) =>
  [...new Set(findings.map((f) => f.ruleId))].filter((id) => !ad.expect.includes(id) && !ad.allow?.includes(id));

function score(results: Result[], pick: (r: Result) => FindingDraft[]) {
  const expected = results.reduce((n, r) => n + r.ad.expect.length, 0);
  const clean = results.filter((r) => r.ad.expect.length === 0);
  return {
    expected,
    found: results.reduce((n, r) => n + found(r.ad, pick(r)).length, 0),
    falseAlarms: results.reduce((n, r) => n + extra(r.ad, pick(r)).length, 0),
    cleanAds: clean.length,
    cleanAdsFlagged: clean.filter((r) => pick(r).length > 0).length,
  };
}

const withClaude = claudeIsConfigured() && !process.argv.includes("--code-only");
if (!withClaude) console.log("Running code checks only.\n");
const results: Result[] = [];
for (let i = 0; i < ADS.length; i += 6)
  results.push(...(await Promise.all(ADS.slice(i, i + 6).map((ad) => check(ad, withClaude)))));

for (const r of results) {
  const [gone, more] = [missed(r.ad, r.all), extra(r.ad, r.all)];
  const notes = [gone.length && `missed ${gone.join(", ")}`, more.length && `extra ${more.join(", ")}`, r.error].filter(
    Boolean,
  );
  console.log(`${notes.length ? "x" : "ok"}  ${r.ad.name}${notes.length ? `: ${notes.join("; ")}` : ""}`);
}
const summary = {
  model: withClaude ? MODEL : null,
  ads: ADS.length,
  codeOnly: score(results, (r) => r.code),
  withClaude: withClaude ? score(results, (r) => r.all) : null,
  failedCalls: results.filter((r) => r.error).length,
};
console.log(`\n${JSON.stringify(summary, null, 2)}`);
await writeFile(
  "evals/results.json",
  `${JSON.stringify({ ...summary, details: results.map((r) => ({ ad: r.ad.name, expected: r.ad.expect, missed: missed(r.ad, r.all), extra: extra(r.ad, r.all).map((id) => ({ rule: id, why: r.all.find((f) => f.ruleId === id)?.explanation })) })) }, null, 2)}\n`,
);
process.exit(0);
