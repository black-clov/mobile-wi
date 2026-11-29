# 0006. Smaller implementation choices where the spec is silent

- Status: accepted · 2026-11-29

- **Weekly periods** run Monday–Sunday; working days are Mon–Fri inside the assignment dates. Public holidays stay
  working days of the timesheet, pre-filled as "off · public holiday" (TS-03) and editable.
- **"Overdue"** (TS-10) = draft or rejected after the period end. **Escalation** (TS-08) counts 3 working days
  (weekends and the consultant entity's holidays excluded) from the submission date in the entity time zone;
  approve-on-behalf is refused before that.
- **Reminders** (TS-09): job every 15 min; first at 14:00 local on the last working day, then daily at 14:00.
- **Finance export** (TS-11) is per calendar month: a week spanning two months is split by day, so each month's
  invoice is exact. CSV is UTF-8 with BOM and formula-injection protection.
- **Audit** (section 9): a global interceptor writes one entry per successful mutating call before responding;
  business actions also write richer entries with before/after. Audit and analytics tables are append-only
  (database triggers); approved timesheets are locked by a trigger too (section 8).
- **Validation**: request schemas are the shared Zod schemas; OpenAPI is generated from them (`z.toJSONSchema`).
- **Contracts** (DO-06): the typed name must match the person's full name (case and accents ignored).
- **Documents**: a non-expiring document already in review or accepted cannot be uploaded twice; expiring ones can
  be renewed. Staff only see a file after the antivirus scan (or `skipped` when `CLAMAV_HOST` is empty — local only).
- **Data export** (privacy): JSON with file metadata; a ZIP with the files themselves is not built yet.
- **Leave balance tile** (M2) is hidden until Release 2 provides the data (`leaveBalanceDays: null`).
