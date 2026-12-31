import { annualFees, rateMentions } from "@/features/precheck/terms";
import { sentenceAt } from "@/features/precheck/text";

const squash = (text: string) => text.replace(/\s+/g, " ").toLowerCase();

/** Adds what an intro rate is missing as its own sentence. The marketer's sentences stay whole, however they're worded. */
function completeIntroRate(text: string, body: string): string | null {
  const wording = /^\S+ intro APR for (.+?), then (.+? variable APR)\. (.+)$/.exec(body);
  const rates = rateMentions(text);
  const offers = rates.filter((rate) => rate.promotional);
  if (!wording || offers.length === 0) return null;
  const [, months, laterApr, fee] = wording;
  const paragraphOf = (index: number) => {
    const end = text.indexOf("\n", index);
    return { start: text.lastIndexOf("\n", index - 1) + 1, end: end === -1 ? text.length : end };
  };

  const edits: { at: number; until: number; add: string }[] = [];
  const done = new Set<number>();
  for (const offer of offers) {
    const sentence = sentenceAt(text, offer.start);
    const beside = text.slice(Math.max(sentence.start, offer.start - 25), Math.min(sentence.end, offer.end + 25));
    if (!/\bintro(?:ductory)?\b/i.test(beside)) {
      const label = /^\s+(?:APRs?\b|annual percentage)/i.test(text.slice(offer.end));
      const interest = /^\s+interest\b(?:\s+rate\b)?/i.exec(text.slice(offer.end));
      edits.push({ at: offer.end, until: offer.end + (interest?.[0].length ?? 0), add: label ? " intro" : " intro APR" });
    }

    const paragraph = paragraphOf(offer.start);
    if (done.has(paragraph.start)) continue;
    done.add(paragraph.start);
    const words = text.slice(paragraph.start, paragraph.end);
    const saysWhen = /\b\d{1,2}[\s-]+(?:months?|billing cycles?)\b|\buntil\s+\w+\s+\d|\bthrough\s+\w+\s+\d/i.test(words);
    const saysLater = rates.some((rate) => !rate.promotional && rate.kind === "apr" && rate.start >= paragraph.start && rate.end <= paragraph.end);
    const missing = [saysWhen ? "" : `The intro period is ${months}.`, saysLater ? "" : `After that, ${laterApr}.`].filter(Boolean).join(" ");
    if (missing) edits.push({ at: sentence.end, until: sentence.end, add: `${/[.!?]["'\u201d\u2019)]*$/.test(sentence.quote) ? "" : "."} ${missing}` });
  }
  let next = text;
  for (const { at, until, add } of edits.sort((a, b) => b.at - a.at)) next = next.slice(0, at) + add + next.slice(until);
  return annualFees(next).length ? next : `${next}\n\n${fee}`;
}

/** Puts approved wording where it belongs in the ad, and says what it did. The marketer's other words stay as they are. */
export function addWording(copy: string, { id, body }: { id: string; body: string }): { copy: string; did: string; changed: boolean } {
  const text = copy.trim();
  const already = { copy, did: "Your copy already has this wording.", changed: false };
  if (squash(text).includes(squash(body))) return already;
  if (id === "card-intro") {
    const next = completeIntroRate(text, body);
    if (next !== null) return next === text ? already : { copy: next, did: "Added what the intro rate was missing.", changed: true };
  }
  // Someone may have typed part of it already, such as "Not all applicants will be approved."
  const missing = body.split(/(?<=[.!?])\s+/).filter((sentence) => !squash(text).includes(squash(sentence))).join(" ");
  if (!missing) return already;
  // Readers have to see who pays for the ad before they read it.
  return id === "affiliate-disclosure"
    ? { copy: [missing, text].filter(Boolean).join("\n\n"), did: "Added to the top of your copy.", changed: true }
    : { copy: [text, missing].filter(Boolean).join("\n\n"), did: "Added to the end of your copy.", changed: true };
}
