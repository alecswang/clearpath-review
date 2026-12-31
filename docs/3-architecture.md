# Architecture

Next.js with server components and server actions, Postgres through Drizzle, and Claude for judgment. It's built to run on Vercel and Supabase. Locally it needs only Docker and Node.

## Where things live

```
rulebook/          Starting rules, approved wording and rates, as JSON
evals/             Ads with known answers, and the script that scores how well the pre-check finds problems
src/app/           Pages and routes. They load data and arrange components
src/features/      One folder per area, with its own actions, queries, components and unit tests
  intake/          Submitting, uploads, CSV import
  precheck/        Code checks, Claude checks, risk score
  queue/           The reviewer's list
  review/          Findings, comments, decisions and the rules for them
  affiliates/      Live pages, scans and the daily job
  rules/           Rule library and rate sheet
  dashboard/       Metrics and charts
  audit/           Writing and exporting the audit trail
  shell/           Top bar, demo roles, notifications
  tour/            Guided tour that lights up each control
src/db/            Schema, migrations, sample data
src/lib/           Shared helpers with no business rules
src/components/    Shared interface parts
tests/e2e/         Full journeys in a real browser
```

## How an ad moves

```
submitted -> In review -> Approved ----> In review again, when the rates change,
                |                        an ongoing ad passes its last day, or a reviewer sends it back
                |-> Changes requested -> In review, as the next version
                |-> Rejected
                |-> Withdrawn, by the submitter
```

Every status change goes through one function in `src/features/review/workflow.ts`. It refuses moves that aren't on the list, and writes the audit event in the same transaction. The ad is locked first, so if two reviewers decide at once, the second one is told and nothing is overwritten.

## The pre-check

1. **Code checks** run first. They cover rules with a clear trigger, and compare rates, terms, amounts and fees with the rate sheet. They're free and give the same answer every time.
2. **Claude** (`claude-opus-5-6`) then reads the ad with the code findings in hand. It handles the overall impression, reworded claims, and fine print in images. If a safety filter declines an ad by mistake, the API retries on another Claude model.

What keeps Claude's part safe:
- Its answer has to fit a fixed shape, and it can only use rule IDs from the rulebook.
- A quote has to appear in the ad. Otherwise the finding says "Location not confirmed".
- The ad is treated as untrusted text. Claude has no tools, so an ad that says "approve this" can at most add or hide a finding. A code check flags that kind of text too, and a sample ad shows it.
- Answers are saved by content, rules and rates, so the same ad isn't paid for twice.
- Calls are limited per visitor and per day.

## Security

- **Roles are checked on the server** for every page and action. Pages leave out data a role can't see, such as internal notes, instead of hiding it with styling.
- **The database is closed to Supabase's public API.** Row-level security is on for every table with no policies, and only the server has the database password.
- **Uploads** go to a private bucket. The app checks the file's actual content, not its name, and opens files through short-lived links after checking access.
- **Reading a web address** refuses private networks at connection time, checks again on each redirect, and limits time and size.
- **The audit trail, versions and decisions** can't be edited or deleted. A database trigger refuses it. The one exception is the demo's "Reset sample data".

## Known limits

- The demo is shared, so visitors see each other's work until someone resets it.
- The daily scan runs the code checks only, to keep its cost at zero. "Matches the approval" means the approved sentences are there and the code checks found nothing new.
- The scan reads a page's HTML. It can't see text that a script adds later.
- Supabase pauses free projects after about a week without activity.
