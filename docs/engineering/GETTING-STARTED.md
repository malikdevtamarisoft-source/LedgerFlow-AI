# Getting started

Use Node.js 22 LTS, pnpm 10.34.9, and Docker Compose v2. Node 24 also works for local development.

| Setup action                             | Bash or zsh                          | Windows PowerShell                                                            |
| ---------------------------------------- | ------------------------------------ | ----------------------------------------------------------------------------- |
| Copy environment defaults                | `cp .env.example .env`               | `Copy-Item .env.example .env`                                                 |
| Enable the demonstration seed            | `ALLOW_DEMO_SEED=true pnpm db:seed`  | `$env:ALLOW_DEMO_SEED='true'; pnpm db:seed; Remove-Item Env:ALLOW_DEMO_SEED`  |
| Reset and reseed the local demo database | `ALLOW_DEMO_SEED=true pnpm db:reset` | `$env:ALLOW_DEMO_SEED='true'; pnpm db:reset; Remove-Item Env:ALLOW_DEMO_SEED` |

## Local application with PostgreSQL in Docker

Run after creating `.env`.

```sh
npm install --global pnpm@10.34.9
pnpm install --frozen-lockfile
docker compose up -d --wait db
pnpm bootstrap
pnpm db:migrate
```

Optionally seed the demo using the command for your shell, then run `pnpm dev`. Open [Web](http://localhost:3000), [Swagger](http://localhost:3001/api-docs), or [API readiness](http://localhost:3001/api/v1/health/ready).

## Full Docker Compose

```sh
docker compose up --build --wait
docker compose exec -e ALLOW_DEMO_SEED=true api node dist/seed.js
```

The seed command is optional. The API applies migrations before starting. The database uses a named volume and application ports are bound to loopback. See [Deployment](DEPLOYMENT.md) and [verification results](../testing/TEST-RESULTS.md) for environment and Docker details.
