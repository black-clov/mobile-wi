# 0010. Re-scope V1 as a collaborator intranet next to BoondManager

- Status: accepted (requested by the project owner) · 2026-11-30

## Context

The original specification assumed WIRKY had no existing tool. We learned that WIRKY already uses
**BoondManager** (timesheets, client validation, invoicing, leave, expenses), that ID cards and bank details are
collected **by email**, and that consultants **mostly work at WIRKY's premises**. Building a second timesheet
system would duplicate Boond. The project owner then designed **"WIRKY Connect V1 – Intranet Workflows"** (11
screens): welcome and onboarding, requests and an HR contact, events, tombola and community.

## Decision

- WIRKY Connect V1 is a **collaborator intranet**, delivered in three steps:
  1. Welcome and onboarding: welcome screen, first-day plan, company feed with the new-joiner post,
     reactions and comments (this step).
  2. Requests and "My HR": request catalogue, instant attestations, tracked requests, HR messaging.
  3. Culture: events, tombola, wall, clubs (matches and sessions, ADR 0016).
- **Timesheets, client approval and the finance export are parked**, not deleted: they stay in the API (with their
  tests) and are hidden in both apps behind `EXPO_PUBLIC_FEATURE_TIMESHEETS` / `NEXT_PUBLIC_FEATURE_TIMESHEETS`.
  Their end-to-end tests run only when the flag is on.
- **French is the default language** in the app, back-office, emails and seed data; English stays available.
- Employee data (job title, team, start date, salary) should come from Boond through its API once WIRKY confirms
  API access; until then HR enters job title, team and HR contact in the back-office.

## Privacy and moderation rules (step 1)

- A new-joiner post requires HR to confirm the person agreed to be announced; who confirmed it and when is stored.
- Post photos are checked by magic bytes (JPEG/PNG only) and stored privately (short-lived URLs).
- Only HR and super admins publish in step 1; every collaborator (new hires included, ADR 0011) and staff react and comment.
- HR can hide any post or comment; authors can delete their own comments; every action is audited.

## HR messaging (pulled forward from step 2)

- "Écrire à mon contact RH" opens a private in-app thread, not the mail app: new joiners must not leave
  WIRKY Connect to reach HR, and HR answers from the back-office inbox ().
- One thread per person. Their HR contact reads and answers; HR and super admins can step in. Other staff get 404.
- In-app notifications only, one per burst of unread messages (not one per message).
- Messages refresh by polling (5 s on an open thread); live updates (WebSocket) can come later.
- The audit log records who wrote in which thread and when, never the message text.

## Consequences

The app no longer competes with Boond. The onboarding module (documents, contracts, HR review) becomes the core, and
the feed brings the "community" value WIRKY asked for. The Boond integration is the next technical dependency.
