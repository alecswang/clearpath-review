# Problem and metrics

## The problem

ClearPath sells personal loans, credit cards and mortgage prequalification. A compliance reviewer has to approve every ad before it runs, including ads that affiliates publish. An affiliate is an outside website that ClearPath pays for each customer it sends.

Reviews happen in Excel and email today, and the backlog holds back growth. I haven't watched the team work, so these are my assumptions about where the time goes:

| Cause | What it costs | What the app does |
|---|---|---|
| Ads arrive with obvious problems | A full review round to say "add the APR" | Marketers run the pre-check before they submit |
| Nobody knows what to review next | Urgent and risky ads wait behind easy ones | Each ad gets a reviewer when it arrives. The queue sorts by due date and shows a risk score with its reasons |
| Reviewers look up rules and rates by hand | Minutes on every ad | Each finding shows the words, the rule, the source and a fix |
| Feedback goes back and forth by email | Extra versions, lost context | The change request writes itself from confirmed findings, and version 2 shows what was fixed |
| Small edits need a full round | Days of waiting for one sentence | A reviewer can edit the ad and approve it |
| Nobody watches ads after approval | Violations found by a regulator or a customer | A daily check compares each affiliate page with the approved ad |

## Who uses it

- **Marketers** want an answer before their launch date.
- **Affiliates** want the same, and see only their own company's ads.
- **Reviewers** want to spend their time on judgment, not on lookups.
- **The compliance lead** owns the rules, the rates and the record an examiner would ask for.

## How to tell if it works

**Main measure: decisions per reviewer per week.** It's throughput, and it doesn't grow just because the team hires.

**What drives it:**
- Median time from sending a version to a decision
- Share of ads approved on the first try, with no reviewer edits
- Versions per approval
- Share of the queue that is overdue

**What stops it from being gamed:** the number of approved ads found in violation in the last 4 weeks, next to the 4 weeks before. A team can approve more ads by reading less, and this number would show it.

**What keeps the pre-check honest:** how often reviewers dismiss each rule's findings. A rule that is usually dismissed wastes time and needs a better check.

The Dashboard shows all of these. Its history is sample data, so the trends show how the screen works and don't prove any result. In a real pilot I'd record two weeks of the Excel process first, then compare.
