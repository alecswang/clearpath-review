import { expect, test } from "@playwright/test";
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
