import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { as, precheckDone, submitAd, TEST_DATABASE } from "./helpers";

test("the violation figure leaves out accepted issues and keeps ones on pages nobody watches anymore", async ({ browser }) => {
  const priya = await as(browser, "Priya Shah");
  const figure = async () => {
    await priya.goto("/dashboard");
    return priya.locator("main").getByText("Approved ads found in violation, last 4 weeks").locator("..").innerText();
  };
  // LoanScout changes its page too, so there are two.
  const site = await priya.context().newPage();
  await site.goto("/sites/loanscout-guide");
  await site.getByRole("button", { name: "Change the ad" }).click();
  await expect(site.getByText("5.99%")).toBeVisible();
  await priya.goto("/live-ads");
  await priya.getByRole("button", { name: "Check all pages" }).click();
  await expect(priya.getByText(/2 changed/)).toBeVisible();
  const before = await figure();
  expect(before).toMatch(/\n2\n/);
  expect(before).toContain("Worse than 0");

  await priya.goto("/live-ads");
  const pageOf = (title: string) => priya.locator("[data-tour=page-with-issue]").filter({ hasText: title });
  const page = pageOf("LoanScout personal loan guide");
  const address = (await page.locator("a[target=_blank]").getAttribute("href"))!;
  await page.getByRole("button", { name: "Stop watching" }).click();
  await priya.getByRole("dialog").getByRole("button", { name: "Stop watching" }).click();
  await expect(page).toHaveCount(0);
  expect(await figure()).toBe(before);

  // Watching it again finds the same problem.
  await priya.goto("/live-ads");
  const card = priya.locator("form").filter({ hasText: "LoanScout personal loan guide" });
  await card.getByLabel("Approved ad").selectOption({ label: "LoanScout personal loan guide" });
  await card.getByLabel("Live page address").fill(new URL(address, priya.url()).toString());
  await card.getByRole("button", { name: "Watch page" }).click();
  await expect(page).toHaveCount(1);
  await expect(page.getByRole("region", { name: "Approved wording" }).locator("mark").first()).toBeVisible();
  await expect(page.getByRole("region", { name: "On the page now" }).locator("mark", { hasText: "5.99%" })).toBeVisible();
  await pageOf("CardWise").getByRole("button", { name: "Not a problem" }).click();
  await priya.getByLabel("Reason").fill("The partner agreed this wording.");
  await priya.getByRole("button", { name: "Close issue" }).click();
  await expect(priya.getByText("Accepted by a reviewer")).toBeVisible();
  await priya.getByRole("button", { name: "Check all pages" }).click();
  await expect(priya.getByText("1 already accepted", { exact: false })).toBeVisible();
  await expect(priya.getByText("Accepted by a reviewer")).toBeVisible();
  expect(await figure()).toMatch(/\n1\n/);
});

test("rejecting an ad that was approved before checks its live page right away", async ({ browser }) => {
  const dana = await as(browser, "Dana Brooks");
  await dana.goto("/assets/CP-1014");
  await dana.getByRole("button", { name: "Send back to the queue" }).click();
  await dana.getByLabel("Reason").fill("Second look needed.");
  await dana.getByRole("button", { name: "Send back", exact: true }).click();
  await dana.getByRole("button", { name: "Reject", exact: true }).click();
  await dana.getByLabel("Reason").fill("The offer has ended.");
  await dana.getByRole("dialog").getByRole("button", { name: "Reject" }).click();
  await expect(dana.getByText("Rejected.", { exact: false }).first()).toBeVisible();
  const nina = await as(browser, "Nina Patel");
  await nina.goto("/assets/CP-1014");
  await nina.getByRole("button", { name: "Live pages" }).click();
  await expect(nina.getByText("The page still shows this ad, which isn't approved anymore.").first()).toBeVisible();
});

test("a rule change only affects ads for that rule's product", async ({ browser }) => {
  const priya = await as(browser, "Priya Shah");
  await priya.goto("/rules");
  await priya.getByLabel("Product").selectOption("mortgage");
  await priya.getByRole("button", { name: "Edit Rates are stated as an APR" }).first().click();
  const severity = priya.getByLabel("Severity");
  await severity.selectOption((await severity.inputValue()) === "medium" ? "low" : "medium");
  await priya.getByRole("button", { name: "Save rule" }).click();
  await expect(priya.getByRole("dialog")).toBeHidden();
  await priya.goto("/queue");
  const changed = priya.getByText("Rules or rates changed, check again");
  await expect(changed.first()).toBeVisible();
  const marked = await changed.count();
  await priya.goto("/queue?product=mortgage");
  await expect(changed).toHaveCount(marked);
});

test("typed text stays when another reviewer decides first", async ({ browser }) => {
  const [dana, luis] = [await as(browser, "Dana Brooks"), await as(browser, "Luis Romero")];
  await dana.goto("/assets/CP-1003");
  await luis.goto("/assets/CP-1003");
  await dana.getByRole("button", { name: "Reject", exact: true }).click();
  await dana.getByLabel("Reason").fill("A long and careful explanation.");
  await luis.getByRole("button", { name: "Reject", exact: true }).click();
  await luis.getByLabel("Reason").fill("Not allowed.");
  await luis.getByRole("dialog").getByRole("button", { name: "Reject" }).click();
  await expect(luis.getByText("Rejected.", { exact: false }).first()).toBeVisible();
  await dana.getByRole("dialog").getByRole("button", { name: "Reject" }).click();
  await expect(dana.getByRole("button", { name: "Show the latest" })).toBeVisible();
  await expect(dana.getByLabel("Reason")).toHaveValue("A long and careful explanation.");
  await dana.getByRole("button", { name: "Show the latest" }).click();
  await expect(dana.getByLabel("Reason")).toBeHidden();
});

test("a reply that arrives during approval shows up on the page", async ({ browser }) => {
  const maya = await as(browser, "Maya Chen");
  const path = await submitAd(maya, "Reply in between", "Check your personal loan rate today. Not all applicants will be approved.");
  await precheckDone(maya);
  const dana = await as(browser, "Dana Brooks");
  await dana.goto(path);
  await precheckDone(dana);
  await dana.getByRole("button", { name: "Approve", exact: true }).click();
  await maya.reload();
  await maya.getByLabel("Comment", { exact: true }).fill("Please hold this one.");
  await maya.getByRole("button", { name: "Comment", exact: true }).click();
  await expect(maya.getByText("Please hold this one.").first()).toBeVisible();
  await dana.getByRole("dialog").getByRole("button", { name: "Approve" }).click();
  await expect(dana.getByText("1 reply from the submitter is unread.", { exact: false }).first()).toBeVisible();
  await dana.keyboard.press("Escape");
  await expect(dana.getByRole("button", { name: "Approve", exact: true })).toBeDisabled();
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

test("a reviewer can't accept a change on a live page that they haven't seen", async ({ browser }) => {
  test.skip(Boolean(process.env.E2E_BASE_URL), "This changes a page in the test database.");
  const sql = postgres(TEST_DATABASE);
  const [{ approved_body: approved }] = await sql`select approved_body from sample_pages where slug = 'loanscout-guide'`;
  const show = (sentence: string) => sql`update sample_pages set show_changed = true, changed_body = ${approved.replace(/Checking your rate[^.]+\./, sentence)} where slug = 'loanscout-guide'`;
  await sql`update assets set status = 'approved' where id = 'CP-1014'`;
  const [dana, luis] = [await as(browser, "Dana Brooks"), await as(browser, "Luis Romero")];
  const row = (page: Page) => page.locator("[data-tour^=page]").filter({ has: page.getByRole("link", { name: "LoanScout personal loan guide" }) }).first();
  const check = async (page: Page) => {
    await row(page).getByRole("button", { name: "Check now" }).click();
    await expect(page.locator("[data-sonner-toast]").first()).toBeVisible();
  };
  await show("Checking your rate is free of charge.");
  for (const page of [dana, luis]) await page.goto("/live-ads");
  await check(dana);
  await expect(dana.getByText("Checking your rate is free of charge.")).toBeVisible();
  await show("Checking your rate will lower your credit score.");
  await check(luis);
  await expect(luis.getByText("Checking your rate will lower your credit score.")).toBeVisible();
  const accept = async () => {
    await dana.locator("[data-tour=page-with-issue]").filter({ hasText: "LoanScout personal loan guide" }).getByRole("button", { name: "Not a problem" }).click();
    await dana.getByLabel("Reason").fill("This wording is fine.");
    await dana.getByRole("button", { name: "Close issue" }).click();
  };
  await accept();
  await expect(dana.getByText("The live page changed again while you had this open.", { exact: false })).toBeVisible();
  await expect(dana.getByText("Checking your rate will lower your credit score.")).toBeVisible();
  await dana.getByRole("button", { name: "Close issue" }).click();
  await expect(row(dana).getByText("Accepted by a reviewer")).toBeVisible();

  // A different rewrite of the same sentence is a new issue.
  await show("Checking your rate costs five dollars.");
  await dana.reload();
  await check(dana);
  await expect(dana.getByText("Checking your rate costs five dollars.")).toBeVisible();
  await sql`update sample_pages set show_changed = false where slug = 'loanscout-guide'`;
  await sql.end();
});

test("answering the submitter only marks replies that were on the screen as read", async ({ browser }) => {
  const maya = await as(browser, "Maya Chen");
  const path = await submitAd(maya, "Crossed messages", "Check your personal loan rate today. Not all applicants will be approved.");
  const dana = await as(browser, "Dana Brooks");
  await dana.goto(path);
  await precheckDone(dana);
  await dana.getByLabel("Comment", { exact: true }).fill("Looks good so far.");
  await maya.getByLabel("Comment", { exact: true }).fill("Wait, the offer changed.");
  await maya.getByRole("button", { name: "Comment", exact: true }).click();
  await expect(maya.getByText("Wait, the offer changed.").first()).toBeVisible();
  await dana.getByRole("button", { name: "Comment", exact: true }).click();
  await expect(dana.getByText("Wait, the offer changed.").first()).toBeVisible();
  await expect(dana.getByText("Unread", { exact: true })).toBeVisible();
  await expect(dana.getByRole("button", { name: "Approve", exact: true })).toBeDisabled();

  // The next version asks for a reason when its launch moves close, and adds wording as text.
  await dana.getByRole("button", { name: "Request changes" }).click();
  await dana.getByLabel("Message to the submitter").fill("Please update the offer.");
  await dana.getByRole("dialog").getByRole("button", { name: "Send" }).click();
  await expect(dana.getByText("Changes requested.", { exact: false })).toBeVisible();
  await maya.reload();
  await maya.getByLabel("Launch date").fill(new Date(Date.now() + 86_400_000).toISOString().slice(0, 10));
  const send = maya.getByRole("button", { name: "Send version 2" });
  await expect(send).toBeDisabled();
  await maya.getByLabel("Why can't it wait?").fill("The offer ends on Friday.");
  await maya.getByText("Approved wording").click();
  await maya.getByRole("button", { name: "Add to copy" }).first().click();
  await expect(maya.getByLabel("Ad text", { exact: true })).not.toHaveValue(/\[object/);
  await send.click();
  await expect(maya.getByText("Version 2 sent.")).toBeVisible();
  await dana.goto(path);
  await expect(dana.getByText("The offer ends on Friday.")).toBeVisible();
});

test("a link to the queue applies its filters while the queue is open", async ({ browser }) => {
  const maya = await as(browser, "Maya Chen");
  await maya.goto("/submit");
  await maya.getByRole("button", { name: "Import from Excel" }).click();
  const csv = "title,product,channel,audience,launch_date,copy\nLinked ad,Credit card,Email,General public,1/15/2030,See the card today.\n";
  await maya.locator('input[accept*=".csv"]').setInputFiles({ name: "tracker.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await maya.getByRole("button", { name: "Import 1 ad" }).click();
  await expect(maya.getByText("Imported 1 ad.", { exact: false })).toBeVisible();
  const [dana, luis] = [await as(browser, "Dana Brooks"), await as(browser, "Luis Romero")];
  for (const page of [dana, luis]) {
    await page.getByRole("searchbox").or(page.getByPlaceholder(/Search/)).first().pressSequentially("zzz", { delay: 20 });
    await page.getByRole("button", { name: /notification/i }).click();
    const link = page.getByRole("link", { name: /for you to review/ }).or(page.getByRole("menuitem", { name: /for you to review/ }));
    if (!(await link.count())) continue;
    await link.first().click();
    await expect(page).toHaveURL(/\/queue\?reviewer=mine$/);
    await expect(page.getByText("Linked ad")).toBeVisible();
    return;
  }
  throw new Error("Nobody was told about the import.");
});

test("the Excel preview says which ads will likely be sent back, and approved wording can be undone", async ({ browser }) => {
  const maya = await as(browser, "Maya Chen");
  await maya.goto("/submit");
  await maya.getByRole("button", { name: "Import from Excel" }).click();
  const csv = "title,product,channel,audience,launch_date,copy\nGood row,Credit card,Email,General public,1/15/2030,See the card today.\nBad row,Personal loan,Email,General public,1/15/2030,Guaranteed approval!\n";
  await maya.locator('input[accept*=".csv"]').setInputFiles({ name: "tracker.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await expect(maya.getByRole("listitem").filter({ hasText: "Bad row" })).toContainText("Likely to be sent back: Promises approval");
  await expect(maya.getByRole("listitem").filter({ hasText: "Good row" })).toContainText("Ready");
  await maya.keyboard.press("Escape");

  await maya.getByLabel("Product").selectOption("card");
  const box = maya.getByLabel("Ad text", { exact: true });
  await box.fill("0% intro APR. Apply today.");
  await maya.getByText("Approved wording").click();
  await maya.getByRole("listitem").filter({ hasText: "Intro rate wording" }).getByRole("button", { name: "Add to copy" }).click();
  await expect(box).toHaveValue(/^0% intro APR\. The intro period is 15 months\. After that, .* variable APR\. Apply today\.\n\n\$0 annual fee\.$/);
  await maya.getByRole("button", { name: "Undo" }).click();
  await expect(box).toHaveValue("0% intro APR. Apply today.");

  // Undo goes away once someone types, so it can't take their words with it.
  await maya.getByRole("listitem").filter({ hasText: "Intro rate wording" }).getByRole("button", { name: "Add to copy" }).click();
  await expect(maya.getByRole("button", { name: "Undo" })).toBeVisible();
  await box.press("End");
  await box.pressSequentially(" More.");
  await expect(maya.getByRole("button", { name: "Undo" })).toHaveCount(0);
  await expect(box).toHaveValue(/More\./);

  // Only the latest change can be undone, so an older Undo can't linger.
  await maya.getByRole("listitem").filter({ hasText: "Approval limits" }).getByRole("button", { name: "Add to copy" }).click();
  await maya.getByRole("listitem").filter({ hasText: "Card terms line" }).getByRole("button", { name: "Add to copy" }).click();
  await expect(maya.getByRole("button", { name: "Undo" })).toHaveCount(1);
  await box.press("End");
  await box.pressSequentially(" Mine.");
  await expect(maya.getByRole("button", { name: "Undo" })).toHaveCount(0);
  await expect(box).toHaveValue(/Mine\./);
});

test("an approval lasts at least until launch, and a rejected ad's findings stop waiting", async ({ browser }) => {
  const priya = await as(browser, "Priya Shah");
  const waiting = async () => {
    await priya.goto("/dashboard");
    return Number(await priya.getByRole("row").filter({ hasText: "Payment details missing or wrong" }).getByRole("cell").last().innerText());
  };
  await priya.goto("/assets/CP-1009");
  await priya.getByRole("button", { name: "Approve", exact: true }).click();
  const dialog = priya.getByRole("dialog");
  await dialog.getByLabel("How long it runs").selectOption("ongoing");
  const until = dialog.getByLabel("OK to use until");
  const launch = (await until.getAttribute("min"))!;
  const dayBefore = new Date(Date.parse(launch) - 86_400_000).toISOString().slice(0, 10);
  await until.evaluate((el) => el.removeAttribute("min"));
  await until.fill(dayBefore);
  await dialog.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(priya.getByText("Choose that day or later.", { exact: false })).toBeVisible();

  const before = await waiting();
  await priya.goto("/assets/CP-1001");
  await priya.getByRole("button", { name: "Reject", exact: true }).click();
  await priya.getByRole("dialog").getByRole("textbox").fill("This offer has ended.");
  await priya.getByRole("dialog").getByRole("button", { name: "Reject", exact: true }).click();
  await expect(priya.getByText("Rejected.", { exact: false }).first()).toBeVisible();
  expect(await waiting()).toBe(before - 1);
});

test("a live page keeps its issue once the ad has lost its approval", async ({ browser }) => {
  const priya = await as(browser, "Priya Shah");
  // This also covers the reset itself, after everything the tests above changed.
  await priya.goto("/dashboard");
  await priya.getByRole("button", { name: "Reset sample data" }).click();
  await priya.getByRole("button", { name: "Reset for everyone" }).click();
  await expect(priya.getByText("The sample data is back to the start.")).toBeVisible();
  await priya.goto("/live-ads");
  const card = priya.locator("[data-tour=page-with-issue]").filter({ hasText: "CardWise everyday card review" });
  await card.getByRole("button", { name: "Send ad back to queue" }).click();
  await priya.getByLabel("Reason").fill("The page has the wrong rate.");
  await priya.getByRole("button", { name: "Send back", exact: true }).click();
  await expect(priya.getByText("The ad is back in the queue.")).toBeVisible();
  await expect(card.getByText("This ad isn't approved now", { exact: false })).toBeVisible();
  await expect(card.getByRole("button", { name: "Not a problem" })).toHaveCount(0);

  // After a rate change the page's words are the same, so it isn't called changed.
  await priya.goto("/rules?tab=rates");
  await priya.getByLabel(/Lowest APR/).first().fill("9.49");
  await priya.getByRole("button", { name: "Preview the change" }).first().click();
  await priya.getByRole("dialog").getByRole("button", { name: /Save/ }).click();
  await expect(priya.getByRole("dialog")).toHaveCount(0);
  await priya.goto("/live-ads");
  const guide = priya.locator("[data-tour=page-with-issue]").filter({ hasText: "LoanScout personal loan guide" });
  await expect(guide.getByText("Not approved now")).toBeVisible();
  await expect(guide.getByRole("region", { name: "On the page now" })).toHaveCount(0);

  const nina = await as(browser, "Nina Patel");
  await nina.goto("/submit");
  await nina.getByRole("button", { name: "Web page" }).click();
  await nina.getByLabel("Web address").fill("/sites/loanscout-guide");
  await nina.getByRole("button", { name: "Read page" }).click();
  await expect(nina.getByLabel("Words in the ad")).toHaveValue(/LoanScout/);
});

test("an accepted live page is shown again when the ad goes back for review", async ({ browser }) => {
  const priya = await as(browser, "Priya Shah");
  await priya.goto("/dashboard");
  await priya.getByRole("button", { name: "Reset sample data" }).click();
  await priya.getByRole("button", { name: "Reset for everyone" }).click();
  await expect(priya.getByText("The sample data is back to the start.")).toBeVisible();
  await priya.goto("/live-ads");
  const card = priya.locator("[data-tour=page-with-issue]").filter({ hasText: "CardWise everyday card review" });
  const address = (await card.locator('a[href^="/assets/"]').getAttribute("href"))!;
  await card.getByRole("button", { name: "Not a problem" }).click();
  await priya.getByLabel("Reason").fill("The partner agreed this wording.");
  await priya.getByRole("button", { name: "Close issue" }).click();
  await expect(priya.getByText("Issue closed.")).toBeVisible();

  const dana = await as(browser, "Dana Brooks");
  for (const page of [priya, dana]) {
    await page.goto(address);
    await page.getByRole("button", { name: "Send back to the queue" }).click();
    await page.getByLabel("Reason").fill("Second look needed.");
  }
  await priya.getByRole("button", { name: "Send back", exact: true }).click();
  await expect(priya.getByText("A live page doesn't match the copy you approved.")).toBeVisible();

  // The second person to send it back sees what happened instead of a stuck window.
  await dana.getByRole("button", { name: "Send back", exact: true }).click();
  await expect(dana.getByText("This ad isn't approved anymore", { exact: false })).toBeVisible();
  await expect(dana.getByRole("dialog")).toHaveCount(0);

  // A rejected ad isn't coming back, so the affiliate is told to take it down.
  await priya.getByRole("button", { name: "Reject", exact: true }).click();
  await priya.getByRole("dialog").getByRole("textbox").fill("This offer has ended.");
  await priya.getByRole("dialog").getByRole("button", { name: "Reject", exact: true }).click();
  await expect(priya.getByText("Rejected.", { exact: false }).first()).toBeVisible();
  const omar = await as(browser, "Omar Haddad");
  await omar.goto(address);
  await omar.getByRole("button", { name: "Live pages" }).click();
  await expect(omar.getByText("Take the ad down.", { exact: true })).toBeVisible();
});

test("undoing approved wording keeps a file added since", async ({ browser }) => {
  const maya = await as(browser, "Maya Chen");
  await maya.goto("/submit");
  await maya.getByLabel("Product").selectOption("card");
  await maya.getByLabel("Ad text", { exact: true }).fill("Meet the ClearPath card.");
  await maya.getByText("Approved wording").click();
  await maya.getByRole("listitem").filter({ hasText: "Card terms line" }).getByRole("button", { name: "Add to copy" }).click();
  await maya.getByRole("button", { name: "Upload", exact: true }).click();
  await maya.locator('input[type="file"][accept*="image"]').setInputFiles("src/db/sample/spring-card-banner.png");
  await expect(maya.getByText("spring-card-banner.png").first()).toBeVisible();
  await maya.getByRole("button", { name: "Undo" }).click();
  await expect(maya.getByLabel("Words in the ad")).toHaveValue("Meet the ClearPath card.");
  await expect(maya.getByText("spring-card-banner.png").first()).toBeVisible();

  await expect(maya.getByRole("button", { name: "Undo" })).toHaveCount(0);

  // The same goes for undoing a page that was read before the file was added.
  await maya.getByRole("button", { name: "Web page" }).click();
  await maya.getByLabel("Web address").fill("/sites/loanscout-guide");
  await maya.getByRole("button", { name: "Read page" }).click();
  await expect(maya.getByLabel("Words in the ad")).toHaveValue(/LoanScout/);
  await maya.getByRole("button", { name: "Upload", exact: true }).click();
  await maya.locator('input[type="file"][accept*="image"]').setInputFiles("src/db/sample/spring-card-banner.png");
  await expect(maya.getByText("spring-card-banner.png").first()).toBeVisible();
  await maya.getByRole("button", { name: "Undo" }).click();
  await expect(maya.getByLabel("Words in the ad")).toHaveValue("Meet the ClearPath card.");
  await expect(maya.getByText("spring-card-banner.png").first()).toBeVisible();
});

test("a file and wording added at the same time both stay", async ({ browser }) => {
  const maya = await as(browser, "Maya Chen");
  await maya.goto("/submit");
  await maya.getByLabel("Product").selectOption("loan");
  const pick = () => maya.locator('input[type="file"][accept*="image"]').setInputFiles("src/db/sample/spring-card-banner.png");
  await maya.getByRole("button", { name: "Upload", exact: true }).click();
  await pick();
  await expect(maya.getByText("spring-card-banner.png").first()).toBeVisible();
  await expect(maya.getByRole("button", { name: "Fill in an example" })).toHaveCount(0);

  // Reading a page changes the words, not the file.
  await maya.getByRole("button", { name: "Web page" }).click();
  await maya.getByLabel("Web address").fill("/sites/loanscout-guide");
  await maya.getByRole("button", { name: "Read page" }).click();
  await expect(maya.getByLabel("Words in the ad")).toHaveValue(/LoanScout/);
  await expect(maya.getByText("spring-card-banner.png").first()).toBeVisible();

  // Wording added during a slow upload is still there when it finishes.
  await maya.getByLabel("Words in the ad").fill("My typed ad text.");
  await maya.getByRole("button", { name: "Upload", exact: true }).click();
  await maya.route("**/submit", async (route) => {
    if (route.request().method() === "POST") await new Promise((done) => setTimeout(done, 1500));
    await route.continue();
  });
  await maya.getByText("Approved wording").click();
  await pick();
  await maya.getByRole("listitem").filter({ hasText: "Approval limits" }).getByRole("button", { name: "Add to copy" }).click();
  await expect(maya.getByRole("button", { name: "Submit for review" })).toBeDisabled();
  await expect(maya.getByRole("button", { name: "Submit for review" })).toBeEnabled({ timeout: 10_000 });
  await expect(maya.getByLabel("Words in the ad")).toHaveValue(/^My typed ad text\.\s+\S/);
});

test("nothing typed during a slow save gets lost", async ({ browser }) => {
  const slow = (page: Page) => page.route("**/*", async (route) => {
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

test("pressing Enter twice reads a web page once, and Undo brings the typed text back", async ({ browser }) => {
  const maya = await as(browser, "Maya Chen");
  await maya.goto("/submit");
  await maya.getByLabel("Ad text", { exact: true }).fill("My own words.");
  await maya.getByRole("button", { name: "Web page" }).click();
  await maya.getByLabel("Web address").fill("/sites/loanscout-guide");
  let reads = 0;
  await maya.route("**/submit", async (route) => {
    if (route.request().method() === "POST") { reads += 1; await new Promise((done) => setTimeout(done, 1000)); }
    await route.continue();
  });
  await maya.getByLabel("Web address").press("Enter");
  await maya.getByLabel("Web address").press("Enter");
  await expect(maya.getByLabel("Words in the ad")).toHaveValue(/LoanScout/);
  await maya.getByRole("button", { name: "Undo" }).click();
  await expect(maya.getByLabel("Words in the ad")).toHaveValue("My own words.");
  expect(reads).toBe(1);
});

test("two people can't overwrite each other's rule or issue", async ({ browser }) => {
  const [first, second] = [await as(browser, "Priya Shah"), await as(browser, "Priya Shah")];
  for (const page of [first, second]) {
    await page.goto("/rules");
    await page.getByRole("button", { name: /^Edit No unsupported "best"/ }).click();
  }
  await first.getByLabel("Phrases to flag").press("End");
  await first.getByLabel("Phrases to flag").pressSequentially("\ncheapest money around");
  await first.getByRole("button", { name: "Save rule" }).click();
  await expect(first.getByText("Saved.", { exact: false })).toBeVisible();
  await second.getByLabel("Severity").last().selectOption("low");
  await second.getByRole("button", { name: "Save rule" }).click();
  await expect(second.getByText("Someone else changed this rule", { exact: false })).toBeVisible();
  // The keyboard focus stays on the button instead of dropping to the top of the page.
  await expect(second.getByRole("button", { name: "Save rule" })).toBeFocused();

  await first.goto("/dashboard");
  await first.getByRole("button", { name: "Reset sample data" }).click();
  await first.getByRole("button", { name: "Reset for everyone" }).click();
  await expect(first.getByText("The sample data is back to the start.")).toBeVisible();
  for (const page of [first, second]) {
    await page.goto("/live-ads");
    await page.locator("[data-tour=page-with-issue]").filter({ hasText: "CardWise everyday card review" }).getByRole("button", { name: "Not a problem" }).click();
    await page.getByLabel("Reason").fill("The partner agreed this wording.");
  }
  await first.getByRole("button", { name: "Close issue" }).click();
  await expect(first.getByText("Issue closed.")).toBeVisible();
  await second.getByRole("button", { name: "Close issue" }).click();
  await expect(second.getByText("This issue is already closed.")).toBeVisible();
  await expect(second.getByRole("dialog")).toHaveCount(0);
});
