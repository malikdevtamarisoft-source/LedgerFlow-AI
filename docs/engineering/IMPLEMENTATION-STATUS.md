# Implementation status

## Plan and milestones

| Milestone                  | Delivered                                                                                                        |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Foundation                 | pnpm monorepo, strict TypeScript, PostgreSQL, environment validation, migrations, build and lint scripts         |
| Authentication and tenancy | Revocable JWT sessions, registration, current organization selection, roles and member management                |
| Financial domain           | Customer lifecycle, Decimal calculation, scoped issuance, idempotent payments and audited reversals              |
| Web application            | Dashboard, customers, invoices, payment ledger, accessible forms, and role-gated administration                  |
| Assistant                  | Deterministic demo, bounded read-only tools, OpenAI-compatible and Ollama planner configuration                  |
| Operations                 | Stored billing snapshots, PDF export, audit, health endpoints, two-tenant seed, Docker Compose                   |
| Quality and delivery       | Unit, PostgreSQL integration, and Chromium tests, CI workflow, screenshots, documentation, and local Git history |

## Implemented and verified

Local PostgreSQL and committed migrations, demo seed, local API and web application, Swagger JSON, core invoice and payment flows, concurrent writes, PDF authorization and download, organization isolation, dashboard calculations, and deterministic assistant usage have been exercised. Exact commands and results are in [Verification results](../testing/TEST-RESULTS.md).

## Implemented with verification limits

The OpenAI-compatible request/response boundary is exercised with a local test provider. Live OpenAI-compatible and Ollama models require operator configuration and were outside local verification. The GitHub Actions workflow is configured. Hosted execution requires a GitHub push. The Cloud Docker daemon could not complete the application images because it exhausted local storage. PostgreSQL in Compose and the local applications have been verified.

## Deferred

Accounting journals, payment processing, credit notes, automated email, multi-currency conversion, MFA, password recovery, and independent accessibility and security audits.

## Known limitations

PDF export uses Latin-script standard fonts. Rate limiting is per API process and uses the apparent peer IP. Collection reports restate the original month after a reversal. Invoice detail returns the full payment history and is intended for typical small-business volumes.
