# ADR-007 · Auditable payment reversals

**Status** Accepted

## Context

Bookkeeping mistakes need correction without losing history.

## Decision

Insert a unique reversal and update effective amount paid in one transaction with audit.

## Alternatives considered

Delete payments, mutate recorded amounts, or introduce a general accounting ledger.

## Consequences

The history keeps both actions. Effective reports restate the original payment month after a reversal.
