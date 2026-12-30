import { expect, test } from "@playwright/test";

test("the tour visits every step without an error", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Take the 3-minute tour" }).click();
  const card = page.getByRole("complementary", { name: "Guided tour" });
  for (const [step, heading] of ["Submit an ad", "Queue", "Debt consolidation email", "Home renovation mailer", "Affiliates", "Rules", "Dashboard"].entries()) {
    await expect(card.getByText(`Step ${step + 1} of 7`)).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await card.getByRole("button", { name: step === 6 ? "Finish" : "Next" }).click();
  }
  await expect(card).toBeHidden();
});
