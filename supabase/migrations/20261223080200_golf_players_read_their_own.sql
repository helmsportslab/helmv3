-- A player reads only the tasks, trips and posts meant for them.
--
-- Why. The rules asked "is this person on the team". Which tasks, trips and
-- posts are for this player was decided by the page alone, so the narrower
-- answer held only on that page.
--
-- What.
-- 1. A player reads a task when it is assigned to them.
-- 2. A player reads a trip when they are on it: the whole team travels, they
--    are on its list, they are invited to its calendar event where nobody
--    chose a list, or it has no event and nobody chose (the whole team's).
--    Only a member who is active on the team: one still pending reads none.
-- 3. golf_team_trips_in_brief(team): the name, place and dates of the team's
--    other trips, which is all the app shows a player who is not on one.
-- 4. A player reads a post once it is published, as well as sent to them.
-- 5. A player acknowledges only a post they can read.
-- Coaches and admins read what they read before.
--
-- After 20261223080100: it reads that file's column and table. The app from
-- before this shows a player only their own trips; the app after it works
-- without the function, so either order with the release is safe.
--
-- Rows (counted live 2026-12-22): see the pull request. No row is changed.
--
-- ROLLBACK: the file of the same name, suffix .rollback.sql, in rollbacks/.
-- VERIFY: select 1 where (select count(*) from pg_policies where schemaname =
-- VERIFY:   'public' and ((policyname = 'golf_tasks_select_team' and qual like
-- VERIFY:   '%golf_task_assigned_to_me%') or (policyname =
-- VERIFY:   'Team members can view travel' and qual like
-- VERIFY:   '%golf_trip_has_me%') or (policyname =
-- VERIFY:   'Team members can view announcements' and qual like
-- VERIFY:   '%published_at IS NOT NULL%') or (policyname =
-- VERIFY:   'golf_acks_insert_own' and with_check like
-- VERIFY:   '%golf_announcements%'))) = 4
-- VERIFY:   and not has_function_privilege('anon',
-- VERIFY:   'public.golf_task_assigned_to_me(uuid)', 'execute')
-- VERIFY:   and not has_function_privilege('anon',
-- VERIFY:   'public.golf_trip_has_me(uuid)', 'execute')
-- VERIFY:   and not has_function_privilege('anon',
-- VERIFY:   'public.golf_team_trips_in_brief(uuid)', 'execute')
SET LOCAL lock_timeout = '5s';

-- SECURITY DEFINER: a rule that read these tables as the caller would run
-- their own rules, which read back here. Each answers about the caller only.
CREATE OR REPLACE FUNCTION public.golf_task_assigned_to_me(p_task_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.golf_task_assignments a
    JOIN public.golf_players p ON p.id = a.player_id
    WHERE a.task_id = p_task_id AND p.user_id = (SELECT auth.uid())
  );
$$;

CREATE OR REPLACE FUNCTION public.golf_trip_has_me(p_trip_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.golf_travel_itineraries t
    JOIN public.golf_team_members m ON m.team_id = t.team_id
    JOIN public.golf_players p ON p.id = m.player_id
    WHERE t.id = p_trip_id
      AND p.user_id = (SELECT auth.uid())
      AND m.status = 'active'
      AND CASE
        WHEN t.whole_team THEN true
        WHEN t.whole_team IS FALSE THEN EXISTS (
          SELECT 1 FROM public.golf_trip_travelers x
          WHERE x.trip_id = t.id AND x.player_id = p.id
        )
        WHEN t.event_id IS NULL THEN true
        ELSE EXISTS (
          SELECT 1 FROM public.golf_event_attendance e
          WHERE e.event_id = t.event_id AND e.player_id = p.id
        )
      END
  );
$$;

CREATE OR REPLACE FUNCTION public.golf_team_trips_in_brief(p_team_id uuid)
RETURNS TABLE (
    id uuid,
    event_id uuid,
    event_name text,
    destination text,
    departure_date date,
    return_date date
)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT t.id, t.event_id, t.event_name::text, t.destination::text, t.departure_date, t.return_date
  FROM public.golf_travel_itineraries t
  WHERE t.team_id = p_team_id
    AND t.is_test IS NOT TRUE
    AND public.is_golf_team_player(p_team_id)
    AND NOT public.golf_trip_has_me(t.id)
  ORDER BY t.departure_date, t.id;
$$;

REVOKE ALL ON FUNCTION public.golf_task_assigned_to_me(uuid) FROM public, anon;
REVOKE ALL ON FUNCTION public.golf_trip_has_me(uuid) FROM public, anon;
REVOKE ALL ON FUNCTION public.golf_team_trips_in_brief(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.golf_task_assigned_to_me(uuid)
TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.golf_trip_has_me(uuid)
TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.golf_team_trips_in_brief(uuid)
TO authenticated, service_role;

ALTER POLICY golf_tasks_select_team ON public.golf_tasks
USING (
    public.is_golf_team_coach(team_id)
    OR (
        public.is_golf_team_player(team_id)
        AND public.golf_task_assigned_to_me(id)
    )
);

ALTER POLICY "Team members can view travel" ON public.golf_travel_itineraries
USING (
    EXISTS (
        SELECT 1
        FROM public.golf_team_coach_staff AS tcs
        INNER JOIN public.golf_coaches AS c ON tcs.coach_id = c.id
        WHERE
            c.user_id = (SELECT auth.uid())
            AND tcs.team_id = golf_travel_itineraries.team_id
    )
    OR public.golf_trip_has_me(id)
);

ALTER POLICY "Team members can view announcements" ON public.golf_announcements
USING (
    EXISTS (
        SELECT 1
        FROM public.golf_team_coach_staff AS tcs
        INNER JOIN public.golf_coaches AS c ON tcs.coach_id = c.id
        WHERE
            c.user_id = (SELECT auth.uid())
            AND tcs.team_id = golf_announcements.team_id
    )
    OR (
        EXISTS (
            SELECT 1
            FROM public.golf_team_members AS tm
            INNER JOIN public.golf_players AS p ON tm.player_id = p.id
            WHERE
                p.user_id = (SELECT auth.uid())
                AND tm.team_id = golf_announcements.team_id
        )
        AND published_at IS NOT NULL
        AND public.golf_announcement_addressed_to_me(id)
    )
);

-- Read as the caller, so "a post they can read" is the rule above.
ALTER POLICY golf_acks_insert_own ON public.golf_announcement_acknowledgements
WITH CHECK (
    player_id IN (
        SELECT p.id FROM public.golf_players AS p
        WHERE p.user_id = (SELECT auth.uid())
    )
    AND EXISTS (
        SELECT 1 FROM public.golf_announcements AS a
        WHERE a.id = announcement_id
    )
);
