-- ROLLBACK for 20261223220000_golf_message_report_start.sql.
-- Drops the trigger and its function. Saved reports stay. After it, a report no
-- longer follows where the reporter's reading starts, so run it only together
-- with the rollback of 20261223050000, or to replace it.

SET LOCAL lock_timeout = '3s';

DROP TRIGGER IF EXISTS golf_content_reports_seat_start
ON public.golf_content_reports;
DROP FUNCTION IF EXISTS helm_private.golf_content_reports_seat_start();
