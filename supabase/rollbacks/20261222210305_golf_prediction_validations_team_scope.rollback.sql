-- Rollback for 20261222210305_golf_prediction_validations_team_scope.sql.
-- What it costs: every coach login can read every team's prediction checks
-- again. Nothing in the app needs that, so only use this if the forward file
-- itself causes a fault.
-- Prior definition captured from production (pg_policies) on 2026-12-22.

SET LOCAL lock_timeout = '3s';

DROP POLICY IF EXISTS "Coaches can view validations for their team players"
  ON public.golf_prediction_validations;
DROP POLICY IF EXISTS admin_read_all ON public.golf_prediction_validations;
DROP POLICY IF EXISTS "Admins and coaches can view validations"
  ON public.golf_prediction_validations;
CREATE POLICY "Admins and coaches can view validations"
  ON public.golf_prediction_validations
  FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM public.users
    WHERE users.id = (SELECT auth.uid())
      AND users.role = ANY (ARRAY['admin'::public.user_role, 'coach'::public.user_role])
  ));

-- Check (must return 1):
-- select count(*) from pg_policies where schemaname = 'public'
--   and tablename = 'golf_prediction_validations';
