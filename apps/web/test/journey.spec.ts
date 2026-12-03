import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

const password = "Playwright-session-password-01";

test("login, issue an invoice, settle it in two payments, verify dashboard and assistant, then download PDF", async ({
  page,
  request,
}) => {
  const email = "journey-" + randomUUID() + "@test.example";
  const account = await request.post("/api/v1/auth/register", {
    headers: { "X-LedgerFlow-Request": "1" },
    data: {
      email,
      password,
      name: "Taylor Tester",
      organization: "Playwright Workflow",
    },
  });
  expect(account.status()).toBe(201);

  await page.goto("/overview");
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  await expect(page.getByTestId("metric-blue")).toHaveText("€0.00");

  await page.getByRole("link", { name: "Customers", exact: true }).click();
  await page.getByRole("link", { name: "New customer" }).click();
  await page.getByLabel("Company name").fill("Evergreen Workflow");
  await page.getByLabel("Email address").fill("billing@evergreen.example");
  await page.getByLabel("Billing address").fill("25 Example Lane");
  await page.getByRole("button", { name: "Create customer" }).click();
  await expect(
    page.getByRole("heading", { name: "Evergreen Workflow" }),
  ).toBeVisible();

  await page.getByRole("link", { name: "New invoice" }).click();
  await expect(
    page.getByRole("combobox", { name: "Customer", exact: true }),
  ).toHaveValue(/^[a-f0-9-]{36}$/);
  await page.getByLabel("Description").fill("Consulting delivery");
  await page.getByLabel("Unit price").fill("100");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(
    page.getByRole("heading", { name: "Draft invoice" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Issue invoice" }).click();
  await page.getByRole("button", { name: "Confirm issue" }).click();
  const invoiceHeading = page.getByRole("heading", {
    name: /^INV-\d{4}-\d{6}$/,
  });
  await expect(invoiceHeading).toBeVisible();
  const invoiceNumber = (await invoiceHeading.textContent()) ?? "";

  for (const amount of ["40", "80"]) {
    await page.getByRole("button", { name: "Record payment" }).click();
    await page.getByLabel("Amount (EUR)").fill(amount);
    await page.getByRole("button", { name: "Save payment" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(
      page.getByRole("status").filter({ hasText: "Payment recorded" }),
    ).toBeVisible();
  }
  await expect(page.getByText("Paid", { exact: true })).toBeVisible();
  const downloadEvent = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download PDF" }).click();
  const pdf = await downloadEvent;
  expect(pdf.suggestedFilename()).toBe(invoiceNumber + ".pdf");
  const stream = await pdf.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  expect(Buffer.concat(chunks).subarray(0, 5).toString()).toBe("%PDF-");

  await page.getByRole("link", { name: "Overview", exact: true }).click();
  await expect(page.getByTestId("metric-blue")).toHaveText("€120.00");
  await expect(page.getByTestId("metric-green")).toHaveText("€120.00");
  await expect(page.getByTestId("metric-amber")).toHaveText("€0.00");
  await page.getByRole("link", { name: "AI Assistant", exact: true }).click();
  await expect(
    page.getByText("Demonstration mode", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "How much did we collect this month?" })
    .click();
  await expect(
    page.getByText(/Your organization collected €120\.00/),
  ).toBeVisible();
  await page
    .getByLabel("Ask a financial question")
    .fill("Show " + invoiceNumber);
  await page.getByRole("button", { name: "Send question" }).click();
  await expect(
    page.getByRole("link", { name: invoiceNumber, exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test("register and use keyboard-operable navigation at mobile width", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/register");
  await page.getByLabel("Full name").fill("Mobile Tester");
  await page.getByLabel("Organization name").fill("Mobile Workspace");
  await page
    .getByLabel("Email address")
    .fill("mobile-" + randomUUID() + "@test.example");
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  await page.getByRole("button", { name: "Open navigation" }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("link", { name: "Settings" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await expect(page.getByLabel("Organization name")).toHaveValue(
    "Mobile Workspace",
  );
  expect(
    await page.evaluate(() => document.body.scrollWidth),
  ).toBeLessThanOrEqual(390);
});
