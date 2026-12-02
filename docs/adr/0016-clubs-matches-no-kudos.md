# 0016. Clubs with leaders and matches; no kudos; Morocco only in V1

- Status: accepted (project owner, 1 December 2026) · supersedes the kudos and club parts of ADR 0014 (lot 3)

## Context

Feedback on step 3: "kudos" is a word most people at WIRKY would not understand, and the "Espace fan" did not
match how colleagues really meet. Two clubs already live outside the app:

- **Football**: a WhatsApp group with a short list of WIRKY players. Now and then someone sends a poll to see who
  wants to play, with a location link.
- **Gaming**: sessions on the PS5 at the Casablanca office.

V1 also runs in Morocco only: Lisbon or Portugal must not appear in the app or the back-office.

## Decisions

- **Kudos are removed** everywhere: post kind, notification type, colleague search, screens, strings and demo data.
  The migration deletes existing kudos posts and notifications (demo data only so far).
- **Clubs have leaders.** HR (and super admins) name leaders among a club's members in the back-office; leaving a
  club gives up the role. Leaders propose **matches and sessions** and post **club news** in the feed. HR can still
  hide any post and cancel any match.
- **A match or session** (`club_meetups`) has a title, a start time (entered and shown in Casablanca time), a place,
  an optional map link (https only) and an optional number
  of places, plus notes. Members answer **« Je viens » / « Je ne viens pas »** (`club_meetup_responses`, one per
  person); "yes" is refused with `meetup_full` (409) when the places are taken, and answers close once the match
  has started or is cancelled. Answers are serialised with a row lock on the match, so two last-place answers
  cannot both win.
- **The answer is a poll, as on WhatsApp**: the two options sit one under the other, each with a tick, its
  count, a yellow bar that slides when someone answers, and the first names (or profile photos) of those who
  chose it. Your answer moves at once; the server's reply then confirms it. Whoever answers or changes their
  mind last appears last.
- **Who sees whom**: members of a club see who answered each side (that is the point of the poll).
  Non-members still see only the member count and must join to see the matches. HR sees the full member list.
- **Profile photo** (optional): collaborators add, change or remove it in their profile (JPEG or PNG, checked
  and scanned like any upload; `people.photo_file_id`). Without a photo, the first letter of the first name is
  shown. No photo is ever seeded: demo people show their initial.
- **Notifications** (`club_meetup`, can be muted): the other members when a match is proposed; those who said yes
  when it is cancelled. They link to `/community/<club id>`.
- **App**: the fifth tab is now **"Clubs"** (screen 11): the clubs with their usual place and next match, club news,
  and a club page with the matches, the answers, who is coming, "Ouvrir le plan", and the leader tools (propose,
  cancel, post news).
- **Morocco only**: `ACTIVE_ENTITIES = ['WIRKY_MA']` in `@wirky/shared`. While it has one entry, the back-office hides
  entity pickers and "Pour"/"Country" columns (events, tombola, clubs, people, onboarding templates, holidays) and
  only shows Moroccan attestation settings. The data model keeps every entity, so Portugal can come back without
  a migration. Demo data is Moroccan only (Rita Sousa is replaced by Rania Tazi; no Lisbon event, Portuguese
  holidays, template, client or attestation settings). Integration tests that check entity scoping create their
  own Portuguese colleague (`createColleague` in the test harness).

- **Matches with teams**: the leader may set the **players per team** (1–11, e.g. 5 for five-a-side); the places
  are then 2 × that number (`club_meetups.players_per_team`). The club page draws a **pitch**: Team A and Team B
  with one slot per player, filled in answer order (1st → A, 2nd → B…), each slot popping in as it fills, and
  "Équipe A · 2/5"-style counts.
- **Organizer view**: club leaders (and HR in the back-office) see every member's answer with its time, including
  **who has not answered yet** (`noAnswer`, null for other members).
- **Demo data is illustrated**: every demo post and event has a flat illustration in brand colours
  (`apps/api/prisma/seed-assets`, rendered from SVG by `apps/api/scripts/render-seed-illustrations.mjs`), never a
  photo of a real person.
- **AI QA tool evaluation builds** (`EXPO_PUBLIC_QA_VARIANT`, `apps/mobile/src/lib/qa.ts`): `good` (no bug),
  `tricky` and `obvious` inject known bugs to measure what a QA agent finds. Normal builds never set it. The bug list
  is in `qa-answer-key/`, kept apart from the QA package (`qa/`).

## Consequences

- WhatsApp can stay for chatting; the app holds the poll, the place and the list of who is coming.
- No price is shown in the app (removed at the project owner's request): money stays out of the club pages.

## Open points for WIRKY

- Whether a leader can also remove a member, or only HR.
- Reminders a few hours before a match, and a waiting list when it is full (today: "Complet").
