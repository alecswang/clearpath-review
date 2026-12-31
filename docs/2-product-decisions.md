# Product decisions

## Three rules I held to

1. **A person makes every decision.** The pre-check finds problems. It never approves or rejects.
2. **The app says what it doesn't know.** If Claude is down, the ad says "Code checks only". It never looks clean by accident.
3. **Few screens.** A new idea has to fit an existing screen, or it goes in the list at the end.

## What I built and why

| Feature | Why it's here |
|---|---|
| Pre-check before submitting | The cheapest review round is the one that never happens |
| Findings with a quote, a rule, a source and a fix | A reviewer can check the claim without leaving the page |
| Rate sheet | Many ads break a rule because a number is old. When a rate changes, approved ads that no longer match go back to the queue |
| Risk score with reasons | It's a sum of points a reviewer can read, not a guess from a model |
| Approving clean ads together | A filter shows low-risk ads where the checks found no problems. A reviewer can approve several at once, under their own name. Nothing is approved automatically, because the checks can miss things |
| One time or ongoing | A one-time email is finished after it goes out, so nobody reviews it again. An ongoing ad gets a last day it's OK to use, then comes back for review |
| Approval of an exact version | See below |
| Edit and approve | One missing sentence shouldn't cost three days. The edit becomes a new version, and the code checks run on it before it's approved. Claude doesn't read it again, because a reviewer just did |
| Assigning ads | A shared queue lets people skip the hard ads. Each new ad goes to the reviewer with the fewest waiting, and anyone who reviews can hand it to someone else. When a reviewer is away, one switch moves their ads to the others. An ad due within a day can go to any reviewer who has finished their own |
| A reason for a rush | An urgency setting would end up as "urgent" on everything. The launch date already sets the due date, so the app only asks why when a normal review won't fit |
| Starting from an approved ad | Most new ads are small changes to old ones. The new ad still gets its own review |
| Who gets sent back most | One conversation with a marketer or affiliate can save many review rounds |
| Live page check | An approval means little if the live page says something else. Hidden words don't count as shown |
| Audit trail | Mortgage advertisers must keep ad records for 24 months under 12 CFR 1014.5, and an examiner will ask who approved what |

## What "approved" means here

An approval covers one version. The app saves a SHA-256 fingerprint of the copy and any uploaded file, and copies it onto the decision. Any change makes a new version with a new fingerprint, and that version needs its own approval. The database refuses edits to versions, decisions and the audit trail.

A fingerprint can't check a live page, because menus and footers would change it. So the check looks for each approved sentence on the page, then runs the code checks on everything else.

The app can't stop someone from publishing an ad that was never submitted, and it can only check pages it has been told about. Closing that gap means connecting to the email and ad tools that publish.

## Choices someone could disagree with

- **High-severity findings block approval,** and so does any finding a reviewer has confirmed. Each one has to be fixed, or dismissed with a reason. It's slower on purpose.
- **The people who submit ads can't approve them.** Only marketers and affiliates submit, and only reviewers and the lead decide.
- **Dismissing a finding needs a reason. Confirming one doesn't.** Dismissing is the riskier choice, and the reasons show which rules need work.
- **Rejecting closes that ad for good.** The submitter can start a new ad from it, and that one gets its own review. "Request changes" is there for everything fixable, and it keeps the same ad and its history.
- **Reviews are due in three business days,** or the day before launch if that's sooner. An ad that lost its approval is due in one, because it may still be running. I picked those numbers, and the compliance lead can change them in the app.

## What I left out

- **Email alerts.** Notifications are in the app only.
- **Real sign-in.** The demo has one-click roles. A real rollout would use the company's single sign-on.
- **Video and audio ads.** They need transcripts and frame checks.
- **Blocking publication** in the email and ad tools. I'd build this next, because it closes the biggest gap above.
- **Learning from dismissals.** The Dashboard shows them, and a person changes the rule.

I looked at other public projects for feature ideas. The code, text and sample data here are original.
