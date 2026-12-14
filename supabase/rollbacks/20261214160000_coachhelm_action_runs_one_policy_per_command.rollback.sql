-- Rollback for 20261214160000_coachhelm_action_runs_one_policy_per_command.sql.
-- One transaction. Recreates the four policies production had before it,
-- exactly: coachhelm_action_runs_coach_only (20260725170000, FOR ALL, TO
-- public) and the three player policies (20261211130000). No data is touched.
-- The three multiple_permissive_policies advisor findings come back.

BEGIN;
SET LOCAL lock_timeout = '5s';

DROP POLICY IF EXISTS coachhelm_action_runs_select
ON public.golf_coachhelm_action_runs;
DROP POLICY IF EXISTS coachhelm_action_runs_insert
ON public.golf_coachhelm_action_runs;
DROP POLICY IF EXISTS coachhelm_action_runs_update
ON public.golf_coachhelm_action_runs;
DROP POLICY IF EXISTS coachhelm_action_runs_delete
ON public.golf_coachhelm_action_runs;

DROP POLICY IF EXISTS coachhelm_action_runs_coach_only
ON public.golf_coachhelm_action_runs;
CREATE POLICY coachhelm_action_runs_coach_only
ON public.golf_coachhelm_action_runs
FOR ALL
USING (coach_id = public.current_coach_id())
WITH CHECK (coach_id = public.current_coach_id());

DROP POLICY IF EXISTS coachhelm_action_runs_player_select
ON public.golf_coachhelm_action_runs;
CREATE POLICY coachhelm_action_runs_player_select
ON public.golf_coachhelm_action_runs
FOR SELECT TO authenticated
USING (
    coach_id IS NULL
    AND player_id = (SELECT public.current_player_id())
);

DROP POLICY IF EXISTS coachhelm_action_runs_player_insert
ON public.golf_coachhelm_action_runs;
CREATE POLICY coachhelm_action_runs_player_insert
ON public.golf_coachhelm_action_runs
FOR INSERT TO authenticated
WITH CHECK (
    coach_id IS NULL
    AND player_id = (SELECT public.current_player_id())
    AND public.is_team_player(team_id)
);

DROP POLICY IF EXISTS coachhelm_action_runs_player_update
ON public.golf_coachhelm_action_runs;
CREATE POLICY coachhelm_action_runs_player_update
ON public.golf_coachhelm_action_runs
FOR UPDATE TO authenticated
USING (
    coach_id IS NULL
    AND player_id = (SELECT public.current_player_id())
)
WITH CHECK (
    coach_id IS NULL
    AND player_id = (SELECT public.current_player_id())
    AND public.is_team_player(team_id)
);

COMMIT;
