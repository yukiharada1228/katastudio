// E2E of the starter itself on `npm run dev` (E38-06 on the E09-04 stack): a real browser opens the welcome screen,
// the API answers through the web server, and the page talks to nothing but its own loopback origin and stores
// nothing in the browser.
import { expect, test } from "playwright/test";

test("the welcome screen renders and stays on its own origin", async ({ page, baseURL }) => {
  const requested: string[] = [];
  page.on("request", (request) => requested.push(request.url()));

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Welcome" })).toBeVisible();
  await expect(page.getByText("Your app is running.")).toBeVisible();

  const origin = new URL(baseURL ?? "").origin;
  expect(requested.length).toBeGreaterThan(0);
  for (const url of requested) expect(new URL(url).origin, url).toBe(origin);
  expect(await page.evaluate(() => globalThis.localStorage.length)).toBe(0);
  expect(await page.context().cookies()).toEqual([]);
});

test("the API answers /health through the web server", async ({ request }) => {
  const response = await request.get("/health");
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ data: { status: "ok" } });
});

test("an unknown path shows the not-found page", async ({ page }) => {
  await page.goto("/no/such/page");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
});
