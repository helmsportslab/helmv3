-- ROLLBACK for 20261223221000_golf_message_bell_start.sql.
-- Drops the trigger and its function. Saved alerts stay. After it, an edit
-- reaches the alert of every member again, whatever their start, so run it only
-- together with the rollback of 20261223050000, or to replace it.

SET LOCAL lock_timeout = '3s';

DROP TRIGGER IF EXISTS golf_calendar_notifications_seat_start
ON public.golf_calendar_notifications;
DROP FUNCTION IF EXISTS helm_private.golf_calendar_notifications_seat_start();
