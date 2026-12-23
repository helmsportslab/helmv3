-- Undoes 20261223080200_golf_players_read_their_own.sql: the four rules as
-- they were, and the three functions gone. No row was changed, so none is
-- put back. Run this before undoing 20261223080100, which it reads.
--
-- VERIFY: select 1 where to_regprocedure(
-- VERIFY:   'public.golf_trip_has_me(uuid)') is null
-- VERIFY:   and to_regprocedure(
-- VERIFY:   'public.golf_task_assigned_to_me(uuid)') is null
-- VERIFY:   and to_regprocedure(
-- VERIFY:   'public.golf_team_trips_in_brief(uuid)') is null
SET LOCAL lock_timeout = '5s';

ALTER POLICY golf_tasks_select_team ON public.golf_tasks
USING (
    public.is_golf_team_coach(team_id) OR public.is_golf_team_player(team_id)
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
    OR EXISTS (
        SELECT 1
        FROM public.golf_team_members AS tm
        INNER JOIN public.golf_players AS p ON tm.player_id = p.id
        WHERE
            p.user_id = (SELECT auth.uid())
            AND tm.team_id = golf_travel_itineraries.team_id
    )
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
        AND public.golf_announcement_addressed_to_me(id)
    )
);

ALTER POLICY golf_acks_insert_own ON public.golf_announcement_acknowledgements
WITH CHECK (
    player_id IN (
        SELECT p.id FROM public.golf_players AS p
        WHERE p.user_id = (SELECT auth.uid())
    )
);

DROP FUNCTION IF EXISTS public.golf_team_trips_in_brief(uuid);
DROP FUNCTION IF EXISTS public.golf_trip_has_me(uuid);
DROP FUNCTION IF EXISTS public.golf_task_assigned_to_me(uuid);
