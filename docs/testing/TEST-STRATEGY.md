# Test strategy

Jest locks down financial arithmetic, invalid dates and amounts, status and aging boundaries, role checks, and assistant tool schemas. Supertest starts the NestJS API against a real PostgreSQL database to test permissions, searches, historical snapshots, PDF downloads, and overlapping transactions. Playwright exercises the application against the built web and API, including the same-origin session flow, collections, and mobile navigation.

```sh
pnpm bootstrap
pnpm test:unit
docker compose exec -T db createdb -U ledgerflow ledgerflow_test
pnpm test:integration
pnpm build
pnpm exec playwright install chromium
pnpm test:e2e
```

Create the test database once. If using another database, set `TEST_DATABASE_URL` to the dedicated PostgreSQL database with a name ending in `_test`. The integration runner applies migrations. It creates isolated fictional organizations and removes completed fixtures. Browser tests register a new organization for each scenario, and the test database can be discarded after runs. Running the test server requires ports 3000 and 3001 free. Use a compatible installed browser through `PLAYWRIGHT_CHROMIUM_PATH` when applicable.

CI uses PostgreSQL, a frozen lockfile, the same quality commands, and Playwright Chromium. Default tests run with the deterministic provider and never call an external AI service.
