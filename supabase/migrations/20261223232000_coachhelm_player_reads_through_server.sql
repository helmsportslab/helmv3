-- STATUS: WRITTEN, NOT APPLIED (HOLD, see HELD.md).
-- Written 23 Dec 2026 (coachhelm-24, settings-37).
--
-- Needs: the app that reads a player's own reads on the server (#3164,
--   `own-reads-client.ts`) LIVE first. It is merged to main; main has to be
--   released before this runs.
--
-- Risk: MEDIUM. It adds two rules and deletes, drops and replaces nothing, but
--   they take access away. Applied before that app is live, a player's
--   CoachHelm, Stats, round debrief, Ask and shot entry prompt show no reads.
--
-- Why: a player's page shows a player's own open reads. The two player rules
--   on this table give a player's own sign-in more of it than the page shows,
--   to read and to change. The app now does both on the server, so no player
--   sign-in needs them.
--
-- What: two RESTRICTIVE policies, one for SELECT and one for UPDATE. A
--   restrictive policy only ever narrows what the others allow. Each says: a
--   read about yourself is yours here only if one of the other rules (coach,
--   staff, admin) already gives it to you. The two player rules stay in place
--   and stop having any effect, which is the same result as removing them.
--
-- RLS: coaches, staff and admins keep exactly what they have. The service role
--   (the engine and the server's own reads) is not subject to policies.
--   Not touched: the column UPDATE grants. They belong to every signed-in
--   person and coaches write through them (20261028140400).
--
-- Follows from this file, on purpose: a player's own sign-in can no longer
--   insert into golf_coachhelm_corrections or read
--   golf_insight_drill_attachments, because both rules look the read up as the
--   person asking. The app does both on the server for a player.
--
-- Checks: supabase/tests/rls/golf_coach_insights_player_direct.sql, and the
--   player's part of golf_coachhelm_corrections.sql.
--
-- ROLLBACK: drop policy if exists coach_insights_player_reads_on_server
-- ROLLBACK:   on public.golf_coach_insights;
-- ROLLBACK: drop policy if exists coach_insights_player_answers_on_server
-- ROLLBACK:   on public.golf_coach_insights;
--
-- VERIFY: select 1 where (select count(*) from pg_policies where schemaname = 'public' and tablename = 'golf_coach_insights' and permissive = 'RESTRICTIVE' and policyname in ('coach_insights_player_reads_on_server', 'coach_insights_player_answers_on_server')) = 2;
-- VERIFY: select 1 where (select count(*) from pg_policies where schemaname = 'public' and tablename = 'golf_coach_insights' and permissive = 'PERMISSIVE') = 6;

set local lock_timeout = '5s';

create policy coach_insights_player_reads_on_server
on public.golf_coach_insights
as restrictive
for select
to authenticated
using (
    player_id is null
    or player_id not in (
        select p.id from public.golf_players as p
        where p.user_id = (select auth.uid())
    )
    or (select public.is_admin())
    or exists (
        select 1 from public.golf_coaches as c
        where
            c.user_id = (select auth.uid())
            and c.id = golf_coach_insights.coach_id
    )
    or exists (
        select 1
        from public.golf_team_coach_staff as s
        inner join public.golf_coaches as c on s.coach_id = c.id
        where
            c.user_id = (select auth.uid())
            and s.team_id = golf_coach_insights.team_id
    )
    or exists (
        select 1
        from public.golf_team_members as m
        inner join public.golf_team_coach_staff as s on m.team_id = s.team_id
        inner join public.golf_coaches as c on s.coach_id = c.id
        where
            m.player_id = golf_coach_insights.player_id
            and m.status = 'active'
            and c.user_id = (select auth.uid())
    )
);

create policy coach_insights_player_answers_on_server
on public.golf_coach_insights
as restrictive
for update
to authenticated
using (
    player_id is null
    or player_id not in (
        select p.id from public.golf_players as p
        where p.user_id = (select auth.uid())
    )
    or exists (
        select 1 from public.golf_coaches as c
        where
            c.user_id = (select auth.uid())
            and c.id = golf_coach_insights.coach_id
    )
    or exists (
        select 1
        from public.golf_team_coach_staff as s
        inner join public.golf_coaches as c on s.coach_id = c.id
        where
            c.user_id = (select auth.uid())
            and s.team_id = golf_coach_insights.team_id
    )
);

comment on policy coach_insights_player_reads_on_server
on public.golf_coach_insights is
'A player''s own reads come through the server, which shows only the open '
'ones. Coaches, staff and admins are not affected.';
comment on policy coach_insights_player_answers_on_server
on public.golf_coach_insights is
'A player''s own answers to a read are saved by the server. Coaches and staff '
'are not affected.';
