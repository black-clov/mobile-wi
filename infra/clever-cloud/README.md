# Clever Cloud deployment (section 14)

Region: EU (Paris). Nothing here depends on Clever Cloud APIs beyond S3 (Cellar) and standard PostgreSQL/Redis (NF-11).

| App                | Type    | Build / start                                                                                                                                                 | Instances (prod) |
| ------------------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| `wirky-api-web`    | Node.js | build `pnpm install --frozen-lockfile && pnpm --filter @wirky/api... build`; pre-run `pnpm --filter @wirky/api db:deploy`; start `node apps/api/dist/main.js` | 2                |
| `wirky-api-worker` | Node.js | same build; start `node apps/api/dist/worker.js`                                                                                                              | 1                |
| `wirky-admin`      | Node.js | `pnpm --filter @wirky/admin build`; start `node apps/admin/.next/standalone/apps/admin/server.js`                                                             | 1                |
| `wirky-pwa`        | Static  | `pnpm --filter @wirky/mobile build` (expo export --platform web), serve `apps/mobile/dist` as an SPA                                                          | –                |

Add-ons: PostgreSQL (daily backups + PITR in prod), Redis, Cellar bucket `wirky-connect-staging` / `wirky-connect-prod` (private, versioning on).

## Environment variables

Set every variable from `.env.example` in each app's environment (Clever Cloud secret store), with real values.
Additionally:

- `CC_PRE_RUN_HOOK` (api-web only): `pnpm --filter @wirky/api db:deploy` — migrations run before the new version starts and must stay backward compatible.
- `RELEASE`: the git tag or commit SHA (used by Sentry and `/health`).
- `EXPO_PUBLIC_API_URL` (pwa build) and `NEXT_PUBLIC_API_URL` (admin build): the public API URL, baked in at build time.
- `PLAYWRIGHT_BROWSERS_PATH=0` and a post-build `pnpm --filter @wirky/api exec playwright install chromium` for PDF generation (TS-12).
- `CLAMAV_HOST`: a ClamAV daemon reachable from the worker (SE-04). Must be set in staging and production.

## Domains (to confirm)

`app.wirkygroup.com` (PWA, includes `/approve/:token`), `admin.wirkygroup.com`, `api.wirkygroup.com`.
`APP_PUBLIC_URL` / `ADMIN_PUBLIC_URL` must match them: they drive CORS and the links in emails.
