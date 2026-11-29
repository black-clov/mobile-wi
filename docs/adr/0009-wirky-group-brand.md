# 0009. WIRKY Group brand identity replaces the mock-up palette

- Status: accepted (requested by the project owner) · 2026-11-29

## Context

Section 5 took colours and fonts from the mock-ups (navy, orange, Space Grotesk, Inter) and listed
"exact brand assets to replace the mock-up palette" as an open question (section 16). The project owner asked
for the identity of wirkygroup.com and nothing else.

## Decision

- Palette from wirkygroup.com: yellow `#FDBB30` (pressed `#E5A820`), near-black `#171717` / `#212121`,
  cream `#FDF1E1`, light grey `#F5F5F5` / `#F4F4F4`, white, secondary text `#5F5270`. Font: **Poppins** only.
- Logo and favicon are the files published on wirkygroup.com (`wirky-logo.svg`, `favicon.ico`). The logo has white
  letters, so it always sits on a near-black pill (as in the website header).
- Applied everywhere: design tokens (mobile + back-office), PWA icons and manifest, emails, timesheet PDF.
- Accessibility (NF-06, WCAG AA) shapes how the palette is used: yellow is a fill (with near-black text) or used
  on dark backgrounds, never as text or icons on light backgrounds; secondary text uses `#5F5270` because the
  site's `#6B7280` reaches only 4.4:1 on `#F5F5F5`.
- Green and red remain for status only (approved/accepted, rejected/errors): they carry meaning, not branding.

## Consequences

One visual identity across app, back-office, emails and PDFs. New UI must use the tokens, never raw colours.
