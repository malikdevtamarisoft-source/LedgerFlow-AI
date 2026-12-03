# ADR-008 · Transactional invoice and payment concurrency

**Status** Accepted

## Context

Parallel requests could otherwise duplicate numbers or exceed a balance.

## Decision

Lock invoice rows, use a scoped sequence upsert, and enforce unique normalized idempotency keys in PostgreSQL.

## Alternatives considered

Use application mutexes, broad serializable transactions, or optimistic retries.

## Consequences

Different invoices can move independently. Requests that affect one invoice serialize and can time out under contention.
