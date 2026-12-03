import "reflect-metadata";
import { createApplication } from "./platform/application";
import { configuration } from "./platform/config";

async function main() {
  const app = await createApplication();
  app.enableShutdownHooks();
  await app.listen(configuration().API_PORT, "0.0.0.0");
}

void main().catch((error: unknown) => {
  process.stderr.write(
    JSON.stringify({
      event: "startup_failed",
      message: error instanceof Error ? error.message : "Unknown error",
    }) + "\n",
  );
  process.exitCode = 1;
});
