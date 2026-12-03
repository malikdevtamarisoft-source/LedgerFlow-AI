# ADR-001 · Modular monolith

**Status** Accepted

## Context

Invoice and payment workflows share strong transaction requirements.

## Decision

Use one NestJS API organized around business modules.

## Alternatives considered

Separate services with distributed coordination and asynchronous events.

## Consequences

Business rules share a transaction boundary and one deployable API. Module imports require deliberate ownership.
