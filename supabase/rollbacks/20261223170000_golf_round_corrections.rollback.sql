-- Rollback for 20261223170000_golf_round_corrections.sql.
-- Corrected scores stay corrected. The record of what each hole was before
-- goes with the table: export it first if any row has status 'applied'.
set local lock_timeout = '3s';

-- The account deletion list first: it must not name a table that is gone.
create or replace function helm_private.golf_player_unlink_rules()
returns table (table_name text, column_name text, action text)
language sql
immutable
set search_path = ''
as $$
    values
        ('golf_qualifier_entries', 'player_id', 'keep'),
        ('golf_qualifier_score_corrections', 'player_id', 'keep'),
        ('golf_qualifier_selections', 'player_id', 'keep'),
        ('golf_round_stats_cache', 'player_id', 'keep'),
        ('golf_rounds', 'player_id', 'keep'),
        ('golf_tournament_entries', 'player_id', 'keep'),
        ('golf_tournament_player_rounds', 'player_id', 'keep'),
        ('golf_tournament_round_lineups', 'player_id', 'keep'),
        ('golf_coachhelm_llm_calls', 'player_id', 'detach'),
        ('golf_tournament_coach_presence', 'with_player_id', 'detach'),
        ('golf_tournament_round_lineups', 'substituted_for', 'keep'),
        ('ask_credit_requests', 'player_id', 'delete'),
        ('ask_usage_weekly', 'player_id', 'delete'),
        ('golf_academic_exclusions', 'player_id', 'delete'),
        ('golf_announcement_acknowledgements', 'player_id', 'delete'),
        ('golf_announcement_recipients', 'player_id', 'delete'),
        ('golf_attendance_summary', 'player_id', 'delete'),
        ('golf_calendar_feeds', 'player_id', 'delete'),
        ('golf_causal_relationships', 'player_id', 'delete'),
        ('golf_class_exceptions', 'player_id', 'delete'),
        ('golf_coach_insights', 'player_id', 'delete'),
        ('golf_coach_player_intent', 'player_id', 'delete'),
        ('golf_coach_read_feedback', 'player_id', 'delete'),
        ('golf_coach_read_focus', 'player_id', 'delete'),
        ('golf_coach_reads', 'player_id', 'delete'),
        ('golf_coachhelm_action_runs', 'player_id', 'delete'),
        ('golf_coachhelm_chat_conversations', 'player_id', 'delete'),
        ('golf_coachhelm_chat_feedback', 'player_id', 'delete'),
        ('golf_coachhelm_corrections', 'player_id', 'delete'),
        ('golf_coachhelm_player_state', 'player_id', 'delete'),
        ('golf_coachhelm_run_log', 'player_id', 'delete'),
        ('golf_event_attendance', 'player_id', 'delete'),
        ('golf_focus_area_criteria', 'player_id', 'delete'),
        ('golf_focus_area_practice_sessions', 'player_id', 'delete'),
        ('golf_goal_suggestions', 'player_id', 'delete'),
        ('golf_goals', 'player_id', 'delete'),
        ('golf_ingest_connections', 'player_id', 'delete'),
        ('golf_ingest_sync_log', 'player_id', 'delete'),
        ('golf_insight_action', 'player_id', 'delete'),
        ('golf_insight_exposure', 'player_id', 'delete'),
        ('golf_insight_generation_log', 'player_id', 'delete'),
        ('golf_insight_outcome', 'player_id', 'delete'),
        ('golf_insight_player_feedback', 'player_id', 'delete'),
        ('golf_patterns_v2', 'player_id', 'delete'),
        ('golf_player_availability_coach_notes', 'player_id', 'delete'),
        ('golf_player_class_settings', 'player_id', 'delete'),
        ('golf_player_classes', 'player_id', 'delete'),
        ('golf_player_courses', 'player_id', 'delete'),
        ('golf_player_focus_areas', 'player_id', 'delete'),
        ('golf_player_genome', 'player_id', 'delete'),
        ('golf_player_notification_state', 'player_id', 'delete'),
        ('golf_player_standing', 'player_id', 'delete'),
        ('golf_player_standing_season', 'player_id', 'delete'),
        ('golf_player_stats_cache', 'player_id', 'delete'),
        ('golf_practice_drill_results', 'player_id', 'delete'),
        ('golf_practice_plan_line_done', 'player_id', 'delete'),
        ('golf_practice_plan_lines', 'player_id', 'delete'),
        ('golf_practice_plan_opens', 'player_id', 'delete'),
        ('golf_practice_plan_versions', 'for_player_id', 'delete'),
        ('golf_practice_plans', 'for_player_id', 'delete'),
        ('golf_practice_sessions', 'player_id', 'delete'),
        ('golf_prediction_validations', 'player_id', 'delete'),
        ('golf_predictions', 'player_id', 'delete'),
        ('golf_qualifier_entry_reasons', 'player_id', 'delete'),
        ('golf_qualifier_exemptions', 'player_id', 'delete'),
        ('golf_review_events', 'player_id', 'delete'),
        ('golf_roster_exemptions', 'player_id', 'delete'),
        ('golf_round_live', 'player_id', 'delete'),
        ('golf_round_live_prefs', 'player_id', 'delete'),
        ('golf_round_recap_provenance', 'player_id', 'delete'),
        ('golf_round_reviews', 'player_id', 'delete'),
        ('golf_task_assignments', 'player_id', 'delete'),
        ('golf_tasks', 'assigned_to', 'delete'),
        ('golf_team_join_requests', 'player_id', 'delete'),
        ('golf_team_members', 'player_id', 'delete'),
        ('golf_tournament_entry_notes', 'player_id', 'delete'),
        ('golf_tournament_player_notes', 'player_id', 'delete'),
        ('golf_tournament_reflections', 'player_id', 'delete'),
        ('golf_tournament_score_notes', 'player_id', 'delete'),
        ('golf_trip_travelers', 'player_id', 'delete')
$$;

drop trigger if exists guard_golf_corrected_round_link
on public.golf_tournament_player_rounds;
drop function if exists helm_private.guard_golf_corrected_round_link();
drop trigger if exists guard_golf_corrected_round_type on public.golf_rounds;
drop function if exists helm_private.guard_golf_corrected_round_type();
drop function if exists helm_private.golf_round_self_corrected(uuid);
drop function if exists public.decide_golf_round_correction(uuid, boolean);
drop function if exists public.request_golf_round_correction(
    uuid, integer, jsonb, uuid [], integer
);
drop function if exists helm_private.golf_round_counting_team(uuid);
drop function if exists helm_private.golf_correction_is_whole(integer, jsonb);
drop function if exists helm_private.apply_golf_round_correction(
    uuid, integer, jsonb
);
drop function if exists helm_private.golf_hole_snapshot(uuid, integer);
drop table if exists public.golf_round_corrections;
