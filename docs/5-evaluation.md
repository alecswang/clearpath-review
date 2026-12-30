# Evaluation

`evals/ads.ts` holds 24 made-up ads: 6 clean, 18 with problems. Together the problem ads break 19 rules. I labeled them before the first run. Run it with `npm run eval`, and the full output goes to `evals/results.json`.

## Results

| | Problems found | False alarms | Clean ads flagged |
|---|---|---|---|
| Code checks only | 10 of 19 | 0 | 0 of 6 |
| Code checks and Claude | Not run yet | Not run yet | Not run yet |

The code checks found every problem with a clear trigger, such as an old rate or a missing notice. The nine they missed need judgment: reworded claims ("the answer is always yes"), ads that discourage some applicants, fine print that contradicts the headline, and small print in an image. That's the work Claude is there for.

## How to read this

- **The set is small and I wrote it.** It shows that the checks do what they were built to do. It doesn't predict results on ClearPath's real ads.
- **Missed problems matter more than false alarms.** A false alarm costs a reviewer a few seconds. A missed problem can reach customers.
- **Claude's answers can vary** a little between runs.

Before real use, I'd label a few hundred past ads with ClearPath's reviewers, including ones they disagreed on, and rerun this whenever a rule or the prompt changes.
