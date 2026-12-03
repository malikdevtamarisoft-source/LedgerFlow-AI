import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";

const location = process.env.PLAYWRIGHT_BASE_URL || "http://localhost:3000";
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH,
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1060 },
    deviceScaleFactor: 1,
  });
  const output = new URL("../docs/assets/", import.meta.url);
  await mkdir(output, { recursive: true });
  await page.goto(location + "/login");
  await page.getByLabel("Email address").fill("admin@arden.example");
  await page.getByLabel("Password").fill("LedgerFlow-Demo-2026!");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByTestId("metric-blue").waitFor();
  await page
    .getByRole("img", {
      name: "Monthly invoiced and collected amounts in euros",
    })
    .locator("svg.recharts-surface")
    .waitFor();
  await page.screenshot({
    path: new URL("dashboard.jpg", output).pathname,
    quality: 88,
    animations: "disabled",
  });

  await page.getByRole("link", { name: "Invoices", exact: true }).click();
  await page.getByRole("columnheader", { name: "Open balance" }).waitFor();
  await page.screenshot({
    path: new URL("invoices.jpg", output).pathname,
    quality: 88,
    animations: "disabled",
  });

  await page.getByRole("link", { name: "AI Assistant", exact: true }).click();
  await page
    .getByRole("button", { name: "Which invoices are overdue?" })
    .click();
  await page
    .getByRole("link", { name: /^INV-\d{4}-\d+/ })
    .first()
    .waitFor();
  await page.screenshot({
    path: new URL("assistant.jpg", output).pathname,
    quality: 88,
    animations: "disabled",
  });
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL("**/login");
} finally {
  await browser.close();
}
