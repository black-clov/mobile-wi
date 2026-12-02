# Known issues and expected behaviour (not bugs)

## By design

- **No sign-up.** HR creates every account and sends an invitation (WIRKY Connect is an internal app).
  Tests use the demo account in TEST_ACCOUNTS.md.
- **"Demander la suppression du compte" is a request, not an instant delete.** HR deletes the data within
  30 days (Moroccan law 09-08); the app only records the request. Do not run it in the suite (FLOWS.md, flow 16).
- **"Recevoir un code par email" and "Mot de passe oublié ?"** send emails that the staging server does not
  deliver (they are caught by a test mailbox). Use email + password.
- **Timesheets are hidden.** BoondManager handles them in this version: no "Temps" tab is expected.
- **Only French and English.** French is always shown on first launch. No right-to-left language yet.
- **Staff accounts cannot sign in to the app** ("Les comptes WIRKY se connectent au back-office."): staff use
  the web back-office, which is not part of this test.
- **The tombola draw** happens on 19 December; before that, the tombola screen shows a countdown and no winners.
- **No price on club matches** (removed on purpose). A match shows date, place, map link and places.

## Expected in this test environment

- **Demo data only.** Names, companies and places are invented. Places are marked "(lieu de démonstration)".
- **Data added by tests stays until the next re-seed**: requests (attestation), messages to HR and cancelled
  matches cannot be removed in the app. The WIRKY team re-seeds staging before each QA round.
- **Uploaded files are not virus-scanned on staging** (the scanner runs in production only).
- **First request after a while can be slow** (Railway may start the server): the app shows "Chargement…";
  wait before failing.
- **Pages inside a tab keep their scroll position.** Reopening a club page shows it where you left it: scroll
  up to see the buttons at the top.
- **"Ouvrir le plan"** opens Google Maps or the browser outside the app. Press Back to return.

## Unfinished

- Profile photo upload works, but no demo account has a photo: avatars show the first letter of the first name.
- Notifications are in-app only (no push notifications yet).
