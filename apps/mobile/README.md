# @wirky/mobile

Expo / React Native app for WIRKY collaborators (new hires included), shipped as a PWA in Release 1 (`expo export --platform web`).
Native iOS/Android builds come in Release 3 with EAS from the same code.

| Route                                                                             | Screen                                          |
| --------------------------------------------------------------------------------- | ----------------------------------------------- |
| `/login`, `/set-password`, `/forgot-password`, `/reset-password`                  | M1 (password, email code, 2FA prompt, language) |
| `/privacy`                                                                        | Privacy notice acceptance (section 10)          |
| `/(tabs)` Home · Timesheet · Profile                                              | M2, M3, M9                                      |
| `/timesheets/history`, `/timesheets/[id]`                                         | M4                                              |
| `/onboarding`, `/onboarding/upload/[typeId]`, `/onboarding/contract/[documentId]` | M5, M6, M7                                      |
| `/notifications`                                                                  | M8                                              |
| `/approve/[token]`                                                                | Public client approval page (TS-05/06)          |

- API base URL: `EXPO_PUBLIC_API_URL` (default `http://localhost:3000`), read at build time.
- Session: access token in memory; refresh token in an httpOnly cookie on the web, SecureStore on native.
- Timesheet drafts autosave; edits are kept on the device until the API confirms them (NF-05).
- Uploads: camera/photos/PDF, images compressed to ≤ 2 MB, several photos merged into one PDF, presigned PUT.
- Add icons in `src/components/icons.ts` only (bundle size, ADR 0003).
