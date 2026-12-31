import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { as, fillWhenReady, finding, precheckDone, submitAd, TEST_DATABASE } from "./helpers";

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
  await expect(maya.getByText("Dana Brooks wrote:")).toBeVisible();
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
  for (const step of ["Submitted version 1", "Requested changes to version 1", "Submitted version 2", "Approved version 2"]) {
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
  await dana.getByLabel("Ad text", { exact: true }).fill("Personal loans up to $50,000. Not all applicants will be approved.");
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

  for (const path of ["/api/audit", "/api/cron/daily", "/files/5b0f3a52-8f0e-4c7e-9a55-1f3c5d1e0a01"]) expect((await request.get(path)).status(), path).toBe(404);
});

test("uploads are checked by content, and the words can be typed in without Claude", async ({ browser }) => {
  const maya = await as(browser, "Maya Chen");
  await maya.goto("/submit");
  await maya.getByRole("button", { name: "Upload" }).click();
  const input = maya.locator('input[accept*="application/pdf"]');
  await input.setInputFiles({ name: "ad.png", mimeType: "image/png", buffer: Buffer.from("<script>alert(1)</script>") });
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

  const path = await submitAd(maya, "New customer welcome", "Thanks for joining ClearPath. Your account page shows your balance and your next due date.");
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
