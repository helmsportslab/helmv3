-- DECLARATIVE: exempt data backfill only, no object created or altered
-- Backfill for 20261217220000_golf_events_plan_id.sql.
-- STATUS: WRITTEN, NOT APPLIED (HOLD, see HELD.md). Do not apply without the
-- owner's yes. A data rewrite on a live table, so it is its own file: the
-- column migration can be applied and rolled back without it.
--
-- What. Sets golf_events.plan_id from golf_practice_plans.event_id for plans
-- that already name an event of the same team, where plan_id is still NULL.
-- An event with more than one plan gets the plan that is not taken down, then
-- the newest. Rows already linked, and plans without an event, are not touched.
-- Idempotent: a second run matches no row.
--
-- The write must not look like an edit. golf_events_touch_updated_at would bump
-- updated_at (the drag-and-drop version token) and golf_events_change_mark would
-- record a change the players are told about. Both stand down while
-- helm.change_mark_writer = 'on' (set for this transaction only, the same
-- exemption the delivery writer uses), so no event's token moves and no
-- "this changed" mark appears.
--
-- Order: after 20261217220000_golf_events_plan_id.sql. Apply on staging first
-- and compare the counts below.
--
-- Pre-checks (before applying; both must hold):
--   select 1 from information_schema.columns where table_schema = 'public'
--     and table_name = 'golf_events' and column_name = 'plan_id';
--   -- rows this will link (record the number):
--   select count(distinct p.event_id) from public.golf_practice_plans p
--     join public.golf_events e on e.id = p.event_id and e.team_id = p.team_id
--    where e.plan_id is null;
--
-- ROLLBACK: supabase/rollbacks/20261217220100_golf_events_plan_id_backfill.rollback.sql
-- VERIFY: select 1 where not exists (select 1
-- VERIFY:   from public.golf_practice_plans p
-- VERIFY:   join public.golf_events e on e.id = p.event_id and e.team_id = p.team_id
-- VERIFY:  where e.plan_id is null);

SET LOCAL lock_timeout = '3s';
SELECT set_config('helm.change_mark_writer', 'on', true);

UPDATE public.golf_events AS e
SET plan_id = pick.plan_id
FROM (
  SELECT DISTINCT ON (p.event_id) p.event_id, p.id AS plan_id
  FROM public.golf_practice_plans AS p
  WHERE p.event_id IS NOT NULL
  ORDER BY p.event_id, (p.taken_down_at IS NULL) DESC, p.created_at DESC, p.id
) AS pick
WHERE e.id = pick.event_id
  AND e.plan_id IS NULL
  AND EXISTS (
    SELECT 1 FROM public.golf_practice_plans AS q
    WHERE q.id = pick.plan_id AND q.team_id = e.team_id
  );

SELECT set_config('helm.change_mark_writer', '', true);
