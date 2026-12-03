# Deployment and configuration

Use `.env.example` for local configuration. Load production settings from the deployment environment or secret manager. The API validates its environment before listening.

| Setting                                             | Purpose                                                                                                |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `DATABASE_URL`                                      | PostgreSQL URL. Use an isolated database and appropriately scoped credentials.                         |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | Local Compose database settings. URL-encode special characters if composing a PostgreSQL URL yourself. |
| `JWT_SECRET`, `SESSION_HOURS`                       | Strong random signing secret and fixed session duration.                                               |
| `COOKIE_SECURE`, `WEB_ORIGIN`                       | Use secure cookies and the HTTPS user-facing origin in deployments.                                    |
| `API_PORT`, `API_INTERNAL_URL`                      | API listener and Next.js rewrite destination. Set the rewrite destination when building Next.js.       |
| `AI_MODE`                                           | `demo` by default. Use `openai` or `ollama` to enable the external planner.                            |
| `AI_BASE_URL`, `AI_MODEL`, `AI_API_KEY`             | Provider endpoint, compatible tool-calling model, and provider token.                                  |
| `ALLOW_DEMO_SEED`                                   | Explicit opt-in to creating accounts with published passwords in an isolated demo database.            |

Terminate TLS at a reverse proxy with the web app as the public entry point. Keep the API and database on private network paths. Back up PostgreSQL and verify restores before relying on real records. Apply migrations with `pnpm db:migrate` before turning traffic over to a new version. Coordinate migration privileges separately when deploying to shared infrastructure.

Use `/api/v1/health/live` to check process liveness and `/api/v1/health/ready` to check database readiness. The API emits structured startup and error logs with request IDs. Load balancers need their own trusted-client and rate-limit configuration for multiple API instances.
