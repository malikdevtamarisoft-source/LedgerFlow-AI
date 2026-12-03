# Development workflow

Run `pnpm bootstrap` to build the shared package and generate Prisma Client. Run it again after schema changes before type checking. `pnpm dev` launches the web app and API in watch mode. Rebuild the shared package while developing changes to shared validation or decimal logic.

Develop Prisma changes against a disposable local database using `pnpm --filter @ledgerflow/api exec prisma migrate dev --name change_name`. Review the generated SQL and commit the migration with the schema. Apply committed migrations using `pnpm db:migrate`. Preserve handcrafted database checks when reviewing schema changes.

Run formatting, linting, type checking, and the affected tests before opening a pull request. The [test strategy](../testing/TEST-STRATEGY.md) describes database and Playwright setup. Update the business rules, acceptance cases, or architecture notes when the behavior changes.
