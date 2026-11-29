# WIRKY Connect – operations runbook

Audience: whoever is on call for the pilot. Commands assume Clever Cloud (`clever` CLI) and access to the
production environment's secrets. Never run seed or reset commands against production.

## On-call contact during the pilot

- Primary: _to be named by WIRKY_ · Backup: _to be named_ (section 16 open question: product owner).
- Alerts: Sentry (5xx rate > 2 % for 5 min, failed jobs) and the uptime check on `GET /health`.

## Deploy

- Staging: merge to `main` → GitHub Actions `Deploy` workflow.
- Production: push a tag `vX.Y.Z` → approve the `production` environment in GitHub.
- Migrations run before the new API starts (`prisma migrate deploy`, `CC_PRE_RUN_HOOK`). They must be backward
  compatible with the previous release.
- Check after deploy: `GET https://api…/ready` returns `{"status":"ready"}`; log in to the back-office.

## Roll back

Redeploy the previous tag (`clever deploy --app <id> --force` from that tag, or re-run the Deploy workflow on it).
Because migrations are backward compatible, no database rollback is needed. If a migration itself is faulty,
write a new forward migration; do not edit applied ones.

## Restore a backup into a new database (RPO 24 h, RTO 4 h)

1. Clever Cloud console → PostgreSQL add-on → Backups → pick the backup (or a PITR timestamp).
2. Restore into a **new** PostgreSQL add-on (never over the live one).
3. Check it: `psql "$NEW_URL" -c "select count(*) from timesheets"` and spot-check recent records.
4. Point `DATABASE_URL` of api-web and api-worker to the new add-on, restart both, check `/ready`.
5. Test this procedure before go-live and every quarter (NF-04); write the date and duration here.

## Rotate secrets

- `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET`: change in both API apps and restart. Everyone is signed out.
- `ENCRYPTION_KEY`: **do not just replace it** — TOTP secrets are encrypted with it. Re-encrypt first
  (script to write before rotation), or reset staff 2FA (back-office → Users → Reset 2FA) after rotating.
- S3 / email / Sentry keys: create the new key at the provider, update env vars, restart, revoke the old key.

## Revoke all sessions for a user

Back-office → Settings → Users → _Revoke sessions_ (super admin), or
`POST /api/v1/admin/users/{id}/revoke-sessions`. Deactivating a user also revokes their sessions.

## Re-send an approval email

Back-office → Timesheets → open the submitted timesheet → _Resend approval email_. Previous links stop working.

## Re-run failed jobs

Job dashboard at `https://api…/admin/queues` (HTTP basic auth: `BULL_BOARD_USER` / `BULL_BOARD_PASSWORD`).
Failed jobs (email, PDF, scan, reminders) can be retried there. All job handlers are idempotent.
A missing timesheet PDF is also generated on demand when someone opens it.

## Common incidents

| Symptom                                       | Check                                                                                            |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `/ready` says `redis: false`                  | Redis add-on status; jobs and emails are paused until it is back                                 |
| Emails not arriving                           | Job dashboard (failed `email.send`), provider dashboard (Brevo/Postmark)                         |
| Documents stuck "in review" with scan pending | ClamAV reachable from the worker (`CLAMAV_HOST`), `files.scan` jobs                              |
| Client says link expired                      | Resend the approval email (links last 14 days)                                                   |
| Approved timesheet must change                | Not possible by design (section 8). Create a correction with finance outside the app and note it |
