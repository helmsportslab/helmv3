-- Way back for 20261223232000_coachhelm_player_reads_through_server.sql.
-- The two player rules it silenced were never removed, so they work again.
drop policy if exists coach_insights_player_reads_on_server
on public.golf_coach_insights;
drop policy if exists coach_insights_player_answers_on_server
on public.golf_coach_insights;
