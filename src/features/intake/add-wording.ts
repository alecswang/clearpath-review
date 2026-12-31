import { annualFees, rateMentions } from "@/features/precheck/terms";

const squash = (text: string) => text.replace(/\s+/g, " ").toLowerCase();

/** What follows a promotional rate: its label, what it covers, how long it lasts and the rate after it. */
const REST_OF_OFFER = /^(?:\s+intro(?:ductory)?\b)?(?:\s+(?:APRs?|interest(?:\s+rate)?|annual percentage rate)\b)?(\s+on\s+[a-z ]{1,50}?(?=\s+for\s+(?:the\s+first\s+)?\d|\s*[.,;:!?\n]|\s*$))?(?:\s+for\s+(?:the\s+first\s+)?\d{1,2}[\s-]+(?:months?|billing cycles?)\b)?(?:,?\s*then\s+[\d.]+%?(?:\s*(?:to|-|\u2013)\s*[\d.]+)?%(?:\s+variable)?(?:\s+APR\b)?)?/i;

/** Puts approved wording where it belongs in the ad, and says what it did. The marketer's other words stay as they are. */
export function addWording(copy: string, { id, body }: { id: string; body: string }): { copy: string; did: string; changed: boolean } {
  const text = copy.trim();
  const already = { copy, did: "Your copy already has this wording.", changed: false };
  if (squash(text).includes(squash(body))) return already;
  // Readers have to see who pays for the ad before they read it.
  if (id === "affiliate-disclosure") return { copy: [body, text].filter(Boolean).join("\n\n"), did: "Added to the top of your copy.", changed: true };
  if (id === "card-intro") {
    const wording = /^(\S+ intro APR)( for .+? variable APR)\. (.+)$/.exec(body);
    const offers = rateMentions(text).filter((rate) => rate.promotional);
    if (wording && offers.length) {
      const [, rate, terms, fee] = wording;
      let next = text;
      // From the end, so earlier positions stay right.
      for (const [i, offer] of [...offers.entries()].reverse()) {
        // The terms belong in every paragraph that gives the rate, but only once.
        const firstInParagraph = i === 0 || text.slice(offers[i - 1].end, offer.start).includes("\n");
        const rest = REST_OF_OFFER.exec(text.slice(offer.end))!;
        const label = /\bintro(?:ductory)?\s+$/i.exec(text.slice(0, offer.start));
        next = next.slice(0, label ? label.index : offer.start) + rate + (rest[1] ?? "") + (firstInParagraph ? terms : "") + next.slice(offer.end + rest[0].length);
      }
      if (annualFees(next).length === 0) next += `\n\n${fee}`;
      return next === text ? already : { copy: next, did: "Added the terms to the intro rate in your copy.", changed: true };
    }
  }
  return { copy: [text, body].filter(Boolean).join("\n\n"), did: "Added to the end of your copy.", changed: true };
}
