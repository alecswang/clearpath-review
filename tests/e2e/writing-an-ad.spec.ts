import { expect } from "@playwright/test";
import { as, test } from "./helpers";

test("the Excel preview says which ads will likely be sent back, and approved wording can be undone", async ({
  browser,
}) => {
  const maya = await as(browser, "Maya Chen");
  await maya.goto("/submit");
  await maya.getByRole("button", { name: "Import from Excel" }).click();
  const csv =
    "title,product,channel,audience,launch_date,copy\nGood row,Credit card,Email,General public,1/15/2030,See the card today.\nBad row,Personal loan,Email,General public,1/15/2030,Guaranteed approval!\n";
  await maya
    .locator('input[accept*=".csv"]')
    .setInputFiles({ name: "tracker.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await expect(maya.getByRole("listitem").filter({ hasText: "Bad row" })).toContainText(
    "Likely to be sent back: Promises approval",
  );
  await expect(maya.getByRole("listitem").filter({ hasText: "Good row" })).toContainText("Ready");
  await maya.keyboard.press("Escape");

  await maya.getByLabel("Product").selectOption("card");
  const box = maya.getByLabel("Ad text", { exact: true });
  await box.fill("0% intro APR. Apply today.");
  await maya.getByText("Approved wording").click();
  await maya
    .getByRole("listitem")
    .filter({ hasText: "Intro rate wording" })
    .getByRole("button", { name: "Add to copy" })
    .click();
  await expect(box).toHaveValue(
    /^0% intro APR\. The intro period is 15 months\. After that, .* variable APR\. Apply today\.\n\n\$0 annual fee\.$/,
  );
  await maya.getByRole("button", { name: "Undo" }).click();
  await expect(box).toHaveValue("0% intro APR. Apply today.");
  await expect(maya.getByRole("button", { name: "Undo" })).toHaveCount(0);

  // Undo goes away once someone types, so it can't take their words with it.
  await maya
    .getByRole("listitem")
    .filter({ hasText: "Intro rate wording" })
    .getByRole("button", { name: "Add to copy" })
    .click();
  await expect(maya.getByRole("button", { name: "Undo" })).toBeVisible();
  await box.press("End");
  await box.pressSequentially(" More.");
  await expect(maya.getByRole("button", { name: "Undo" })).toHaveCount(0);
  await expect(box).toHaveValue(/More\./);

  // Only the latest change can be undone, so an older Undo can't linger.
  await maya
    .getByRole("listitem")
    .filter({ hasText: "Approval limits" })
    .getByRole("button", { name: "Add to copy" })
    .click();
  await maya
    .getByRole("listitem")
    .filter({ hasText: "Card terms line" })
    .getByRole("button", { name: "Add to copy" })
    .click();
  await expect(maya.getByRole("button", { name: "Undo" })).toHaveCount(1);
  await box.press("End");
  await box.pressSequentially(" Mine.");
  await expect(maya.getByRole("button", { name: "Undo" })).toHaveCount(0);
  await expect(box).toHaveValue(/Mine\./);
});

test("undoing approved wording keeps a file added since", async ({ browser }) => {
  const maya = await as(browser, "Maya Chen");
  await maya.goto("/submit");
  await maya.getByLabel("Product").selectOption("card");
  await maya.getByLabel("Ad text", { exact: true }).fill("Meet the ClearPath card.");
  await maya.getByText("Approved wording").click();
  await maya
    .getByRole("listitem")
    .filter({ hasText: "Card terms line" })
    .getByRole("button", { name: "Add to copy" })
    .click();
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
  const pick = () =>
    maya.locator('input[type="file"][accept*="image"]').setInputFiles("src/db/sample/spring-card-banner.png");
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
  await maya
    .getByRole("listitem")
    .filter({ hasText: "Approval limits" })
    .getByRole("button", { name: "Add to copy" })
    .click();
  await expect(maya.getByRole("button", { name: "Submit for review" })).toBeDisabled();
  await expect(maya.getByRole("button", { name: "Submit for review" })).toBeEnabled({ timeout: 10_000 });
  await expect(maya.getByLabel("Words in the ad")).toHaveValue(/^My typed ad text\.\s+\S/);
});

test("pressing Enter twice reads a web page once, and Undo brings the typed text back", async ({ browser }) => {
  const maya = await as(browser, "Maya Chen");
  await maya.goto("/submit");
  await maya.getByLabel("Ad text", { exact: true }).fill("My own words.");
  await maya.getByRole("button", { name: "Web page" }).click();
  await maya.getByLabel("Web address").fill("/sites/loanscout-guide");
  let reads = 0;
  await maya.route("**/submit", async (route) => {
    if (route.request().method() === "POST") {
      reads += 1;
      await new Promise((done) => setTimeout(done, 1000));
    }
    await route.continue();
  });
  await maya.getByLabel("Web address").press("Enter");
  await maya.getByLabel("Web address").press("Enter");
  await expect(maya.getByLabel("Words in the ad")).toHaveValue(/LoanScout/);
  await maya.getByRole("button", { name: "Undo" }).click();
  await expect(maya.getByLabel("Words in the ad")).toHaveValue("My own words.");
  expect(reads).toBe(1);
});
