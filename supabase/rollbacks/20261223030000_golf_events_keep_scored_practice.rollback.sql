-- Rollback for 20261223030000_golf_events_keep_scored_practice.sql.
-- Everything it added is new; no row was changed. After this, deleting a scored
-- practice from outside the app's own check erases its scores again.
BEGIN;
SET LOCAL lock_timeout = '5s';
DROP TRIGGER IF EXISTS golf_events_keep_scored_practice ON public.golf_events;
DROP FUNCTION IF EXISTS public.golf_events_keep_scored_practice();
COMMIT;
