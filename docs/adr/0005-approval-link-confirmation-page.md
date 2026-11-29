# 0005. Approval emails open a confirmation page

- Status: accepted · 2026-11-29

## Context

TS-05 asks for Approve / Reject buttons in the email. Email security scanners pre-fetch links, so a GET that
approves would approve timesheets nobody looked at.

## Decision

The buttons link to `APP_PUBLIC_URL/approve/:token?action=approve|reject` (a public PWA page). Opening it never
changes anything; the client confirms with a click. Reject requires a comment. Tokens: 32 random bytes, SHA-256
stored, 14-day expiry, single use; one token per approver per submission, and the first decision consumes all of them.
The page language follows the client's country (FR for MA/FR clients, EN otherwise), switchable.

## Consequences

One extra click for the client; no accidental approvals. Re-sending creates new tokens (back-office action).
