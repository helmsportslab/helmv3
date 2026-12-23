-- Rollback for 20261217220100_golf_events_plan_id_backfill.sql.
--
-- Clears plan_id only where the plan's own event_id points back at the event,
-- which is exactly what the backfill wrote (and what the app writes, in both
-- directions). A link made another way (a plan_id the app set without the plan's
-- event_id) is left alone. Run as postgres, in one transaction. The change-mark
-- exemption keeps updated_at and the change marks as they are.
--
-- Count first:
--   select count(*) from public.golf_events e
--     join public.golf_practice_plans p on p.id = e.plan_id and p.event_id = e.id;

SET LOCAL lock_timeout = '3s';
SELECT set_config('helm.change_mark_writer', 'on', true);

UPDATE public.golf_events AS e
SET plan_id = NULL
FROM public.golf_practice_plans AS p
WHERE p.id = e.plan_id AND p.event_id = e.id;

SELECT set_config('helm.change_mark_writer', '', true);

-- VERIFY: no event is linked to a plan that points back at it.
--   select count(*) = 0 from public.golf_events e
--     join public.golf_practice_plans p on p.id = e.plan_id and p.event_id = e.id
