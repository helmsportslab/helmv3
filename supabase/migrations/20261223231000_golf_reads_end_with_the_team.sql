-- A player who was removed stops reading the program's coaches, and a coach
-- reads a round's figures only when they can read the round.
--
-- Why. shares_my_golf_organization() counts any membership row, so a player
-- who was removed from a team still read its coaches. And the coach rule on
-- golf_round_stats_cache asks only whether the player is on the coach's team
-- now, so it also gave the figures of that player's rounds for another team,
-- while golf_rounds already hides those rounds.
--
-- What. Both parts only add; no rule, function, grant or row that is there
-- today is changed.
-- 1. golf_organization_is_current(org): the caller coaches in it, or has a
--    membership in one of its teams that is not removed (pending and inactive
--    players still count, as today).
-- 2. A second, restrictive rule on golf_coaches: your own row, or a coach of
--    an organization you are still in. The rule that is there still has to
--    pass too, so this can only narrow.
-- 3. A second, restrictive rule on golf_round_stats_cache: only the figures of
--    a round golf_readable_round_ids() lists, which is what an inactive
--    player's figures already follow.
--
-- Not here: golf_player_stats_cache holds one row a player for every team
-- together, so no rule can split it; and the coach rules that allow writing to
-- both tables would have to be removed, not added to.
--
-- The app needs no change, before or after: it reads both tables with the
-- caller's own access and draws what comes back.
--
-- ROLLBACK: the file of the same name, suffix .rollback.sql, in rollbacks/.
-- VERIFY: select 1 where (select count(*) from pg_policies
-- VERIFY:   where schemaname = 'public' and permissive = 'RESTRICTIVE'
-- VERIFY:   and cmd = 'SELECT' and ((tablename = 'golf_coaches' and policyname
-- VERIFY:   = 'golf_coaches_select_current_members' and qual like
-- VERIFY:   '%golf_organization_is_current%') or (tablename =
-- VERIFY:   'golf_round_stats_cache' and policyname =
-- VERIFY:   'golf_round_stats_cache_select_readable_rounds' and qual like
-- VERIFY:   '%golf_readable_round_ids%'))) = 2
-- VERIFY:   and not has_function_privilege('anon',
-- VERIFY:   'public.golf_organization_is_current(uuid)', 'execute')
-- VERIFY:   and has_function_privilege('authenticated',
-- VERIFY:   'public.golf_organization_is_current(uuid)', 'execute')
SET LOCAL lock_timeout = '5s';

-- SECURITY DEFINER: a rule on golf_coaches that read golf_coaches as the
-- caller would run itself. It answers about the caller only.
CREATE FUNCTION public.golf_organization_is_current(p_org_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT p_org_id IS NOT NULL AND (
    EXISTS (
      SELECT 1 FROM public.golf_coaches c
      WHERE c.user_id = (SELECT auth.uid())
        AND c.organization_id = p_org_id
    )
    OR EXISTS (
      SELECT 1
      FROM public.golf_team_members m
      JOIN public.golf_players p ON p.id = m.player_id
      JOIN public.golf_teams t ON t.id = m.team_id
      WHERE p.user_id = (SELECT auth.uid())
        AND t.organization_id = p_org_id
        AND m.status IS DISTINCT FROM 'removed'::public.team_member_status
    )
  );
$$;

COMMENT ON FUNCTION public.golf_organization_is_current(uuid) IS
'True when the caller coaches in this organization, or has a membership in one '
'of its teams that is not removed.';

REVOKE ALL ON FUNCTION public.golf_organization_is_current(uuid)
FROM public, anon;
GRANT EXECUTE ON FUNCTION public.golf_organization_is_current(uuid)
TO authenticated, service_role;

CREATE POLICY golf_coaches_select_current_members ON public.golf_coaches
AS RESTRICTIVE FOR SELECT TO authenticated
USING (
    user_id = (SELECT auth.uid())
    OR public.golf_organization_is_current(organization_id)
);

CREATE POLICY golf_round_stats_cache_select_readable_rounds
ON public.golf_round_stats_cache
AS RESTRICTIVE FOR SELECT TO authenticated
USING (round_id IN (SELECT public.golf_readable_round_ids()));
