import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { expect, test as base, type Browser, type Page } from "@playwright/test";

/** The database behind this run's server. See playwright.config.ts. */
const PORT = process.env.E2E_PORT ?? "3101";
export const TEST_DATABASE = `postgres://clearpath:clearpath@127.0.0.1:54329/clearpath_test${PORT === "3101" ? "" : `_${PORT}`}`;

/** Every test starts from fresh sample data, so none of them depends on what another one did. */
export const test = base.extend<{ freshData: void }>({
  freshData: [
    async ({}, use) => {
      if (!process.env.E2E_BASE_URL) {
        const env = {
          ...process.env,
          DATABASE_URL: TEST_DATABASE,
          DATABASE_PASSWORD: "",
          ANTHROPIC_API_KEY: "",
          SUPABASE_URL: "",
          SUPABASE_SERVICE_ROLE_KEY: "",
        };
        await promisify(execFile)("npx", ["tsx", "--conditions=react-server", "src/db/seed.ts"], { env });
      }
      await use();
    },
    { auto: true },
  ],
});

export type Person = "Maya Chen" | "Nina Patel" | "Omar Haddad" | "Dana Brooks" | "Luis Romero" | "Priya Shah";

/** Opens a new browser session signed in as one demo person. */
export async function as(browser: Browser, person: Person): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/");
  await page.getByRole("button", { name: /^Reviewer/ }).click();
  await expect(page.getByRole("heading", { name: "Queue" })).toBeVisible();
  if (person !== "Dana Brooks") {
    await page.getByRole("button", { name: /Switch demo role/ }).click();
    await page.getByRole("menuitem", { name: person }).click();
    await expect(page.getByRole("button", { name: new RegExp(`^${person}`) })).toBeVisible();
  }
  return page;
}

export async function submitAd(page: Page, title: string, copy: string): Promise<string> {
  await page.goto("/submit");
  await page.getByLabel("Name").fill(title);
  await page.getByLabel("Product").selectOption("loan");
  await page.getByLabel("Where it runs").selectOption("email");
  await page.getByLabel("Launch date").fill(new Date(Date.now() + 12 * 86_400_000).toISOString().slice(0, 10));
  await fillWhenReady(page, copy);
  await page.getByRole("button", { name: "Submit for review" }).click();
  await page.waitForURL(/\/assets\/CP-\d+/);
  return new URL(page.url()).pathname;
}

/** Typing can beat the page's own scripts right after it loads, so this checks that the text stuck. */
export const fillWhenReady = (page: Page, text: string) =>
  expect(async () => {
    const box = page.getByLabel("Ad text", { exact: true });
    await box.fill(text);
    await expect(box).toHaveValue(text, { timeout: 500 });
  }).toPass();

export const finding = (page: Page, title: string) => page.locator("[data-finding-card]").filter({ hasText: title });
/** Waits until Claude's part has finished or given up. */
export const precheckDone = (page: Page) => expect(page.getByText(/^Claude is still/)).toBeHidden({ timeout: 30_000 });
