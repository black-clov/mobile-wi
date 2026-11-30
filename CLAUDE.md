# CLAUDE.md – working on WIRKY Connect

Read `README.md` first, then `docs/adr/` (ADR 0010: V1 is a collaborator intranet next to BoondManager; timesheets are
parked behind `EXPO_PUBLIC_FEATURE_TIMESHEETS` / `NEXT_PUBLIC_FEATURE_TIMESHEETS`; French is the default language; ADR 0011: everyone in the app is a `collaborator` (new hires have status `onboarding`), there are no candidates; staff are HR recruiters, head of HR, finance, delivery managers, super admins). The product spec is the _Cahier des charges_ (requirement IDs such as
`TS-05`, `DO-03`); reference IDs in commits, PRs and test names.

## Stack

TypeScript everywhere, pnpm 10 workspaces + Turborepo, `node-linker=hoisted`.

- `apps/api`: NestJS 11, Prisma 6 (PostgreSQL 16), BullMQ (Redis), Zod 4 validation, own auth (Argon2id, JWT +
  rotating refresh, TOTP), Playwright for PDFs, ExcelJS. Two processes: `dist/main.js` (web) and `dist/worker.js`.
- `apps/admin`: Next.js 15 App Router, Tailwind 4, TanStack Query/Table. Strings in `src/i18n/{fr,en}.ts`.
- `apps/mobile`: Expo SDK 54 + Expo Router, PWA in R1. Screens that keep the bottom tabs live in `app/(tabs)/`. Strings in `src/i18n/{fr,en}.ts`. Icons only via
  `src/components/icons.ts` (no root imports of `lucide-react-native`: bundle size).
- `packages/shared` (schemas + business rules), `api-client` (generated), `design-tokens`, `emails`.
- Visual identity: WIRKY Group brand (ADR 0009) — colours only from `@wirky/design-tokens`, Poppins only; yellow is a
  fill or used on dark, never text on light backgrounds.

## Commands

`pnpm dev` · `pnpm test` · `pnpm test:e2e` · `pnpm lint` · `pnpm typecheck` · `pnpm db:migrate` · `pnpm db:seed` ·
`pnpm api:generate-client` (run after any API change; CI fails if the client is stale).
Integration tests: `TEST_DATABASE_URL=postgresql://user:pass@host:5432/postgres pnpm --filter @wirky/api test`
(each test file creates and drops its own database).

## Conventions

- Feature order: Prisma migration → service + unit tests → controller + integration tests → regenerate client →
  back-office screen → mobile screen → e2e test.
- Every route is protected by the global `AuthGuard`; mark public routes with `@Public()` and restrict with
  `@Roles()`. Record-level checks (own data, delivery manager portfolio) live in services and must answer **404**
  for other people's records.
- Request bodies/queries use shared Zod schemas: `@Body(zod(schema))` + `@ApiZodBody(schema)`; document responses
  with `@ApiZodResponse(schema)` so the generated client is typed.
- Mutations are audited automatically (`AuditInterceptor`, entity from `@AuditEntity`). When a handler logs its own
  before/after entry, add `@SkipAutoAudit()`.
- Errors are RFC 9457 problem details; throw Nest exceptions with `{ title, code, detail, errors }`.
- Background work goes through `QueueService.enqueue(name, data)`; register handlers in `onModuleInit` via
  `JobRegistry`. Handlers must be idempotent. Use the injectable `Clock` for "now" (time-travel tests).
- Dates without time are ISO `YYYY-MM-DD` strings in code and `@db.Date` in the database; money is integer minor units.
- All user-facing text in FR and EN. Mobile layouts use start/end (Arabic RTL later).
- Never commit secrets or real personal data; use `@wirky.test` addresses. Never run seeds/resets on production.
- Ask before changing the stack, adding a paid service, or changing the data model in a way that breaks a requirement.
  Record other decisions as ADRs.
