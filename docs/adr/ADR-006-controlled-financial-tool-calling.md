# ADR-006 · Controlled financial tool calling

**Status** Accepted

## Context

Invoice and payment questions require exact records and access checks.

## Decision

Use a provider planner with allowlisted tool schemas and server-rendered answers.

## Alternatives considered

Add vector retrieval or expose database querying to a language model.

## Consequences

Financial results come from existing services. The demo is repeatable and the provider has limited conversational flexibility.
