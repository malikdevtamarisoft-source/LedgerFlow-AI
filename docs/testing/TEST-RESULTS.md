# Verification results

Executed locally on December 3, 2026, with Node.js 24.22.3, pnpm 10.34.9, Docker Compose 2.40.3, PostgreSQL 17, and the installed Chromium browser.

| Command or check                                                          | Observed result                                                                                                                                                               |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm install --frozen-lockfile` and `pnpm bootstrap`                     | Lockfile resolved and Prisma Client and shared package generated.                                                                                                             |
| `docker compose up -d db`                                                 | PostgreSQL container started and reported healthy.                                                                                                                            |
| `pnpm db:migrate`                                                         | Initial migration applied to both demo and integration databases. A repeat deploy reported no pending migrations.                                                             |
| `ALLOW_DEMO_SEED=true pnpm db:seed`                                       | Created 2 organizations, 13 customers, 43 invoices, 22 payments, and 120 audit events. Verified totals directly in PostgreSQL.                                                |
| `pnpm lint`, `pnpm typecheck`, `pnpm format:check`                        | Passed.                                                                                                                                                                       |
| `pnpm test:unit`                                                          | 21 passed.                                                                                                                                                                    |
| `pnpm test:integration`                                                   | 9 passed using real PostgreSQL, including concurrent requests, authorization, PDF, and a mocked external provider boundary.                                                   |
| `pnpm build`                                                              | Shared package, API, and production web builds passed.                                                                                                                        |
| `PLAYWRIGHT_CHROMIUM_PATH=/usr/bin/chromium pnpm test:e2e`                | 2 passed against production builds on a dedicated test database.                                                                                                              |
| `pnpm audit --prod`                                                       | No known vulnerabilities reported by the configured registry after dependency updates.                                                                                        |
| `docker compose config --quiet`                                           | Compose configuration validated.                                                                                                                                              |
| Production API package                                                    | Deployed with `pnpm --filter @ledgerflow/api --prod --legacy deploy`. Standalone package generated Prisma Client, ran migrations, started, and served the screenshot session. |
| `PLAYWRIGHT_CHROMIUM_PATH=/usr/bin/chromium node scripts/screenshots.mjs` | Captured three screenshots from the seeded application.                                                                                                                       |

The Cloud Docker daemon initially ran out of disk while unpacking the Node base image. A retry reached package installation and encountered a proxy certificate error. Compose database operation was verified. Full application container startup remains unverified in this environment.

GitHub Actions has not run on GitHub, and the system has not been tested with live OpenAI-compatible or Ollama models. The registry audit covers known dependency advisories. Independent security and accessibility assessments remain outside local verification.
