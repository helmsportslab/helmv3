-- Rollback for 20261217220000_golf_events_plan_id.sql.
--
-- Everything it added is new: there is no prior definition to restore. Run as
-- postgres, in one transaction (db query --linked does that).
--
-- What rolling back costs: the event-to-plan links written since are lost (the
-- plan still carries golf_practice_plans.event_id), and any deployed read that
-- selects golf_events.plan_id fails until it is reverted too. Check first:
--
--   select count(*) from public.golf_events where plan_id is not null;

SET LOCAL lock_timeout = '3s';

DROP TRIGGER IF EXISTS golf_events_plan_same_team ON public.golf_events;
DROP FUNCTION IF EXISTS public.golf_events_plan_same_team();
DROP INDEX IF EXISTS public.idx_golf_events_plan_id;
ALTER TABLE public.golf_events DROP COLUMN IF EXISTS plan_id;

-- VERIFY: the column, trigger and function are gone.
--   select count(*) = 0 from information_schema.columns
--    where table_schema = 'public' and table_name = 'golf_events'
--      and column_name = 'plan_id'
