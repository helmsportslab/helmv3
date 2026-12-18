-- CoachHelm Ask: link a calendar event to its practice plan.
-- STATUS: WRITTEN, NOT APPLIED (HOLD, see HELD.md). Do not apply without the
-- owner's yes. Written 2026-12-17 at the owner's request ("write the plan id
-- migration"); the ask redesign (#3072) works without it.
--
-- Why. create_event has no plan id, so CoachHelm's calendar flow can only put
-- the plan in the event's notes. With golf_events.plan_id the Calendar can open
-- the plan from the event, and the Ask publish card can show the plan warning
-- ("Plan runs 3 hours, 30 min past the end"). See
-- docs/clubhouse/coachhelm-ask/DATA-CONTRACT.md (row "Link the plan to the
-- event") and OPEN-DECISIONS.md item 1.
--
-- What. Additive only: one nullable uuid column on golf_events, a foreign
-- key to golf_practice_plans(id) ON DELETE SET NULL (deleting a plan leaves
-- the event), a partial index on the linked rows, and a BEFORE INSERT/UPDATE
-- trigger that
-- refuses a plan from another team. Every existing row reads NULL, so nothing
-- changes until a writer sets it. golf_practice_plans.event_id (the other
-- direction) is untouched; the two pointers are written together by the app.
-- No RLS change: the column is covered by golf_events' existing row policies,
-- and no policy reads it.
--
-- Pre-checks (each must return one row before applying):
--   select 1 from information_schema.columns where table_schema = 'public'
--     and table_name = 'golf_practice_plans' and column_name = 'team_id';
--   select 1 where not exists (select 1 from information_schema.columns
--     where table_schema = 'public' and table_name = 'golf_events'
--     and column_name = 'plan_id');
--
-- Apply: npm run test:rls (supabase/tests/rls/golf_events_plan_id.sql), then
--   from a clean main after this file has merged:
--   node scripts/db/apply.mjs supabase/migrations/<this file> --apply
--     --held-override <this file's name> --reason "<who approved, when>"
--   Then npm run db:types (golf_events gains plan_id). No deploy is implied.
--
-- ROLLBACK: supabase/rollbacks/20261217220000_golf_events_plan_id.rollback.sql
-- VERIFY: select 1 from information_schema.columns
-- VERIFY:  where table_schema = 'public' and table_name = 'golf_events'
-- VERIFY:    and column_name = 'plan_id' and is_nullable = 'YES';
-- VERIFY: select 1 from pg_catalog.pg_trigger
-- VERIFY:  where tgrelid = 'public.golf_events'::regclass
-- VERIFY:    and tgname = 'golf_events_plan_same_team' and not tgisinternal;

SET LOCAL lock_timeout = '3s';

-- The FK is on a brand-new column, so every row is NULL: the validation scan
-- has nothing to check, and the one transaction cannot split NOT VALID from
-- VALIDATE. The lock_timeout above caps the wait.
ALTER TABLE public.golf_events
ADD COLUMN IF NOT EXISTS plan_id uuid
-- squawk-ignore adding-foreign-key-constraint
REFERENCES public.golf_practice_plans (id) ON DELETE SET NULL;

COMMENT ON COLUMN public.golf_events.plan_id IS
'Practice plan this event runs, if any; same team as the event.';

-- The index is plain, not CONCURRENTLY: the apply path runs this file in one
-- transaction, where CONCURRENTLY is refused, and ADD COLUMN above already
-- holds ACCESS EXCLUSIVE on golf_events until commit.
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX IF NOT EXISTS idx_golf_events_plan_id
ON public.golf_events (plan_id) WHERE plan_id IS NOT NULL;

-- A coach may write golf_events for their own team, so the foreign key alone
-- would let an event point at another team's plan. Refuse that. SECURITY
-- DEFINER because the writer may not be able to read the other team's plan
-- row, and a refusal that depends on read access would pass silently.
CREATE OR REPLACE FUNCTION public.golf_events_plan_same_team()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  plan_team uuid;
BEGIN
  IF NEW.plan_id IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT p.team_id INTO plan_team
  FROM public.golf_practice_plans AS p
  WHERE p.id = NEW.plan_id;
  IF plan_team IS DISTINCT FROM NEW.team_id THEN
    RAISE EXCEPTION 'golf_events.plan_id must name a plan of the same team'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.golf_events_plan_same_team() FROM public;

DROP TRIGGER IF EXISTS golf_events_plan_same_team ON public.golf_events;
CREATE TRIGGER golf_events_plan_same_team
BEFORE INSERT OR UPDATE OF plan_id, team_id ON public.golf_events
FOR EACH ROW EXECUTE FUNCTION public.golf_events_plan_same_team();
