import { expect, test } from "@playwright/test";

test("the tour visits every step without an error", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Take the 3-minute tour" }).click();
  const card = page.getByRole("complementary", { name: "Guided tour" });
  for (const [step, heading] of ["Submit an ad", "Queue", "Debt consolidation email", "Home renovation mailer", "Affiliates", "Rules", "Dashboard"].entries()) {
    await expect(card.getByText(`Step ${step + 1} of 7`)).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await expect(page.locator("[data-sonner-toast]")).toHaveCount(0);
    await card.getByRole("button", { name: step === 6 ? "Finish" : "Next" }).click();
  }
  await expect(card).toBeHidden();
});

test("a page opened before a new release asks for a reload, and the tour then works", async ({ page }) => {
  await page.goto("/");
  // Sends an action ID the server doesn't know, as a page from an older release would.
  await page.route("**/*", (route) => {
    const headers = route.request().headers();
    return headers["next-action"] ? route.continue({ headers: { ...headers, "next-action": "0".repeat(42) } }) : route.continue();
  });
  await page.getByRole("button", { name: "Take the 3-minute tour" }).click();
  await expect(page.getByText("The app was updated since you opened this page.")).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Guided tour" })).toBeHidden();
  await page.unroute("**/*");
  await page.getByRole("button", { name: "Reload" }).click();
  await expect(page.getByText("The app was updated since you opened this page.")).toBeHidden();
  await page.getByRole("button", { name: "Take the 3-minute tour" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Submit an ad" })).toBeVisible();
});
