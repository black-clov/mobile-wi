# WIRKY Connect

Collaborator intranet for WIRKY Group (PWA, native later) plus a web back-office for WIRKY staff, in French by
default. WIRKY already runs timesheets and invoicing in **BoondManager**, so V1 focuses on what Boond doesn't do
(ADR 0010): **step 1 – welcome and onboarding** (welcome screen, first-day plan, onboarding documents and contracts,
company feed with welcome posts, reactions and comments, and a private in-app chat with the HR contact) is built; **step 2 – requests** (catalogue in HR, Administration and IT; salary topics stay with Finance outside the app, instant attestation de
travail, requests tracked step by step, HR contact backup) is built; step 3 (events, tombola, clubs with matches and sessions) is built (ADR 0014, ADR 0016). The original Release 1 timesheet module is parked behind a feature flag.

| Path                          | What                                                                                   |
| ----------------------------- | -------------------------------------------------------------------------------------- |
| `apps/api`                    | NestJS REST API (`/api/v1`, OpenAPI at `/api/docs`) + BullMQ worker, Prisma/PostgreSQL |
| `apps/admin`                  | Next.js back-office (staff)                                                            |
| `apps/mobile`                 | Expo / React Native app, shipped as a PWA in Release 1                                 |
| `packages/shared`             | Zod schemas, enums, timesheet/holiday/permission rules (unit-tested)                   |
| `packages/api-client`         | Typed client generated from the OpenAPI document                                       |
| `packages/design-tokens`      | Colours, type, spacing from the mock-ups                                               |
| `packages/emails`             | FR/EN transactional email templates                                                    |
| `e2e`                         | Playwright end-to-end tests (PWA, client approval, back-office, accessibility)         |
| `docs/adr`, `docs/runbook.md` | Decisions and operations                                                               |

## Run it locally (section 12.3)

Prerequisites: Node.js 24 (Active LTS), pnpm 10 (`npm i -g pnpm@10`), Docker Desktop, Git.

```bash
git clone <repo-url> wirky-connect && cd wirky-connect
cp .env.example .env                       # defaults work locally
pnpm install
docker compose -f infra/docker-compose.yml up -d   # postgres, redis, seaweedfs (S3), mailpit
pnpm db:migrate
pnpm db:seed
pnpm --filter @wirky/api exec playwright install chromium   # once, for timesheet PDFs
pnpm dev                                   # api :3000, admin :3001, mobile web :8081
```

| URL                                |                                                             |
| ---------------------------------- | ----------------------------------------------------------- |
| http://localhost:3000/api/docs     | API docs (Swagger)                                          |
| http://localhost:3001              | Back-office                                                 |
| http://localhost:8081              | Mobile PWA (client approval pages are at `/approve/:token`) |
| http://localhost:8025              | Mailpit – every email sent locally                          |
| http://localhost:8888              | SeaweedFS file browser (S3 API on :9000)                    |
| http://localhost:3000/admin/queues | Job dashboard (basic auth from `.env`)                      |

**Seed accounts** (local and staging only), password `Wirky!2026demo`:
`super.admin@`, `hr@`, `delivery@`, `finance@`, `recruiter@`, `salma.benali@` (collaborator), `salma.elamrani@` (new hire) … `wirky.test`.
Staff accounts use 2FA: add the TOTP secret `JBSWY3DPEHPK3PXP` to any authenticator app.
Seed data is relative to today: timesheets in every status (Salma has one to correct, Omar's waits for the client
for 6 days → approve on behalf, Inès is overdue), documents awaiting review (Yassine), and the new hire's
onboarding at 4 of 6 like the mock-up.

### Windows notes

- Docker Desktop needs WSL 2 (`wsl --install`, then reboot).
- If a local PostgreSQL already uses port 5432, run Compose with another host port and point `.env` at it:
  `$env:POSTGRES_PORT=55433; docker compose -f infra/docker-compose.yml up -d` and
  `DATABASE_URL=postgresql://wirky:wirky@localhost:55433/wirky?schema=public`.

## Scripts (section 12.4)

`pnpm dev` · `build` · `lint` · `typecheck` · `format` · `test` · `test:e2e` · `db:migrate` · `db:seed` ·
`db:reset` · `api:generate-client`

- `pnpm test` runs unit tests and the API integration tests. Integration tests start a PostgreSQL container
  (Testcontainers), or use `TEST_DATABASE_URL=postgresql://…/postgres` to create a fresh database per test file.
- `pnpm test:e2e` needs the running stack with fresh seed data (`pnpm db:seed` first). Set
  `AUTH_RATE_LIMIT_PER_MIN=200` in `.env` for e2e runs; it logs in many times a minute.

## Status

**V1 intranet (ADR 0010):** step 1 done (welcome, first day, feed, moderation, in-app HR chat, French default); step 2 done
(requests, instant attestations, tracking, backup — ADR 0012); step 3 done (ADR 0014): events
(places, waiting list), end-of-year tombola (verifiable live draw, winners named with consent), and the
WIRKY clubs (leaders propose matches and sessions with place, map link and places; members answer
« Je viens » — ADR 0016). V1 runs in Morocco only (`ACTIVE_ENTITIES`).
Timesheets: set `EXPO_PUBLIC_FEATURE_TIMESHEETS=true` / `NEXT_PUBLIC_FEATURE_TIMESHEETS=true` to show them again.

### Original Release 1 milestones (section 15)

| Milestone                       | State                                                                                                                                              |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| M0 Foundations                  | Done: monorepo, Compose, CI, Prisma schema, auth + TOTP, roles/guards, audit log, design tokens. Staging deploy needs WIRKY's Clever Cloud account |
| M1 People, clients, assignments | Done: CRUD, CSV imports with row-level report, invitations, consultant home                                                                        |
| M2 Timesheets                   | Done: TS-01…TS-04, TS-09, TS-10, holidays (MA/PT)                                                                                                  |
| M3 Client approval and finance  | Done: TS-05…TS-08, TS-11, TS-12                                                                                                                    |
| M4 Documents and onboarding     | Done: DO-01…DO-06, NO-01…NO-03                                                                                                                     |
| M5 Hardening                    | Partly: AN-01 KPIs, axe checks, runbook, privacy notice. Load test (k6), ZAP scan, backup-restore test and production deploy remain                |

See `docs/adr/0007-open-questions.md` for decisions WIRKY needs to take.
