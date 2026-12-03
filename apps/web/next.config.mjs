import { config } from "dotenv";
import { fileURLToPath } from "node:url";

config({
  path: fileURLToPath(new URL("../../.env", import.meta.url)),
  quiet: true,
});

const api = process.env.API_INTERNAL_URL || "http://localhost:3001";
export default {
  poweredByHeader: false,
  ...(process.env.CONTAINER_BUILD === "1"
    ? {
        output: "standalone",
        outputFileTracingRoot: fileURLToPath(
          new URL("../../", import.meta.url),
        ),
      }
    : {}),
  transpilePackages: ["@ledgerflow/shared"],
  async rewrites() {
    return [{ source: "/api/v1/:path*", destination: `${api}/api/v1/:path*` }];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "same-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
};
