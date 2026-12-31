# Evaluation

`evals/ads.ts` holds 24 made-up ads: 6 clean, 18 with problems. Together the problem ads break 19 rules. I labeled them before the first run. Run it with `npm run eval`, and the full output goes to `evals/results.json`.

## Results

| | Problems found | False alarms | Clean ads flagged |
|---|---|---|---|
| Code checks only | 10 of 19 | 0 | 0 of 6 |
| Code checks and Claude | 18 of 19 | 2 | 0 of 6 |

The code checks found every problem with a clear trigger, such as an old rate or a missing notice. The nine they missed need judgment: reworded claims ("the answer is always yes"), ads that discourage some applicants, fine print that contradicts the headline, and small print in an image. That's the work Claude is there for, and it found eight of them.

The ninth comes and goes between runs. An ad says "Zero fees. Ever." above an origination fee. The code checks flag "Zero fees" as wrong against the rate sheet, so Claude often doesn't report the contradiction again. It found it in some runs that day and missed it in others, this one included. The ad is still stopped with a high-severity finding, but under a different rule than my label, so I count it as missed.

Both false alarms were extra findings on ads that already had a real problem. One said that quoting only 9.99% hides how high the rate can go. The other asked for proof of "apply in five minutes". A reviewer could reasonably keep either. I count them because my labels didn't include them.

These are the results of one run on December 30, 2026, with `claude-opus-5-6`.

## How to read this

- **The set is small and I wrote it.** It shows that the checks do what they were built to do. It doesn't predict results on ClearPath's real ads.
- **Missed problems matter more than false alarms.** A false alarm costs a reviewer a few seconds. A missed problem can reach customers.
- **Claude's answers vary** between runs. Across the runs I made that day, it found 18 or 19 of the 19 problems, with two or three false alarms, and never flagged a clean ad.

Before real use, I'd label a few hundred past ads with ClearPath's reviewers, including ones they disagreed on, and rerun this whenever a rule or the prompt changes.
