import { spawnSync } from "node:child_process";

const database =
  process.env.TEST_DATABASE_URL ||
  "postgresql://ledgerflow:local-ledgerflow@localhost:5432/ledgerflow_test?schema=public";
if (!new URL(database).pathname.endsWith("_test"))
  throw new Error(
    "TEST_DATABASE_URL must target a dedicated database ending in _test.",
  );
const env = {
  ...process.env,
  DATABASE_URL: database,
  WEB_ORIGIN: "http://localhost:3000",
  JWT_SECRET: "integration-tests-only-local-secret-123",
  AI_MODE: "demo",
  AI_API_KEY: "",
  COOKIE_SECURE: "false",
};
const result = spawnSync("pnpm", ["db:migrate"], {
  env,
  stdio: "inherit",
  shell: process.platform === "win32",
});
if (result.status !== 0) process.exit(result.status ?? 1);
const tests = spawnSync(
  "pnpm",
  ["exec", "jest", "--selectProjects", "integration", "--runInBand"],
  { env, stdio: "inherit", shell: process.platform === "win32" },
);
process.exitCode = tests.status ?? 1;
