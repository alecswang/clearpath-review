import { expect, type Page } from "@playwright/test";
import postgres from "postgres";
import { as, TEST_DATABASE, test } from "./helpers";

test("the violation figure leaves out accepted issues and keeps ones on pages nobody watches anymore", async ({
  browser,
}) => {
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
  await expect(
    page.getByRole("region", { name: "On the page now" }).locator("mark", { hasText: "5.99%" }),
  ).toBeVisible();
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

test("a reviewer can't accept a change on a live page that they haven't seen", async ({ browser }) => {
  test.skip(Boolean(process.env.E2E_BASE_URL), "This changes a page in the test database.");
  const sql = postgres(TEST_DATABASE);
  const [{ approved_body: approved }] =
    await sql`select approved_body from sample_pages where slug = 'loanscout-guide'`;
  const show = (sentence: string) =>
    sql`update sample_pages set show_changed = true, changed_body = ${approved.replace(/Checking your rate[^.]+\./, sentence)} where slug = 'loanscout-guide'`;
  await sql`update assets set status = 'approved' where id = 'CP-1014'`;
  const [dana, luis] = [await as(browser, "Dana Brooks"), await as(browser, "Luis Romero")];
  const row = (page: Page) =>
    page
      .locator("[data-tour^=page]")
      .filter({ has: page.getByRole("link", { name: "LoanScout personal loan guide" }) })
      .first();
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
    await dana
      .locator("[data-tour=page-with-issue]")
      .filter({ hasText: "LoanScout personal loan guide" })
      .getByRole("button", { name: "Not a problem" })
      .click();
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
  await priya
    .getByLabel(/Lowest APR/)
    .first()
    .fill("9.49");
  await priya.getByRole("button", { name: "Preview the change" }).first().click();
  await priya.getByRole("dialog").getByRole("button", { name: /Save/ }).click();
  await expect(priya.getByRole("dialog")).toHaveCount(0);
  const guide = priya.locator("[data-tour=page-with-issue]").filter({ hasText: "LoanScout personal loan guide" });
  // Saving rates checks the live pages in the background, so the result can take a moment.
  await expect(async () => {
    await priya.goto("/live-ads");
    await expect(guide.getByText("Not approved now")).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });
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

test("a live page notification opens the page it's about", async ({ browser }) => {
  const news = /^Live page issue on CardWise everyday card review/;
  const dana = await as(browser, "Dana Brooks");
  await dana.getByRole("button", { name: /^Notifications/ }).click();
  await dana.getByRole("link", { name: news }).click();
  await dana.waitForURL(/\/live-ads#page-/);
  const card = dana.locator(`[id="${new URL(dana.url()).hash.slice(1)}"]`);
  await expect(card).toContainText("CardWise everyday card review");
  await expect(card.getByRole("region", { name: "On the page now" })).toBeInViewport();

  // The affiliate can't open Live ads, so the ad opens on its Live pages tab, even if it's already on the screen.
  const omar = await as(browser, "Omar Haddad");
  await omar.goto("/assets/CP-1015");
  await expect(omar.getByRole("region", { name: "On the page now" })).toBeHidden();
  await omar.getByRole("button", { name: /^Notifications/ }).click();
  await omar.getByRole("link", { name: news }).click();
  await expect(omar.getByRole("region", { name: "On the page now" })).toBeVisible();
  await expect(omar.getByRole("button", { name: "Live pages" })).toHaveAttribute("aria-pressed", "true");
});

test("a live page notification reaches the page's problem on an ad that was sent back", async ({ browser }) => {
  const dana = await as(browser, "Dana Brooks");
  await dana.goto("/live-ads");
  await dana.getByRole("button", { name: "Send ad back to queue" }).first().click();
  await dana.getByLabel("Reason").fill("The live page says something else.");
  await dana.getByRole("dialog").getByRole("button", { name: "Send back" }).click();
  await expect(dana.getByText("The ad is back in the queue.")).toBeVisible();
  await dana.goto("/assets/CP-1015");
  await dana.getByRole("button", { name: "Request changes" }).click();
  await dana.getByLabel("Message to the submitter").fill("Please fix the live page.");
  await dana.getByRole("dialog").getByRole("button", { name: "Send", exact: true }).click();
  await expect(dana.getByRole("dialog")).toHaveCount(0);

  const omar = await as(browser, "Omar Haddad");
  const open = async () => {
    await omar.getByRole("button", { name: /^Notifications/ }).click();
    await omar.getByRole("link", { name: /^Live page issue on CardWise/ }).click();
    await expect(omar.getByRole("button", { name: "Live pages" })).toBeInViewport();
  };
  await open();
  // Folding it and selecting the notification again brings it back.
  await omar.getByText("Version 1 and history").click();
  await omar.evaluate(() => window.scrollTo(0, 0));
  await open();
});
