import { defineConfig, devices } from "@playwright/test";

const target = process.env.PLAYWRIGHT_BASE_URL;
const local = "http://localhost:3000";
const testDatabase =
  process.env.TEST_DATABASE_URL ||
  "postgresql://ledgerflow:local-ledgerflow@localhost:5432/ledgerflow_test?schema=public";
if (!target && !new URL(testDatabase).pathname.endsWith("_test"))
  throw new Error("Browser tests require a _test database.");

export default defineConfig({
  testDir: "apps/web/test",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: "list",
  use: {
    baseURL: target || local,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH }
      : {},
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: target
    ? undefined
    : [
        {
          command: "pnpm db:migrate && pnpm --filter @ledgerflow/api start",
          url: "http://localhost:3001/api/v1/health/ready",
          env: {
            DATABASE_URL: testDatabase,
            JWT_SECRET: "playwright-only-local-secret-123456789",
            WEB_ORIGIN: local,
            COOKIE_SECURE: "false",
            AI_MODE: "demo",
          },
          reuseExistingServer: false,
        },
        {
          command: "pnpm --filter @ledgerflow/web start",
          url: local + "/login",
          env: { NEXT_TELEMETRY_DISABLED: "1" },
          reuseExistingServer: false,
        },
      ],
});
