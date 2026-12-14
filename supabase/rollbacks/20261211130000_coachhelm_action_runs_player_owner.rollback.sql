-- Rollback for 20261211130000_coachhelm_action_runs_player_owner.sql.
-- One transaction. Deletes every player's ledger row first: coach_id cannot be
-- NOT NULL again while a row has it null. The RSVPs and acknowledgements those
-- rows recorded live in their own tables and are not touched.

BEGIN;
SET LOCAL lock_timeout = '5s';

DELETE FROM public.golf_coachhelm_action_runs WHERE player_id IS NOT NULL;

DROP POLICY IF EXISTS coachhelm_action_runs_player_update
ON public.golf_coachhelm_action_runs;
DROP POLICY IF EXISTS coachhelm_action_runs_player_insert
ON public.golf_coachhelm_action_runs;
DROP POLICY IF EXISTS coachhelm_action_runs_player_select
ON public.golf_coachhelm_action_runs;

DROP INDEX IF EXISTS public.golf_coachhelm_action_runs_player_idem_unique;

ALTER TABLE public.golf_coachhelm_action_runs
DROP CONSTRAINT IF EXISTS golf_coachhelm_action_runs_one_owner;

ALTER TABLE public.golf_coachhelm_action_runs
ALTER COLUMN coach_id SET NOT NULL;

ALTER TABLE public.golf_coachhelm_action_runs
DROP COLUMN IF EXISTS player_id;

COMMIT;
