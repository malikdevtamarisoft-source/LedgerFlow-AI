import { resolve } from "node:path";
import { config } from "dotenv";
import { z } from "zod";

config({ path: resolve(__dirname, "../../../../.env"), quiet: true });

const settingsSchema = z
  .object({
    DATABASE_URL: z.url({ protocol: /^postgres(?:ql)?$/ }),
    JWT_SECRET: z.string().min(32),
    COOKIE_SECURE: z
      .enum(["true", "false"])
      .default("true")
      .transform((value) => value === "true"),
    WEB_ORIGIN: z
      .url({ protocol: /^https?$/ })
      .transform((value) => new URL(value).origin),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(3001),
    SESSION_HOURS: z.coerce.number().int().min(1).max(72).default(12),
    AI_MODE: z.enum(["demo", "openai", "ollama"]).default("demo"),
    AI_BASE_URL: z
      .union([z.url({ protocol: /^https?$/ }), z.literal("")])
      .default(""),
    AI_MODEL: z.string().max(100).default(""),
    AI_API_KEY: z.string().default(""),
    ALLOW_DEMO_SEED: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
  })
  .superRefine((value, context) => {
    if (value.AI_MODE !== "demo" && !value.AI_MODEL)
      context.addIssue({
        code: "custom",
        path: ["AI_MODEL"],
        message: "Required in provider mode",
      });
    if (value.AI_MODE === "openai" && !value.AI_API_KEY)
      context.addIssue({
        code: "custom",
        path: ["AI_API_KEY"],
        message: "Required in OpenAI mode",
      });
    if (value.WEB_ORIGIN.startsWith("https:") && !value.COOKIE_SECURE)
      context.addIssue({
        code: "custom",
        path: ["COOKIE_SECURE"],
        message: "HTTPS requires secure cookies",
      });
  });

export function configuration() {
  const result = settingsSchema.safeParse(process.env);
  if (!result.success)
    throw new Error(
      "Invalid environment fields: " +
        result.error.issues.map((issue) => issue.path.join(".")).join(", "),
    );
  return result.data;
}
