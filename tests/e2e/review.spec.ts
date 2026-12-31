import { expect } from "@playwright/test";
import postgres from "postgres";
import { as, fillWhenReady, finding, precheckDone, submitAd, TEST_DATABASE, test } from "./helpers";

test("an ad goes from draft to approval over two versions", async ({ browser }) => {
  const maya = await as(browser, "Maya Chen");
  await maya.goto("/submit");
  await maya.getByRole("button", { name: "Fill in an example" }).click();
  await maya.getByRole("button", { name: "Check it now" }).click();
  await expect(maya.getByText("Promises approval")).toBeVisible();
  await expect(maya.getByText("Doesn't match the rate sheet")).toBeVisible();

  const path = await submitAd(maya, "Two round ad", "Guaranteed approval on personal loans.");

  const dana = await as(browser, "Dana Brooks");
  await dana.goto(path);
  await precheckDone(dana);
  await expect(dana.getByRole("button", { name: "Approve", exact: true })).toBeDisabled();
  await finding(dana, "Promises approval").getByRole("button", { name: "Confirm" }).click();
  await expect(finding(dana, "Promises approval").getByText("Confirmed")).toBeVisible();
  await dana.getByRole("button", { name: "Request changes" }).click();
  await expect(dana.getByLabel("Message to the submitter")).toHaveValue(/Guaranteed approval/);
  await dana.getByRole("button", { name: "Send", exact: true }).click();
  await expect(dana.getByText("Changes requested. Here's the next ad.")).toBeVisible();

  await maya.goto(path);
  await expect(maya.getByRole("heading", { name: "From Dana Brooks" })).toBeVisible();
  await expect(maya.getByRole("button", { name: "Send version 2" })).toBeDisabled();
  await fillWhenReady(maya, "Check your personal loan rate today. Not all applicants will be approved.");
  await maya.getByRole("button", { name: "Send version 2" }).click();
  await expect(maya.getByText("is reviewing your ad.")).toBeVisible();

  await dana.goto(path);
  await precheckDone(dana);
  await expect(dana.getByText("1 fixed since the last version")).toBeVisible();
  await dana.getByRole("button", { name: "What changed" }).click();
  await expect(dana.locator("del").filter({ hasText: "Guaranteed" })).toBeVisible();
  await dana.getByRole("button", { name: "Approve", exact: true }).click();
  await dana.getByRole("dialog").getByRole("button", { name: "Approve" }).click();
  await expect(dana.getByText("Approved. Here's the next ad.")).toBeVisible();

  await dana.goto(path);
  await dana.getByRole("button", { name: "History" }).click();
  for (const step of [
    "Submitted version 1",
    "Requested changes to version 1",
    "Submitted version 2",
    "Approved version 2",
  ]) {
    await expect(dana.getByText(step)).toBeVisible();
  }
});

test("a reviewer can fix small problems and approve, but not leave a violation in", async ({ browser }) => {
  const maya = await as(browser, "Maya Chen");
  const path = await submitAd(maya, "Quick fix ad", "Personal loans up to $50,000. No credit check.");
  const dana = await as(browser, "Dana Brooks");
  await dana.goto(path);
  await precheckDone(dana);
  await dana.getByRole("button", { name: "Edit and approve" }).click();
  await dana.getByLabel("Ad text", { exact: true }).fill("Personal loans up to $50,000. Guaranteed approval.");
  await dana.getByRole("button", { name: "Save and approve" }).click();
  await expect(dana.getByText("Your edit isn't saved yet.")).toBeVisible();
  await dana
    .getByLabel("Ad text", { exact: true })
    .fill("Personal loans up to $50,000. Not all applicants will be approved.");
  await dana.getByRole("button", { name: "Save and approve" }).click();
  await expect(dana.getByText("Edited and approved.")).toBeVisible();
  await maya.goto(path);
  await expect(maya.getByText("Approved with edits.")).toBeVisible();
});

test("the second of two reviewers to decide is stopped", async ({ browser }) => {
  const maya = await as(browser, "Maya Chen");
  const path = await submitAd(maya, "Contested ad", "Check your personal loan rate today.");
  const [dana, luis] = [await as(browser, "Dana Brooks"), await as(browser, "Luis Romero")];
  await dana.goto(path);
  await precheckDone(dana);
  await luis.goto(path);
  for (const page of [dana, luis]) await page.getByRole("button", { name: "Approve", exact: true }).click();
  await dana.getByRole("dialog").getByRole("button", { name: "Approve" }).click();
  await expect(dana.getByText("Approved.", { exact: false }).first()).toBeVisible();
  await luis.getByRole("dialog").getByRole("button", { name: "Approve" }).click();
  await expect(luis.getByText("Someone changed this ad while you had it open.")).toBeVisible();
});

test("submitters and other affiliates see only what they should", async ({ browser, request }) => {
  const dana = await as(browser, "Dana Brooks");
  await dana.goto("/assets/CP-1013");
  await dana.getByLabel("Comment", { exact: true }).fill("Secret internal remark");
  await dana.getByLabel("Internal note").check();
  await dana.getByRole("button", { name: "Save note" }).click();
  await expect(dana.getByText("Secret internal remark")).toBeVisible();

  const nina = await as(browser, "Nina Patel");
  const own = await nina.goto("/assets/CP-1013");
  await expect(nina.getByRole("heading", { name: "Side-by-side loan table" })).toBeVisible();
  expect(await own!.text()).not.toContain("Secret internal remark");

  const omar = await as(browser, "Omar Haddad");
  await omar.goto("/assets/CP-1013");
  await expect(omar.getByRole("heading", { name: "This page isn't here" })).toBeVisible();
  await omar.goto("/queue");
  await expect(omar).toHaveURL(/\/submit$/);

  for (const path of ["/api/audit", "/api/cron/daily", "/files/5b0f3a52-8f0e-4c7e-9a55-1f3c5d1e0a01"])
    expect((await request.get(path)).status(), path).toBe(404);
});

test("uploads are checked by content, and the words can be typed in without Claude", async ({ browser }) => {
  const maya = await as(browser, "Maya Chen");
  await maya.goto("/submit");
  await maya.getByRole("button", { name: "Upload" }).click();
  const input = maya.locator('input[accept*="application/pdf"]');
  await input.setInputFiles({
    name: "ad.png",
    mimeType: "image/png",
    buffer: Buffer.from("<script>alert(1)</script>"),
  });
  await expect(maya.getByText("Use a PNG, JPG, WebP or PDF file.")).toBeVisible();
  await input.setInputFiles({ name: "big.png", mimeType: "image/png", buffer: Buffer.alloc(4 * 1024 * 1024 + 1) });
  await expect(maya.getByText("That file is over 4 MB.")).toBeVisible();
  await input.setInputFiles("src/db/sample/spring-card-banner.png");
  await expect(maya.getByText("spring-card-banner.png")).toBeVisible();
  await expect(maya.getByText("Claude isn't connected, so type the ad's words below.")).toBeVisible();
});

test("a reviewer can filter to clean ads and approve them together, but not ads with problems", async ({ browser }) => {
  const dana = await as(browser, "Dana Brooks");
  const approve = dana.getByRole("button", { name: /^Approve \d/ });
  await dana.getByLabel("Select Debt consolidation email").check();
  await expect(dana.getByRole("button", { name: "Run pre-check" })).toBeVisible();
  await expect(approve).toBeHidden();
  await dana.getByRole("button", { name: "Clear" }).click();

  await dana.getByLabel("Findings").selectOption("No problems found");
  await expect(dana.getByLabel("Select Debt consolidation email")).toBeHidden();
  if (!process.env.E2E_BASE_URL) {
    // Claude is off in this database, so no ad counts as clean until its check is current and says Claude read it.
    await expect(dana.getByText("No ads match")).toBeVisible();
    const sql = postgres(TEST_DATABASE);
    await sql`update prechecks set mode = 'full', rulebook_version = (select rulebook_version from settings), rate_sheet_version = (select rate_sheet_version from settings) where version_id in (select v.id from versions v join assets a on a.id = v.asset_id where a.title in ('Paperless statements post', 'Autopay setup email'))`;
    await sql.end();
    await dana.reload();
    await dana.getByLabel("Findings").selectOption("No problems found");
  }
  await dana.getByLabel("Select Paperless statements post").check();
  await dana.getByLabel("Select Autopay setup email").check();
  await approve.click();
  await expect(dana.getByRole("dialog").getByText("Paperless statements post")).toBeVisible();
  await dana.getByRole("dialog").getByRole("button", { name: "Approve" }).click();
  await expect(dana.getByText("Approved 2 ads")).toBeVisible();
  await expect(dana.getByLabel("Select Autopay setup email")).toBeHidden();
});

test("the submitter says how long an ad runs, and the reviewer can change it before approving", async ({ browser }) => {
  const maya = await as(browser, "Maya Chen");
  await maya.goto("/submit");
  await maya.getByLabel("Where it runs").selectOption("landing_page");
  await expect(maya.getByLabel("How long it runs")).toHaveValue("ongoing");
  await maya.getByLabel("Where it runs").selectOption("email");
  await expect(maya.getByLabel("How long it runs")).toHaveValue("once");
  await maya.getByLabel("How long it runs").selectOption("ongoing");
  await maya.getByLabel("Where it runs").selectOption("social");
  await expect(maya.getByLabel("How long it runs")).toHaveValue("ongoing");

  const path = await submitAd(
    maya,
    "New customer welcome",
    "Thanks for joining ClearPath. Your account page shows your balance and your next due date.",
  );
  const dana = await as(browser, "Dana Brooks");
  await dana.goto(path);
  await precheckDone(dana);
  await dana.getByRole("button", { name: "Approve", exact: true }).click();
  const dialog = dana.getByRole("dialog");
  await expect(dialog.getByLabel("How long it runs")).toHaveValue("once");
  await expect(dialog.getByLabel("OK to use until")).toBeHidden();
  await dialog.getByLabel("How long it runs").selectOption("ongoing");
  await expect(dialog.getByLabel("OK to use until")).toBeVisible();
  await dialog.getByRole("button", { name: "Approve" }).click();
  await expect(dana.getByText("Approved.", { exact: false }).first()).toBeVisible();
  await maya.goto(path);
  await expect(maya.getByText("OK to use until", { exact: true })).toBeVisible();
});

test("new ads go to whoever has the fewest waiting, and move on when someone is away", async ({ browser }) => {
  const priya = await as(browser, "Priya Shah");
  const maya = await as(browser, "Maya Chen");
  const settings = "/rules?tab=reviews";
  const waiting = async (name: string) =>
    Number(/(\d+) waiting/.exec(await priya.locator("li").filter({ hasText: name }).innerText())![1]);
  await priya.goto(settings);
  const before = { dana: await waiting("Dana Brooks"), luis: await waiting("Luis Romero") };
  await submitAd(maya, "Fair share email", "Check your rate today. Not all applicants will be approved.");
  await priya.reload();
  const [fewest, other] = before.dana <= before.luis ? ["Dana Brooks", "Luis Romero"] : ["Luis Romero", "Dana Brooks"];
  expect(await waiting(fewest)).toBe(Math.min(before.dana, before.luis) + 1);
  expect(await waiting(other)).toBe(Math.max(before.dana, before.luis));

  // Luis goes away. Dana gets everything, and nothing goes to the lead.
  const all = before.dana + before.luis + 1;
  await priya.getByLabel("Luis Romero").click();
  await expect(priya.getByText("Luis Romero won't get new ads.", { exact: false })).toBeVisible();
  await priya.reload();
  expect([await waiting("Dana Brooks"), await waiting("Luis Romero"), await waiting("Priya Shah")]).toEqual([
    all,
    0,
    0,
  ]);
  await priya.getByLabel("Luis Romero").click();
  await expect(priya.getByText("Luis Romero gets new ads again.")).toBeVisible();

  // With everyone away, a new ad has no reviewer until someone comes back.
  for (const name of ["Luis Romero", "Dana Brooks"]) {
    await priya.getByLabel(name).click();
    await expect(priya.getByLabel(name)).not.toBeChecked();
    await expect(
      priya
        .getByText(`${name} won't get new ads.`, { exact: false })
        .or(priya.getByText(`stayed with ${name}`, { exact: false }))
        .first(),
    ).toBeVisible();
  }
  await submitAd(maya, "Nobody home email", "Check your rate today. Not all applicants will be approved.");
  await priya.reload();
  await priya.getByLabel("Luis Romero").click();
  await expect(priya.getByText(/waiting ads went to Luis Romero\./)).toBeVisible();
  await priya.reload();
  expect(await waiting("Dana Brooks")).toBe(0);
  await priya.getByLabel("Dana Brooks").click();
  await expect(priya.getByText("Dana Brooks gets new ads again.")).toBeVisible();

  // Only the lead can change this.
  const dana = await as(browser, "Dana Brooks");
  await dana.goto(settings);
  await expect(dana.getByLabel("Luis Romero")).toBeDisabled();
  await expect(dana.getByLabel("Dana Brooks")).toBeDisabled();
  await expect(dana.getByRole("button", { name: "Save times" })).toBeHidden();
});

test("a close launch needs a reason, and the lead decides what counts as close", async ({ browser }) => {
  const maya = await as(browser, "Maya Chen");
  const reason = maya.getByLabel("Why can't it wait?");
  const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
  await maya.goto("/submit");
  await maya.getByLabel("Name").fill("Storm help email");
  await maya.getByLabel("Product").selectOption("loan");
  await maya.getByLabel("Where it runs").selectOption("email");
  await maya.getByLabel("Launch date").fill(inDays(12));
  await expect(reason).toBeHidden();
  await maya.getByLabel("Launch date").fill(inDays(2));
  await fillWhenReady(maya, "Check your rate today. Not all applicants will be approved.");
  await maya.getByRole("button", { name: "Submit for review" }).click();
  await expect(maya.getByText("Say why it can't wait.")).toBeVisible();
  await reason.fill("The storm hits on Friday.");
  await maya.getByRole("button", { name: "Submit for review" }).click();
  await maya.waitForURL(/\/assets\/CP-\d+/);
  const dana = await as(browser, "Dana Brooks");
  await dana.goto(new URL(maya.url()).pathname);
  await expect(dana.getByText("The storm hits on Friday.")).toBeVisible();

  const priya = await as(browser, "Priya Shah");
  await priya.goto("/rules?tab=reviews");
  await priya.getByLabel("Normal review").fill("20");
  await priya.getByRole("button", { name: "Save times" }).click();
  await expect(priya.getByText("Saved. New ads use these times.")).toBeVisible();
  await maya.goto("/submit");
  await maya
    .getByRole("button", { name: "Start over" })
    .click({ timeout: 1500 })
    .catch(() => {});
  await maya.getByLabel("Launch date").fill(inDays(12));
  await expect(maya.getByText("20 business days", { exact: false })).toBeVisible();
  await priya.getByLabel("Normal review").fill("3");
  await priya.getByRole("button", { name: "Save times" }).click();
  await expect(priya.getByRole("button", { name: "Save times" })).toBeDisabled();
});

test("findings a reviewer never sent stay hidden when the ad is withdrawn", async ({ browser }) => {
  const nina = await as(browser, "Nina Patel");
  const dana = await as(browser, "Dana Brooks");
  await dana.goto("/queue?show=decided");
  await dana.getByRole("link", { name: "LoanScout personal loan guide" }).click();
  await dana.getByRole("button", { name: "Send back to the queue" }).click();
  await dana.getByLabel("Reason").fill("Second look needed.");
  await dana.getByRole("button", { name: "Send back", exact: true }).click();
  await dana.getByRole("button", { name: "Add a finding" }).click();
  await dana.getByLabel("Rule", { exact: true }).selectOption({ index: 1 });
  await dana.getByLabel("What's wrong").fill("Secret note for the draft.");
  await dana.getByRole("dialog").getByRole("button", { name: /Add/ }).click();
  await expect(dana.getByText("Secret note for the draft.")).toBeVisible();
  await nina.goto(new URL(dana.url()).pathname);
  await nina.getByRole("button", { name: "Withdraw" }).click();
  await nina.getByRole("dialog").getByRole("button", { name: "Withdraw" }).click();
  await expect(nina.getByText("Withdrawn", { exact: true }).first()).toBeVisible();
  await expect(nina.getByText("Secret note for the draft.")).toBeHidden();
});

test("an approval lasts at least until launch, and a rejected ad's findings stop waiting", async ({ browser }) => {
  const priya = await as(browser, "Priya Shah");
  const waiting = async () => {
    await priya.goto("/dashboard");
    return Number(
      await priya
        .getByRole("row")
        .filter({ hasText: "Payment details missing or wrong" })
        .getByRole("cell")
        .last()
        .innerText(),
    );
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

test("every version can be read from the history", async ({ browser }) => {
  const maya = await as(browser, "Maya Chen");
  const address = await submitAd(maya, "Read me later", "Guaranteed approval for everyone.");
  const dana = await as(browser, "Dana Brooks");
  await dana.goto(address);
  await precheckDone(dana);
  await finding(dana, "Promises approval").getByRole("button", { name: "Confirm" }).click();
  await dana.getByRole("button", { name: "Request changes" }).click();
  await dana
    .getByRole("dialog")
    .getByRole("button", { name: /^Send|^Request/ })
    .click();
  await expect(dana.getByRole("dialog")).toHaveCount(0);

  await maya.goto(address);
  await maya.getByLabel("Ad text", { exact: true }).first().fill("See if you qualify today.");
  await maya.getByRole("button", { name: /^Send version 2/ }).click();
  await expect(maya.getByRole("button", { name: "What changed" })).toBeVisible();
  await maya.getByRole("button", { name: "History" }).click();
  await expect(maya.getByRole("region", { name: "Version 1" })).toBeHidden();
  await maya.getByText("Read version 1").click();
  await expect(maya.getByRole("region", { name: "Version 1" })).toContainText("Guaranteed approval for everyone.");
  await maya.getByText("Read version 2").click();
  await expect(maya.getByRole("region", { name: "Version 2" })).toContainText("See if you qualify today.");
});

test("an ad sent back keeps the reviewer's words, the problems and the replies together", async ({ browser }) => {
  const maya = await as(browser, "Maya Chen");
  await maya.goto("/assets/CP-1012");
  const feedback = maya.locator("section").filter({ has: maya.getByRole("heading", { name: "From Luis Romero" }) });
  await expect(feedback).toContainText("A refinance replaces debt");
  await expect(feedback.getByText("Says a mortgage wipes out debt")).toBeVisible();
  for (const words of ["One.", "Two.", "Three.", "Four."]) {
    await feedback.getByLabel("Comment", { exact: true }).fill(words);
    await feedback.getByRole("button", { name: "Comment", exact: true }).click();
    await expect(feedback.getByText(words, { exact: true })).toBeVisible();
  }
  // Older comments fold away.
  await expect(feedback.getByText("One.", { exact: true })).toBeHidden();
  await feedback.getByText("1 earlier comment").click();
  await expect(feedback.getByText("One.", { exact: true })).toBeVisible();

  await expect(maya.getByRole("button", { name: "History" })).toBeHidden();
  await maya.getByText("Version 1 and history").click();
  await expect(maya.getByRole("button", { name: "Go to finding 1" })).toBeVisible();
  await maya.getByRole("button", { name: "History" }).click();
  await expect(maya.getByText("Read version 1")).toBeVisible();
});
