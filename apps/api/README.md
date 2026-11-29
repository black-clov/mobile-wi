# @wirky/api

NestJS API (`/api/v1`) and BullMQ worker for WIRKY Connect. OpenAPI: `http://localhost:3000/api/docs`.

| Module (`src/modules`) | Requirements                                                                                                                                           |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `auth`                 | AU-01…AU-05: login, TOTP 2FA (enrolment on first staff login), email code, refresh rotation with reuse detection, invitations, password reset, lockout |
| `me`                   | AS-01 home aggregate, profile, privacy acceptance, data export, deletion request                                                                       |
| `timesheets`           | TS-01…TS-12: period creation, holiday pre-fill, edits, submit, signed approval links, escalation, reminders, finance export, PDF                       |
| `documents`            | DO-01…DO-06: presigned uploads, magic-byte check, ClamAV scan, review, contracts, onboarding checklists, expiry reminders                              |
| `notifications`        | NO-01…NO-03                                                                                                                                            |
| `admin`                | BO-01…BO-03, AS-02/03, AN-01: people, clients, assignments, users/roles, holidays, CSV imports, audit log, KPIs, dashboard                             |
| `health`               | `/health` (liveness), `/ready` (DB, Redis, storage)                                                                                                    |

`src/common`: auth guard and decorators, audit interceptor, problem-details filter, Zod pipe + OpenAPI helpers,
queue/job registry, mail, S3 storage, crypto (AES-256-GCM, tokens), clock, analytics.

Processes: `node dist/main.js` (HTTP) and `node dist/worker.js` (jobs + schedules: period creation hourly,
reminders every 15 min, escalation hourly, document expiry every 6 h).

Tests: `test/unit` (pure helpers) and `test/integration` (Supertest against real PostgreSQL; queue and storage faked).
Database rules enforced by triggers (migration `db_rules_immutability`): approved timesheets and their days are
locked; audit and analytics tables are append-only.
