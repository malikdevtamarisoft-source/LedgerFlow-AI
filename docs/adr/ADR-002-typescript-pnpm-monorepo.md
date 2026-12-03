# ADR-002 · TypeScript pnpm monorepo

**Status** Accepted

## Context

UI and API need consistent contracts and developer tooling.

## Decision

Use one pnpm workspace with web, API, and a small shared package.

## Alternatives considered

Separate repositories or duplicate schemas in each runtime.

## Consequences

Contracts are versioned with callers. Shared code must stay browser-safe and build first.
