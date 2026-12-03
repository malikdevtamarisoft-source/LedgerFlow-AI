# System architecture

The Next.js application serves the UI and proxies browser API requests through a same-origin rewrite. React Query maintains server state with organization-specific cache keys. React Hook Form uses shared Zod schemas for input feedback.

The NestJS API is a modular monolith. Auth establishes the current actor. Organizations and Customers manage access and billing parties. Invoices owns the invoice lifecycle, Payments owns the payment ledger, Dashboard aggregates data, and Assistant selects controlled reads. Audit and Health support operations. Prisma and PostgreSQL enforce persistence constraints and handle transactions.

```mermaid
flowchart LR
    User[Browser] -->|Page and same-origin REST requests| Web[Next.js web]
    Web -->|Versioned REST proxy| API[NestJS API]
    API -->|Prisma and parameterized SQL| DB[(PostgreSQL)]
    API -.->|Question and tool schemas in provider mode| LLM[Configured AI provider]
```

A single API deployment keeps invoicing and payment updates within PostgreSQL transactions. Web and API scale separately when needed. The initial release uses no asynchronous financial jobs or external queue.
