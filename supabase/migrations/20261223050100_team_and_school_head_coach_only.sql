-- Team and school details: the head coach's, and no login deletes a team
--
-- Why. Three rules asked "does this person coach here" and never "is this the
-- head coach", so an assistant could rename the school, rename the team, change
-- its join code, or delete the team. The Settings screens already treat these
-- as the head coach's.
--
-- What.
-- 1. can_edit_organization(school): a golf head coach on one of the school's
--    teams, or baseball staff on one of its teams who are the head coach, the
--    primary coach or hold the settings permission. organizations_update_own
--    uses it for the row before and after the change.
-- 2. golf_teams_update_coach asks for the head coach of that team.
-- 3. Both delete rules on golf_teams go. No screen deletes a team. The undo
--    steps in sign-up and "add a second team" relied on the creator rule, but
--    it never reached a team with no staff row (a coach can't see such a team,
--    and a delete only touches rows the caller can see), so they removed
--    nothing. They move to the server's own client in the app.
--
-- Live counts, Dec 22 2026, read only: 14 golf teams, each with a head coach
-- (15 head coach rows, 8 assistant rows). 9 baseball coaches are attached to a
-- school; the 2 who are on no team's staff stop being able to edit it.
--
-- No data changes.
--
-- ROLLBACK: the file of the same name, suffix .rollback.sql, in rollbacks/.
-- VERIFY: select 1
-- VERIFY:   where not exists (select 1 from pg_policies where schemaname =
-- VERIFY:   'public' and tablename = 'golf_teams' and cmd in ('DELETE', 'ALL'))
-- VERIFY:   and (select qual from pg_policies where schemaname = 'public' and
-- VERIFY:   policyname = 'golf_teams_update_coach') like
-- VERIFY:   '%is_golf_team_head_coach%'
-- VERIFY:   and (select qual || with_check from pg_policies where schemaname =
-- VERIFY:   'public' and policyname = 'organizations_update_own') like
-- VERIFY:   '%can_edit_organization%can_edit_organization%'
-- VERIFY:   and not has_function_privilege('anon',
-- VERIFY:   'public.can_edit_organization(uuid)', 'execute')

SET LOCAL lock_timeout = '5s';

-- 1. The school -------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.can_edit_organization(p_org_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT EXISTS (
           SELECT 1
           FROM public.golf_teams t
           JOIN public.golf_team_coach_staff s ON s.team_id = t.id
           JOIN public.golf_coaches c ON c.id = s.coach_id
           WHERE t.organization_id = p_org_id
             AND c.user_id = (SELECT auth.uid())
             AND s.role = 'head_coach'
         )
      OR EXISTS (
           SELECT 1
           FROM public.baseball_teams t
           JOIN public.baseball_team_coach_staff s ON s.team_id = t.id
           JOIN public.baseball_coaches c ON c.id = s.coach_id
           WHERE t.organization_id = p_org_id
             AND c.user_id = (SELECT auth.uid())
             AND COALESCE(s.status, 'active') = 'active'
             AND (s.is_head_coach OR s.is_primary OR s.can_manage_settings)
         );
$$;

ALTER FUNCTION public.can_edit_organization(uuid) OWNER TO postgres;

COMMENT ON FUNCTION public.can_edit_organization(uuid) IS 'organizations_update_own: the caller is a golf head coach on one of the school''s teams, or active baseball staff there who are the head coach, the primary coach or hold can_manage_settings. Definer, so it reads the staff tables without their own rules.';

REVOKE ALL ON FUNCTION public.can_edit_organization(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_edit_organization(uuid) TO authenticated, service_role;

ALTER POLICY organizations_update_own ON public.organizations
  USING (public.can_edit_organization(id))
  WITH CHECK (public.can_edit_organization(id));

-- 2. The team's name and join code ------------------------------------------

ALTER POLICY golf_teams_update_coach ON public.golf_teams
  USING (public.is_golf_team_head_coach(id))
  WITH CHECK (
    public.is_golf_team_head_coach(id)
    AND EXISTS (
      SELECT 1 FROM public.golf_coaches gc
      WHERE gc.user_id = (SELECT auth.uid())
        AND gc.organization_id = golf_teams.organization_id
    )
  );

-- 3. Deleting a team --------------------------------------------------------

DROP POLICY IF EXISTS golf_teams_delete_coach ON public.golf_teams;
DROP POLICY IF EXISTS golf_teams_delete_creator ON public.golf_teams;
