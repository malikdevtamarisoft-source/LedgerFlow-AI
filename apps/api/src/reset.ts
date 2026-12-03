import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { configuration } from "./platform/config";

const settings = configuration();
const database = new URL(settings.DATABASE_URL);
if (
  !settings.ALLOW_DEMO_SEED ||
  !["localhost", "127.0.0.1", "db"].includes(database.hostname) ||
  database.pathname !== "/ledgerflow"
) {
  throw new Error(
    "Reset is limited to the local ledgerflow demonstration database with ALLOW_DEMO_SEED=true.",
  );
}
const prisma = resolve("node_modules/prisma/build/index.js");
const result = spawnSync(
  process.execPath,
  [prisma, "migrate", "reset", "--force", "--skip-seed"],
  { stdio: "inherit" },
);
if (result.status !== 0) process.exitCode = 1;
else void import("./seed");
