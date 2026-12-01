# 0012. Step 2 – requests, instant attestations and the HR contact's backup

- Status: accepted · 2026-12-01

## Context

Step 2 of the V1 intranet (ADR 0010, screens 5–8 of "WIRKY Connect V1 – Intranet Workflows"): a request catalogue
(HR, Administration, IT), an attestation de travail ready in seconds, requests tracked step by step, and a
"My HR contact" screen with a backup and shortcuts. The in-app chat itself shipped with step 1.

## Decision

- **Salary topics are out of the app** (decided by the project owner): pay dates, salary advances, payslips,
  salary certificates and pay questions stay with WIRKY Finance outside WIRKY Connect. There is no Finance area,
  no amount field, and Finance has no request queue.

- **Catalogue** (`RequestType`) managed by HR in the back-office: FR/EN labels and descriptions, area, the staff
  role that handles it (`hr`, or `super_admin` for IT until WIRKY names an IT role), an optional date
  field, named tracking steps (first = "sent", last = "done"), "most common" and "active" flags.
- **Requests** get a human reference `D-YYMM-NNNN` (local month), a timeline (`RequestEvent`) and a status
  (`open`, `done`, `rejected`, `cancelled`). Staff move them to the next step, assign, comment, attach a document
  (PDF/JPEG/PNG) or decline with a reason; the person can comment or cancel while open.
- **Access**: people only see their own requests; HR and super admins see all; other staff see the requests their
  role handles plus those of the people they follow as HR contact. Everything else answers 404.
- **Instant attestation de travail**: generated as a PDF (headless Chromium, stored privately) when the record has a
  job title, a hire date in the past and the entity's legal details. Otherwise the request goes to HR with the list
  of what is missing; HR completes the record and issues it from the back-office. The PDF carries the request
  reference; there is no handwritten signature or stamp.
- **Legal details** per entity (`AttestationSettings`: legal name, address, city, registration line, signatory)
  are edited by HR. The seed uses visible "[à compléter par les RH]" placeholders, never invented identifiers.
- **Backup**: a staff member picks a backup and an "away until" date. While away, messages to them also notify the
  backup, who sees and answers those threads; the person sees who is covering.
- Notifications: `request_new` (staff) and `request_update` (person), in-app only.

## Open points for WIRKY

- Exact wording of the attestation (CIN number, civility, stamp/signature image) and who signs it.
- Whether some attestations need HR approval before release (switch "PDF automatique" off per type).
- An IT role, or who handles IT requests.
- A public check of attestations by reference (anti-fraud) if employers ask for it.
