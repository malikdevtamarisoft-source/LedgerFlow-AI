# ADR-003 · PostgreSQL with Prisma

**Status** Accepted

## Context

Financial records need Decimal columns, composite foreign keys, and concurrent writes.

## Decision

Use PostgreSQL with checked-in Prisma migrations and parameterized SQL for locking and aggregate queries.

## Alternatives considered

Use an embedded database or a query-only relational client.

## Consequences

Schema and relationships remain visible in Prisma. PostgreSQL-specific behavior requires real database tests.
