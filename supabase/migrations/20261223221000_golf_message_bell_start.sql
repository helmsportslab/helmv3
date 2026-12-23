-- STATUS: WRITTEN, NOT APPLIED (HOLD, see HELD.md).
-- Apply: npm run db:apply -- supabase/migrations/20261223221000_golf_message_bell_start.sql -- noqa: LT05
--
-- Why: 20261223036000 rewrites a message's bell rows when the message is
-- edited, for everybody who is in the conversation. 20261223050000 lets a
-- person added to a conversation read it from a start on. Together, somebody
-- who had an alert, left and was added back would get the new words of a
-- message they can no longer read.
--
-- What:
--   helm_private.golf_calendar_notifications_seat_start (before update of the
--     alert's text): when the alert is about a message from before its owner's
--     own start, the alert keeps the words it already had. The test is the one
--     in golf_messages_select_v2.
--
-- It only adds: one function and one trigger, both under new names. It deletes,
-- drops and overwrites nothing. golf_messages_sync_bell(), the alerts table,
-- its rules, its grants and every saved alert stay as they are.
--
-- Before and after: a member who reads the message still sees the edit in
-- their alert. A deleted message still takes its alerts away, for everybody.
-- Marking an alert read, and alerts that are not about a message, never reach
-- the new function.
--
-- Risk: LOW. One lookup by key per alert whose text changes. The trigger takes
-- a short lock on one table.
--
-- Code: none.
--
-- ORDER: after 20261223036000 (alerts tied to messages) and 20261223050000
-- (starts). Apply it together with the later of the two.
--
-- VERIFY: select 1 from pg_trigger where tgrelid = 'public.golf_calendar_notifications'::regclass and tgname = 'golf_calendar_notifications_seat_start' and tgenabled = 'O' and not tgisinternal; -- noqa: LT05
-- VERIFY: select 1 where not has_function_privilege('authenticated', 'helm_private.golf_calendar_notifications_seat_start()', 'execute') and not has_function_privilege('anon', 'helm_private.golf_calendar_notifications_seat_start()', 'execute'); -- noqa: LT05
--
-- ROLLBACK: run the file on the next line (edits reach every member's alert):
-- supabase/rollbacks/20261223221000_golf_message_bell_start.rollback.sql
-- pgTAP: supabase/tests/rls/golf_message_bell_start.sql

SET LOCAL lock_timeout = '3s';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'golf_calendar_notifications'
      AND column_name = 'message_id'
  ) THEN
    RAISE EXCEPTION 'golf_calendar_notifications.message_id is missing (apply 20261223036000 first)';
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

CREATE OR REPLACE FUNCTION helm_private.golf_calendar_notifications_seat_start()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.golf_messages m
    JOIN public.golf_conversation_participants p
      ON p.conversation_id = m.conversation_id
    WHERE m.id = OLD.message_id
      AND p.user_id = OLD.user_id
      AND COALESCE(m.created_at, 'infinity'::timestamptz) < p.sees_from
  ) THEN
    NEW.message := OLD.message;
  END IF;
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION helm_private.golf_calendar_notifications_seat_start() IS
'Before update of golf_calendar_notifications.message: an alert about a '
'message from before its owner''s own start in the conversation (sees_from) '
'keeps the words it had, so an edit they cannot read never reaches them.';

REVOKE ALL ON FUNCTION helm_private.golf_calendar_notifications_seat_start()
FROM public, anon, authenticated;

CREATE OR REPLACE TRIGGER golf_calendar_notifications_seat_start
BEFORE UPDATE OF message ON public.golf_calendar_notifications
FOR EACH ROW
WHEN (
    old.message_id IS NOT NULL
    AND old.message IS DISTINCT FROM new.message
)
EXECUTE FUNCTION helm_private.golf_calendar_notifications_seat_start();
