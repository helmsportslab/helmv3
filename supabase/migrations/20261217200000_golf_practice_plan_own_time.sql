-- STATUS: WRITTEN, NOT APPLIED (HOLD, see HELD.md).
-- Practice RULES O-2, a plan-only time (owner 2026-12-17: "Can you land the
--   migration", for the builder's "Move the calendar event too" switch).
-- WHY: A practice plan had no time of its own: its day, start and end were
--   its calendar event's. With the switch Off, a coach changes the plan's
--   time and the calendar event stays where it is (a 2-6 PM block on the
--   calendar, a plan that starts at 3). Until this, Off could not save.
-- WHAT: (1) golf_practice_plans gains starts_at and ends_at (timestamptz).
--   Null starts_at means the plan follows its event (every plan today).
--   ends_at needs starts_at and must be after it.
--   (2) golf_practice_plan_set_time(uuid, timestamptz, timestamptz): a coach
--   sets the plan's own time, or (null start) clears it so the plan follows
--   its event again. Event plans only; refuses a cancelled or all-day
--   practice. It does not bump version (the time is not part of the body),
--   so the builder's next save is not read as stale.
--   (3) golf_practice_plan_windows(uuid[]): the own time of the plans on
--   these events, for the team's coaches, and for its players once the plan
--   is published. No row: the plan follows its event. Players cannot read
--   golf_practice_plans, so every reader (coach or player) overlays this.
--   (4) An AFTER UPDATE OF start_time trigger on golf_events shifts a plan's
--   own time by the same amount, so moving the practice on the calendar
--   (another day, an hour later) carries the plan's time with it.
--   (5) A BEFORE INSERT trigger on golf_practice_plan_versions writes the
--   plan's own time into the published body's eventStart and eventEnd, so
--   the overrun check (R15) compares against the time players were given.
--   golf_practice_plan_publish itself is unchanged.
--   (6) golf_practice_plan_cards returns the plan's own time when it has one.
-- WHO: (2) and (3) authenticated and service_role; the trigger functions
--   no one. No table grant changes: authenticated still has only SELECT and
--   DELETE on plans, and writes the time only through (2).
-- ORDER: After 20261026010600 (golf_practice_plan_publish and _cards).
--   Independent of the held 20261203090000. Safe before the app: the app
--   reads the windows function and falls back to the event's time when it is
--   missing, and the builder keeps Off holding Save until the function is
--   there.
-- RISK: Low. Two nullable columns with no default (catalog-only), one
--   CHECK constraint added NOT VALID then validated (every row is null, so
--   validation is instant), two functions, two triggers, one replaced read
--   function with the same signature. ACCESS EXCLUSIVE on golf_practice_plans
--   and a SHARE ROW EXCLUSIVE on golf_events (trigger) and
--   golf_practice_plan_versions for milliseconds under lock_timeout 3s.
--   The golf_events trigger fires only when start_time changes and touches
--   only plans that have their own time (none until a coach sets one).
-- ROLLBACK: supabase/rollbacks/
--   20261217200000_golf_practice_plan_own_time.rollback.sql
-- VERIFY: SELECT 1 FROM information_schema.columns WHERE table_schema =
-- VERIFY: 'public' AND table_name = 'golf_practice_plans' AND column_name IN
-- VERIFY: ('starts_at', 'ends_at') HAVING count(*) = 2;
-- VERIFY: SELECT 1 FROM pg_catalog.pg_proc WHERE pronamespace =
-- VERIFY: 'public'::regnamespace AND proname IN
-- VERIFY: ('golf_practice_plan_set_time', 'golf_practice_plan_windows',
-- VERIFY: 'golf_events_shift_practice_plan_time',
-- VERIFY: 'golf_practice_plan_versions_own_time') AND 'search_path=""' = ANY
-- VERIFY: (proconfig) HAVING count(*) = 4;
-- VERIFY: SELECT 1 WHERE has_function_privilege('authenticated',
-- VERIFY: 'public.golf_practice_plan_set_time(uuid, timestamptz,
-- VERIFY: timestamptz)', 'EXECUTE') AND NOT has_function_privilege('anon',
-- VERIFY: 'public.golf_practice_plan_set_time(uuid, timestamptz,
-- VERIFY: timestamptz)', 'EXECUTE') AND has_function_privilege(
-- VERIFY: 'authenticated', 'public.golf_practice_plan_windows(uuid[])',
-- VERIFY: 'EXECUTE') AND NOT has_function_privilege('anon',
-- VERIFY: 'public.golf_practice_plan_windows(uuid[])', 'EXECUTE');
-- VERIFY: SELECT 1 FROM pg_catalog.pg_trigger WHERE NOT tgisinternal AND
-- VERIFY: tgname IN ('golf_events_shift_practice_plan_time',
-- VERIFY: 'golf_practice_plan_versions_own_time') HAVING count(*) = 2;

-- No BEGIN or COMMIT in this file: db:apply runs the whole file and its ledger
-- row in one transaction.
SET lock_timeout = '3s';

-- (1) The plan's own time.
ALTER TABLE public.golf_practice_plans
ADD COLUMN IF NOT EXISTS starts_at timestamptz,
ADD COLUMN IF NOT EXISTS ends_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
     WHERE conrelid = 'public.golf_practice_plans'::regclass
       AND conname = 'golf_practice_plans_own_time_shape'
  ) THEN
    ALTER TABLE public.golf_practice_plans
      ADD CONSTRAINT golf_practice_plans_own_time_shape
      CHECK (ends_at IS NULL OR (starts_at IS NOT NULL AND ends_at > starts_at))
      NOT VALID;
  END IF;
END;
$$;
ALTER TABLE public.golf_practice_plans
VALIDATE CONSTRAINT golf_practice_plans_own_time_shape;

-- (2) Set the plan's own time, or (null start) clear it.
CREATE OR REPLACE FUNCTION public.golf_practice_plan_set_time(
    p_plan_id uuid,
    p_starts_at timestamptz,
    p_ends_at timestamptz
)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_plan public.golf_practice_plans%ROWTYPE;
  v_event public.golf_events%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'practice_plan_forbidden' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_plan
      FROM public.golf_practice_plans p WHERE p.id = p_plan_id FOR UPDATE;
  IF NOT FOUND OR NOT public.is_golf_team_coach(v_plan.team_id) THEN
    RAISE EXCEPTION 'practice_plan_forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_starts_at IS NULL THEN
    IF p_ends_at IS NOT NULL THEN
      RAISE EXCEPTION 'practice_plan_time_shape';
    END IF;
    UPDATE public.golf_practice_plans p
       SET starts_at = NULL, ends_at = NULL,
           updated_by = v_uid, updated_at = pg_catalog.now()
     WHERE p.id = v_plan.id;
    RETURN;
  END IF;

  IF v_plan.kind <> 'event' OR v_plan.event_id IS NULL THEN
    RAISE EXCEPTION 'practice_plan_time_kind';
  END IF;
  IF p_ends_at IS NOT NULL AND p_ends_at <= p_starts_at THEN
    RAISE EXCEPTION 'practice_plan_time_shape';
  END IF;
  SELECT * INTO v_event FROM public.golf_events e WHERE e.id = v_plan.event_id;
  IF NOT FOUND OR v_event.status = 'cancelled'
      OR v_event.cancelled_at IS NOT NULL THEN
    RAISE EXCEPTION 'practice_plan_event_cancelled';
  END IF;
  IF COALESCE(v_event.all_day, false) THEN
    RAISE EXCEPTION 'practice_plan_all_day';
  END IF;

  UPDATE public.golf_practice_plans p
     SET starts_at = p_starts_at, ends_at = p_ends_at,
         updated_by = v_uid, updated_at = pg_catalog.now()
   WHERE p.id = v_plan.id;
END;
$$;

REVOKE ALL ON FUNCTION public.golf_practice_plan_set_time(
    uuid, timestamptz, timestamptz
)
FROM public, anon;
GRANT EXECUTE ON FUNCTION public.golf_practice_plan_set_time(
    uuid, timestamptz, timestamptz
)
TO authenticated, service_role;

-- (3) The own time of the plans on these events, for whoever may see it.
--   At most 200 events per call (the app chunks its reads at 200).
CREATE OR REPLACE FUNCTION public.golf_practice_plan_windows(
    p_event_ids uuid[]
)
RETURNS TABLE (event_id uuid, starts_at timestamptz, ends_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p.event_id, p.starts_at, p.ends_at
    FROM public.golf_practice_plans p
   WHERE p.event_id = ANY (p_event_ids[1:200])
     AND p.kind = 'event'
     AND p.starts_at IS NOT NULL
     AND (public.is_golf_team_coach(p.team_id)
         OR (p.status = 'published'
             AND public.is_golf_team_player(p.team_id)));
$$;

REVOKE ALL ON FUNCTION public.golf_practice_plan_windows(uuid[])
FROM public, anon;
GRANT EXECUTE ON FUNCTION public.golf_practice_plan_windows(uuid[])
TO authenticated, service_role;

-- (4) Moving the practice on the calendar carries the plan's own time.
--   SECURITY DEFINER: the coach moving the event has no UPDATE grant on
--   plans (they write plans only through functions like this one).
CREATE OR REPLACE FUNCTION public.golf_events_shift_practice_plan_time()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.start_time IS NOT NULL AND OLD.start_time IS NOT NULL
      AND NEW.start_time IS DISTINCT FROM OLD.start_time THEN
    UPDATE public.golf_practice_plans p
       SET starts_at = p.starts_at + (NEW.start_time - OLD.start_time),
           ends_at = p.ends_at + (NEW.start_time - OLD.start_time)
     WHERE p.event_id = NEW.id
       AND p.starts_at IS NOT NULL;
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.golf_events_shift_practice_plan_time()
FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS golf_events_shift_practice_plan_time
ON public.golf_events;
CREATE TRIGGER golf_events_shift_practice_plan_time
AFTER UPDATE OF start_time
ON public.golf_events
FOR EACH ROW EXECUTE FUNCTION public.golf_events_shift_practice_plan_time();

-- (5) A published version carries the time players were given.
CREATE OR REPLACE FUNCTION public.golf_practice_plan_versions_own_time()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_starts timestamptz;
  v_ends timestamptz;
BEGIN
  IF NEW.kind = 'event' AND pg_catalog.jsonb_typeof(NEW.body) = 'object' THEN
    SELECT p.starts_at, p.ends_at INTO v_starts, v_ends
      FROM public.golf_practice_plans p WHERE p.id = NEW.plan_id;
    IF v_starts IS NOT NULL THEN
      NEW.body := NEW.body || pg_catalog.jsonb_build_object(
          'eventStart', v_starts, 'eventEnd', v_ends);
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.golf_practice_plan_versions_own_time()
FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS golf_practice_plan_versions_own_time
ON public.golf_practice_plan_versions;
CREATE TRIGGER golf_practice_plan_versions_own_time
BEFORE INSERT
ON public.golf_practice_plan_versions
FOR EACH ROW EXECUTE FUNCTION public.golf_practice_plan_versions_own_time();

-- (6) The team chat card's time is the plan's own when it has one.
--   Same signature and grants as 20261026010600; only the two times change.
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
         COALESCE(p.starts_at, e.start_time),
         CASE WHEN p.starts_at IS NOT NULL THEN p.ends_at ELSE e.end_time END,
         e.location
    FROM public.golf_practice_plans p
    JOIN public.golf_events e ON e.id = p.event_id
   WHERE p.id = ANY (p_plan_ids[1:50])
     AND p.kind = 'event'
     AND p.first_published_at IS NOT NULL
     AND (public.is_golf_team_coach(p.team_id)
         OR public.is_golf_team_player(p.team_id));
$$;
