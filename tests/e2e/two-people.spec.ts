import { expect } from "@playwright/test";
import { as, precheckDone, submitAd, test } from "./helpers";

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
  const path = await submitAd(
    maya,
    "Reply in between",
    "Check your personal loan rate today. Not all applicants will be approved.",
  );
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

test("answering the submitter only marks replies that were on the screen as read", async ({ browser }) => {
  const maya = await as(browser, "Maya Chen");
  const path = await submitAd(
    maya,
    "Crossed messages",
    "Check your personal loan rate today. Not all applicants will be approved.",
  );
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
    await page
      .locator("[data-tour=page-with-issue]")
      .filter({ hasText: "CardWise everyday card review" })
      .getByRole("button", { name: "Not a problem" })
      .click();
    await page.getByLabel("Reason").fill("The partner agreed this wording.");
  }
  await first.getByRole("button", { name: "Close issue" }).click();
  await expect(first.getByText("Issue closed.")).toBeVisible();
  await second.getByRole("button", { name: "Close issue" }).click();
  await expect(second.getByText("This issue is already closed.")).toBeVisible();
  await expect(second.getByRole("dialog")).toHaveCount(0);
});
