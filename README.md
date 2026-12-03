# LedgerFlow AI

LedgerFlow AI brings invoices, external payments, and receivables into one workspace. Small finance teams can see what they’ve billed, reconcile what they’ve collected, and identify the customers who need a follow-up.

- Draft, issue, duplicate, cancel, and download EUR invoices with historical billing snapshots.
- Record partial payments, review customer balances, and trace reversals in an administrator audit log.
- Compare invoiced amounts and collected cash, inspect aging buckets, and ask a read-only financial assistant about current records.

![Overview showing issued totals, collections, receivables aging, and recent invoices](docs/assets/dashboard.jpg)

[Invoice list](docs/assets/invoices.jpg) · [AI assistant](docs/assets/assistant.jpg) · [Portfolio walkthrough](docs/engineering/PORTFOLIO.md)

## Run locally

Use Node.js 22 LTS, Docker Compose v2, and pnpm 10.34.9.

```sh
npm install --global pnpm@10.34.9
cp .env.example .env
pnpm install --frozen-lockfile
docker compose up -d --wait db
pnpm bootstrap
pnpm db:migrate
ALLOW_DEMO_SEED=true pnpm db:seed
pnpm dev
```

Open [LedgerFlow](http://localhost:3000) or the [Swagger API reference](http://localhost:3001/api-docs). For PowerShell commands and full Compose startup, see [Getting started](docs/engineering/GETTING-STARTED.md).

Demo accounts are created only by the opt-in seed. All three use `LedgerFlow-Demo-2026!`.

| Role   | Email                    | Organization      |
| ------ | ------------------------ | ----------------- |
| Admin  | `admin@arden.example`    | Arden & Co.       |
| Member | `member@arden.example`   | Arden & Co.       |
| Admin  | `admin@solstice.example` | Solstice Services |

## Architecture and guarantees

`apps/web` uses Next.js App Router, React, Tailwind, Lucide, TanStack Query, React Hook Form, and Recharts. `apps/api` uses NestJS, Prisma, PostgreSQL, PDFKit, OpenAPI, and structured logs. `packages/shared` contains input schemas and the Decimal-based domain functions. The pnpm workspace builds the shared package before its consumers.

PostgreSQL locks each affected invoice during financial writes. Organization-and-year counters assign an invoice number in the same transaction that freezes billing details. Payments use idempotency keys and balance checks under the invoice lock. Reversals keep the original transaction and restore the open balance. Critical audit events commit with the financial operation.

JWTs are held in HTTP-only cookies backed by revocable sessions. The server resolves the active organization using live membership. Tenant-scoped queries and compound database foreign keys protect customer, invoice, and payment associations. PDF export and assistant tools apply the same boundary.

The no-key demo assistant uses deterministic routing. An optional OpenAI-compatible or Ollama planner can select from validated tools. Financial results stay in the application and verified values are formatted by the server. External providers receive the question and tool definitions when enabled.

## Development and tests

| Command                                                    | Purpose                                                                           |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `pnpm dev`                                                 | Start frontend and API in watch mode                                              |
| `pnpm build`                                               | Build the shared package, API, and web application                                |
| `pnpm lint`, `pnpm typecheck`, `pnpm format:check`         | Verify source quality                                                             |
| `pnpm test:unit`, `pnpm test:integration`, `pnpm test:e2e` | Run financial unit tests, real PostgreSQL integration tests, and browser journeys |
| `pnpm db:migrate`, `pnpm db:seed`, `pnpm db:reset`         | Apply migrations, populate demo data, or reset and reseed an isolated demo        |

The [test strategy](docs/testing/TEST-STRATEGY.md) explains how to create a test database and install Chromium. [Test results](docs/testing/TEST-RESULTS.md) list what actually ran. [Deployment](docs/engineering/DEPLOYMENT.md) documents environment settings.

## Documentation

| Topic                | Start here                                                                                                                                                                                                                                           |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Product              | [Overview](docs/product/OVERVIEW.md), [business rules](docs/product/BUSINESS-RULES.md), [acceptance scenarios](docs/product/ACCEPTANCE-SCENARIOS.md)                                                                                                 |
| Architecture         | [System overview](docs/architecture/OVERVIEW.md), [data model](docs/architecture/DATA-MODEL.md), [financial integrity](docs/architecture/FINANCIAL-INTEGRITY.md), [AI assistant](docs/architecture/AI-ASSISTANT.md), [decisions](docs/adr/)          |
| Engineering          | [API conventions](docs/engineering/API-CONVENTIONS.md), [development workflow](docs/engineering/DEVELOPMENT-WORKFLOW.md), [troubleshooting](docs/engineering/TROUBLESHOOTING.md), [implementation status](docs/engineering/IMPLEMENTATION-STATUS.md) |
| Security and testing | [Threat model](docs/security/THREAT-MODEL.md), [security policy](SECURITY.md), [test traceability](docs/testing/TRACEABILITY-MATRIX.md)                                                                                                              |

## Scope and roadmap

LedgerFlow records payments received elsewhere. The initial release covers single-currency EUR receivables, simplified cancellation, and PDF billing documents. Local legal requirements, accounting journals, credit notes, and payment processing are outside the release. Deployment beyond the demo should prioritize an accessibility audit, operational security controls, and database backup and restore testing. Broader invoice typography and pagination for individual invoice payment histories are future improvements.

This is an AI-assisted personal engineering project with fictional demo data. It is released under the [MIT License](LICENSE).
