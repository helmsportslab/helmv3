-- ROLLBACK for 20261223040000_golf_message_bell_rows.sql.
-- Drops the trigger, its function, the index and the column. The bell rows stay, without their link to a message, so later
-- edits and deletes no longer reach them. The app falls back to writing plain rows.

SET LOCAL lock_timeout = '3s';

DROP TRIGGER IF EXISTS golf_messages_sync_bell ON public.golf_messages;
DROP FUNCTION IF EXISTS helm_private.golf_messages_sync_bell();
DROP INDEX IF EXISTS public.idx_golf_calendar_notifications_message;
DROP INDEX IF EXISTS public.golf_calendar_notifications_user_message_key;
ALTER TABLE public.golf_calendar_notifications
DROP COLUMN IF EXISTS message_id;
