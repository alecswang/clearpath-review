import { sentenceAt, type Span } from "./text";

/** Reads the numbers out of ad copy: rates, payments, terms, amounts and fees. */

export interface RateMention extends Span {
  low: number;
  high: number;
  /** "apr" is labeled as an APR. "rate" is a borrowing rate without that label. */
  kind: "apr" | "rate";
  /** A promotional rate, such as 0% for 15 months. */
  promotional: boolean;
  /** "from", "as low as" and similar words claim this is the lowest rate. */
  claimsLowest: boolean;
}

const PERCENT = String.raw`(\d{1,3}(?:\.\d{1,3})?)\s?(?:%|percent\b)`;
const RATE_PATTERN = new RegExp(
  String.raw`(?<![\d.])(\d{1,3}(?:\.\d{1,3})?)\s?%?\s?(?:-|\u2013|\u2014|to|through|and)\s?${PERCENT}|(?<![\d.])${PERCENT}`,
  "gi",
);
const APR_WORDS = /\bAPRs?\b|annual percentage rates?/i;
const NOT_A_RATE_AFTER =
  /^\s*(?:unlimited\s+)?(?:cash\s?back|back\b|rewards?|off\b|discount|of\b|down\b|loan.to.value|ltv|financing|savings|bonus|more\b|less\b|approval|acceptance|satisfaction|free\b|(?:\w+\s+){0,2}fee\b)/i;
const APR_NEXT = /^\s*(?:APRs?\b|annual percentage)/i;
const FEE_BEFORE = /\bfees?\s*(?:range\s+|ranging\s+)?(?:of|is|are|:|from|between|up to)?\s*$/i;
const NOT_A_RATE_BEFORE = /(?:cash\s?back|savings?|save|discount|earn|down payment)\s*(?:of|is|are|:|from|up to)?\s*$/i;
const RATE_WORDS = /\b(?:interest|rates?|fixed|variable|as low as|starting at|starts at|borrow|from\s+(?:only\s+|just\s+)?\d)/i;

export function rateMentions(text: string): RateMention[] {
  const mentions: RateMention[] = [];
  for (const match of text.matchAll(RATE_PATTERN)) {
    const start = match.index;
    const end = start + match[0].length;
    const after = text.slice(end, end + 45);
    const before = text.slice(Math.max(0, start - 45), start);
    if (NOT_A_RATE_AFTER.test(after) || NOT_A_RATE_BEFORE.test(before) || (FEE_BEFORE.test(before) && !APR_NEXT.test(after))) continue;

    const sentence = sentenceAt(text, start);
    const low = Number(match[1] ?? match[3]);
    const high = Number(match[2] ?? match[3]);
    const inSentenceBefore = before.slice(-Math.min(before.length, start - sentence.start) || before.length);
    const inSentenceAfter = after.slice(0, Math.max(0, sentence.end - end));
    const labeled = APR_WORDS.test(inSentenceAfter) || (start > sentence.start && APR_WORDS.test(inSentenceBefore));
    const promotional =
      (match[1] === undefined && low === 0) ||
      /\bintro(?:ductory)?\b|\bpromotional\b/i.test(inSentenceBefore.slice(-24) + " " + inSentenceAfter.slice(0, 20));
    // "100% online" and "100% control" are never rates.
    if (!labeled && low === 100) continue;
    if (!labeled && !promotional && !RATE_WORDS.test(sentence.quote)) continue;

    mentions.push({
      start,
      end,
      quote: match[0],
      low,
      high,
      kind: labeled ? "apr" : "rate",
      promotional,
      claimsLowest: match[1] === undefined && /\b(?:from|as low as|starting at|starts at|low as)\s*$/i.test(before),
    });
  }
  return mentions;
}

function collect(text: string, pattern: RegExp, isMatch: (m: RegExpMatchArray) => boolean = () => true): Span[] {
  return [...text.matchAll(pattern)]
    .filter(isMatch)
    .map((m) => ({ start: m.index!, end: m.index! + m[0].length, quote: m[0] }));
}

const MONEY = String.raw`\$\s?\d[\d,]*(?:\.\d{2})?`;

/** "$189 a month", "monthly payments of $312.40", "36 payments of $99" */
export function paymentAmounts(text: string): Span[] {
  return [
    ...collect(text, new RegExp(String.raw`${MONEY}\s?(?:\/\s?mo(?:nth)?\b|(?:a|per|each|every)\s+(?:month|(?:two\s+)?weeks?)|monthly|(?:bi-?)?weekly)`, "gi")),
    ...collect(text, new RegExp(String.raw`\b(?:monthly\s+)?payments?\s+(?:of|from|as low as|starting at|is|are)\s+(?:only\s+|just\s+)?${MONEY}`, "gi")),
  ].sort((a, b) => a.start - b.start);
}

export interface TermMention extends Span {
  lowMonths: number;
  highMonths: number;
}

/** "36 monthly payments", "60-month term", "terms from 24 to 60 months", "30-year loan" */
export function repaymentPeriods(text: string): TermMention[] {
  const unit = String.raw`(months?|mos?\b|years?|yrs?\b)`;
  const patterns = [
    new RegExp(String.raw`\b(?:terms?|repay(?:ment)?|pay (?:it )?(?:back|off))\b[^.!?\n]{0,30}?(\d{1,3})(?:\s?(?:-|\u2013|to)\s?(\d{1,3}))?[\s-]?${unit}`, "gi"),
    new RegExp(String.raw`\b(\d{1,3})(?:\s?(?:-|\u2013|to)\s?(\d{1,3}))?[\s-]?${unit}[\s-]+(?:repayment\s+|fixed\s+|loan\s+)?(?:terms?|loans?|mortgages?|repayment|fixed)\b`, "gi"),
  ];
  patterns.push(/\bover\s+(\d{1,3})(?:\s?(?:-|\u2013|to)\s?(\d{1,3}))?[\s-]?(months?|mos?\b)/gi);
  const found: TermMention[] = [];
  for (const pattern of patterns) {
    for (const m of text.matchAll(pattern)) {
      const factor = /^y/i.test(m[3]) ? 12 : 1;
      const low = Number(m[1]) * factor;
      const start = m.index;
      const end = start + m[0].length;
      if (found.some((f) => start < f.end && end > f.start)) continue;
      found.push({ start, end, quote: m[0], lowMonths: low, highMonths: m[2] ? Number(m[2]) * factor : low });
    }
  }
  for (const m of text.matchAll(/\b(\d{1,3})\s+(?:equal\s+|fixed\s+|monthly\s+)*payments?\b/gi)) {
    const start = m.index;
    const end = start + m[0].length;
    if (!found.some((f) => start < f.end && end > f.start)) {
      found.push({ start, end, quote: m[0], lowMonths: Number(m[1]), highMonths: Number(m[1]) });
    }
  }
  return found.sort((a, b) => a.start - b.start);
}

/** "3% down", "$5,000 down payment" */
export function downPayments(text: string): Span[] {
  return collect(text, new RegExp(String.raw`(?:\d{1,2}(?:\.\d+)?\s?%|${MONEY})\s+down\b(?:\s?payment)?|down\s?payments?\s+(?:of|from|as low as)\s+(?:\d{1,2}(?:\.\d+)?\s?%|${MONEY})`, "gi"));
}

/** "$400 in interest", "finance charge of $1,200" */
export function financeCharges(text: string): Span[] {
  return collect(text, new RegExp(String.raw`${MONEY}\s+(?:in|of)\s+(?:total\s+)?(?:interest|finance charges?)|finance charges?\s+of\s+${MONEY}`, "gi"));
}

export interface AmountMention extends Span {
  value: number;
}

/** The largest amount an ad says people can borrow, such as "loans up to $50,000". */
export function maxLoanAmounts(text: string): AmountMention[] {
  const pattern = /\b(?:up to|as much as|to|borrow|loans? of)\s+\$\s?(\d[\d,]*)(k\b)?/gi;
  return [...text.matchAll(pattern)]
    .filter((m) => /\b(?:loans?|borrow|funding|mortgages?|financing)\b/i.test(sentenceAt(text, m.index).quote))
    .filter((m) => !/^\s*(?:in\s+)?(?:cash\s?back|bonus|savings?|a month|per month|fee)/i.test(text.slice(m.index + m[0].length, m.index + m[0].length + 20)))
    .map((m) => ({
      start: m.index,
      end: m.index + m[0].length,
      quote: m[0],
      value: Number(m[1].replace(/,/g, "")) * (m[2] ? 1000 : 1),
    }));
}

export interface FeeMention extends Span {
  value: number;
}

/** "no annual fee", "$0 annual fee", "annual fee of $95" */
export function annualFees(text: string): FeeMention[] {
  const pattern =
    /\b(?:no|zero)\s+(?:annual|yearly|membership)\s+(?:membership\s+)?fees?\b|\$\s?(\d[\d,]*)\s+(?:annual|yearly|membership)\s+(?:membership\s+)?fees?\b|\bannual\s+(?:membership\s+)?fees?\s*(?:of|is|:)?\s*\$\s?(\d[\d,]*)/gi;
  const named = [...text.matchAll(pattern)].map((m) => ({
    start: m.index,
    end: m.index + m[0].length,
    quote: m[0],
    value: Number((m[1] ?? m[2] ?? "0").replace(/,/g, "")),
  }));
  const yearly = [...text.matchAll(/\$\s?(\d[\d,]*)\s+(?:a|per|each)\s+year\b/gi)]
    .filter((m) => { const { quote } = sentenceAt(text, m.index); return /\b(?:fees?|costs?|card|membership)\b/i.test(quote) && !/\b(?:save|savings|earn|get|back|rewards?|bonus)\b/i.test(quote); })
    .map((m) => ({ start: m.index, end: m.index + m[0].length, quote: m[0], value: Number(m[1].replace(/,/g, "")) }));
  return [...named, ...yearly.filter((y) => !named.some((n) => y.start < n.end && y.end > n.start))].sort((a, b) => a.start - b.start);
}
