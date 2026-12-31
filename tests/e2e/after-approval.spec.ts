import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { as } from "./helpers";

test("a scan opens an issue when a live page changes, and closes it when the page is fixed", async ({ browser }) => {
  const dana = await as(browser, "Dana Brooks");
  const site = await dana.context().newPage();
  await site.goto("/sites/loanscout-guide");
  await site.getByRole("button", { name: "Change the ad" }).click();
  await expect(site.getByText("5.99%")).toBeVisible();

  await dana.goto("/assets/CP-1014");
  await dana.getByRole("button", { name: "Live pages" }).click();
  await expect(dana.getByText("Matches the approval")).toBeVisible();
  await dana.getByRole("button", { name: "Scan now" }).click();
  await expect(dana.getByText("5.99% is outside today's APR range")).toBeVisible();

  await site.getByRole("button", { name: "Put the approved ad back" }).click();
  await expect(site.getByText("5.99%")).toBeHidden();
  await dana.getByRole("button", { name: "Scan now" }).click();
  await expect(dana.getByText("Matches the approval")).toBeVisible();
});

test("a one-time ad that already went out is left alone when rates change", async ({ browser }) => {
  test.skip(Boolean(process.env.E2E_BASE_URL), "This changes a date in the test database.");
  const sql = postgres("postgres://clearpath:clearpath@127.0.0.1:54329/clearpath_test");
  const [{ launch_date: launch }] = await sql`select launch_date::text from assets where id = 'CP-1016'`;
  const priya = await as(browser, "Priya Shah");
  const preview = async () => {
    await priya.goto("/rules?tab=rates");
    await priya.getByLabel(/Lowest APR/).first().fill("9.49");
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
  await priya.getByLabel(/Lowest APR/).first().fill("9.49");
  await priya.getByRole("button", { name: "Preview the change" }).first().click();
  await expect(priya.getByRole("dialog").getByText("Winter rate email")).toBeVisible();
  await priya.getByRole("button", { name: "Save rates" }).click();
  await expect(priya.getByText(/went back to the queue/)).toBeVisible();
  await priya.goto("/assets/CP-1016");
  await expect(priya.getByText("The rate sheet changed, so the advertised terms are out of date.").first()).toBeVisible();
  await expect(priya.getByText("The ad says rates start at", { exact: false }).or(priya.getByText("outside today's APR range", { exact: false })).first()).toBeVisible();
});

test("the daily job needs its secret", async ({ request }) => {
  test.skip(Boolean(process.env.E2E_BASE_URL), "The deployed secret isn't known here.");
  expect((await request.get("/api/cron/daily", { headers: { authorization: "Bearer wrong" } })).status()).toBe(404);
  const response = await request.get("/api/cron/daily", { headers: { authorization: "Bearer test-secret" } });
  expect(await response.json()).toMatchObject({ expired: 0, scans: { unreachable: 0 } });
});
