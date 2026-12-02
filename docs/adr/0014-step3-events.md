# 0014. Step 3 – events, tombola and community (lots 1 to 3)

- Status: accepted (scope and tombola rules approved by the project owner) · 2026-12-01 · lot 3 (kudos, club
  rules, "Espace fan") superseded by ADR 0016: no kudos, clubs with leaders and matches, Morocco only

## Context

Step 3 of the V1 intranet (ADR 0010) covers screens 9–11 of "WIRKY Connect V1 – Intranet Workflows": events
(screen 9), the end-of-year tombola (screen 10) and the WIRKY fan space with kudos and clubs (screen 11). It ships
on one branch in three lots: 1. events, 2. tombola, 3. kudos and clubs. Names, dates and prizes in the mock-up
are fictional; the seed uses demo data.

## Decisions for the whole step

- **Wall**: collaborators publish **kudos only** (a thank-you that names a colleague). Other feed posts stay with
  HR and super admins, who can hide any kudos (lot 3).
- **Tombola** (lot 2): free; collaborators with status `onboarding` or `active` take part, once each; several
  prizes, drawn in order by HR; the draw can be verified and cannot be run again; winners are announced in the
  feed only with their consent.

## Lot 1 · events

- **Created by HR and super admins** in the back-office; every staff member can see events and who is coming.
  Collaborators register in the app (Événements tab).
- **For whom**: an event is for one WIRKY entity, or for every entity (`entity` empty). Collaborators only see the
  events for their entity or for everyone; other events answer **404**.
- **Times**: stored as instants. HR types them in the entity's time zone (Casablanca for events open to every
  entity). The app shows them in the event's entity zone, or in the viewer's zone for events open to everyone.
- **Places**: optional capacity. When the event is full, people join a **waiting list**. When a place is freed
  (someone leaves, or HR adds places), the first person registered moves up and is notified. Registration and
  leaving lock the event row, so the last place is never given twice. HR cannot set fewer places than
  people already registered.
- **Window**: registration closes at the optional closing time, otherwise when the event starts. People can
  leave until the start (a place freed late still goes to the waiting list). Events in the past are read-only.
- **Language**: the French title and description are required and the English ones optional; English readers
  see the French text when the English is empty (French is the default, ADR 0010).
- **Changes**: when HR changes the date or the place, people registered get an in-app notification. When HR
  cancels, people registered are notified with the reason; the event stays visible as cancelled. Nothing is
  deleted.
- **Feed**: HR can announce the event in the feed when creating it. The post links to the event
  (`posts.event_id`).
- **Notifications**: one new type, `event_update`, in-app only, can be muted.
- **Audit**: create, update, cancel, register and leave are audited without the description text.
- **Privacy**: collaborators see how many people are coming, not who. Only staff see the list of names.

## Lot 2 · tombola

- **Lifecycle**: HR prepares a draft (texts, who takes part, closing time of entries, draw time, prizes in draw
  order) that only the back-office sees, then opens it. HR can edit it until entries close; who takes part is
  fixed at the opening. Drafts can be deleted; an opened tombola cannot (database trigger).
- **Taking part**: a collaborator with status `onboarding` or `active`, of the tombola's entity (or of any entity
  when it is for everyone), taps "Je participe" once and gets the next ticket number (`0001`, `0002`…). People
  choose to take part rather than being entered automatically. Tickets are numbered under a row lock, so two
  people never get the same number.
- **Verifiable draw (commit then reveal)**:
  1. At the opening, the server draws a secret 32-byte seed. Only its SHA-256 (the "fingerprint") is published,
     on screen 10 and in the back-office. The seed is stored AES-256-GCM encrypted.
  2. At the first draw (after entries close), the eligible tickets are frozen in ascending order. People who
     left WIRKY or were deleted meanwhile are left out. The frozen list is published.
  3. Prize _n_ goes to the ticket at index `HMAC-SHA256(seed, "wirky-tombola:" + n)` (first 6 bytes, big-endian)
     modulo the number of tickets still in the draw. That ticket then leaves the draw. HR clicks once per prize,
     in order, for the live draw; clicking cannot change the result, which depends only on the seed and the
     frozen tickets.
  4. After the last prize (or when tickets run out), the seed is published. Anyone can check that its SHA-256 is
     the fingerprint and recompute the winners (`replayDraw` in `@wirky/shared`; a test checks it against an
     independent implementation).
  - Database triggers forbid changing the fingerprint, the seed, the frozen tickets or a drawn winner, and adding
    or removing tickets once frozen. Drawing again after the last prize answers 409.
- **Winners**: each winner gets an in-app notification (`tombola_win`) and answers on screen 10 whether they may
  be named. HR publishes the results in the feed once. Winners who agreed are named; the others appear by
  ticket number only. Answers can change until the results are published. In the app, other people see a
  winner's name only if that winner agreed.
- **Who manages it**: HR and super admins only. Other staff do not see the tombola back-office (winners' names
  before publication).
- **Audit**: create, update, delete, open, each ticket, each draw (prize and ticket), consent and publication.

## Lot 3 · WIRKY fan space: kudos and clubs (superseded by ADR 0016)

> Kept for history. Kudos were removed, and clubs now have leaders who propose matches (ADR 0016).

- **Kudos** are feed posts of kind `kudos`: a current collaborator (`onboarding` or `active`) thanks another one
  (never themselves, never staff) with a kind (Merci, Bravo, Esprit d'équipe, Coup de main) and a message of up
  to 500 characters. The colleague gets an in-app notification (`kudos`, can be muted). Reactions and comments
  work as on any post. Authors delete their own kudos; HR and super admins hide any of them, like other posts.
  At most 10 kudos per person per day (429 after that), so the wall stays personal.
- Kudos are the **only posts collaborators publish**. The admin post form offers staff kinds only
  (`STAFF_POST_KINDS`); the API refuses `kudos` there.
- **Colleague search** (`/me/colleagues`) returns current collaborators by name, ignoring case and accents ("ines"
  finds "Inès"), with their job title or team only, and requires two letters. It is done in the service rather
  than with PostgreSQL's `unaccent`, which would need a database extension on Clever Cloud.
- **Clubs** are managed by HR and super admins (name FR/EN, icon, entity, archived). Current collaborators of
  the club's entity (or of every entity) join and leave. Other entities' and archived clubs answer 404.
  **Collaborators see how many members a club has, not who they are**: some clubs could reveal sensitive
  information (health, beliefs). HR sees the member list in the back-office.
- **Club posts** are feed posts of kind `club`, published by HR with an optional photo. The club page in the
  back-office links to the form with the club already chosen.
- **App**: a fifth tab, "Espace fan" (screen 11), with a "send kudos" card, the latest kudos, club news and the
  clubs. The tab is labelled "Espace fan" rather than "Communauté", which did not fit with five tabs.
- **Seed**: three clubs, two kudos and a football post whose "team photo" is an illustration generated by the
  seed (a pitch in brand colours). No photo of a real person is ever seeded.

## Time zones and Morocco's legal time

All conversions use the time-zone data of the runtime (`Intl`): Node on the server, the browser in the apps.
tzdata **2026e** has `Africa/Casablanca` on **UTC+0 from 20 September 2026** (UTC+1 before, except during
Ramadan); older data (e.g. Node 24.18, tzdata 2026b) still says UTC+1. Keep Node and browsers up to date, so
that an event typed "18:30" in the back-office shows "18:30" in the app. Tests use zones whose rules do not move
(Tokyo, Kolkata, Lisbon) and only check that Casablanca round-trips.

## Open points for WIRKY

- Reminders the day before an event, and an attendee export for catering (CSV).
- Whether staff (who have no collaborator profile) should be able to register too.
- Dietary needs for meals (e.g. the ftour): a free-text field would be health-related data, so it needs a
  decision on consent and retention first.
- Tombola: WIRKY should confirm with its legal advisers that a free internal tombola needs no declaration in
  Morocco and Portugal, and how prizes are treated for tax (benefits in kind).
- Tombola: whether the results should also show the frozen ticket list in the app (today: API and back-office).
- Kudos: whether HR wants a monthly digest of kudos, or kudos to staff members (they have no collaborator
  profile today).
- Clubs: whether club members should see each other (opt-in per member), and who leads a club (today HR posts
  club news).
