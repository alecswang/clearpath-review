import { plainCopy } from "@/features/precheck/layout";
import { annualFees, rateMentions } from "@/features/precheck/terms";
import { paragraphAt, sentenceAt, sentences } from "@/features/precheck/text";

const squash = (text: string) => text.replace(/\s+/g, " ").toLowerCase();

const NUMBER = /\d[\d,]*(?:\.\d+)?/g;
/** A marketer's own example, with another amount or term. It counts as an example, and its numbers are theirs. */
const isOwnExample = (sentence: string, current: string) =>
  /^example\b/i.test(sentence) &&
  String(sentence.match(NUMBER)?.slice(0, 2)) !== String(current.match(NUMBER)?.slice(0, 2));
const shape = (sentence: string) => squash(sentence).replace(NUMBER, "#");

/** Swaps sentences that only differ from today's wording in their numbers, such as an example from before a rate change. */
function updateNumbers(text: string, wording: string[]): string {
  let next = text;
  for (const old of sentences(text).reverse()) {
    const current = wording.find((sentence) => shape(sentence) === shape(old.quote));
    if (current && squash(current) !== squash(old.quote) && !isOwnExample(old.quote, current))
      next = next.slice(0, old.start) + current + next.slice(old.end);
  }
  return next;
}

/** Puts today's intro period and later APR range into the paragraphs that give the intro rate. */
function updateOffer(text: string, months: string, laterApr: string): string {
  const rates = rateMentions(text);
  const range = /^\S+ to \S+%/.exec(laterApr)?.[0];
  const edits = new Map<number, { until: number; put: string }>();
  for (const offer of rates.filter((rate) => rate.promotional)) {
    const sentence = sentenceAt(text, offer.start);
    const period = /\b\d{1,2}(?=[\s-]+months?\b)/i.exec(text.slice(offer.end, sentence.end));
    if (period)
      edits.set(offer.end + period.index, {
        until: offer.end + period.index + period[0].length,
        put: /\d+/.exec(months)![0],
      });
    const paragraph = paragraphAt(text, offer.start);
    for (const later of rates) {
      if (
        !range ||
        later.promotional ||
        later.low === later.high ||
        later.start < paragraph.start ||
        later.end > paragraph.end
      )
        continue;
      const [low, high] = range.split(" to ").map(parseFloat);
      if (later.low !== low || later.high !== high) edits.set(later.start, { until: later.end, put: range });
    }
  }
  let next = text;
  for (const [at, { until, put }] of [...edits].sort((a, b) => b[0] - a[0]))
    next = next.slice(0, at) + put + next.slice(until);
  return next;
}

/** Adds what an intro rate is missing as its own sentence. The marketer's sentences stay whole, however they're worded. */
function completeIntroRate(original: string, body: string): { copy: string; updated: boolean } | null {
  const wording = /^\S+ intro APR for (.+?), then (.+? variable APR)\. (.+)$/.exec(body);
  if (!wording) return null;
  const [, months, laterApr, fee] = wording;
  const text = updateOffer(original, months, laterApr);
  const rates = rateMentions(text);
  const offers = rates.filter((rate) => rate.promotional);
  if (offers.length === 0) return null;

  const edits: { at: number; until: number; add: string }[] = [];
  const done = new Set<number>();
  for (const offer of offers) {
    const sentence = sentenceAt(text, offer.start);
    const beside = text.slice(Math.max(sentence.start, offer.start - 25), Math.min(sentence.end, offer.end + 25));
    if (!/\bintro(?:ductory)?\b/i.test(beside)) {
      const label = /^\s+(?:APRs?\b|annual percentage)/i.test(text.slice(offer.end));
      const interest = /^\s+interest\b(?:\s+rate\b)?/i.exec(text.slice(offer.end));
      edits.push({
        at: offer.end,
        until: offer.end + (interest?.[0].length ?? 0),
        add: label ? " intro" : " intro APR",
      });
    }

    const paragraph = paragraphAt(text, offer.start);
    if (done.has(paragraph.start)) continue;
    done.add(paragraph.start);
    const words = text.slice(paragraph.start, paragraph.end);
    const saysWhen = /\b\d{1,2}[\s-]+(?:months?|billing cycles?)\b|\buntil\s+\w+\s+\d|\bthrough\s+\w+\s+\d/i.test(
      words,
    );
    const saysLater = rates.some(
      (rate) => !rate.promotional && rate.kind === "apr" && rate.start >= paragraph.start && rate.end <= paragraph.end,
    );
    const missing = [saysWhen ? "" : `The intro period is ${months}.`, saysLater ? "" : `After that, ${laterApr}.`]
      .filter(Boolean)
      .join(" ");
    if (missing)
      edits.push({
        at: sentence.end,
        until: sentence.end,
        add: `${/[.!?]["'\u201d\u2019)]*$/.test(sentence.quote) ? "" : "."} ${missing}`,
      });
  }
  let next = text;
  for (const { at, until, add } of edits.sort((a, b) => b.at - a.at))
    next = next.slice(0, at) + add + next.slice(until);
  return { copy: annualFees(plainCopy(next).text).length ? next : `${next}\n\n${fee}`, updated: text !== original };
}

/** Puts approved wording where it belongs in the ad, and says what it did. The marketer's other words stay as they are. */
export function addWording(
  copy: string,
  { id, body }: { id: string; body: string },
): { copy: string; did: string; changed: boolean } {
  const typed = copy.trim();
  const wording = body.split(/(?<=[.!?])\s+/);
  const text = updateNumbers(typed, wording);
  const updated = text !== typed;
  const already = { copy, did: "Your copy already has this wording.", changed: false };
  const done = (next: string, did: string) => ({
    copy: next,
    did: updated ? "Updated the old numbers in your copy." : did,
    changed: true,
  });
  if (squash(text).includes(squash(body))) return updated ? done(text, "") : already;
  if (id === "card-intro") {
    const intro = completeIntroRate(text, body);
    if (intro) {
      if (intro.copy !== typed)
        return {
          copy: intro.copy,
          did:
            updated || intro.updated
              ? "Updated the old numbers in your copy."
              : "Added what the intro rate was missing.",
          changed: true,
        };
      const numbers = new Set(typed.match(NUMBER));
      return (body.match(NUMBER) ?? []).every((n) => numbers.has(n))
        ? already
        : { copy, did: `Your copy has older numbers. Today's wording is: ${body}`, changed: false };
    }
  }
  // Someone may have typed part of it already, such as "Not all applicants will be approved."
  const said = sentences(text).map((s) => s.quote);
  const missing = wording
    .filter((sentence) => !squash(text).includes(squash(sentence)))
    .filter((sentence) => !said.some((s) => shape(s) === shape(sentence) && isOwnExample(s, sentence)))
    // "No annual fee" says the same as "$0 annual fee."
    .filter((sentence) => !/^\$\S+ annual fee\.$/.test(sentence) || annualFees(plainCopy(text).text).length === 0)
    .join(" ");
  if (!missing) return updated ? done(text, "") : already;
  // Readers have to see who pays for the ad before they read it.
  return id === "affiliate-disclosure"
    ? done([missing, text].filter(Boolean).join("\n\n"), "Added to the top of your copy.")
    : done([text, missing].filter(Boolean).join("\n\n"), "Added to the end of your copy.");
}
