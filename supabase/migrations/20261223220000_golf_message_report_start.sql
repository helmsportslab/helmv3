-- STATUS: WRITTEN, NOT APPLIED (HOLD, see HELD.md).
-- Apply: npm run db:apply -- supabase/migrations/20261223220000_golf_message_report_start.sql -- noqa: LT05
--
-- Why: 20261223050000 lets a person added to a conversation read it from a
-- start on. Reporting did not follow that start: a report keeps a copy of the
-- message's text, the reporter can read their own reports, and the report only
-- asked whether they are in the conversation, not whether they can read that
-- message.
--
-- What:
--   helm_private.golf_content_reports_seat_start (before insert): a report of a
--     message from before the reporter's own start is refused with the answer
--     golf_report_message() already gives for a message they cannot see. No
--     copy is saved. The test is the one in golf_messages_select_v2.
--
-- It only adds: one function and one trigger, both under new names. It deletes,
-- drops and overwrites nothing. golf_report_message(), the reports table, its
-- rules, its grants and every saved report stay as they are.
--
-- Who can report what, before and after: a member who reads the whole
-- conversation, the same. A member with a start, everything from their start
-- on, nothing earlier. Reporting a message a second time still returns the
-- first report. Rows with no reporter or no message, and writes by the service
-- role for somebody without a seat, pass as today.
--
-- Risk: LOW. One lookup by key per new report. The trigger takes a short lock
-- on one small table.
--
-- Code: none. src/app/golf/actions/message-safety.ts already shows this answer
-- ("Message not found.").
--
-- ORDER: after 20261216120000 (reports) and 20261223050000 (starts). Apply it
-- together with 20261223050000: until this runs, that file's start does not
-- hold for reports.
--
-- VERIFY: select 1 from pg_trigger where tgrelid = 'public.golf_content_reports'::regclass and tgname = 'golf_content_reports_seat_start' and tgenabled = 'O' and not tgisinternal; -- noqa: LT05
-- VERIFY: select 1 where not has_function_privilege('authenticated', 'helm_private.golf_content_reports_seat_start()', 'execute') and not has_function_privilege('anon', 'helm_private.golf_content_reports_seat_start()', 'execute'); -- noqa: LT05
--
-- ROLLBACK: run the file on the next line (reports ignore the start again):
-- supabase/rollbacks/20261223220000_golf_message_report_start.rollback.sql
-- pgTAP: supabase/tests/rls/golf_message_report_start.sql

SET LOCAL lock_timeout = '3s';

DO $$
BEGIN
  IF to_regclass('public.golf_content_reports') IS NULL THEN
    RAISE EXCEPTION 'public.golf_content_reports is missing (apply 20261216120000 first)';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'golf_conversation_participants'
      AND column_name = 'sees_from'
  ) THEN
    RAISE EXCEPTION 'golf_conversation_participants.sees_from is missing (apply 20261223050000 first)';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION helm_private.golf_content_reports_seat_start()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- The message row decides, not the copies the report carries.
  IF EXISTS (
    SELECT 1
    FROM public.golf_messages m
    JOIN public.golf_conversation_participants p
      ON p.conversation_id = m.conversation_id
    WHERE m.id = NEW.message_id
      AND p.user_id = NEW.reporter_id
      AND COALESCE(m.created_at, 'infinity'::timestamptz) < p.sees_from
  ) THEN
    RAISE EXCEPTION 'Message not found' USING errcode = 'P0002';
  END IF;
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION helm_private.golf_content_reports_seat_start() IS
'Before insert on golf_content_reports: a message from before the reporter''s '
'own start in the conversation (sees_from) cannot be reported, so its text is '
'never copied into a report they can read.';

REVOKE ALL ON FUNCTION helm_private.golf_content_reports_seat_start()
FROM public, anon, authenticated;

CREATE OR REPLACE TRIGGER golf_content_reports_seat_start
BEFORE INSERT ON public.golf_content_reports
FOR EACH ROW EXECUTE FUNCTION helm_private.golf_content_reports_seat_start();
