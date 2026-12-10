// E38-06-AT01: the booking fixture (test/fixtures/booking) in a real browser against its dev stack (workerd with a
// local D1, Vite proxy; test/e2e/fixture-stack.ts): create → list → update → delete through the screens, each step
// checked again after a reload (the data comes from the database, not from the page's cache). Edge: a slow API
// shows the loading state. Failure: an unreachable API shows the connection message. The trace of every test is
// saved (playwright.config.ts, `trace: "on"`).
import { expect, test, type Page } from "playwright/test";

const TRPC_LIST = "**/api/trpc/booking.list*";

async function openList(page: Page): Promise<void> {
  await page.goto("/bookings");
  await expect(page.getByRole("heading", { name: "Bookings" })).toBeVisible();
  await expect(page.getByRole("status")).toHaveCount(0);
}

test("create → list → update → delete", async ({ page }) => {
  await openList(page);

  // Create
  await page.getByLabel("Slot").fill("2027-02-14T19:00");
  await page.getByLabel("Party size").fill("2");
  await page.getByRole("button", { name: "Book" }).click();
  const created = page.getByRole("link", { name: "2027-02-14T19:00 (2)" });
  await expect(created).toBeVisible();

  // List (from the database)
  await page.reload();
  await expect(created).toBeVisible();
  await expect(created.locator("xpath=..")).toContainText("active");

  // Update
  await created.click();
  await expect(page.getByRole("heading", { name: "Booking" })).toBeVisible();
  const form = page.getByRole("form", { name: "Change booking" });
  await form.getByLabel("Slot").fill("2027-02-15T20:30");
  await form.getByLabel("Party size").fill("4");
  await form.getByRole("button", { name: "Save changes" }).click();
  await expect(form.getByRole("status")).toHaveText("Saved.");
  await page.reload();
  await expect(page.getByRole("definition").filter({ hasText: "2027-02-15T20:30" })).toBeVisible();
  await expect(page.getByRole("definition").filter({ hasText: /^4$/ })).toBeVisible();
  await page.getByRole("link", { name: "All bookings" }).click();
  const updated = page.getByRole("link", { name: "2027-02-15T20:30 (4)" });
  await expect(updated).toBeVisible();
  await expect(page.getByRole("link", { name: "2027-02-14T19:00 (2)" })).toHaveCount(0);

  // Delete
  await updated.click();
  await page.getByRole("button", { name: "Delete booking" }).click();
  await expect(page).toHaveURL(/\/bookings$/);
  await expect(page.getByRole("link", { name: "2027-02-15T20:30 (4)" })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Bookings" })).toBeVisible();
  await expect(page.getByRole("status")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "2027-02-15T20:30 (4)" })).toHaveCount(0);
});

test("a rejected input shows the server's message and creates nothing", async ({ page }) => {
  await openList(page);
  await page.getByLabel("Slot").fill("2027-02-14T19:00");
  await page.getByLabel("Party size").fill("9");
  await page.getByRole("button", { name: "Book" }).click();
  await expect(page.getByRole("alert")).toHaveText("Party size must be between 1 and 8.");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Bookings" })).toBeVisible();
  await expect(page.getByRole("link", { name: "2027-02-14T19:00 (9)" })).toHaveCount(0);
});

test("edge: a slow API shows the loading state until the list arrives", async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(TRPC_LIST, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto("/bookings");
  await expect(page.getByRole("status")).toHaveText("Loading…");
  await page.waitForTimeout(500);
  await expect(page.getByRole("status")).toHaveText("Loading…");
  release();
  await expect(page.getByRole("status")).toHaveCount(0);
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("failure: an unreachable API shows the connection message", async ({ page }) => {
  await page.route(TRPC_LIST, (route) => route.abort("connectionrefused"));
  await page.goto("/bookings");
  await expect(page.getByRole("alert")).toContainText("Could not reach the server.");
});
