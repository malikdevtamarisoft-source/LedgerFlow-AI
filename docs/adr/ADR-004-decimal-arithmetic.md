# ADR-004 · Decimal arithmetic

**Status** Accepted

## Context

Binary floating-point can change monetary outcomes at rounding boundaries.

## Decision

Use decimal.js for domain calculations, PostgreSQL NUMERIC for persistence, and fixed decimal strings over HTTP.

## Alternatives considered

Use Number or custom integer minor units throughout the system.

## Consequences

Tax and fractional quantities have a documented rounding order. Chart values may use numeric approximations for display.
