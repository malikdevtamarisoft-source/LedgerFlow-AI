# ADR-005 · Organization tenancy

**Status** Accepted

## Context

Organizations need independent financial data and role assignments.

## Decision

Derive actor from the session and live membership. Scope queries and compound financial foreign keys by organization.

## Alternatives considered

Separate database per tenant or row-level security as the main enforcement layer.

## Consequences

Tenant switches are inexpensive. New reads require careful scoping and the database application role spans tenants.
