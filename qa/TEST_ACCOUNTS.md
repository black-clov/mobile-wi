# Test accounts

There is **no sign-up** in WIRKY Connect: HR invites every collaborator (by design). Tests use an account
that already exists in the staging demo data. Real values go in your `.env`, never in this repository.

| Variable                                     | Account                          | Role                                                                                                                                           |
| -------------------------------------------- | -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `${WIRKY_TEST_EMAIL}` / `${WIRKY_TEST_PASSWORD}` | Omar Chraibi (demo collaborator) | Collaborator, not an admin. Active, French profile, football club **leader** and member, tombola ticket 0001, privacy notice already accepted. |

The WIRKY team gives you the real values with the APK.

The names are `WIRKY_TEST_EMAIL` / `WIRKY_TEST_PASSWORD` (not `MQA_TEST_*`) so they do not clash with another
app's test account in the same mqa `.env`.

## Safe to modify? Yes, within the flows

- Safe to modify: the account's phone, language, notification settings, club answers, club news, comments,
  requests and messages. The flows put back what they change where the app allows it.
- Not to change: the password (other runs need it) and **"Demander la suppression du compte"** (it sends a
  real deletion request to HR; see FLOWS.md, flow 16, manual only).
- Never use a staff (back-office) account: they cannot sign in to the app, and they are admins.

## Reset between runs

All demo data (including this account) is restored by re-seeding the staging database. The WIRKY team runs
it before each QA round (`infra/railway/README.md`, "Demo data"). Ask for it if a previous run left data behind.
