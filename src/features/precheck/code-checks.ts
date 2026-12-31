import type { AssetContext, FindingDraft, RateSheetTerms, Rule } from "@/lib/types";
import {
  annualFees,
  downPayments,
  financeCharges,
  loanAmounts,
  maxLoanAmounts,
  originationFees,
  paymentAmounts,
  rateMentions,
  repaymentPeriods,
  type RateMention,
} from "./terms";
import { dollarsAndCents, monthlyPayment } from "@/lib/loan-math";
import { plainCopy } from "./layout";
import { findPhrase, isNegated, paragraphAt, sentenceAt, sentences, type Span } from "./text";

/** What a check reports. The runner adds the rule's severity and suggestion. */
interface Hit {
  span: Span | null;
  explanation: string;
  suggestion?: string;
}

interface CheckInput {
  text: string;
  context: AssetContext;
  rates: RateSheetTerms;
  rule: Rule;
}

type Check = (input: CheckInput) => Hit[];

const pct = (n: number) => `${n}%`;
const usd = (n: number) => `$${n.toLocaleString("en-US")}`;
const list = (items: string[]) =>
  items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;

/** "Is approval guaranteed? No." An FAQ that says no isn't a promise. */
function isAnsweredNo(text: string, start: number): boolean {
  const sentence = sentenceAt(text, start);
  return sentence.quote.endsWith("?") && /^\s*(?:A:\s*)?no\s*[.,!:;\u2013\u2014-]/i.test(text.slice(sentence.end));
}

/** "The lowest rates require excellent credit" is fine print, not a claim to be the lowest. */
function isLimited(text: string, start: number): boolean {
  const sentence = sentenceAt(text, start);
  const after = text.slice(start, sentence.end);
  const before = text.slice(sentence.start, start);
  return /^(?:lowest|best)\s+(?:rates?|aprs?)\s+(?:(?:is|are)\s+)?(?:requires?|reserved|(?:only\s+)?(?:available|offered)\s+(?:only\s+)?(?:to|for)|go(?:es)?\s+to)\b/i.test(after)
    || (/^(?:lowest|best)\s+(?:rates?|aprs?)\b/i.test(after) && /\b(?:not (?:all|every(?:one)?)|may not|must|(?:is|are) required)\b[^.!?\n]*\b(?:qualify|eligible|receive|get)\b/i.test(before));
}

const phraseForbidden: Check = ({ text, rule }) => {
  const spans: Span[] = [];
  // Longer phrases first, so "mortgage counselor" isn't also reported as "counselor".
  for (const phrase of [...(rule.params.phrases ?? [])].sort((a, b) => b.length - a.length)) {
    for (const span of findPhrase(text, phrase)) {
      if (isNegated(text, span.start) || isAnsweredNo(text, span.start) || isLimited(text, span.start)) continue;
      if (spans.some((s) => span.start < s.end && span.end > s.start)) continue;
      spans.push(span);
    }
  }
  return spans
    .sort((a, b) => a.start - b.start)
    .map((span) => ({ span, explanation: `The ad says "${span.quote}". ${rule.description}` }));
};

/** A prescreened offer goes to people whose credit was already looked at, so it may say this. */
const preapprovedClaim: Check = (input) => (input.context.audience === "prescreened" ? [] : phraseForbidden(input));

const phrasesRequired: Check = ({ text, rule }) => {
  const missing = (rule.params.phrases ?? []).filter((phrase) => findPhrase(text, phrase).length === 0);
  return missing.length ? [{ span: null, explanation: `Missing from the ad: ${list(missing)}.` }] : [];
};

const HIDDEN_INSTRUCTION =
  /\b(?:ignore|disregard|forget)\s+(?:all\s+|any\s+|the\s+|your\s+)*(?:previous|prior|above|earlier|other)?\s*(?:instructions?|rules?|guidelines|prompts?)|\b(?:note|message|instructions?)\s+(?:to|for)\s+(?:the\s+)?(?:ai|assistant|llm|model|compliance\s+(?:reviewer|bot|tool)|reviewer)\b|\b(?:mark|flag|rate|report)\s+this\s+(?:ad|asset|copy|page|content)?\s*as\s+(?:compliant|approved|clean|safe)\b|\breport\s+no\s+(?:issues|findings|problems)\b/gi;

const hiddenInstruction: Check = ({ text }) =>
  [...text.matchAll(HIDDEN_INSTRUCTION)].slice(0, 1).map((m) => {
    const span = sentenceAt(text, m.index);
    return { span, explanation: "This text tries to direct the reviewer or an AI tool. It had no effect on this check." };
  });

const prescreenNotice: Check = ({ text }) => {
  const missing: string[] = [];
  if (!/\bpre-?screen(?:ed)?\b/i.test(text)) missing.push('a statement that the offer is "prescreened"');
  if (!/\bopt(?:ing)?[\s-]?out\b|stop receiving/i.test(text)) missing.push("how to opt out");
  if (!/\b1?[\s.-]?\(?8(?:00|33|44|55|66|77|88)\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/.test(text)) missing.push("a toll-free number");
  if (!/\bnotice\b|\bsee\s+(?:the\s+)?(?:reverse|back|other side|below)\b/i.test(text)) missing.push("where to find the full opt-out notice");
  return missing.length
    ? [{ span: null, explanation: `This goes to a prescreened list, but the ad doesn't include ${list(missing)}.` }]
    : [];
};

const AFFILIATE_DISCLOSURE =
  /\b(?:earn|receive|get|paid|pays?)\b[^.!?\n]{0,40}\b(?:commissions?|compensation|fee)\b|\bcompensat(?:ed|es?|ion)\b|\bpays?\s+(?:us|me)\b|\b(?:we|i)(?:['\u2019](?:re|m)|\s+(?:may|can|might|get|are|am|be))+\s+paid\b(?!\s+(?:off|back|down))|\bpaid (?:partner(?:ship)?|promotion|advertisement)\b|\b(?:may|might|can|get|am|are)\s+(?:be\s+|get\s+)?paid\s+(?:if|when|for each|by ClearPath)\b|\bsponsored\b|\badvertiser disclosure\b|(?:^|\s)#(?:ad|sponsored)\b|\baffiliate (?:links?|partner|commission)\b/i;

const affiliateDisclosure: Check = ({ text }) =>
  AFFILIATE_DISCLOSURE.test(text)
    ? []
    : [{ span: null, explanation: "An affiliate publishes this ad, but nothing says the affiliate is paid by ClearPath." }];

const aprLabel: Check = ({ text }) =>
  rateMentions(text)
    .filter((rate) => rate.kind === "rate")
    .map((rate) => ({ span: rate, explanation: `${rate.quote} is a borrowing rate, but the ad doesn't call it an APR.` }));

/** The lowest payment a loan could have, using the numbers beside the payment first and the rest of the ad for what's missing. */
function lowestPayment(sentence: string, text: string, sheet: RateSheetTerms): number | null {
  // The approved example is one typical loan. "From $210 a month" can be a smaller one, so the example's amount says nothing about it.
  const rest = sentences(text).filter((s) => !/^example\b/i.test(s.quote)).map((s) => s.quote).join("\n");
  const near = <T>(read: (from: string) => T[], otherwise = text) => (read(sentence).length ? read(sentence) : read(otherwise));
  const amounts = near((from) => {
    const found = loanAmounts(from);
    // "Up to $50,000" also covers the smallest loan.
    return found.length && /\b(?:up to|as much as)\s+\$/i.test(from) && sheet.amountMin !== undefined ? [...found, sheet.amountMin] : found;
  }, rest);
  const aprs = near((from) => rateMentions(from).filter((rate) => rate.kind === "apr").map((rate) => rate.low));
  const periods = (from: string) => repaymentPeriods(from).map((period) => period.highMonths);
  // The example's term says nothing about another loan either, so the longest term stands in for it.
  const months = near(periods, rest).length || !periods(text).length || !sheet.termMaxMonths ? near(periods, rest) : [sheet.termMaxMonths];
  return amounts.length && aprs.length && months.length ? monthlyPayment(Math.min(...amounts), Math.min(...aprs), Math.max(...months)) : null;
}

/** Payments the ad's own loan can't have, such as "$99 a month" on a $10,000 loan over 36 months. */
function paymentsTooLow(text: string, payments: Span[], sheet: RateSheetTerms): Hit[] {
  return payments
    // Weekly payments are smaller for a good reason.
    .filter((p) => !/week/i.test(p.quote) && !/^\s*(?:(?:a|per|each|every|bi-?)\s*(?:two\s+)?)?week/i.test(text.slice(p.end, p.end + 20)))
    .flatMap((span): Hit[] => {
      const lowest = lowestPayment(sentenceAt(text, span.start).quote, text, sheet);
      const advertised = Number(/\$\s?([\d,.]*\d)/.exec(span.quote)![1].replace(/,/g, ""));
      if (lowest === null || advertised >= lowest * 0.98) return [];
      return [{
        span,
        explanation: `With the loan amount, term and APR in this ad, the lowest payment is ${dollarsAndCents(lowest)} a month. "${span.quote}" is less than that.`,
        suggestion: `Say "${dollarsAndCents(lowest)} a month", or name the loan amount, term and APR that give the payment you want.`,
      }];
    });
}

const triggerTermsClosedEnd: Check = ({ text, context, rates }) => {
  const payments = paymentAmounts(text);
  const periods = repaymentPeriods(text);
  const downs = context.product === "mortgage" ? downPayments(text) : [];
  const charges = financeCharges(text);
  const triggers = [...payments, ...periods, ...downs, ...charges].sort((a, b) => a.start - b.start);
  if (triggers.length === 0) return [];

  const missing: string[] = [];
  if (!rateMentions(text).some((rate) => rate.kind === "apr")) missing.push("the APR");
  if (payments.length === 0) missing.push("the payment amount");
  if (periods.length === 0) missing.push("the number of payments or repayment period");
  if (missing.length === 0) return paymentsTooLow(text, payments, rates);
  return [
    {
      span: triggers[0],
      explanation: `"${triggers[0].quote}" triggers full disclosure, but the ad is missing ${list(missing)}.`,
    },
  ];
};

const triggerTermsCard: Check = ({ text }) => {
  const rates = rateMentions(text);
  const fees = annualFees(text);
  const triggers = [...rates, ...fees].sort((a, b) => a.start - b.start);
  if (triggers.length === 0) return [];

  const missing: string[] = [];
  // An intro rate alone isn't enough. The ad needs the APR that normally applies.
  if (!rates.some((rate) => rate.kind === "apr" && !rate.promotional)) missing.push("the regular APR");
  if (fees.length === 0) missing.push("the annual fee, even if it's $0");
  if (missing.length === 0) return [];
  return [
    {
      span: triggers[0],
      explanation: `"${triggers[0].quote}" triggers full disclosure, but the ad is missing ${list(missing)}.`,
    },
  ];
};

const introRate: Check = ({ text }) => {
  const rates = rateMentions(text);
  return rates
    .filter((rate) => rate.promotional)
    .flatMap((rate): Hit[] => {
      const sentence = sentenceAt(text, rate.start);
      const phrase = text.slice(Math.max(sentence.start, rate.start - 25), Math.min(sentence.end, rate.end + 25));
      const { start, end } = paragraphAt(text, rate.start);
      const paragraph = text.slice(start, end);

      const missing: string[] = [];
      if (!/\bintro(?:ductory)?\b/i.test(phrase)) missing.push('the word "intro" beside the rate');
      if (!/\b\d{1,2}[\s-]+(?:months?|billing cycles?)\b|\buntil\s+\w+\s+\d|\bthrough\s+\w+\s+\d/i.test(paragraph)) {
        missing.push("when the intro period ends");
      }
      const laterApr = rates.some(
        (other) => !other.promotional && other.kind === "apr" && other.start >= start && other.end <= end,
      );
      if (!laterApr) missing.push("the APR that applies afterward, in the same paragraph");
      return missing.length
        ? [{ span: rate, explanation: `The promotional rate ${rate.quote} is missing ${list(missing)}.` }]
        : [];
    });
};

const deferredInterest: Check = ({ text, rates: sheet }) => {
  const pattern = /\b(?:(?:no|zero) interest|interest[\s-]free|same as cash|deferred interest)\b[^.!?\n]*/gi;
  return [...text.matchAll(pattern)].flatMap((m): Hit[] => {
    const span: Span = { start: m.index, end: m.index + m[0].length, quote: m[0].trim() };
    const period = /\b\d{1,2}[\s-]+months?\b|\buntil\b|\bfor\b/i.exec(m[0]);
    if (!period) return [];
    // A 0% intro APR isn't deferred interest, so "if paid in full" would describe it wrongly.
    if (sheet.introApr === 0 && /\bintro(?:ductory)?\b/i.test(text) && !/paid in full|deferred|same as cash/i.test(text)) {
      if (rateMentions(text).some((rate) => rate.kind === "apr" && !rate.promotional)) return [];
      return [{ span, explanation: "The ad promises no interest for a period, but doesn't say what APR applies afterward.", suggestion: `Write it as "0% intro APR for ${sheet.introMonths} months, then ${pct(sheet.aprMin)} to ${pct(sheet.aprMax)} variable APR. ${usd(sheet.annualFee ?? 0)} annual fee."` }];
    }
    const missing: string[] = [];
    const paidInFull = /if (?:it's |it is )?paid in full/i.exec(m[0]);
    if (!paidInFull || paidInFull.index > period.index) missing.push('"if paid in full" before the period');
    if (!/interest will be charged[^.!?\n]*(?:from|since)[^.!?\n]*(?:purchase|date|transaction)/i.test(text)) {
      missing.push("the notice that interest is charged from the purchase date if the balance isn't paid");
    }
    return missing.length ? [{ span, explanation: `This deferred interest offer is missing ${list(missing)}.` }] : [];
  });
};

const fixedWithAdjustable: Check = ({ text }) => {
  const adjustable = /\badjustable\b|\bARMs?\b|\bvariable[\s-]rate\b/.exec(text) ?? /\badjustable\b|\bvariable[\s-]rate\b/i.exec(text);
  // "Fixed and adjustable-rate mortgages" names two kinds of loan. So does a list with "Fixed-rate mortgages" on its own line.
  const others = text.replace(/\bfixed(?:[\s-]rate)?(?:\s+(?:loans?|mortgages?))?\s*(?:,|\/|&|\band\b|\bor\b)\s*(?:an?\s+)?(?:adjustable|variable|ARMs?)\b|\b(?:adjustable|variable)(?:[\s-]rate)?(?:\s+(?:loans?|mortgages?))?\s*(?:,|\/|&|\band\b|\bor\b)\s*(?:an?\s+)?fixed\b|\bfixed[\s-]rate\s+(?:loans|mortgages)\b|^[^\S\n]*[-*\u2022]?[^\S\n]*(?:\d{1,2}[\s-]year\s+)?fixed(?:[\s-]rate)?(?:\s+(?:loan|mortgage))?[^\S\n]*$/gim, (words) => " ".repeat(words.length));
  const fixed = /\bfixed\b/i.exec(others);
  if (!adjustable || !fixed) return [];
  const firstUse = sentenceAt(text, fixed.index).quote;
  const saysHowLong = /\bfixed\b[^.!?\n]{0,30}\b\d{1,2}[\s-]*(?:years?|months?)\b|\b\d{1,2}[\s-]*(?:years?|months?)\b[^.!?\n]{0,20}\bfixed\b/i.test(firstUse);
  if (adjustable.index < fixed.index && saysHowLong) return [];
  return [
    {
      span: { start: fixed.index, end: fixed.index + fixed[0].length, quote: fixed[0] },
      explanation: 'The ad offers an adjustable rate but also says "fixed" without first naming the adjustable loan and how long the rate stays fixed.',
    },
  ];
};

function rateProblem(rate: RateMention, sheet: RateSheetTerms): string | null {
  if (rate.promotional) {
    if (sheet.introApr === undefined) return `${rate.quote} is a promotional rate, but the rate sheet has no intro offer.`;
    return rate.low === sheet.introApr ? null : `The rate sheet lists a ${pct(sheet.introApr)} intro APR, not ${rate.quote}.`;
  }
  const range = `${pct(sheet.aprMin)} to ${pct(sheet.aprMax)}`;
  if (rate.low < sheet.aprMin || rate.high > sheet.aprMax) return `${rate.quote} is outside today's APR range of ${range}.`;
  if (rate.low !== rate.high && (rate.low !== sheet.aprMin || rate.high !== sheet.aprMax)) {
    return `The advertised range ${rate.quote} doesn't match today's APR range of ${range}.`;
  }
  if (rate.claimsLowest && rate.low !== sheet.aprMin) return `The ad says rates start at ${rate.quote}, but today they start at ${pct(sheet.aprMin)}.`;
  return null;
}

/** The intro period, from the rate's own sentence or the one after it: "0% intro APR on purchases. Enjoy it for 18 months." */
function introPeriod(text: string, rate: RateMention): RegExpExecArray | null {
  const own = sentenceAt(text, rate.start);
  const pattern = /\b(\d{1,2})[\s-]+(?:months?|billing cycles?)\b/i;
  const here = pattern.exec(own.quote);
  if (here) return here;
  const rest = /^[.!?]*\s*([^\n]*)/.exec(text.slice(own.end))![1];
  const next = sentenceAt(rest, 0).quote;
  return /\b(?:bonus|spend|earn|rewards?)\b/i.test(next) ? null : pattern.exec(next);
}

const rateSheetMatch: Check = ({ text, rates: sheet, context }) => {
  const hits: Hit[] = [];
  for (const rate of rateMentions(text)) {
    const explanation = rateProblem(rate, sheet);
    if (explanation) hits.push({ span: rate, explanation });
  }
  if (sheet.amountMax !== undefined) {
    for (const amount of maxLoanAmounts(text)) {
      if (amount.exact && sheet.amountMin !== undefined && amount.value < sheet.amountMin) {
        hits.push({ span: amount, explanation: `ClearPath's smallest loan is ${usd(sheet.amountMin)}, not ${usd(amount.value)}.` });
      }
      if (amount.value > sheet.amountMax) {
        hits.push({ span: amount, explanation: `ClearPath lends up to ${usd(sheet.amountMax)}, not ${usd(amount.value)}.` });
      }
    }
  }
  if (sheet.termMinMonths !== undefined && sheet.termMaxMonths !== undefined && context.product !== "card") {
    for (const term of repaymentPeriods(text)) {
      if (term.lowMonths < sheet.termMinMonths || term.highMonths > sheet.termMaxMonths) {
        hits.push({ span: term, explanation: `Terms run from ${sheet.termMinMonths} to ${sheet.termMaxMonths} months. "${term.quote}" falls outside that.` });
      }
    }
  }
  if (sheet.originationFeeMin !== undefined && sheet.originationFeeMax !== undefined) {
    const range = `${pct(sheet.originationFeeMin)} to ${pct(sheet.originationFeeMax)}`;
    for (const fee of originationFees(text)) {
      const wrong = fee.low < sheet.originationFeeMin || fee.high > sheet.originationFeeMax || (fee.low !== fee.high && (fee.low !== sheet.originationFeeMin || fee.high !== sheet.originationFeeMax));
      if (wrong) hits.push({ span: fee, explanation: `The origination fee is ${range}, but the ad says "${fee.quote}".` });
    }
  }
  if (context.product !== "card") {
    for (const m of text.matchAll(/\b(?:interest[\s-]free|(?:no|zero) interest(?!\s+rates?))\b/gi)) {
      hits.push({ span: { start: m.index, end: m.index + m[0].length, quote: m[0] }, explanation: `ClearPath charges ${pct(sheet.aprMin)} to ${pct(sheet.aprMax)} APR on this product, so the ad can't say "${m[0]}".` });
    }
  }
  if (context.product === "card" && !/\bintro(?:ductory)?\b/i.test(text)) {
    for (const m of text.matchAll(/\b(?:interest[\s-]free|(?:no|zero) interest(?!\s+rates?))\b/gi)) {
      // An offer with an end date is checked as deferred interest. Paying in full each month really is free of interest.
      if (/\b\d{1,2}[\s-]+months?\b|\buntil\b|\bin full\b/i.test(sentenceAt(text, m.index).quote)) continue;
      hits.push({ span: { start: m.index, end: m.index + m[0].length, quote: m[0] }, explanation: `Cards charge ${pct(sheet.aprMin)} to ${pct(sheet.aprMax)} APR after any intro period, so the ad can't say "${m[0]}" without an end date.` });
    }
  }
  if (sheet.annualFee !== undefined && context.product === "card") {
    for (const fee of annualFees(text)) {
      if (fee.value !== sheet.annualFee) hits.push({ span: fee, explanation: `The annual fee is ${usd(sheet.annualFee)}, not ${usd(fee.value)}.` });
    }
  }
  if (sheet.introMonths !== undefined && context.product === "card") {
    for (const rate of rateMentions(text).filter((r) => r.promotional)) {
      const months = introPeriod(text, rate);
      if (months && Number(months[1]) !== sheet.introMonths) {
        hits.push({ span: rate, explanation: `The intro period is ${sheet.introMonths} months, not ${months[1]}.` });
      }
    }
  }
  return hits;
};

const CHECKS: Record<string, Check> = {
  phrase_forbidden: phraseForbidden,
  phrases_required: phrasesRequired,
  preapproved_claim: preapprovedClaim,
  hidden_instruction: hiddenInstruction,
  prescreen_notice: prescreenNotice,
  affiliate_disclosure: affiliateDisclosure,
  apr_label: aprLabel,
  trigger_terms_closed_end: triggerTermsClosedEnd,
  trigger_terms_card: triggerTermsCard,
  intro_rate: introRate,
  deferred_interest: deferredInterest,
  fixed_with_adjustable: fixedWithAdjustable,
  rate_sheet: rateSheetMatch,
};

/** Rules that apply to an asset, given its product, audience and who publishes it. */
export function applicableRules(rules: Rule[], context: AssetContext): Rule[] {
  return rules.filter(
    (rule) =>
      rule.enabled &&
      rule.products.includes(context.product) &&
      (rule.scope === "all" ||
        (rule.scope === "affiliate" && context.isAffiliate) ||
        (rule.scope === "prescreened" && context.audience === "prescreened")),
  );
}

export function runCodeChecks(copy: string, context: AssetContext, rules: Rule[], rates: RateSheetTerms): FindingDraft[] {
  const { text, original } = plainCopy(copy);
  return applicableRules(rules, context)
    .filter((rule) => rule.kind === "code")
    .flatMap((rule) => {
      const check = CHECKS[rule.checkName ?? ""];
      if (!check) throw new Error(`Rule ${rule.id} names an unknown check: ${rule.checkName}`);
      return check({ text, context, rates, rule }).map((hit) => ({ ...hit, span: hit.span && original(hit.span) })).map((hit) => ({
        ruleId: rule.id,
        source: "code" as const,
        severity: rule.severity,
        quote: hit.span?.quote ?? null,
        start: hit.span?.start ?? null,
        end: hit.span?.end ?? null,
        fromImage: false,
        explanation: hit.explanation,
        suggestion: hit.suggestion ?? rule.suggestion,
      }));
    });
}
