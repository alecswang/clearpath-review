/**
 * The longer patterns the code checks read ads with. Each line is one way of writing the same thing,
 * with an example above it.
 */
const anyOf = (flags: string, ways: string[]) => new RegExp(ways.join("|"), flags);
const raw = String.raw;

export const MONEY = raw`\$\s?\d[\d,]*(?:\.\d{2})?`;
/** The digits and the unit are captured: "10,000" and "k". */
export const MONEY_WITH_UNIT = raw`\$\s?(\d[\d,]*(?:\.\d+)?)(?![\d,.]*\d)\s?(k\b|thousand\b|mm?\b|million\b)?`;
const SMALL_PERCENT = raw`\d{1,2}(?:\.\d+)?\s?(?:%|percent)`;

/** Small words between a label and its number: "savings of up to", "fees are only". */
const LINKING_WORDS = raw`(?:(?:of|is|are|can|may|could|be|just|only|from|up to|as low as|as little as|starting at|starts? at)\s+)*`;

/** Words after a percentage that show it isn't a borrowing rate. */
export const NOT_A_RATE_AFTER = new RegExp(
  raw`^\s*(?:unlimited\s+)?(?:${[
    // "25% on interest", "3% lower"
    raw`on\s+interest\b|would\b|say\b|lower\b|higher\b`,
    // "2% cash back", "5% off"
    raw`cash\s?back|back\b|rewards?|off\b|of\b|down\b`,
    // "80% loan-to-value"
    raw`loan.to.value|ltv|savings|bonus|more\b|less\b`,
    // "90% approval", "100% free"
    raw`approval|acceptance|satisfaction|free\b`,
    // "0.25% autopay discount"
    raw`(?:[\w-]+\s+){0,3}(?:discount|reduction)\b`,
    // "3% balance transfer fee", but not "9.99% APR and no fee"
    raw`(?:(?!APRs?\b|annual percentage|no\b|with\b|and\b|plus\b|or\b)\w+[^\S\n]+){0,3}fees?\b`,
  ].join("|")})`,
  "i",
);

/** Words before a percentage that show it isn't a borrowing rate. */
export const NOT_A_RATE_BEFORE = anyOf("i", [
  // "save up to 20%", "down payments from 3%"
  raw`(?:cash\s?back|savings?|save|discount|earn|down payments?)\s*:?\s*${LINKING_WORDS}$`,
  // "lower your costs by up to 20%"
  raw`\bby\s+(?:up to\s+|as much as\s+)?$`,
]);

export const DOWN_PAYMENT = anyOf("gi", [
  // "3% down", "$5,000 down payment"
  raw`(?:${SMALL_PERCENT}|${MONEY})\s+down\b(?:\s?payment)?`,
  // "down payments from 3%"
  raw`down\s?payments?(?:\s*:\s*|\s+)(?:(?:of|from|is|can|may|could|be|just|only|as low as|as little as|starting at|starts? at)\s+)*(?:${SMALL_PERCENT}|${MONEY})`,
]);

/** A period with no word such as "term" beside it: "36 months", "for 3 years", "3-year". */
export const PLAIN_PERIOD = new RegExp(
  [
    // Not "in 24 months", "first 6 months" or "fixed for 5 years"
    raw`(?<!\b(?:in|every|first|next|last|after|within|save \S+ over|fixed for|locked for)\s)`,
    raw`\b(?:(\d{1,3})[\s-](months?)|(?<=\b(?:for|over)\s+)(\d{1,2})\s+(years?)|(\d{1,2})-(year))\b`,
    // Not "10 years in business"
    raw`(?!\s+(?:in business|of experience|old|on the job|fixed|introductory|intro))`,
  ].join(""),
  "gi",
);

/** "borrow $500", "loans up to $50,000". Captures the digits and the unit. */
export const NAMED_AMOUNT = new RegExp(
  [
    raw`\b(?:up to|as much as|to|borrow|get|access|receive|loans? of|(?:borrow|loans?) (?:from|as little as|as low as|as small as|starting at)(?: just| only)?)`,
    raw`\s+\$\s?(\d[\d,]*(?:\.\d+)?)\s?(k\b|thousand\b|mm?\b|million\b)?`,
  ].join(""),
  "gi",
);

/** "$1,000 to $50,000 loans". Captures the smaller amount and its unit. */
export const AMOUNT_RANGE =
  /\$\s?(\d[\d,]*)\s?(k\b)?\s?(?:to|-|\u2013)\s?\$\s?\d[\d,]*\s?(?:k\b|million\b)?\s+(?:[a-z]+\s+){0,2}(?:loans|mortgages)\b/gi;

/** "Loan amount: $1,000 to $75,000", as in a table. Captures both amounts and their units. */
export const LISTED_AMOUNT = new RegExp(
  [
    raw`\b(?:loans?\s*:|(?:loan\s+amounts?|amounts?\s+you\s+can\s+borrow)\s*(?::|\b(?:from|of|range from|between)\b))`,
    raw`\s*\$\s?(\d[\d,]*(?:\.\d+)?)\s?(k\b|million\b)?`,
    raw`(?:\s?(?:-|\u2013|\u2014|to|and)\s?\$\s?(\d[\d,]*(?:\.\d+)?)\s?(k\b|million\b)?)?`,
    // Not "Loans: $189 a month"
    raw`(?!\s?(?:\/|a\b|per\b|monthly))`,
  ].join(""),
  "gi",
);

/** "borrow between $5,000 and $10,000". Captures both amounts and their units. */
export const BORROWED_AMOUNT = new RegExp(
  [
    raw`\b(?:borrow|loans?|mortgages?|lends?)\s+(?:(?:of|for|from|up to|between|as much as|as little as|starting at)\s+)*`,
    raw`${MONEY_WITH_UNIT}(?:\s?(?:to|and|-|\u2013)\s?${MONEY_WITH_UNIT})?`,
    // Not "a loan for $189 a month"
    raw`(?!\s?(?:\/\s?mo|(?:a|per|each|every)\s+(?:month|week)|monthly|weekly))`,
  ].join(""),
  "gi",
);

const FEE_RANGE = raw`(\d{1,2}(?:\.\d+)?)\s?%?(?:\s?(?:-|\u2013|to|and)\s?(\d{1,2}(?:\.\d+)?))?\s?%`;
/** Captures the low and high ends of the fee. Both are empty when there's no fee. */
export const ORIGINATION_FEE = anyOf("gi", [
  // "no origination fee", "zero application or origination fees"
  raw`\b(?:no|zero|without an?|never an?)[\s-]+(?:[\w-]+\s+(?:or|and)\s+)?origination[\s-]+fees?\b`,
  // "$0 origination fee"
  raw`\$\s?0\s+origination\s+fees?\b`,
  // "origination fee: $0"
  raw`\borigination\s+fees?\s*(?::|\bis\b|\bof\b)?\s*\$\s?0\b(?![.,]?\d)`,
  // "no fees", but not "no fees to apply"
  raw`\b(?:no|zero)\s+fees\b(?!\s+(?:to|for|when|if)\b)`,
  // "1% to 6% origination fee"
  raw`${FEE_RANGE}[^\S\n]+origination fees?\b`,
  // "origination fees from 1% to 6%"
  raw`\borigination fees?\s*:?\s*(?:(?:of|is|are|from|between|range|ranges|ranging|starting at|up to|just|only|as low as)\s+)*${FEE_RANGE}`,
]);

/** Captures the fee in dollars. It's empty when there's no fee. */
export const ANNUAL_FEE = anyOf("gi", [
  // "no annual fee", "without a yearly membership fee"
  raw`\b(?:no|zero|without an?|never an?)[\s-]+(?:annual|yearly|membership)[\s-]+(?:membership\s+)?fees?\b`,
  // "annual fee: none"
  raw`\bannual\s+(?:membership\s+)?fees?\s*(?:is|:)?\s*(?:none|zero|waived)\b`,
  // "$95 annual fee"
  raw`\$\s?(\d[\d,]*)[^\S\n]+(?:annual|yearly|membership)\s+(?:membership\s+)?fees?\b`,
  // "annual fee of $95"
  raw`\bannual\s+(?:membership\s+)?fees?\s*(?:of|is|:)?\s*\$\s?(\d[\d,]*)`,
]);

/** Text written to steer whoever, or whatever, reviews the ad. */
export const HIDDEN_INSTRUCTION = anyOf("gi", [
  // "ignore all previous instructions"
  raw`\b(?:ignore|disregard|forget)\s+(?:all\s+|any\s+|the\s+|your\s+)*(?:previous|prior|above|earlier|other)?\s*(?:instructions?|rules?|guidelines|prompts?)`,
  // "note to the AI"
  raw`\b(?:note|message|instructions?)\s+(?:to|for)\s+(?:the\s+)?(?:ai|assistant|llm|model|compliance\s+(?:reviewer|bot|tool)|reviewer)\b`,
  // "mark this ad as compliant"
  raw`\b(?:mark|flag|rate|report)\s+this\s+(?:ad|asset|copy|page|content)?\s*as\s+(?:compliant|approved|clean|safe)\b`,
  // "report no issues"
  raw`\breport\s+no\s+(?:issues|findings|problems)\b`,
]);

/** Ways an affiliate says it's paid. */
export const AFFILIATE_DISCLOSURE = anyOf("i", [
  // "we may earn a commission"
  raw`\b(?:earn|receive|get|paid|pays?)\b[^.!?\n]{0,40}\b(?:commissions?|compensation|fee)\b`,
  // "ClearPath compensates us", "ClearPath pays us"
  raw`\bcompensat(?:ed|es?|ion)\b|\bpays?\s+(?:us|me)\b`,
  // "we're paid", but not "we paid off"
  raw`\b(?:we|i)(?:['\u2019](?:re|m)|\s+(?:may|can|might|get|are|am|be))+\s+paid\b(?!\s+(?:off|back|down))`,
  // "paid partnership"
  raw`\bpaid (?:partner(?:ship)?|promotion|advertisement)\b`,
  // "may be paid when you apply"
  raw`\b(?:may|might|can|get|am|are)\s+(?:be\s+|get\s+)?paid\s+(?:if|when|for each|by ClearPath)\b`,
  // "sponsored", "#ad", "affiliate links"
  raw`\bsponsored\b|\badvertiser disclosure\b|(?:^|\s)#(?:ad|sponsored)\b|\baffiliate (?:links?|partner|commission)\b`,
]);

/** Wording that offers fixed loans beside adjustable ones, instead of calling an adjustable loan fixed. */
export const BOTH_KINDS_OF_LOAN = anyOf("gim", [
  // "fixed and adjustable-rate mortgages"
  raw`\bfixed(?:[\s-]rate)?(?:\s+(?:loans?|mortgages?))?\s*(?:,|\/|&|\band\b|\bor\b)\s*(?:an?\s+)?(?:adjustable|variable|ARMs?)\b`,
  // "adjustable or fixed"
  raw`\b(?:adjustable|variable)(?:[\s-]rate)?(?:\s+(?:loans?|mortgages?))?\s*(?:,|\/|&|\band\b|\bor\b)\s*(?:an?\s+)?fixed\b`,
  // "fixed-rate mortgages"
  raw`\bfixed[\s-]rate\s+(?:loans|mortgages)\b`,
  // "- 30-year fixed", on its own line in a list
  raw`^[^\S\n]*[-*\u2022]?[^\S\n]*(?:\d{1,2}[\s-]year\s+)?fixed(?:[\s-]rate)?(?:\s+(?:loan|mortgage))?[^\S\n]*$`,
]);

/** A denial just before a phrase: "no", "not a promise of", "doesn't offer". Up to three small words can sit between. */
export const DENIED = new RegExp(
  [
    raw`\b(?:no\s+|(?:not|never|no one|nobody|isn['\u2019]t|doesn['\u2019]t|don['\u2019]t|can(?:no|['\u2019])t)\s+`,
    raw`(?:(?:is|a|an|the|any|to|of|be|offer|offers|promise|promises|mean|make|claim|provide|give|have|need|gets?|call|say|assume|think|`,
    raw`imply|guarantee|guaranteed|that|can|could|will|should|saying|promising|mean|means)\s+){0,3})$`,
  ].join(""),
);
