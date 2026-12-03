# Working on LedgerFlow AI

LedgerFlow AI manages invoices and accounts receivable for organizations. The API owns financial rules and authorization.

- `apps/web` contains the Next.js interface. `apps/api` contains the NestJS modular monolith, Prisma schema, and migrations. `packages/shared` contains validation schemas and decimal-safe domain functions.
- For setup and commands, see [Getting started](docs/engineering/GETTING-STARTED.md). Read [Business rules](docs/product/BUSINESS-RULES.md), [Financial integrity](docs/architecture/FINANCIAL-INTEGRITY.md), and [Threat model](docs/security/THREAT-MODEL.md) before changing related modules.
- Begin a feature by identifying its organization scope, roles, data constraints, and transaction boundaries. Obtain the organization from the authenticated actor. Include the tenant in every resource lookup and preserve the composite foreign keys.
- Keep invoice numbering, state changes, payment balance updates, and critical audit events in their existing transactions. Preserve locking order. Use decimal arithmetic and an explicit UTC business date for authoritative values.
- Keep financial AI tools read-only, bounded, validated, and scoped by the server. Never add an authorization field to a tool schema or send customer notes to a provider.
- Use `pnpm bootstrap` after installing dependencies. Before marking a change complete, run `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, and the affected tests. Add regression coverage for changes to financial invariants or authorization. Run the relevant migrations and builds.
- Keep credentials out of Git. Use a dedicated test database for integration tests. Update the requirements mapping and implementation status when behavior or verification changes.
