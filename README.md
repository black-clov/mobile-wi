# WIRKY Connect

Mobile app (PWA, native later) for WIRKY Group's candidates and consultants, plus a web back-office for WIRKY
staff. This repository implements **Release 1 (pilot)** of the _Cahier des charges_ v0.1: accounts and 2FA,
consultant home, weekly/monthly timesheets with client approval by email link, documents and onboarding,
notifications, back-office, finance export and KPIs.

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
`super.admin@`, `hr@`, `delivery@`, `finance@`, `recruiter@`, `salma.consultant@`, `candidate@` … `wirky.test`.
Staff accounts use 2FA: add the TOTP secret `JBSWY3DPEHPK3PXP` to any authenticator app.
Seed data is relative to today: timesheets in every status (Salma has one to correct, Omar's waits for the client
for 6 days → approve on behalf, Inès is overdue), documents awaiting review (Yassine), and the candidate's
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

## Status (Release 1 milestones, section 15)

| Milestone                       | State                                                                                                                                              |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| M0 Foundations                  | Done: monorepo, Compose, CI, Prisma schema, auth + TOTP, roles/guards, audit log, design tokens. Staging deploy needs WIRKY's Clever Cloud account |
| M1 People, clients, assignments | Done: CRUD, CSV imports with row-level report, invitations, consultant home                                                                        |
| M2 Timesheets                   | Done: TS-01…TS-04, TS-09, TS-10, holidays (MA/PT)                                                                                                  |
| M3 Client approval and finance  | Done: TS-05…TS-08, TS-11, TS-12                                                                                                                    |
| M4 Documents and onboarding     | Done: DO-01…DO-06, NO-01…NO-03                                                                                                                     |
| M5 Hardening                    | Partly: AN-01 KPIs, axe checks, runbook, privacy notice. Load test (k6), ZAP scan, backup-restore test and production deploy remain                |

See `docs/adr/0007-open-questions.md` for decisions WIRKY needs to take.
