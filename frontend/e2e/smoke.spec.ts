import { expect, test } from "@playwright/test";

const BASE = process.env.BASE_URL ?? "http://localhost:8080";

test.beforeEach(async ({ request }) => {
  await request.post(`${BASE}/api/admin/reset`);
});

test("H1 runs end to end with no console errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(BASE);
  await page.getByRole("button", { name: /H1 Clean invoice/ }).click();
  await expect(page).toHaveURL(/\/runs\//);
  const card = page.getByRole("region", { name: "Decision" });
  await expect(card).toBeVisible({ timeout: 30000 });
  await expect(card).toContainText("Approved");
  await page.screenshot({ path: "e2e/shots/h1.png", fullPage: true });
  await page.getByRole("button", { name: "Rule trace", exact: true }).click();
  await expect(page.getByText("R07")).toBeVisible();
  expect(errors).toEqual([]);
});

test("E1: invoice B approved, invoice C needs review, dashboard and review queue show it", async ({ page }) => {
  await page.goto(BASE);
  await page.getByRole("button", { name: /E1 split PO, invoice B/ }).click();
  await expect(page.getByRole("region", { name: "Decision" })).toContainText("Approved", { timeout: 30000 });
  await page.goto(BASE);
  await page.getByRole("button", { name: /E1 split PO, invoice C/ }).click();
  const card = page.getByRole("region", { name: "Decision" });
  await expect(card).toContainText("Needs review", { timeout: 30000 });
  await expect(card).toContainText("PO_OVER_BALANCE");
  await page.getByRole("button", { name: "PO ledger", exact: true }).click();
  await expect(page.getByText(/Over the PO by/)).toBeVisible();
  await page.screenshot({ path: "e2e/shots/e1c.png", fullPage: true });
  await page.getByRole("link", { name: "Review queue", exact: true }).click();
  await expect(page.getByText("Redwood Consulting Group LLC")).toBeVisible();
  await page.getByRole("link", { name: "Dashboard" }).click();
  await expect(page.getByText("Touchless rate")).toBeVisible();
  await page.screenshot({ path: "e2e/shots/dashboard.png", fullPage: true });
});

test("E4 shows the drafted vendor email and E5 shows the security flag", async ({ page }) => {
  await page.goto(BASE);
  await page.getByRole("button", { name: /E4 missing invoice number/ }).click();
  await expect(page.getByText(/Draft email to the vendor/)).toBeVisible({ timeout: 30000 });
  await page.goto(BASE);
  await page.getByRole("button", { name: /E5 injection/ }).click();
  await expect(page.getByText(/Security flag/)).toBeVisible({ timeout: 30000 });
});
