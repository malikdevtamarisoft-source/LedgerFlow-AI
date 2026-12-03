FROM node:22-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*

FROM base AS build
RUN npm install --global pnpm@10.34.9
WORKDIR /app
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1 API_INTERNAL_URL=http://api:3001 CONTAINER_BUILD=1
RUN pnpm install --frozen-lockfile \
    && pnpm bootstrap \
    && pnpm build \
    && pnpm --filter @ledgerflow/api --prod --legacy deploy /release/api \
    && (cd /release/api && ./node_modules/.bin/prisma generate) \
    && mv apps/web/.next/standalone /release/web \
    && mv apps/web/.next/static /release/web/apps/web/.next/static \
    && rm -rf node_modules apps/*/node_modules packages/*/node_modules apps/web/.next /root/.local/share/pnpm/store

FROM base AS api
WORKDIR /app
COPY --from=build --chown=node:node /release/api/ ./
ENV NODE_ENV=production
USER node
EXPOSE 3001
CMD ["sh", "-c", "./node_modules/.bin/prisma migrate deploy && exec node dist/main.js"]

FROM node:22-bookworm-slim AS web
WORKDIR /app
COPY --from=build --chown=node:node /release/web/ ./
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
