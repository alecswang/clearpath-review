# Rules

This file is generated from `rulebook/` by `npm run docs:rules`. Edit the JSON, not this page.

The app starts with 26 rules. Code handles 22 of them because they have a clear trigger. Claude handles the other 4, which need judgment, and it also looks for reworded versions of the banned phrases.

The rules summarize the regulations. They help a reviewer and aren't legal advice, and ClearPath's counsel should approve them before real use.

Where the source says "ClearPath policy", I wrote the rule as an example of a company standard and didn't tie it to a specific law.

## Every product

| Rule | What it says | Severity | Checked by | Source |
|---|---|---|---|---|
| Advertised terms match the rate sheet | Every advertised rate, amount, term and fee must match what ClearPath offers today. | high | Code | [12 CFR 1026.24(a) and 1026.16(a)](https://www.law.cornell.edu/cfr/text/12/1026.24) |
| No promise of approval | ClearPath reviews every application, so an ad can't promise approval. | high | Code | [UDAAP, 12 U.S.C. 5531 and 5536](https://www.law.cornell.edu/uscode/text/12/5531) |
| No claim that credit isn't checked | ClearPath checks credit before it lends. | high | Code | [UDAAP, 12 U.S.C. 5531 and 5536](https://www.law.cornell.edu/uscode/text/12/5531) |
| No pressure that isn't real | Deadlines and scarcity must be true. ClearPath's standard products don't expire. | medium | Code | ClearPath policy |
| No unsupported "best" or "lowest" claim | A claim to be the lowest or the best needs evidence on file. | medium | Code | [FTC Policy Statement on Advertising Substantiation](https://www.ftc.gov/legal-library/browse/ftc-policy-statement-regarding-advertising-substantiation) |
| No instructions aimed at a reviewer | Copy that tries to direct a reviewer or an AI tool is treated as tampering. | high | Code | ClearPath policy |
| Prescreened offers carry the opt-out notice | An offer sent to a prescreened list must say how to opt out, with a toll-free number and a pointer to the long notice. Prescreened lists only. | high | Code | [12 CFR 1022.54](https://www.law.cornell.edu/cfr/text/12/1022.54) |
| Affiliates disclose that they're paid | An affiliate must clearly say it earns money from ClearPath. Affiliate ads only. | high | Code | [16 CFR 255.5](https://www.law.cornell.edu/cfr/text/16/255.5) |
| Overall impression isn't misleading | The headline, the claims and the fine print together must leave a reasonable person with a true picture. | high | Claude | [UDAAP, 12 U.S.C. 5531 and 5536](https://www.law.cornell.edu/uscode/text/12/5531) |
| Nothing discourages protected applicants | Words or images must not suggest that people are unwelcome because of race, religion, sex, marital status, age, national origin or public assistance income. | high | Claude | [12 CFR 1002.4(b)](https://www.law.cornell.edu/cfr/text/12/1002.4) |
| Important terms are easy to see | Costs and limits must be readable and close to the claim they qualify. This matters most in images. | medium | Claude | [12 CFR 1026.24(b) and 1026.16(a)(1)](https://www.law.cornell.edu/cfr/text/12/1026.24) |
| Other factual claims can be proven | Savings, speed and comparison claims need evidence on file. | medium | Claude | [FTC Policy Statement on Advertising Substantiation](https://www.ftc.gov/legal-library/browse/ftc-policy-statement-regarding-advertising-substantiation) |

## Personal loan

| Rule | What it says | Severity | Checked by | Source |
|---|---|---|---|---|
| Only a prescreened offer says "pre-approved" | Nobody has reviewed this reader's credit yet, so the ad can't say they're approved. A prescreened offer can. | high | Code | [UDAAP, 12 U.S.C. 5531 and 5536](https://www.law.cornell.edu/uscode/text/12/5531) |
| Rates are stated as an APR | A stated borrowing rate must be called an annual percentage rate. ClearPath accepts the abbreviation "APR". | high | Code | [12 CFR 1026.24(c)](https://www.law.cornell.edu/cfr/text/12/1026.24) |
| Payment details come with full terms | A payment amount, number of payments, repayment period or finance charge amount means the ad must also state the repayment terms and the APR. An APR alone doesn't trigger this. | high | Code | [12 CFR 1026.24(d)](https://www.law.cornell.edu/cfr/text/12/1026.24) |

## Credit card

| Rule | What it says | Severity | Checked by | Source |
|---|---|---|---|---|
| Only a prescreened offer says "pre-approved" | Nobody has reviewed this reader's credit yet, so the ad can't say they're approved. A prescreened offer can. | high | Code | [UDAAP, 12 U.S.C. 5531 and 5536](https://www.law.cornell.edu/uscode/text/12/5531) |
| Fee and rate claims come with full terms | Stating a rate or fee, including "no annual fee", means the ad must also state the APR and the annual fee. | high | Code | [12 CFR 1026.16(b)(1)](https://www.law.cornell.edu/cfr/text/12/1026.16) |
| Intro rates say intro, when they end and what comes next | The word "intro" must sit beside each promotional rate. The end of the period and the later APR must be close by, not in a footnote. | high | Code | [12 CFR 1026.16(g)](https://www.law.cornell.edu/cfr/text/12/1026.16) |
| "No interest" says "if paid in full" | A deferred interest offer must say "if paid in full" before the period, and say interest is charged from the purchase date if it isn't. | high | Code | [12 CFR 1026.16(h)](https://www.law.cornell.edu/cfr/text/12/1026.16) |

## Mortgage prequalification

| Rule | What it says | Severity | Checked by | Source |
|---|---|---|---|---|
| Rates are stated as an APR | A stated borrowing rate must be called an annual percentage rate. ClearPath accepts the abbreviation "APR". | high | Code | [12 CFR 1026.24(c)](https://www.law.cornell.edu/cfr/text/12/1026.24) |
| Payment details come with full terms | A down payment, payment amount, number of payments, repayment period or finance charge amount means the ad must also state the repayment terms and the APR. | high | Code | [12 CFR 1026.24(d)](https://www.law.cornell.edu/cfr/text/12/1026.24) |
| "Fixed" isn't used for an adjustable loan | An ad that offers an adjustable rate can't call it fixed without the time limits the rule requires. | high | Code | [12 CFR 1026.24(i)(1)](https://www.law.cornell.edu/cfr/text/12/1026.24) |
| No false link to the government | An ad can't call the product a government program or suggest an official tie, unless it's a real FHA, VA or similar loan. | high | Code | [12 CFR 1026.24(i)(3) and 1014.3(n)](https://www.law.cornell.edu/cfr/text/12/1014.3) |
| No claim that a mortgage wipes out debt | A new loan replaces debt. It doesn't remove it. | high | Code | [12 CFR 1026.24(i)(5)](https://www.law.cornell.edu/cfr/text/12/1026.24) |
| A lender's staff aren't "counselors" | A for-profit lender can't call itself or its staff counselors in a mortgage ad. | medium | Code | [12 CFR 1026.24(i)(6)](https://www.law.cornell.edu/cfr/text/12/1026.24) |
| Prequalification isn't called preapproval | ClearPath offers prequalification. An ad can't say the reader has been preapproved or is guaranteed a loan. | high | Code | [12 CFR 1014.3(q)](https://www.law.cornell.edu/cfr/text/12/1014.3) |
| NMLS number and Equal Housing statement appear | Every ClearPath mortgage ad shows the company NMLS number and "Equal Housing Lender". | medium | Code | ClearPath policy |

## Two choices to confirm with counsel

- **"APR" as an abbreviation.** 12 CFR 1026.24(c) asks for the term "annual percentage rate". I found official commentary that allows "APR" for open-end credit such as cards, but couldn't confirm the same for loans and mortgages. The app accepts "APR" for all three.
- **An APR alone isn't a trigger for loans.** Under 12 CFR 1026.24(d)(1), the triggers are the down payment, the number of payments or repayment period, a payment amount, and a finance charge amount. A loan ad that only states an APR isn't flagged for missing terms.
