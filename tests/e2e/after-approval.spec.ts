import { expect } from "@playwright/test";
import postgres from "postgres";
import { as, TEST_DATABASE, test } from "./helpers";

test("a scan opens an issue when a live page changes, and closes it when the page is fixed", async ({ browser }) => {
  const dana = await as(browser, "Dana Brooks");
  const site = await dana.context().newPage();
  await site.goto("/sites/loanscout-guide");
  await site.getByRole("button", { name: "Change the ad" }).click();
  await expect(site.getByText("5.99%")).toBeVisible();

  await dana.goto("/assets/CP-1014");
  await dana.getByRole("button", { name: "Live pages" }).click();
  await expect(dana.getByText("Matches the approval")).toBeVisible();
  await dana.getByRole("button", { name: "Check now" }).click();
  await expect(dana.getByText("5.99% is outside today's APR range")).toBeVisible();

  await site.getByRole("button", { name: "Put the approved ad back" }).click();
  await expect(site.getByText("5.99%")).toBeHidden();
  await dana.getByRole("button", { name: "Check now" }).click();
  await expect(dana.getByText("Matches the approval")).toBeVisible();
});

test("a one-time ad that already went out is left alone when rates change", async ({ browser }) => {
  test.skip(Boolean(process.env.E2E_BASE_URL), "This changes a date in the test database.");
  const sql = postgres(TEST_DATABASE);
  const [{ launch_date: launch }] = await sql`select launch_date::text from assets where id = 'CP-1016'`;
  const priya = await as(browser, "Priya Shah");
  const preview = async () => {
    await priya.goto("/rules?tab=rates");
    await priya
      .getByLabel(/Lowest APR/)
      .first()
      .fill("9.49");
    await priya.getByRole("button", { name: "Preview the change" }).first().click();
    await expect(priya.getByRole("dialog")).toBeVisible();
  };
  await sql`update assets set launch_date = current_date - 3 where id = 'CP-1016'`;
  await preview();
  await expect(priya.getByRole("dialog").getByText("Winter rate email")).toBeHidden();
  await priya.goto("/assets/CP-1016");
  await expect(priya.getByText("One time", { exact: true })).toBeVisible();
  await sql`update assets set launch_date = ${launch} where id = 'CP-1016'`;
  await sql.end();
});

test("a rate change sends approved ads that no longer match back to the queue", async ({ browser }) => {
  const priya = await as(browser, "Priya Shah");
  await priya.goto("/rules?tab=rates");
  await priya
    .getByLabel(/Lowest APR/)
    .first()
    .fill("9.49");
  await priya.getByRole("button", { name: "Preview the change" }).first().click();
  await expect(priya.getByRole("dialog").getByText("Winter rate email")).toBeVisible();
  await priya.getByRole("button", { name: "Save rates" }).click();
  await expect(priya.getByText(/went back to the queue/)).toBeVisible();
  await priya.goto("/assets/CP-1016");
  await expect(
    priya.getByText("The rate sheet changed, so the advertised terms are out of date.").first(),
  ).toBeVisible();
  await expect(
    priya
      .getByText("The ad says rates start at", { exact: false })
      .or(priya.getByText("outside today's APR range", { exact: false }))
      .first(),
  ).toBeVisible();
});

test("the daily job needs its secret", async ({ request }) => {
  test.skip(Boolean(process.env.E2E_BASE_URL), "The deployed secret isn't known here.");
  expect((await request.get("/api/cron/daily", { headers: { authorization: "Bearer wrong" } })).status()).toBe(404);
  const response = await request.get("/api/cron/daily", { headers: { authorization: "Bearer test-secret" } });
  expect(await response.json()).toMatchObject({ expired: 0, scans: { unreachable: 0 } });
});

test("an ad sent back for its live page keeps the problem in view", async ({ browser }) => {
  const dana = await as(browser, "Dana Brooks");
  await dana.goto("/live-ads");
  await dana.getByRole("button", { name: "Send ad back to queue" }).first().click();
  await dana.getByLabel("Reason").fill("The live page says something else.");
  await dana.getByRole("dialog").getByRole("button", { name: "Send back" }).click();
  await expect(dana.getByText("The ad is back in the queue.")).toBeVisible();
  await dana.goto("/assets/CP-1015");
  await expect(dana.getByText("A live page doesn't match the copy you approved.")).toBeVisible();
  await dana.getByRole("button", { name: "Live pages" }).click();
  await expect(dana.getByRole("region", { name: "Approved wording" })).toBeVisible();
  await expect(dana.getByRole("button", { name: "Send ad back to queue" })).toBeHidden();
});

test("a rate change makes old pre-checks and live pages count as out of date", async ({ browser }) => {
  const priya = await as(browser, "Priya Shah");
  await priya.goto("/rules?tab=rates");
  const loan = priya.locator("[data-tour=rates-loan]");
  await loan.getByLabel("Lowest APR").fill("10.25");
  await loan.getByRole("button", { name: "Preview the change" }).click();
  await priya.getByRole("dialog").getByRole("button", { name: /^Save/ }).click();
  await expect(priya.getByRole("dialog")).toBeHidden();
  const dana = await as(browser, "Dana Brooks");
  await dana.goto("/assets/CP-1009");
  await expect(dana.getByText("The rules or rates changed since the pre-check. Run it again.")).toBeVisible();
  await expect(dana.getByRole("button", { name: "Approve", exact: true })).toBeDisabled();
  await dana.getByRole("button", { name: "Run again" }).click();
  await expect(dana.getByText("The rules or rates changed since the pre-check.", { exact: false })).toBeHidden();

  // A live page that still shows the old rate stops counting as a match. Saving the rates started that scan.
  const sql = postgres(TEST_DATABASE);
  await expect
    .poll(
      async () =>
        (
          await sql`select count(*)::int as n from issues i join placements p on p.id = i.placement_id join assets a on a.id = i.asset_id where i.status = 'open' and a.product = 'loan' and i.violations::text like '%ALL-RATE-SHEET%'`
        )[0].n,
      { timeout: 15_000 },
    )
    .toBeGreaterThan(0);
  await sql.end();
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
