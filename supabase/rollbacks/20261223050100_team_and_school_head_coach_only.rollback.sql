-- Undoes 20261223050100_team_and_school_head_coach_only.sql. The four rules
-- below are the live ones as read on Dec 22 2026, before the change.
--
-- Delete its row from supabase_migrations.schema_migrations as well, or it
-- can't be applied again.
--
-- What it costs. Any coach on a team can again rename the school and the team,
-- change the join code and delete the team. The app works either way.
--
-- VERIFY: select 1 where
-- VERIFY:   to_regprocedure('public.can_edit_organization(uuid)') is null
-- VERIFY:   and (select count(*) from pg_policies where schemaname = 'public'
-- VERIFY:   and tablename = 'golf_teams' and cmd = 'DELETE') = 2
SET LOCAL lock_timeout = '5s';

DROP POLICY organizations_update_own ON public.organizations;
CREATE POLICY organizations_update_own ON public.organizations
  FOR UPDATE TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.baseball_coaches
    WHERE baseball_coaches.user_id = (SELECT auth.uid())
      AND baseball_coaches.organization_id = organizations.id
    UNION
    SELECT 1 FROM public.golf_coaches
    WHERE golf_coaches.user_id = (SELECT auth.uid())
      AND golf_coaches.organization_id = organizations.id
  ));

DROP FUNCTION public.can_edit_organization(uuid);

ALTER POLICY golf_teams_update_coach ON public.golf_teams
  USING (public.is_golf_team_coach(id))
  WITH CHECK (
    public.is_golf_team_coach(id)
    AND EXISTS (
      SELECT 1 FROM public.golf_coaches gc
      WHERE gc.user_id = (SELECT auth.uid())
        AND gc.organization_id = golf_teams.organization_id
    )
  );

CREATE POLICY golf_teams_delete_coach ON public.golf_teams
  FOR DELETE USING (public.is_golf_team_coach(id));

CREATE POLICY golf_teams_delete_creator ON public.golf_teams
  FOR DELETE USING (EXISTS (
    SELECT 1 FROM public.golf_coaches
    WHERE golf_coaches.id = golf_teams.created_by
      AND golf_coaches.user_id = (SELECT auth.uid())
  ));
