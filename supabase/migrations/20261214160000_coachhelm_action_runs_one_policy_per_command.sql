-- STATUS: WRITTEN, NOT APPLIED (HOLD, see HELD.md).
-- Written 14 Dec 2026 to clear three Supabase advisor findings on main CI
--   ("Supabase advisors (no new findings)",
--   scripts/db/local-advisor-ratchet.mjs): WARN multiple_permissive_policies
--   on public.golf_coachhelm_action_runs for role authenticated, actions
--   INSERT, SELECT and UPDATE.
--
-- Pre-checks (each must return one row before applying):
--   select 1 where (select count(*) from pg_catalog.pg_policies
--     where schemaname = 'public'
--     and tablename = 'golf_coachhelm_action_runs') = 4;
--   select 1 from pg_catalog.pg_policies where schemaname = 'public'
--     and tablename = 'golf_coachhelm_action_runs'
--     and policyname = 'coachhelm_action_runs_coach_only' and cmd = 'ALL';
--   select 1 from information_schema.columns where table_schema = 'public'
--     and table_name = 'golf_coachhelm_action_runs'
--     and column_name = 'player_id';
--
-- Apply: npm run test:rls (the pgTAP files are
--   supabase/tests/rls/coachhelm_action_runs_one_policy_per_command.sql and
--   supabase/tests/rls/coachhelm_action_runs_player_owner.sql), then, from a
--   clean main after this file has merged (apply.mjs refuses anything else):
--   node scripts/db/apply.mjs
--     supabase/migrations/20261214160000_coachhelm_action_runs_one_policy_per_command.sql
--     --apply
--     --held-override 20261214160000_coachhelm_action_runs_one_policy_per_command.sql
--     --reason "<who approved it, and when>"
--   No db:types needed (policies only). No deploy is needed or implied.
--
-- Why: 20261211130000 added three player policies (select, insert, update,
--   TO authenticated) beside the coach policy coachhelm_action_runs_coach_only
--   (FOR ALL, TO public). For authenticated that is two permissive policies
--   per command on SELECT, INSERT and UPDATE, and Postgres evaluates both on
--   every row. The advisor flags it; the fix is one policy per command.
--
-- What: drop the four policies; create exactly one permissive policy per
--   command, TO authenticated, each the OR of the coach rule and the player
--   rule:
--     coachhelm_action_runs_select  USING coach row OR player row
--     coachhelm_action_runs_insert  WITH CHECK coach row OR (player row AND
--                                   is_team_player(team_id))
--     coachhelm_action_runs_update  USING as select, WITH CHECK as insert
--     coachhelm_action_runs_delete  USING coach row only (players never had
--                                   delete; the coach had it through FOR ALL)
--   coach row  = coach_id = (select current_coach_id())
--   player row = coach_id IS NULL AND player_id = (select current_player_id())
--
-- RLS: exactly the same access as today. Postgres already ORs permissive
--   policies, so one policy holding the OR of the two is the same predicate.
--   The coach policy was TO public, but anon matched nothing: anon has no
--   grant on the table (revoked in 20260725170000 and 20260725210000) and
--   current_coach_id() is null without a signed-in user, so coach_id =
--   current_coach_id() is never true for anon. TO authenticated loses
--   nothing. Wrapping current_coach_id() in (SELECT ...) is the same value,
--   evaluated once per statement instead of once per row. Grants unchanged
--   (authenticated still has no DELETE grant, so the delete policy keeps the
--   coach's FOR ALL reach and nothing more).
--
-- Risk: LOW. Four DROP POLICY and four CREATE POLICY on a small ledger; no
--   data, column, index or grant changes. Each takes a short ACCESS
--   EXCLUSIVE lock on the table; lock_timeout bounds the wait at 5s. The
--   whole file is one transaction, so no request ever sees the table between
--   the drop and the create.
--
-- Code: none. The app's reads and writes (src/lib/coachhelm/v3/chat/
--   action-runs.ts, engine/tasks.ts, player-actions.ts) see the same rows.
--
-- ORDER: after 20261211130000_coachhelm_action_runs_player_owner (player_id
--   and the three player policies).
--
-- VERIFY: select 1 where (select count(*) from pg_catalog.pg_policies where schemaname = 'public' and tablename = 'golf_coachhelm_action_runs') = 4; -- noqa: LT05
-- VERIFY: select 1 where (select count(distinct cmd) from pg_catalog.pg_policies where schemaname = 'public' and tablename = 'golf_coachhelm_action_runs' and cmd in ('SELECT', 'INSERT', 'UPDATE', 'DELETE')) = 4; -- noqa: LT05
-- VERIFY: select 1 where not exists (select 1 from pg_catalog.pg_policies where schemaname = 'public' and tablename = 'golf_coachhelm_action_runs' and (cmd = 'ALL' or roles <> '{authenticated}' or permissive <> 'PERMISSIVE')); -- noqa: LT05
--
-- ROLLBACK: supabase/rollbacks/20261214160000_coachhelm_action_runs_one_policy_per_command.rollback.sql
--   (one transaction): drop the four policies above and recreate the four
--   from 20260725170000 and 20261211130000 exactly as production has them
--   (coachhelm_action_runs_coach_only FOR ALL TO public, and the three
--   coachhelm_action_runs_player_* TO authenticated). No data is touched;
--   rolling back brings the three advisor findings back.

-- No BEGIN or COMMIT in this file: db:apply runs the whole file and its ledger
-- row in one transaction, and a COMMIT here would close that transaction
-- before the ledger row is written. SET LOCAL ends with that transaction.
-- (A hand run: psql -1 -f <file>.)
SET LOCAL lock_timeout = '5s';

DROP POLICY IF EXISTS coachhelm_action_runs_coach_only
ON public.golf_coachhelm_action_runs;
DROP POLICY IF EXISTS coachhelm_action_runs_player_select
ON public.golf_coachhelm_action_runs;
DROP POLICY IF EXISTS coachhelm_action_runs_player_insert
ON public.golf_coachhelm_action_runs;
DROP POLICY IF EXISTS coachhelm_action_runs_player_update
ON public.golf_coachhelm_action_runs;

DROP POLICY IF EXISTS coachhelm_action_runs_select
ON public.golf_coachhelm_action_runs;
CREATE POLICY coachhelm_action_runs_select
ON public.golf_coachhelm_action_runs
FOR SELECT TO authenticated
USING (
    coach_id = (SELECT public.current_coach_id())
    OR (
        coach_id IS NULL
        AND player_id = (SELECT public.current_player_id())
    )
);

DROP POLICY IF EXISTS coachhelm_action_runs_insert
ON public.golf_coachhelm_action_runs;
CREATE POLICY coachhelm_action_runs_insert
ON public.golf_coachhelm_action_runs
FOR INSERT TO authenticated
WITH CHECK (
    coach_id = (SELECT public.current_coach_id())
    OR (
        coach_id IS NULL
        AND player_id = (SELECT public.current_player_id())
        AND public.is_team_player(team_id)
    )
);

DROP POLICY IF EXISTS coachhelm_action_runs_update
ON public.golf_coachhelm_action_runs;
CREATE POLICY coachhelm_action_runs_update
ON public.golf_coachhelm_action_runs
FOR UPDATE TO authenticated
USING (
    coach_id = (SELECT public.current_coach_id())
    OR (
        coach_id IS NULL
        AND player_id = (SELECT public.current_player_id())
    )
)
WITH CHECK (
    coach_id = (SELECT public.current_coach_id())
    OR (
        coach_id IS NULL
        AND player_id = (SELECT public.current_player_id())
        -- The team stays one the player plays on (security review,
        -- 12 Dec 2026), as in 20261211130000.
        AND public.is_team_player(team_id)
    )
);

DROP POLICY IF EXISTS coachhelm_action_runs_delete
ON public.golf_coachhelm_action_runs;
CREATE POLICY coachhelm_action_runs_delete
ON public.golf_coachhelm_action_runs
FOR DELETE TO authenticated
USING (coach_id = (SELECT public.current_coach_id()));
