# Portfolio presentation

**Suggested repository description**

An AI-assisted TypeScript portfolio project for B2B invoices, payment tracking, and auditable EUR receivables.

**GitHub topics**

`typescript` `nextjs` `nestjs` `postgresql` `prisma` `invoicing` `accounts-receivable` `multi-tenancy` `tool-calling` `playwright`

## Reviewer walkthrough

LedgerFlow AI addresses a daily finance operations problem. Staff need to distinguish billed amounts from cash received and decide which balances to follow up on. The UI demonstrates that workflow using data from two seeded fictional organizations.

The architecture uses a Next.js frontend and a modular NestJS API with PostgreSQL. The substantive design decisions are around financial consistency. Concurrent issues use an atomic organization/year sequence. Payments and reversals serialize on the invoice row. Repeated payment requests replay the original entry, and audit events commit with financial changes.

The same membership and tenant boundaries apply to REST, PDF, and assistant reads. The assistant uses typed tools and authoritative financial services. The optional external model selects tools and sees the question, while the application renders financial answers directly from scoped results.

This is an AI-assisted personal engineering project. The trade-offs are single currency, simplified cancellation, administrator-only reversals, application-level tenant authorization, and a read-only AI planner. Future work could add credit notes, multi-instance security controls, accessibility auditing, and broader PDF typography.
