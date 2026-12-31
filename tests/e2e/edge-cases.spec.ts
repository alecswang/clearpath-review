import { expect, test } from "@playwright/test";
import { as, precheckDone, submitAd } from "./helpers";

test("the violation figure leaves out accepted issues and keeps ones on pages nobody watches anymore", async ({ browser }) => {
  const priya = await as(browser, "Priya Shah");
  const figure = async () => {
    await priya.goto("/dashboard");
    return priya.locator("main").getByText("Approved ads later found in violation, all time").locator("..").innerText();
  };
  const before = await figure();
  expect(before).not.toContain("0.0%");

  await priya.goto("/affiliates");
  const page = priya.locator("[data-tour=page-with-issue]");
  const address = (await page.locator("a[target=_blank]").getAttribute("href"))!;
  await page.getByRole("button", { name: "Stop watching" }).click();
  await priya.getByRole("dialog").getByRole("button", { name: "Stop watching" }).click();
  await expect(page).toHaveCount(0);
  expect(await figure()).toBe(before);

  // Watching it again finds the same problem, and this time a reviewer accepts it.
  await priya.goto("/affiliates");
  const card = priya.locator("form").filter({ hasText: "CardWise everyday card review" });
  await card.getByLabel("Approved ad").selectOption({ label: "CardWise everyday card review" });
  await card.getByLabel("Live page address").fill(new URL(address, priya.url()).toString());
  await card.getByRole("button", { name: "Watch page" }).click();
  await expect(page).toHaveCount(1);
  await page.getByRole("button", { name: "Not a problem" }).click();
  await priya.getByLabel("Reason").fill("The partner agreed this wording.");
  await priya.getByRole("button", { name: "Close issue" }).click();
  await expect(priya.getByText("Accepted by a reviewer")).toBeVisible();
  await priya.getByRole("button", { name: "Scan all pages" }).click();
  await expect(priya.getByText("1 already accepted", { exact: false })).toBeVisible();
  await expect(priya.getByText("Accepted by a reviewer")).toBeVisible();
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
