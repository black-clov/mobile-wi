# 0011. Everyone in the app is a collaborator (no candidates)

- Status: accepted (requested by the project owner) · 2026-12-01

## Context

The specification had two roles for people: **candidate** (recruitment and onboarding) and **consultant** (on a
client assignment). WIRKY Connect V1 is a collaborator intranet (ADR 0010); recruitment does not happen in the app.
The people who use it are WIRKY **collaborators**, including new hires before their first day. Staff use the
back-office: HR recruiters, the head of HR (who reviews and completes onboarding documents), finance, delivery
managers and super admins.

## Decision

- One role for people: **`collaborator`** (replaces `consultant`; `candidate` is removed).
- Person status: **`onboarding`** (new hire: welcome screen, documents to complete), **`active`**, **`alumni`**.
  Former `candidate` became `onboarding`; former `consultant` became `active` (migration
  `20261201090000_collaborators_only` converts existing rows).
- The mobile home depends on the status, not the role: new hires see "Bienvenue chez WIRKY" with a shortcut to the
  feed; other collaborators see the feed. New hires can read the feed, react and comment.
- Recruiters see new hires and the people they follow as HR contact (unless granted "all").
- Labels: Collaborateur · Chargé(e) de recrutement RH · Responsable RH · Finance · Delivery manager · Super admin.
- Demo accounts are named after people, not roles (`salma.elamrani@`, `salma.benali@` … `@wirky.test`).
- Client-facing timesheet texts (parked) keep the word "consultant": that is how clients see the person.

## Consequences

People move from `onboarding` to `active` when HR changes their status (or when an assignment starts, if timesheets
are switched back on). An automatic switch on the first day can be added once WIRKY confirms the rule.
