# 0014. Step 3 – events, tombola and community (lot 1: events)

- Status: accepted (scope and tombola rules approved by the project owner) · 2026-12-01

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

## Open points for WIRKY

- Reminders the day before an event, and an attendee export for catering (CSV).
- Whether staff (who have no collaborator profile) should be able to register too.
- Dietary needs for meals (e.g. the ftour): a free-text field would be health-related data, so it needs a
  decision on consent and retention first.
