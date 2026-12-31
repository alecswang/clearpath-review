/** Text helpers shared by the code checks and by quote matching for Claude's findings. */

export interface Span {
  start: number;
  end: number;
  quote: string;
}

/** Splits copy into sentences. A period inside a number such as 8.99 doesn't end a sentence. */
export function sentences(text: string): Span[] {
  const spans: Span[] = [];
  for (const match of text.matchAll(/(?:[^.!?\n]|[.!?](?=[^\s]))+[.!?]*/g)) {
    const raw = match[0];
    const lead = raw.length - raw.trimStart().length;
    const quote = raw.trim();
    if (quote) spans.push({ start: match.index + lead, end: match.index + lead + quote.length, quote });
  }
  return spans;
}

// A long page has thousands of rates, and each one asks for its sentence. Splitting the page once keeps that quick.
let lastSplit: { text: string; spans: Span[] } = { text: "", spans: [] };

export function sentenceAt(text: string, index: number): Span {
  if (lastSplit.text !== text) lastSplit = { text, spans: sentences(text) };
  const { spans } = lastSplit;
  let [low, high] = [0, spans.length - 1];
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (index < spans[middle].start) high = middle - 1;
    else if (index >= spans[middle].end) low = middle + 1;
    else return spans[middle];
  }
  return { start: 0, end: text.length, quote: text };
}

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Treats straight and curly quotes, hyphens, dashes and runs of spaces as the same. "Bad credit? No problem" matches "bad credit no problem". */
function tolerantPattern(phrase: string): string {
  return phrase
    .trim()
    .split(/[\s\-\u2010-\u2014]+/)
    .filter(Boolean)
    .map((word) => escape(word).replace(/['\u2018\u2019]/g, "['\u2018\u2019]?").replace(/["\u201c\u201d]/g, '["\u201c\u201d]'))
    .join("[\\s\\-\\u2010-\\u2014,?!]+");
}

export function findPhrase(text: string, phrase: string): Span[] {
  const pattern = tolerantPattern(phrase);
  if (!pattern) return [];
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${pattern}(?![\\p{L}\\p{N}])`, "giu");
  return [...text.matchAll(re)].map((m) => ({ start: m.index, end: m.index + m[0].length, quote: m[0] }));
}

/** Finds where a quote sits in the copy. Returns null when the words aren't there. */
export function locateQuote(text: string, quote: string): Span | null {
  const exact = text.indexOf(quote);
  if (quote && exact >= 0) return { start: exact, end: exact + quote.length, quote };
  const pattern = tolerantPattern(quote);
  if (!pattern) return null;
  const match = new RegExp(pattern, "iu").exec(text);
  return match ? { start: match.index, end: match.index + match[0].length, quote: match[0] } : null;
}

/** True when the words just before a phrase turn it into a denial, such as "this is not guaranteed approval", or a condition, such as "once you're approved". */
export function isNegated(text: string, start: number): boolean {
  const before = text.slice(Math.max(0, start - 40), start).toLowerCase();
  // "Why not enjoy" and "you can't beat" are praise, not denials.
  if (/\bwhy not\b[^.!?\n]*$/.test(before)) return false;
  // "Once you're approved" and "see if you'll qualify" don't promise anything.
  if (/\b(?:if|once|when|whenever|after|until|whether|unless|before|as soon as|the day|assuming)\s+$/.test(before)) return true;
  if (/\b(?:no\s+|(?:not|isn['\u2019]t)\s+an?\s+)(?:guarantee|promise|assurance)s?\s+(?:that\s+|of\s+)?$/.test(before)) return true;
  if (/\bnot\s+(?:all|every|everyone|everybody)\s+(?:(?:applicants?|applications?|borrowers?|customers?|people|person)\s+)?(?:(?:is|are|gets?|will|be|receives?)\s+){0,2}$/.test(before)) return true;
  // A bare "no" only denies the next word: "no guaranteed approval", but not "no hassle, guaranteed approval".
  // Other denials reach across small words only: "not a promise of guaranteed approval".
  if (/\b(?:different from|not the same as|instead of|rather than)\s+(?:an?\s+)?$/.test(before)) return true;
  return /\b(?:no\s+|(?:not|never|no one|nobody|isn['\u2019]t|doesn['\u2019]t|don['\u2019]t|can(?:no|['\u2019])t)\s+(?:(?:is|a|an|the|any|to|of|be|offer|offers|promise|promises|mean|make|claim|provide|give|have|need|gets?|call|say|assume|think|imply|guarantee|guaranteed|that|can|could|will|should|saying|promising|mean|means)\s+){0,3})$/.test(before);
}

/** The paragraph around a position. A blank line ends one, so a short list counts as one paragraph. */
export function paragraphAt(text: string, index: number): { start: number; end: number } {
  const blank = /\n[^\S\n]*(?=\n)/g;
  let start = 0;
  for (const m of text.matchAll(blank)) {
    if (m.index >= index) return { start, end: m.index };
    start = m.index + m[0].length + 1;
  }
  return { start, end: text.length };
}
