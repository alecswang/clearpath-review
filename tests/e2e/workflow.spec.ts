import { expect, type Page } from "@playwright/test";
import { as, fillWhenReady, precheckDone, submitAd, test } from "./helpers";

test("filters survive opening an ad, search reads the ad's words, and the next ad follows the list", async ({
  browser,
}) => {
  const luis = await as(browser, "Luis Romero");
  await luis.goto("/queue");
  await luis.getByLabel("Search ads").fill("juggling credit card bills");
  await expect(luis.locator("[data-tour-row]")).toHaveCount(1);
  await luis.getByRole("link", { name: "Debt consolidation email" }).click();
  await expect(luis.getByRole("heading", { name: "Debt consolidation email" })).toBeVisible();
  await luis.locator("main").getByRole("link", { name: "Queue", exact: true }).click();
  await expect(luis.getByLabel("Search ads")).toHaveValue("juggling credit card bills");

  await luis.getByLabel("Search ads").fill("");
  await luis.getByLabel("Product", { exact: true }).selectOption("card");
  const cards = await luis
    .locator("[data-tour-row]")
    .evaluateAll((rows) => rows.map((r) => r.getAttribute("data-tour-row")));
  await luis.locator("[data-tour-row] a").first().click();
  await luis.waitForURL(`**/assets/${cards[0]}`);
  await precheckDone(luis);
  await luis.getByRole("button", { name: "Request changes" }).click();
  await luis.getByLabel("Message to the submitter").fill("Please add the card terms.");
  await luis.getByRole("dialog").getByRole("button", { name: "Send" }).click();
  await luis.waitForURL(`**/assets/${cards[1]}`);
  await luis.goBack();
  await luis.goBack();
  await expect(luis.getByLabel("Product", { exact: true })).toHaveValue("card");
});

test("reviewers can hand work to each other, and the new reviewer is told", async ({ browser }) => {
  const dana = await as(browser, "Dana Brooks");
  await dana.goto("/assets/CP-1003");
  await dana.getByLabel("Reviewer").selectOption({
    label: await dana.getByLabel("Reviewer").locator("option", { hasText: "Luis Romero" }).innerText(),
  });
  await expect(dana.getByText("Reviewer changed.")).toBeVisible();
  const luis = await as(browser, "Luis Romero");
  await luis.getByRole("button", { name: /notification/i }).click();
  await expect(luis.getByText("Dana Brooks assigned you First-time buyer landing page")).toBeVisible();
  await luis.goto("/assets/CP-1003");
  await expect(luis.getByLabel("Reviewer").locator("option:checked")).toContainText("You");
});

test("a reviewer can answer findings from the keyboard", async ({ browser }) => {
  const dana = await as(browser, "Dana Brooks");
  await dana.goto("/assets/CP-1008");
  await precheckDone(dana);
  const open = dana.locator("[data-finding-card][data-status=open]");
  const count = await open.count();
  expect(count).toBeGreaterThan(1);
  // The first press can beat the page's own scripts right after it loads.
  await expect(async () => {
    await dana.keyboard.press("k");
    await expect(dana.locator("[data-finding-card]").first()).toHaveClass(/bg-accent-soft/, { timeout: 500 });
  }).toPass();
  await dana.keyboard.press("c");
  await expect(dana.locator("[data-finding-card][data-status=confirmed]")).toHaveCount(1);
  await dana.keyboard.press("d");
  const why = dana.getByLabel("Why isn't this a problem?");
  await expect(why).toBeFocused();
  await expect(why).toHaveValue("");
  await why.fill("Fine in context");
  await why.press("Enter");
  await expect(dana.locator("[data-finding-card][data-status=dismissed]")).toHaveCount(1);
  await expect(open).toHaveCount(count - 2);
});

test("round two shows the reviewer what they asked for, and an ad can be withdrawn", async ({ browser }) => {
  const maya = await as(browser, "Maya Chen");
  const path = await submitAd(
    maya,
    "Summer loan email",
    "Guaranteed approval on every personal loan. Apply in a few minutes.",
  );
  const dana = await as(browser, "Dana Brooks");
  await dana.goto(path);
  await precheckDone(dana);
  await dana.locator("[data-finding-card]").first().getByRole("button", { name: "Confirm" }).click();
  await expect(dana.locator("[data-status=confirmed]").first()).toBeVisible();
  await dana.getByRole("button", { name: "Request changes" }).click();
  await dana.getByRole("dialog").getByRole("button", { name: "Send" }).click();
  await expect(dana.getByText("Changes requested.", { exact: false }).first()).toBeVisible();

  await maya.goto(path);
  await fillWhenReady(
    maya,
    "See your personal loan options. Apply in a few minutes. Not all applicants will be approved.",
  );
  await maya.getByRole("button", { name: "Send version 2" }).click();
  await expect(maya.getByText("is reviewing your ad.", { exact: false })).toBeVisible();
  await dana.goto(path);
  await expect(dana.getByText(/Changes requested on version 1: [1-9]\d* fixed, 0 still there/)).toBeVisible();

  await maya.getByRole("button", { name: "Withdraw" }).click();
  await maya.getByRole("dialog").getByRole("button", { name: "Withdraw" }).click();
  await expect(maya.getByText("Withdrawn", { exact: true })).toBeVisible();
  await maya.goto("/assets?show=closed");
  await expect(maya.getByRole("link", { name: "Summer loan email" })).toBeVisible();
  await dana.goto("/queue");
  await expect(dana.getByRole("link", { name: "Summer loan email" })).toBeHidden();
});

test("a submitter can start a new ad from an approved one, and nobody else can", async ({ browser }) => {
  const nina = await as(browser, "Nina Patel");
  await nina.goto("/assets/CP-1014");
  await expect(nina.getByRole("button", { name: "Copy approved text" })).toBeVisible();
  await nina.getByRole("link", { name: "Start a new ad from this" }).click();
  await expect(nina.getByLabel("Name")).toHaveValue("LoanScout personal loan guide copy");
  await expect(nina.locator("#body")).not.toHaveValue("");
  const omar = await as(browser, "Omar Haddad");
  await omar.goto("/submit?from=CP-1014");
  await expect(omar.getByLabel("Name")).toHaveValue("");
});

test("the lead can add a rule, and the next check uses it", async ({ browser }) => {
  const priya = await as(browser, "Priya Shah");
  await priya.goto("/rules");
  await priya.getByRole("button", { name: "Add a rule" }).click();
  await priya.getByLabel("Problem", { exact: true }).fill("Calls a loan free money");
  await priya.getByLabel(/Phrases to flag/).fill("free money");
  await priya.getByLabel("Why it's a problem").fill("A loan has to be paid back.");
  await priya.getByLabel("What to write instead").fill("Say what the loan is for.");
  await priya.getByRole("dialog").getByRole("button", { name: "Add rule" }).click();
  await expect(priya.getByText("Calls a loan free money")).toBeVisible();
  const maya = await as(browser, "Maya Chen");
  const path = await submitAd(maya, "Free money email", "A ClearPath loan is like free money. See your options today.");
  await priya.goto(path);
  await expect(priya.getByRole("heading", { name: "Calls a loan free money" })).toBeVisible();
  await priya.goto("/dashboard");
  await expect(priya.getByRole("heading", { name: "Sent back most often, last 8 weeks" })).toBeVisible();
});

test("unsent work comes back after leaving the page, and can be thrown away", async ({ browser }) => {
  const maya = await as(browser, "Maya Chen");
  await maya.goto("/submit");
  await fillWhenReady(maya, "Borrow for the things that matter to you.");
  await maya.getByRole("link", { name: "My ads" }).click();
  await expect(maya.getByRole("heading", { name: "My ads" })).toBeVisible();
  await maya.goto("/submit");
  await expect(maya.getByLabel("Ad text", { exact: true })).toHaveValue("Borrow for the things that matter to you.");
  await maya.getByRole("button", { name: "Start over" }).click();
  await expect(maya.getByLabel("Ad text", { exact: true })).toHaveValue("");
  await submitAd(maya, "Plain email", "See your options in a few minutes.");
  await maya.goto("/submit");
  await expect(maya.getByLabel("Ad text", { exact: true })).toHaveValue("");
});

test("two reviewers can't overwrite each other's answer to a finding", async ({ browser }) => {
  const dana = await as(browser, "Dana Brooks");
  const luis = await as(browser, "Luis Romero");
  await dana.goto("/assets/CP-1006");
  await luis.goto("/assets/CP-1006");
  await precheckDone(dana);
  await dana.locator("[data-finding-card]").first().getByRole("button", { name: "Confirm" }).click();
  await expect(dana.locator("[data-status=confirmed]")).toHaveCount(1);
  const card = luis.locator("[data-finding-card]").first();
  await card.getByRole("button", { name: "Dismiss" }).click();
  await card.getByLabel("Why isn't this a problem?").fill("Fine in context");
  await card.getByRole("button", { name: "Dismiss" }).click();
  await expect(luis.getByText("Another reviewer just answered this finding.", { exact: false })).toBeVisible();
  await expect(luis.locator("[data-status=confirmed]")).toHaveCount(1);
});

test("a message survives closing the dialog by accident", async ({ browser }) => {
  const dana = await as(browser, "Dana Brooks");
  await dana.goto("/assets/CP-1009");
  await precheckDone(dana);
  await dana.getByRole("button", { name: "Request changes" }).click();
  await dana.getByLabel("Message to the submitter").fill("Please use the new banner.");
  await dana.keyboard.press("Escape");
  await expect(dana.getByRole("button", { name: "Request changes" })).toBeFocused();
  await dana.getByRole("button", { name: "Request changes" }).click();
  await expect(dana.getByLabel("Message to the submitter")).toHaveValue("Please use the new banner.");
});

test("only wording that belongs in the ad is offered", async ({ browser }) => {
  const maya = await as(browser, "Maya Chen");
  await maya.goto("/submit");
  await fillWhenReady(maya, "Personal loans from ClearPath.");
  await maya.getByLabel("Product").selectOption("loan");
  await maya.getByText("Approved wording").click();
  await expect(maya.getByText("Approval limits")).toBeVisible();
  await expect(maya.getByText("Affiliate disclosure")).toHaveCount(0);
  await expect(maya.getByText("Prescreen opt-out notice (short)")).toHaveCount(0);
  await maya.getByLabel("Who sees it").selectOption("prescreened");
  await expect(maya.getByText("Prescreen opt-out notice (short)")).toBeVisible();
  const nina = await as(browser, "Nina Patel");
  await nina.goto("/submit");
  await nina.getByLabel("Product").selectOption("loan");
  await nina.getByText("Approved wording").click();
  await expect(nina.getByText("Affiliate disclosure")).toBeVisible();
});

test("an ad can't be sent while its file is still uploading", async ({ browser }) => {
  const maya = await as(browser, "Maya Chen");
  await maya.goto("/submit");
  await fillWhenReady(maya, "Personal loans from ClearPath.");
  await maya.route("**/submit", async (route) => {
    if (route.request().method() === "POST") await new Promise((done) => setTimeout(done, 1500));
    await route.continue();
  });
  await maya.getByRole("button", { name: "Upload" }).click();
  await maya.locator('input[accept*="application/pdf"]').setInputFiles("src/db/sample/spring-card-banner.png");
  await expect(maya.getByRole("button", { name: "Submit for review" })).toBeDisabled();
  await expect(maya.getByRole("button", { name: "Replace" })).toBeVisible({ timeout: 10_000 });
  await expect(maya.getByRole("button", { name: "Submit for review" })).toBeEnabled();
});

test("a CSV saved by Excel on Windows keeps its punctuation", async ({ browser }) => {
  const maya = await as(browser, "Maya Chen");
  await maya.goto("/submit");
  await maya.getByRole("button", { name: "Import from Excel" }).click();
  const csv =
    'title,product,channel,audience,launch_date,copy\nWindows file,Credit card,Email,General public,1/15/2030,"Don\x92t wait \x96 see the card."\n';
  await maya
    .locator('input[accept*=".csv"]')
    .setInputFiles({ name: "tracker.csv", mimeType: "text/csv", buffer: Buffer.from(csv, "latin1") });
  await maya.getByRole("button", { name: "Import 1 ad" }).click();
  await expect(maya.getByText("Imported 1 ad.", { exact: false })).toBeVisible();
  await maya.goto("/assets?q=Windows+file");
  await maya.getByRole("link", { name: "Windows file" }).click();
  await expect(maya.getByText("Don\u2019t wait \u2013 see the card.").first()).toBeVisible();
});

test("a message keeps its text and the right name when two reviewers share an ad", async ({ browser }) => {
  const dana = await as(browser, "Dana Brooks");
  const maya = await as(browser, "Maya Chen");
  const path = await submitAd(maya, "Shared ad", "Act now for the best loan. Guaranteed approval.");
  await dana.goto(path);
  await precheckDone(dana);
  await dana.getByLabel("Reviewer").selectOption({
    label: await dana.getByLabel("Reviewer").locator("option", { hasText: "Luis" }).first().innerText(),
  });
  const cards = dana.locator("[data-finding-card]");
  await cards.first().getByRole("button", { name: "Confirm" }).press("Enter");
  await expect(cards.first().getByRole("button", { name: "Undo" })).toBeFocused();
  await dana.getByRole("button", { name: "Request changes" }).click();
  await dana.getByLabel("Message to the submitter").fill("Please rewrite the first line.");
  await dana.keyboard.press("Escape");
  await cards.nth(1).getByRole("button", { name: "Confirm" }).click();
  await expect(cards.nth(1).getByRole("button", { name: "Undo" })).toBeVisible();
  await dana.getByRole("button", { name: "Request changes" }).click();
  await expect(dana.getByLabel("Message to the submitter")).toHaveValue("Please rewrite the first line.");

  // Luis takes one back while Dana's message is open.
  const luis = await as(browser, "Luis Romero");
  await luis.goto(path);
  await luis.locator("[data-status=confirmed]").first().getByRole("button", { name: "Undo" }).click();
  await expect(luis.locator("[data-status=confirmed]")).toHaveCount(1);
  await dana.getByRole("button", { name: "Send", exact: true }).click();
  await expect(dana.getByText("Check your message, then send it again.", { exact: false })).toBeVisible();
  await expect(dana.getByLabel("Message to the submitter")).toHaveValue("Please rewrite the first line.");
  await expect(dana.locator("[data-status=confirmed]")).toHaveCount(1);
  await dana.getByRole("button", { name: "Send", exact: true }).click();
  await expect(dana.getByText("Changes requested.", { exact: false })).toBeVisible();
  await maya.goto(path);
  await expect(maya.getByRole("heading", { name: "From Dana Brooks" })).toBeVisible();
});

test("the keyboard focus follows the highlighted finding, and a half-written finding is kept", async ({ browser }) => {
  const dana = await as(browser, "Dana Brooks");
  await dana.goto("/assets/CP-1008");
  await precheckDone(dana);
  const cards = dana.locator("[data-finding-card]");
  await expect(async () => {
    await dana.keyboard.press("k");
    await expect(cards.first().getByRole("button", { name: "Confirm" })).toBeFocused({ timeout: 500 });
  }).toPass();
  await dana.keyboard.press("c");
  await expect(dana.locator("[data-status=confirmed]")).toHaveCount(1);
  await expect(cards.nth(1).getByRole("button", { name: "Confirm" })).toBeFocused();
  await cards.nth(1).getByRole("button", { name: "Dismiss" }).click();
  await dana.keyboard.press("Escape");
  await expect(cards.nth(1).getByRole("button", { name: "Dismiss" })).toBeFocused();

  await dana.getByRole("button", { name: "Add a finding" }).click();
  await dana.getByLabel("What's wrong?").fill("The fee is missing.");
  await dana.keyboard.press("Escape");
  await dana.getByRole("button", { name: "Add a finding" }).click();
  await expect(dana.getByLabel("What's wrong?")).toHaveValue("The fee is missing.");
});

test("a link to the queue applies its filters while the queue is open", async ({ browser }) => {
  const maya = await as(browser, "Maya Chen");
  await maya.goto("/submit");
  await maya.getByRole("button", { name: "Import from Excel" }).click();
  const csv =
    "title,product,channel,audience,launch_date,copy\nLinked ad,Credit card,Email,General public,1/15/2030,See the card today.\n";
  await maya
    .locator('input[accept*=".csv"]')
    .setInputFiles({ name: "tracker.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await maya.getByRole("button", { name: "Import 1 ad" }).click();
  await expect(maya.getByText("Imported 1 ad.", { exact: false })).toBeVisible();
  const [dana, luis] = [await as(browser, "Dana Brooks"), await as(browser, "Luis Romero")];
  for (const page of [dana, luis]) {
    await page
      .getByRole("searchbox")
      .or(page.getByPlaceholder(/Search/))
      .first()
      .pressSequentially("zzz", { delay: 20 });
    await page.getByRole("button", { name: /notification/i }).click();
    const link = page
      .getByRole("link", { name: /for you to review/ })
      .or(page.getByRole("menuitem", { name: /for you to review/ }));
    if (!(await link.count())) continue;
    await link.first().click();
    await expect(page).toHaveURL(/\/queue\?reviewer=mine$/);
    await expect(page.getByText("Linked ad")).toBeVisible();
    return;
  }
  throw new Error("Nobody was told about the import.");
});

test("nothing typed during a slow save gets lost", async ({ browser }) => {
  const slow = (page: Page) =>
    page.route("**/*", async (route) => {
      if (route.request().method() === "POST") await new Promise((done) => setTimeout(done, 1500));
      await route.continue();
    });
  const dana = await as(browser, "Dana Brooks");
  await dana.goto("/assets/CP-1005");
  await slow(dana);
  const comment = dana.getByLabel("Comment", { exact: true });
  await comment.fill("First thought.");
  await dana.getByRole("button", { name: "Comment", exact: true }).click();
  await expect(comment).toHaveAttribute("readonly");
  await expect(dana.getByText("First thought.").first()).toBeVisible();
  await expect(comment).not.toHaveAttribute("readonly");
  await expect(comment).toHaveValue("");

  // A window stays until its save is done, so it can't close the next one.
  const priya = await as(browser, "Priya Shah");
  await priya.goto("/rules");
  await priya.getByRole("button", { name: "Add a rule" }).click();
  await priya.getByLabel("Problem", { exact: true }).fill("Promises a gift");
  await priya.keyboard.press("Escape");
  await expect(priya.getByLabel("Problem", { exact: true })).toHaveValue("Promises a gift");
  await priya.getByLabel("Phrases to flag").fill("free toaster");
  await priya.getByLabel("Why it's a problem").fill("There is no gift.");
  await priya.getByLabel("What to write instead").fill("Leave the gift out.");
  await slow(priya);
  await priya.getByRole("dialog").getByRole("button", { name: "Add rule" }).click();
  await priya.keyboard.press("Escape");
  await expect(priya.getByLabel("Problem", { exact: true })).toHaveAttribute("readonly");
  await expect(priya.getByRole("button", { name: "Cancel" })).toBeDisabled();
  await expect(priya.getByRole("dialog")).toHaveCount(0);
  await expect(priya.getByText("Rule added.", { exact: false })).toBeVisible();

  // Rates can't change between the preview and the save.
  await priya.goto("/rules?tab=rates");
  const loan = priya.locator("[data-tour=rates-loan]");
  await loan.getByLabel("Highest APR").fill("30.99");
  await loan.getByRole("button", { name: "Preview the change" }).click();
  await expect(loan.getByLabel("Lowest APR")).toHaveAttribute("readonly");
  await priya.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
  await expect(loan.getByLabel("Lowest APR")).not.toHaveAttribute("readonly");
});
