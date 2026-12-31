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
  /^\s*(?:unlimited\s+)?(?:on\s+interest\b|would\b|say\b|lower\b|higher\b|cash\s?back|back\b|rewards?|off\b|of\b|down\b|loan.to.value|ltv|savings|bonus|more\b|less\b|approval|acceptance|satisfaction|free\b|(?:[\w-]+\s+){0,3}(?:discount|reduction)\b|(?:(?!APRs?\b|annual percentage|no\b|with\b|and\b|plus\b|or\b)\w+[^\S\n]+){0,3}fees?\b)/i;
const APR_NEXT = /^\s*(?:APRs?\b|annual percentage)/i;
const FEE_BEFORE = /\bfees?\s*:?\s*(?:(?:of|is|are|from|between|up to|range|ranges|ranging|just|only|as low as|starting at)\s+)*$/i;
const NOT_A_RATE_BEFORE = /(?:cash\s?back|savings?|save|discount|earn|down payments?)\s*:?\s*(?:(?:of|is|are|can|may|could|be|just|only|from|up to|as low as|as little as|starting at|starts? at)\s+)*$|\bby\s+(?:up to\s+|as much as\s+)?$/i;
const RATE_WORDS = /\b(?:interest|rates?|fixed|variable|as low as|starting at|starts at|borrow\b|from\s+(?:only\s+|just\s+)?\d)/i;

export function rateMentions(text: string): RateMention[] {
  const mentions: RateMention[] = [];
  const besideApr = new Set<number>();
  for (const match of text.matchAll(RATE_PATTERN)) {
    const start = match.index;
    const end = start + match[0].length;
    const after = text.slice(end, end + 45);
    const before = text.slice(Math.max(0, start - 45), start);
    // "No late fees" on the line above says nothing about this number.
    const line = before.slice(before.lastIndexOf("\n") + 1);
    // In a table the label often has its own line, above or below the number.
    const ownLine = /^[^\S\n]*(?:(?:variable|fixed)[^\S\n]*)?(?:\n|$)/i.test(after) && line.trim() === "";
    const inTable = ownLine && (/(?:^|\n)[^\n%]*\b(?:APRs?|annual percentage rates?)\b[^\n%.!?]{0,12}\n\s*$/i.test(before) || /^[^\n]*\n\s*(?:APRs?|annual percentage rates?)\b/i.test(after));
    if (!inTable && (NOT_A_RATE_AFTER.test(after) || NOT_A_RATE_BEFORE.test(line) || (FEE_BEFORE.test(line) && !APR_NEXT.test(after)))) continue;

    const sentence = sentenceAt(text, start);
    const low = Number(match[1] ?? match[3]);
    const high = Number(match[2] ?? match[3]);
    const inSentenceBefore = before.slice(-Math.min(before.length, start - sentence.start) || before.length);
    const inSentenceAfter = after.slice(0, Math.max(0, sentence.end - end));
    const labeled = inTable || APR_WORDS.test(inSentenceAfter) || (start > sentence.start && APR_WORDS.test(inSentenceBefore));
    const promotional =
      (match[1] === undefined && low === 0) ||
      // "After the intro period: 19.99%" is the regular rate.
      /\bintro(?:ductory)?\b|\bpromotional\b/i.test((/\b(?:then|after\w*)\b[^%]*$/i.test(inSentenceBefore) ? "" : inSentenceBefore.slice(-24)) + " " + inSentenceAfter.slice(0, 20).split(/\bafter\b/i)[0]);
    // "100% online" and "100% control" are never rates.
    if (!labeled && low === 100) continue;
    // Lenders may show the interest rate beside the APR. The APR is the one that has to match.
    const named = /\binterest rate\s*(?:of|is|:)?\s*$/i.test(line);
    const calledInterest = /^\s*(?:fixed\s+|variable\s+)?interest rate\b/i.test(after);
    if ((named && /^[^%]{0,40}\bAPR\b[^%]{0,12}\d\s?%/i.test(text.slice(end, end + 80))) || (calledInterest && /%\s*\)?\s*(?:APR|annual percentage)/i.test(sentence.quote))) besideApr.add(low);
    if ((named || calledInterest) && besideApr.has(low)) continue;
    // "Paying over 25% interest on your cards?" is about the reader's other debt.
    if (!promotional && /\b(?:paying|tired of|sick of|fed up with|stuck (?:with|at|paying))\b/i.test(inSentenceBefore) && /\?["'\u201d\u2019]?$/.test(sentence.quote)) continue;
    // "97% financing" is the share of the price that's lent. "0% financing" is a rate.
    if (!labeled && low >= 40 && /^\s*financing/i.test(after)) continue;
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

/** "Save $200 a month" is money kept, not a payment. */
const SAVED = /\b(?:sav(?:e|es|ed|ing|ings)|free up|extra|keep|earn)\s+(?:(?:of|up to|as much as|about|around|over|an extra|an average of|you)\s+)*$/i;

/** "$189 a month", "monthly payments of $312.40", "36 payments of $99" */
export function paymentAmounts(text: string): Span[] {
  const found = [
    ...collect(text, new RegExp(String.raw`${MONEY}\s?(?:\/\s?mo(?:nth)?\b|(?:a|per|each|every)\s+(?:month|mo\b|(?:two\s+)?weeks?)|monthly|(?:bi-?)?weekly)`, "gi"), (m) => !SAVED.test(text.slice(Math.max(0, m.index! - 40), m.index))),
    ...collect(text, new RegExp(String.raw`\b(?:monthly\s+)?payments?\s*(?::|\b(?:of|from|as low as|starting at|is|are|would be|will be|comes? to)\b)\s*(?:only\s+|just\s+|about\s+)?${MONEY}`, "gi")),
    ...collect(text, new RegExp(String.raw`\bmonthly\s+payments?\s+${MONEY}`, "gi")),
    // "fixed $402 payments"
    ...collect(text, new RegExp(String.raw`(?<!\bdown\s)${MONEY}\s+(?:fixed\s+|equal\s+)?payments?\b`, "gi")),
  ].sort((a, b) => a.start - b.start);
  // "Payments from $150 per month" matches both ways, but it's one payment.
  const merged: Span[] = [];
  for (const span of found) {
    const last = merged.at(-1);
    if (last && span.start < last.end) {
      last.end = Math.max(last.end, span.end);
      last.quote = text.slice(last.start, last.end);
    } else merged.push(span);
  }
  return merged;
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
  // "84 months to repay"
  patterns.push(/\b(\d{1,3})(?:\s?(?:-|\u2013|to)\s?(\d{1,3}))?[\s-]?(months?|mos?\b|years?|yrs?\b)\s+to\s+(?:repay|pay)\b/gi);
  // "borrow $10,000 for 36 months"
  patterns.push(/\bfor\s+(\d{1,3})(?:\s?(?:-|\u2013|to)\s?(\d{1,3}))?[\s-]?(months?|mos?\b)/gi);
  patterns.push(/(?<!\bfor\s)\bover\s+(?:up to\s+)?(\d{1,3})(?:\s?(?:-|\u2013|to)\s?(\d{1,3}))?[\s-]?(months?|mos?\b)/gi);
  const found: TermMention[] = [];
  for (const pattern of patterns) {
    for (const m of text.matchAll(pattern)) {
      if (/^over/i.test(m[0]) && !/\b(?:loans?|borrow|repay\w*|pay\w*|spread|financ\w+|terms?|installments?)\b/i.test(sentenceAt(text, m.index).quote)) continue;
      if (/^for/i.test(m[0]) && !/\b(?:borrow|repay\w*|spread|APR|interest|loan (?:of|for|at))\b|\bpay (?:back|off|it)\b/i.test(sentenceAt(text, m.index).quote)) continue;
      const factor = /^y/i.test(m[3]) ? 12 : 1;
      const low = Number(m[1]) * factor;
      const start = m.index;
      const end = start + m[0].length;
      if (found.some((f) => start < f.end && end > f.start)) continue;
      found.push({ start, end, quote: m[0], lowMonths: low, highMonths: m[2] ? Number(m[2]) * factor : low });
    }
  }
  // "36 months, $336.89 a month" and "a 3-year loan": beside a monthly payment, or alone in a sentence, a plain period is the term.
  const payments = paymentAmounts(text);
  const plain = /(?<!\b(?:in|every|first|next|last|after|within|save \S+ over|fixed for|locked for)\s)\b(?:(\d{1,3})[\s-](months?)|(?<=\b(?:for|over)\s+)(\d{1,2})\s+(years?)|(\d{1,2})-(year))\b(?!\s+(?:in business|of experience|old|on the job|fixed|introductory|intro))/gi;
  for (const m of payments.length ? text.matchAll(plain) : []) {
    const start = m.index;
    const end = start + m[0].length;
    const sentence = sentenceAt(text, start);
    const alone = /^\W*$/.test(text.slice(sentence.start, start) + text.slice(end, sentence.end));
    if (!alone && !payments.some((p) => p.start >= sentence.start && p.end <= sentence.end)) continue;
    if (found.some((f) => start < f.end && end > f.start)) continue;
    const months = Number(m[1] ?? m[3] ?? m[5]) * (m[1] ? 1 : 12);
    found.push({ start, end, quote: m[0], lowMonths: months, highMonths: months });
  }
  for (const m of text.matchAll(/(?<![$\d.,]|\$\s)\b(\d{1,3})\s+(?:(?:equal|fixed|monthly|easy|low|simple|small|affordable|manageable|convenient)\s+)*payments?\b/gi)) {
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
  return collect(text, new RegExp(String.raw`(?:\d{1,2}(?:\.\d+)?\s?(?:%|percent)|${MONEY})\s+down\b(?:\s?payment)?|down\s?payments?(?:\s*:\s*|\s+)(?:(?:of|from|is|can|may|could|be|just|only|as low as|as little as|starting at|starts? at)\s+)*(?:\d{1,2}(?:\.\d+)?\s?(?:%|percent)|${MONEY})`, "gi"));
}

/** "$400 in interest", "finance charge of $1,200" */
export function financeCharges(text: string): Span[] {
  return collect(text, new RegExp(String.raw`${MONEY}\s+(?:in|of)\s+(?:total\s+)?(?:interest|finance charges?)|finance charges?\s+of\s+${MONEY}`, "gi"));
}

export interface AmountMention extends Span {
  value: number;
  /** "borrow $500" and "loans from $500" also have to reach the smallest loan. */
  exact: boolean;
}

const SCALE: Record<string, number> = { k: 1e3, t: 1e3, m: 1e6 };
const dollars = (digits: string, unit?: string) => Number(digits.replace(/,/g, "")) * (unit ? SCALE[unit[0].toLowerCase()] : 1);

/** The largest amount an ad says people can borrow, such as "loans up to $50,000". */
export function maxLoanAmounts(text: string): AmountMention[] {
  const pattern = /\b(?:up to|as much as|to|borrow|get|access|receive|loans? of|(?:borrow|loans?) (?:from|as little as|as low as|as small as|starting at)(?: just| only)?)\s+\$\s?(\d[\d,]*(?:\.\d+)?)\s?(k\b|thousand\b|mm?\b|million\b)?/gi;
  // "$1,000 to $50,000 loans" also promises the smaller one.
  const ranges = [...text.matchAll(/\$\s?(\d[\d,]*)\s?(k\b)?\s?(?:to|-|\u2013)\s?\$\s?\d[\d,]*\s?(?:k\b|million\b)?\s+(?:[a-z]+\s+){0,2}(?:loans|mortgages)\b/gi)]
    .map((m) => ({ start: m.index, end: m.index + m[0].length, quote: m[0], value: dollars(m[1], m[2]), exact: true }));
  // "Loan amount: $1,000 to $75,000", as in a table
  const listed = [...text.matchAll(/\b(?:loans?\s*:|(?:loan\s+amounts?|amounts?\s+you\s+can\s+borrow)\s*(?::|\b(?:from|of|range from|between)\b))\s*\$\s?(\d[\d,]*(?:\.\d+)?)\s?(k\b|million\b)?(?:\s?(?:-|\u2013|\u2014|to|and)\s?\$\s?(\d[\d,]*(?:\.\d+)?)\s?(k\b|million\b)?)?(?!\s?(?:\/|a\b|per\b|monthly))/gi)].flatMap((m) => {
    const span = { start: m.index, end: m.index + m[0].length, quote: m[0], exact: true };
    return [{ ...span, value: dollars(m[1], m[2]) }, ...(m[3] ? [{ ...span, value: dollars(m[3], m[4]) }] : [])];
  });
  const named = [...text.matchAll(pattern)]
    .filter((m) => !listed.some((l) => m.index < l.end && m.index + m[0].length > l.start))
    .filter((m) => /\b(?:loans?|borrow|lend|funding|mortgages?|financing)\b/i.test(sentenceAt(text, m.index).quote))
    .filter((m) => !/^\s*(?:in\s+)?(?:cash\s?back|bonus|savings?|(?:a|per|each|every)\s+(?:month|mo\b|week)|\/\s?mo|monthly|fees?\b)/i.test(text.slice(m.index + m[0].length, m.index + m[0].length + 20)))
    .map((m) => ({
      start: m.index,
      end: m.index + m[0].length,
      quote: m[0],
      value: dollars(m[1], m[2]),
      exact: /^(?:borrow|loans?)/i.test(m[0]),
    }));
  named.push(...listed);
  return [...named, ...ranges.filter((r) => !named.some((n) => n.exact && n.start < r.end && n.end > r.start))];
}

/** Loan amounts an ad names, such as "a $10,000 loan" or "loans from $2,000 to $50,000". */
export function loanAmounts(text: string): number[] {
  const money = String.raw`\$\s?(\d[\d,]*(?:\.\d+)?)(?![\d,.]*\d)\s?(k\b|thousand\b|mm?\b|million\b)?`;
  const before = new RegExp(String.raw`${money}\s+(?:[a-z-]+\s+){0,2}(?:loans?|mortgages?)\b`, "gi");
  const after = new RegExp(String.raw`\b(?:borrow|loans?|mortgages?|lends?)\s+(?:(?:of|for|from|up to|between|as much as|as little as|starting at)\s+)*${money}(?:\s?(?:to|and|-|\u2013)\s?${money})?(?!\s?(?:\/\s?mo|(?:a|per|each|every)\s+(?:month|week)|monthly|weekly))`, "gi");
  // "$10,000 over 36 months" and "Get $10,000 for $250 a month"
  const plain = [...text.matchAll(new RegExp(String.raw`${money}\s+(?:over\s+\d|for\s+(?:just\s+|only\s+)?\$|at\s+\d)`, "gi"))].filter((m) => dollars(m[1], m[2]) >= 1000 && !SAVED.test(text.slice(Math.max(0, m.index - 40), m.index)));
  return [...text.matchAll(before), ...text.matchAll(after), ...plain].flatMap((m) => [dollars(m[1], m[2]), ...(m[3] ? [dollars(m[3], m[4])] : [])]).concat(maxLoanAmounts(text).map((a) => a.value));
}

export interface FeeMention extends Span {
  value: number;
}

export interface FeeRange extends Span {
  low: number;
  high: number;
}

/** "no fees", "no origination fee", "1% to 6% origination fee", "origination fees from 1% to 6%" */
export function originationFees(text: string): FeeRange[] {
  const range = String.raw`(\d{1,2}(?:\.\d+)?)\s?%?(?:\s?(?:-|\u2013|to|and)\s?(\d{1,2}(?:\.\d+)?))?\s?%`;
  const pattern = new RegExp(String.raw`\b(?:no|zero|without an?|never an?)[\s-]+(?:[\w-]+\s+(?:or|and)\s+)?origination[\s-]+fees?\b|\$\s?0\s+origination\s+fees?\b|\borigination\s+fees?\s*(?::|\bis\b|\bof\b)?\s*\$\s?0\b(?![.,]?\d)|\b(?:no|zero)\s+fees\b(?!\s+(?:to|for|when|if)\b)|${range}[^\S\n]+origination fees?\b|\borigination fees?\s*:?\s*(?:(?:of|is|are|from|between|range|ranges|ranging|starting at|up to|just|only|as low as)\s+)*${range}`, "gi");
  return [...text.matchAll(pattern)].map((m) => {
    const low = Number(m[1] ?? m[3] ?? 0);
    return { start: m.index, end: m.index + m[0].length, quote: m[0], low, high: Number(m[2] ?? m[4] ?? low) };
  });
}

/** "no annual fee", "$0 annual fee", "annual fee of $95" */
export function annualFees(text: string): FeeMention[] {
  const pattern =
    /\b(?:no|zero|without an?|never an?)[\s-]+(?:annual|yearly|membership)[\s-]+(?:membership\s+)?fees?\b|\bannual\s+(?:membership\s+)?fees?\s*(?:is|:)?\s*(?:none|zero|waived)\b|\$\s?(\d[\d,]*)[^\S\n]+(?:annual|yearly|membership)\s+(?:membership\s+)?fees?\b|\bannual\s+(?:membership\s+)?fees?\s*(?:of|is|:)?\s*\$\s?(\d[\d,]*)/gi;
  const named = [...text.matchAll(pattern)].map((m) => ({
    start: m.index,
    end: m.index + m[0].length,
    quote: m[0],
    value: Number((m[1] ?? m[2] ?? "0").replace(/,/g, "")),
  }));
  const yearly = [...text.matchAll(/\$\s?(\d[\d,]*)\s+(?:a|per|each)\s+year\b/gi)]
    .filter((m) => { const { quote } = sentenceAt(text, m.index); return /\b(?:fees?|costs?|card|membership)\b/i.test(quote) && !/\b(?:save|savings|earn|get|back|rewards?|bonus)\b/i.test(quote); })
    .map((m) => ({ start: m.index, end: m.index + m[0].length, quote: m[0], value: Number(m[1].replace(/,/g, "")) }));
  // "$0 annual fee the first year, then $95"
  const later = [...text.matchAll(/\bannual\s+(?:membership\s+)?fee\b[^.!?\n]{0,60}?\b(?:then|after(?:ward|wards| that)?),?\s+(?:just\s+|only\s+)?\$\s?(\d[\d,]*)/gi)]
    .map((m) => ({ start: m.index, end: m.index + m[0].length, quote: m[0], value: Number(m[1].replace(/,/g, "")) }));
  named.push(...later);
  return [...named, ...yearly.filter((y) => !named.some((n) => y.start < n.end && y.end > n.start))].sort((a, b) => a.start - b.start);
}
