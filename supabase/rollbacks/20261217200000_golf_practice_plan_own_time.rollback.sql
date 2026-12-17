-- Rollback for 20261217200000_golf_practice_plan_own_time.sql.
-- One transaction. Restores golf_practice_plan_cards as 20261026010600 wrote
-- it, drops the two triggers, the four functions and the two columns. Plans
-- that had their own time follow their calendar event again; the time a coach
-- set is lost (the columns go). Published version bodies keep the eventStart
-- and eventEnd they were written with.

BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.golf_practice_plan_cards(p_plan_ids uuid[])
RETURNS TABLE (
    plan_id uuid, state text, title text, live_version integer,
    published_at timestamptz,
    event_start timestamptz, event_end timestamptz, event_location text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p.id,
         CASE WHEN e.status = 'cancelled' THEN 'cancelled'
              WHEN p.status = 'published'
                  AND p.published_version > 1 THEN 'updated'
              WHEN p.status = 'published' THEN 'published'
              ELSE 'taken_down' END,
         p.title,
         CASE WHEN p.status = 'published' THEN p.published_version END,
         p.published_at,
         e.start_time,
         e.end_time,
         e.location
    FROM public.golf_practice_plans p
    JOIN public.golf_events e ON e.id = p.event_id
   WHERE p.id = ANY (p_plan_ids[1:50])
     AND p.kind = 'event'
     AND p.first_published_at IS NOT NULL
     AND (public.is_golf_team_coach(p.team_id)
         OR public.is_golf_team_player(p.team_id));
$$;

DROP TRIGGER IF EXISTS golf_practice_plan_versions_own_time
ON public.golf_practice_plan_versions;
DROP TRIGGER IF EXISTS golf_events_shift_practice_plan_time
ON public.golf_events;
DROP FUNCTION IF EXISTS public.golf_practice_plan_versions_own_time();
DROP FUNCTION IF EXISTS public.golf_events_shift_practice_plan_time();
DROP FUNCTION IF EXISTS public.golf_practice_plan_windows(uuid[]);
DROP FUNCTION IF EXISTS public.golf_practice_plan_set_time(
    uuid, timestamptz, timestamptz
);
ALTER TABLE public.golf_practice_plans
DROP CONSTRAINT IF EXISTS golf_practice_plans_own_time_shape,
DROP COLUMN IF EXISTS ends_at,
DROP COLUMN IF EXISTS starts_at;

COMMIT;
