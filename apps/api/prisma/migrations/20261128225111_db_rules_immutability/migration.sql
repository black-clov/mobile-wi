-- Section 8 "Rules the database must enforce", on top of the service-layer checks.

-- 1. An approved timesheet is immutable. Only the PDF reference (TS-12) may still be attached.
CREATE OR REPLACE FUNCTION wirky_protect_approved_timesheet() RETURNS trigger AS $$
BEGIN
  IF OLD.status = 'approved' THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'Approved timesheet % cannot be deleted', OLD.id USING ERRCODE = 'check_violation';
    END IF;
    IF (to_jsonb(NEW) - 'pdf_file_id' - 'updated_at') IS DISTINCT FROM (to_jsonb(OLD) - 'pdf_file_id' - 'updated_at') THEN
      RAISE EXCEPTION 'Approved timesheet % is locked', OLD.id USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER timesheets_approved_locked
  BEFORE UPDATE OR DELETE ON timesheets
  FOR EACH ROW EXECUTE FUNCTION wirky_protect_approved_timesheet();

CREATE OR REPLACE FUNCTION wirky_protect_approved_timesheet_days() RETURNS trigger AS $$
DECLARE
  ts_status text;
BEGIN
  SELECT status INTO ts_status FROM timesheets WHERE id = COALESCE(NEW.timesheet_id, OLD.timesheet_id);
  IF ts_status = 'approved' THEN
    RAISE EXCEPTION 'Days of an approved timesheet are locked' USING ERRCODE = 'check_violation';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER timesheet_days_approved_locked
  BEFORE INSERT OR UPDATE OR DELETE ON timesheet_days
  FOR EACH ROW EXECUTE FUNCTION wirky_protect_approved_timesheet_days();

-- 2. Audit log and analytics events are append-only (SE-10, AN-01).
CREATE OR REPLACE FUNCTION wirky_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = 'insufficient_privilege';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER audit_logs_append_only BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION wirky_append_only();
CREATE TRIGGER analytics_events_append_only BEFORE UPDATE OR DELETE ON analytics_events
  FOR EACH ROW EXECUTE FUNCTION wirky_append_only();
