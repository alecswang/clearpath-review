# ClearPath Review

A compliance review app for ClearPath Financial, a made-up lender that sells personal loans, credit cards and mortgage prequalification. It replaces the Excel and email process that marketing compliance uses to approve ads.

**The idea:** marketers fix obvious problems before they submit, reviewers decide with the evidence in front of them, and approved affiliate ads stay checked after launch. A person makes every decision.

**Live app:** https://clearpath-review-eta.vercel.app

![A reviewer reads an email beside its findings. Each finding shows the words, the rule and a fix.](docs/images/review.png)

## Try it in three minutes

Open the app and select **Take the 3-minute tour**. It lights up each control and follows one ad from draft to decision. Or explore on your own:

1. As **Maya** (marketer), select **Fill in an example**, then **Check it now**.
2. As **Dana** (reviewer), open **Debt consolidation email**. Confirm a finding, then select **Request changes** and see the message write itself.
3. Open **Live ads** to see a live page that changed after it was approved.
4. As **Priya** (lead), change the lowest loan APR on the **Rate sheet** and preview which approved ads go back to the queue.

Everything in the app is sample data. The lead can reset it from the Dashboard.

**Take the tour** and the role switcher stay in the top bar on every screen because this is a demo. In a real rollout, the tour would show up for new users and then move into a help menu, and people would sign in to their own role.

## Screens

| Screen | What it's for |
|---|---|
| Submit | Send an ad as text, a file or a web page, and pre-check it first |
| My ads | Follow your ads, and send a new version when a reviewer asks |
| Queue | See what to review next, and approve low-risk ads together |
| Ad | Read the ad beside its findings and decide |
| Live ads | Watch live pages for changes after approval |
| Rules | Edit what gets checked, the rates ads are compared with, who gets new ads and how long reviews may take |
| Dashboard | Track throughput and export the audit trail |

After approval, a daily check compares each live page with the approved wording:

![A partner's page changed after approval. The approved wording and the page's wording sit side by side.](docs/images/live-ads.png)

## Run it

You need Node 20.19 or later and Docker.

```bash
npm install
npm run db:up       # starts Postgres in Docker
npm run db:setup    # creates the tables and sample data
npm run dev
```

It works with no keys. To turn on Claude, copy `env.example` to `.env.local` and add an `ANTHROPIC_API_KEY`.

```bash
npm test                               # unit tests
npx playwright install chromium        # once, before the browser tests
npm run build && npm run test:e2e      # browser tests, in their own database
npm run eval                           # scores the pre-check on labeled ads
npm run format                         # formats the code with Prettier
```

## Docs

1. [Problem and metrics](docs/1-problem-and-metrics.md)
2. [Product decisions](docs/2-product-decisions.md)
3. [Architecture](docs/3-architecture.md)
4. [Rules](docs/4-rules.md), each with its source
5. [Evaluation](docs/5-evaluation.md)

The app helps reviewers and isn't legal advice.
