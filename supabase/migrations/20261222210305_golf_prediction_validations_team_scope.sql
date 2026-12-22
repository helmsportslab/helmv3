-- A coach reads prediction checks for their own teams' players only.
--
-- Why. golf_prediction_validations holds, per player, what CoachHelm predicted
-- and what the player then scored. Its one read policy asks for the coach or
-- admin role and never for the team, so any coach login can read every team's
-- rows. On 2026-12-22 that was 1,332 rows. golf_predictions, the table these
-- rows check, already has the right two rules; this copies them.
--
-- What.
-- 1. Drops "Admins and coaches can view validations".
-- 2. Adds the team rule, word for word the one on golf_predictions.
-- 3. Adds admin_read_all, the same rule 21 other tables carry, so admins keep access.
--
-- Risk. Only server jobs read or write this table (coachhelm-validation and
-- coachhelm-calibration, both with the service role, which skips row rules). No
-- screen, function, view or trigger reads it. Writes are unchanged: there is no
-- write policy, so row security refuses them for everyone but the service role.
-- Locks. DROP and CREATE POLICY take a brief exclusive lock on this one table.
--
-- ROLLBACK: the file of the same name, suffix .rollback.sql, in rollbacks/.
-- VERIFY: select 1 where not exists (select 1 from pg_policies
-- VERIFY:   where schemaname = 'public'
-- VERIFY:   and tablename = 'golf_prediction_validations'
-- VERIFY:   and policyname = 'Admins and coaches can view validations');
-- VERIFY: select 1 from pg_policies where schemaname = 'public'
-- VERIFY:   and tablename = 'golf_prediction_validations'
-- VERIFY:   and policyname = 'Coaches can view validations for their team players'
-- VERIFY:   and cmd = 'SELECT' and roles = '{authenticated}'
-- VERIFY:   and qual like '%is_golf_team_coach%';
-- VERIFY: select 1 from pg_policies where schemaname = 'public'
-- VERIFY:   and tablename = 'golf_prediction_validations'
-- VERIFY:   and policyname = 'admin_read_all' and qual like '%is_admin%';

SET LOCAL lock_timeout = '3s';

DROP POLICY IF EXISTS "Admins and coaches can view validations"
  ON public.golf_prediction_validations;

DROP POLICY IF EXISTS "Coaches can view validations for their team players"
  ON public.golf_prediction_validations;
CREATE POLICY "Coaches can view validations for their team players"
  ON public.golf_prediction_validations
  FOR SELECT TO authenticated
  USING (
    player_id IN (
      SELECT gtm.player_id
      FROM public.golf_team_members gtm
      WHERE public.is_golf_team_coach(gtm.team_id)
    )
  );

DROP POLICY IF EXISTS admin_read_all ON public.golf_prediction_validations;
CREATE POLICY admin_read_all
  ON public.golf_prediction_validations
  FOR SELECT TO authenticated
  USING ((SELECT public.is_admin()));
