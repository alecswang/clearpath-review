import { expect, test, type Locator, type Page } from "@playwright/test";

const card = (page: Page) => page.getByRole("complementary", { name: "Guided tour", includeHidden: true });
const next = (page: Page, label: string) => card(page).getByRole("button", { name: label, includeHidden: true }).click();

/** Clicks like a person would: only once the control is on screen with nothing over it, and without scrolling to it. */
async function press(page: Page, control: Locator) {
  const middle = () =>
    control.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const at = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      return el.contains(document.elementFromPoint(at.x, at.y)) ? at : null;
    });
  await expect.poll(middle, { message: "The control is covered or off screen" }).not.toBeNull();
  const at = (await middle())!;
  await page.mouse.click(at.x, at.y);
}

for (const [device, viewport] of Object.entries({ laptop: { width: 1280, height: 720 }, phone: { width: 390, height: 780 } })) {
  test(`the tour walks through the real app on a ${device}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto("/");
    await page.getByRole("button", { name: "Take the 3-minute tour" }).click();
    await next(page, "Start as Maya, a marketer");

    await press(page, page.getByRole("button", { name: "Fill in an example" }));
    await expect(card(page)).toContainText("Check it before you send it");
    // Everything outside the light is blocked.
    await expect(page.getByRole("button", { name: "Submit for review" }).click({ timeout: 700 })).rejects.toThrow();
    await press(page, page.getByRole("button", { name: "Check it now" }));
    await expect(card(page)).toContainText("See the problems first");
    await next(page, "Next");
    await press(page, page.getByRole("button", { name: "Submit for review" }));
    await next(page, "Open the queue");

    await expect(card(page)).toContainText("Find Maya's ad");
    const id = await page.evaluate(() => JSON.parse(sessionStorage.getItem("clearpath-tour")!).assetId as string);
    await press(page, page.locator(`[data-tour-row="${id}"]`).getByRole("link"));
    await expect(card(page)).toContainText("Answer a finding");
    await press(page, page.locator("[data-finding-card][data-status=open]").first().getByRole("button", { name: "Confirm" }));
    await expect(card(page)).toContainText("Send it back");
    await press(page, page.getByRole("button", { name: "Request changes" }));
    await expect(card(page)).toContainText("The message is already written");
    await press(page, page.getByRole("button", { name: "Send", exact: true }));
    await next(page, "Open a version 2");
    await expect(card(page)).toContainText("Check only what changed");
    await next(page, "Next");

    await expect(card(page)).toContainText("Catch changes after approval");
    await press(page, page.locator("[data-tour=page-with-issue], [data-tour=page]").first().getByRole("button", { name: "Scan now" }));
    await next(page, "Open the rate sheet");

    await page.locator("[data-tour=rates-loan]").getByLabel(/Lowest APR/).fill("9.77");
    await press(page, page.locator("[data-tour=rates-loan]").getByRole("button", { name: "Preview the change" }));
    await expect(card(page)).toContainText("See which ads it affects");
    await press(page, page.getByRole("button", { name: "Cancel" }));
    await next(page, "Open the dashboard");
    await expect(card(page)).toContainText("Speed and quality together");
    await next(page, "Finish");
    await expect(card(page)).toBeHidden();
    await expect(page.getByText("reach the server")).toHaveCount(0);
  });
}

test("the tour can be skipped ahead, reloaded and closed", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Take the 3-minute tour" }).click();
  await next(page, "Skip this part");
  await expect(card(page)).toContainText("Now you're Dana");
  await next(page, "Open the queue");
  await expect(card(page)).toContainText("Find Maya's ad");
  await page.reload();
  await expect(card(page)).toContainText("Now you're Dana");
  await page.keyboard.press("Escape");
  await expect(card(page)).toBeHidden();
});

test("a page opened before a new release asks for a reload, and the tour then works", async ({ page }) => {
  await page.goto("/");
  // Sends an action ID the server doesn't know, as a page from an older release would.
  await page.route("**/*", (route) => {
    const headers = route.request().headers();
    return headers["next-action"] ? route.continue({ headers: { ...headers, "next-action": "0".repeat(42) } }) : route.continue();
  });
  await page.getByRole("button", { name: "Take the 3-minute tour" }).click();
  await next(page, "Start as Maya, a marketer");
  await expect(page.getByText("The app was updated since you opened this page.")).toBeVisible();
  await expect(card(page)).toContainText("Follow one ad");
  await page.unroute("**/*");
  await page.getByRole("button", { name: "Reload" }).click();
  await expect(page.getByText("The app was updated since you opened this page.")).toBeHidden();
  await next(page, "Start as Maya, a marketer");
  await expect(page.getByRole("heading", { level: 1, name: "Submit an ad" })).toBeVisible();
});
