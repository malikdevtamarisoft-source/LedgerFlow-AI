import { resolve } from "node:path";
import { config } from "dotenv";
import { defineConfig } from "prisma/config";

config({ path: resolve(__dirname, "../../.env"), quiet: true });
export default defineConfig({ schema: "prisma/schema.prisma" });
