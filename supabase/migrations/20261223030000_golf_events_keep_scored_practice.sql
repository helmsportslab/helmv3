-- PRAC-C11: a calendar event whose practice has drill scores can't be deleted.
-- STATUS: WRITTEN, NOT APPLIED (HOLD, see HELD.md). Do not apply without the
-- owner's yes.
--
-- WHY: golf_practice_plans.event_id, the plan's versions and
--   golf_practice_drill_results all cascade from golf_events. Deleting an
--   event from the calendar for good took the plan and every player's score
--   with it, and the coach was only told about replies and attendance.
-- WHAT: one BEFORE DELETE trigger on golf_events. It refuses (SQLSTATE HG001,
--   practice_event_has_scores) when a plan on that event has a row in
--   golf_practice_drill_results. A series is covered too: its later events
--   are deleted through parent_event_id, and each one fires this trigger.
--   A plan can't be detached instead: golf_practice_plans_kind_shape needs an
--   event on every plan of kind 'event'.
--   Not refused: a plan with no scores, and a delete that comes from removing
--   the team or its organization (the team row is already gone by then).
-- WHO: no grant, policy or stored row changes. The trigger function runs as
--   its owner so it sees every score; nobody can call it directly.
-- APP: src/lib/golf/practice-event-delete.ts checks first and says why; this
--   is the backstop for a score saved in between and for any other writer.
--   Either order is safe: the app handles HG001 before this exists.
-- LOCKS: CREATE TRIGGER takes SHARE ROW EXCLUSIVE on golf_events for an
--   instant; lock_timeout makes a busy moment fail rather than queue.
-- RISK: low. A script that hard deletes scored events starts to fail; none
--   exists in the repo.
-- ROLLBACK: supabase/rollbacks/
--   20261223030000_golf_events_keep_scored_practice.rollback.sql
-- TEST: supabase/tests/rls/golf_events_keep_scored_practice.sql
-- VERIFY: SELECT 1 FROM pg_catalog.pg_trigger WHERE tgrelid =
-- VERIFY: 'public.golf_events'::regclass AND tgname =
-- VERIFY: 'golf_events_keep_scored_practice' AND tgenabled = 'O';
-- VERIFY: SELECT 1 FROM pg_catalog.pg_proc WHERE pronamespace =
-- VERIFY: 'public'::regnamespace AND proname =
-- VERIFY: 'golf_events_keep_scored_practice' AND prosecdef AND
-- VERIFY: 'search_path=""' = ANY (proconfig) AND NOT
-- VERIFY: has_function_privilege('authenticated', oid, 'EXECUTE');

SET LOCAL lock_timeout = '3s';

CREATE OR REPLACE FUNCTION public.golf_events_keep_scored_practice()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF EXISTS (
       SELECT 1
         FROM public.golf_practice_plans p
         JOIN public.golf_practice_drill_results r ON r.plan_id = p.id
        WHERE p.event_id = OLD.id)
     AND EXISTS (
       SELECT 1 FROM public.golf_teams t WHERE t.id = OLD.team_id)
  THEN
    RAISE EXCEPTION 'practice_event_has_scores' USING ERRCODE = 'HG001';
  END IF;
  RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION public.golf_events_keep_scored_practice()
  FROM public, anon, authenticated;

COMMENT ON FUNCTION public.golf_events_keep_scored_practice() IS
  'Refuses to delete a calendar event whose practice has drill scores (PRAC-C11).';

DROP TRIGGER IF EXISTS golf_events_keep_scored_practice ON public.golf_events;
CREATE TRIGGER golf_events_keep_scored_practice
  BEFORE DELETE ON public.golf_events
  FOR EACH ROW EXECUTE FUNCTION public.golf_events_keep_scored_practice();
