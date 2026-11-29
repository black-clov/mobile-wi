# @wirky/admin – WIRKY Connect back-office

Next.js (App Router) web app for WIRKY staff: recruiters, HR, delivery managers, finance and super admins
(spec section 5.2, screens B1–B10, Release 1). Desktop-first, usable on tablet and down to 390 px.

## Run

```bash
pnpm --filter @wirky/admin dev        # http://localhost:3001 (needs the API on :3000)
pnpm --filter @wirky/admin build      # standalone production build
pnpm --filter @wirky/admin typecheck
```

`NEXT_PUBLIC_API_URL` (default `http://localhost:3000`) points to the API. Sign in with a seed staff account
(`hr@wirky.test`, `delivery@wirky.test`, … password `Wirky!2026demo`, TOTP secret `JBSWY3DPEHPK3PXP`).

## How it works

- **Session**: the access token (15 min) is kept in memory only. The API sets the refresh token as an httpOnly
  cookie (`wirky_rt_admin`, sent because requests carry `X-Client: admin` and `credentials: include`).
  On load and on any 401 the app does one single-flight `POST /auth/refresh`. Logout revokes the session family.
- **2FA (AU-05)**: first staff sign-in shows a QR code + manual key; later sign-ins ask for the 6-digit code.
  Consultants/candidates who sign in here are signed out and pointed to the mobile app.
- **API**: `src/lib/api.ts` – the typed client generated from OpenAPI (`@wirky/api-client`) plus a small JSON
  helper for endpoints whose responses are not typed yet (shapes in `src/lib/types.ts`). Errors are RFC 9457
  problems; titles and field errors are shown in forms. Forms validate with the shared Zod schemas from `@wirky/shared`.
- **Files**: open = presigned GET (5 min) in a new tab; staff uploads = presigned PUT then register.
  The finance export is downloaded with the Bearer token and saved as a Blob.
- **i18n (NF-08)**: `src/i18n/{fr,en}.ts` (French default, same keys enforced by type), switch in the top bar,
  remembered in localStorage, sent to the API as `X-Locale`. Dates/numbers/money via `Intl`.
- **Roles**: `src/lib/roles.ts` mirrors the API `@Roles()` guards to hide what a user cannot do; the API enforces.
- **Security headers (SE-09)**: CSP, `frame-ancestors 'none'`, nosniff, Referrer-Policy in `next.config.ts`.
- **Privacy**: a blocking dialog asks to accept the current privacy notice version after sign-in.

## Pages

| Route                                                                          | Screen   | Requirements                                        |
| ------------------------------------------------------------------------------ | -------- | --------------------------------------------------- |
| `/login`, `/set-password`, `/forgot-password`, `/reset-password`               | B1       | AU-01, AU-02, AU-04, AU-05                          |
| `/dashboard`                                                                   | B2       | TS-10, AN-01                                        |
| `/people`, `/people/new`, `/people/[id]`                                       | B3       | BO-01, AU-01, AU-06, DO-02, DO-06, privacy deletion |
| `/clients`, `/clients/new`, `/clients/[id]`                                    | B4       | BO-01                                               |
| `/assignments`, `/assignments/new`, `/assignments/[id]`                        | B5       | AS-02, AS-03, AS-04                                 |
| `/timesheets`, `/timesheets/[id]`                                              | B6       | TS-08, TS-10, TS-11, TS-12                          |
| `/documents`, `/settings/document-types`                                       | B7       | DO-01, DO-04                                        |
| `/settings/onboarding-templates`                                               | B8       | DO-02                                               |
| `/imports`                                                                     | B9       | BO-02                                               |
| `/settings/users`, `/settings/holidays`, `/settings/email-templates`, `/audit` | B10      | TS-03, NO-02, BO-03, SE-10                          |
| `/kpis`                                                                        | KPI page | AN-01                                               |
