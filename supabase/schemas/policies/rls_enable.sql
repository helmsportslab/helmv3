ALTER TABLE ONLY "public"."admin_allowlist" FORCE ROW LEVEL SECURITY;

ALTER TABLE ONLY "public"."billing_customers" FORCE ROW LEVEL SECURITY;

ALTER TABLE ONLY "public"."billing_invoices" FORCE ROW LEVEL SECURITY;

ALTER TABLE "public"."account_deletion_requests" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."admin_allowlist" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."admin_analytics_events" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."admin_error_resolutions" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."admin_events" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."api_call_logs" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."approach_miss_details" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."audit_log" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."auth_metrics_hourly" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."auth_rate_limits" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."background_job_logs" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_academic_eligibility" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_actions" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_ai_audit" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_announcement_acknowledgements" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_announcement_recipients" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_announcements" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_baserunning_events" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_batted_ball_events" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_box_score_batting" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_box_score_pitching" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_box_score_uploads" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_camp_registrations" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_camps" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_catching_events" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_class_conflicts" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_coach_insights" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_coach_notes" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_coach_philosophy" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_coach_player_notes" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_coach_recruiting_philosophy" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_coaches" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_conversation_participants" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_conversations" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_decision_log" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_demo_sessions" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_developmental_plans" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_document_versions" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_documents" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_event_acknowledgements" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_event_attendance" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_events" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_exercises" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_fielding_events" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_games" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_import_runs" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_import_sources" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_integration_configs" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_lineup_positions" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_meeting_items" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_messages" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_notifications" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_pitch_events" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_plate_appearances" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_player_aggregates" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_player_classes" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_player_comparisons" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_player_daily_contracts" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_player_development_metrics" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_player_engagement_events" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_player_external_ids" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_player_passport_settings" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_player_passport_share_tokens" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_player_percentiles" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_player_season_stats" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_player_settings" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_player_stats" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_player_timeline_events" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_players" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_postgame_review_items" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_postgame_reviews" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_practice_attendance" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_practice_block_objectives" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_practice_blocks" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_practice_effectiveness_reviews" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_practice_lineup_slots" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_practice_scrimmages" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_practices" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_program_settings" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_recruiting_interests" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_seasons" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_settings_audit_log" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_signals" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_staff_audit_events" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_staff_invitations" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_stat_sources" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_stat_uploads" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_stat_visual_views" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_swing_events" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_task_assignments" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_task_templates" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_tasks" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_team_coach_staff" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_team_invitations" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_team_lineups" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_team_members" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_teams" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_timeline_event_acks" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_travel_expenses" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_travel_itineraries" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_video_events" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_videos" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_watchlists" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."baseball_workload_events" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."billing_customers" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."billing_invoices" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."crm_automations" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."crm_coach_page_checks" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."crm_coach_proposals" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."crm_coaches" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."crm_contact_log" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."crm_email_suppressions" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."crm_email_templates" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."crm_booking_opens" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."crm_demo_opens" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."crm_events" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."crm_google_calendar_tokens" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."crm_notes" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."crm_replies" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."crm_competitors" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."crm_school_answers" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."crm_school_evidence" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."crm_school_names" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."crm_school_pages" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."crm_segments" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."crm_sequence_enrollments" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."crm_sequence_steps" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."crm_sequences" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."crm_settings" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."crm_stage_transitions" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."crm_tasks" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."crm_unmatched_inbound" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."demo_requests" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."device_tokens" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."email_clicks" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."email_events" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."emails" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."error_logs" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."error_rate_hourly" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_academic_exclusions" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_announcement_acknowledgements" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_announcement_documents" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_announcement_recipients" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_announcement_tasks" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_announcements" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_attendance_summary" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_calendar_feeds" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_calendar_notifications" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_causal_relationships" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_coach_behavior_log" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_coach_blocked_time" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_coach_insights" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_coach_philosophy" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_coach_player_intent" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_coaches" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_coachhelm_action_runs" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_coachhelm_chat_conversations" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_coachhelm_chat_messages" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_coachhelm_coach_weights" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_coachhelm_ask_digests" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_coachhelm_llm_budget" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_coachhelm_llm_calls" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_coachhelm_player_state" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_coachhelm_settings" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_confidence_calibration" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_conversation_participants" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_conversation_read_marks" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_conversations" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_course_edit_history" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_course_holes" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_course_tee_edit_history" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_course_tee_holes" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_course_tees" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_courses" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_demo_sessions" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_document_versions" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_documents" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_drills" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_event_attendance" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_event_documents" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_events" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_focus_area_criteria" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_focus_area_practice_sessions" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_global_patterns" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_goal_suggestions" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_goals" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_holes" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_ingest_connections" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_ingest_sync_log" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_insight_action" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_insight_drill_attachments" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_insight_effectiveness" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_insight_exposure" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_insight_generation_log" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_insight_outcome" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_insight_outcome_attribution" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_insight_player_feedback" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_learned_behavior" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_message_attachments" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_message_mentions" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_message_reactions" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_message_responses" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_messages" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_metrics" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_patterns_v2" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_pga_standards" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_platform_metrics_daily" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_player_classes" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_player_courses" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_player_focus_areas" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_player_genome" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_player_notification_state" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_player_standing" ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.golf_player_standing_season ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.golf_standing_refresh_queue ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_player_stats_cache" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_players" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_practice_sessions" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_prediction_model_performance" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_prediction_validations" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_predictions" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_qualifier_entries" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_qualifier_entry_reasons" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_qualifier_round_courses" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_qualifier_score_corrections" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_qualifier_selections" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_qualifiers" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_recruit_documents" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_recruits" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_review_events" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_round_live" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_round_live_prefs" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_round_recap_locks" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_round_recap_provenance" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_round_reviews" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_round_stats_cache" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_rounds" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_shots" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_staff_invite_codes" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_staff_invite_redemptions" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_task_assignments" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_task_reminders" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_task_templates" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_tasks" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_team_coach_staff" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_team_coachhelm_settings" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_team_join_requests" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_team_members" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_team_saved_courses" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_team_settings" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_teams" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_travel_budgets" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_travel_expenses" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_travel_itineraries" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."helm_lifting_athletes" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."helm_lifting_availability_statuses" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."helm_lifting_bodyweight_entries" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."helm_lifting_coach_assignments" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."helm_lifting_coach_invites" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."helm_lifting_coaches" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."helm_lifting_days" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."helm_lifting_exercise_substitutions" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."helm_lifting_exercises" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."helm_lifting_group_audit" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."helm_lifting_group_members" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."helm_lifting_groups" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."helm_lifting_import_rows" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."helm_lifting_import_runs" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."helm_lifting_maxes" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."helm_lifting_nutrition_plan_assignments" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."helm_lifting_nutrition_plans" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."helm_lifting_org_viewers" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."helm_lifting_prescriptions" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."helm_lifting_program_assignments" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."helm_lifting_programs" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."helm_lifting_prs" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."helm_lifting_readiness_checkins" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."helm_lifting_sections" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."helm_lifting_session_exercises" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."helm_lifting_sessions" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."helm_lifting_set_results" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."helm_lifting_soreness_check_requests" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."helm_lifting_soreness_check_schedules" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."helm_lifting_soreness_maps" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."helm_lifting_weeks" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."helm_lifting_weight_checkin_requests" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."helm_lifting_weight_checkin_schedules" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."login_attempts" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."notifications" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."organizations" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."push_subscriptions" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."putt_details" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."users" ENABLE ROW LEVEL SECURITY;

-- P016 Tournaments: held migrations 20261024100000 (tables), 100100 (RLS)
-- and 100200 (RPCs, lineup guard), WRITTEN — HOLD — NOT APPLIED in production.
-- Generated 2026-10-25 by pg_dump of the three files applied in order to a
-- scratch Postgres 16 (docs/clubhouse/held/data/tournaments.md).

ALTER TABLE "public"."golf_saved_comparisons" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_team_seasons" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_tournament_advice_givers" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_tournament_coach_presence" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_tournament_entries" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_tournament_entry_notes" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_tournament_field_scores" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_tournament_field_teams" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_tournament_link_dismissals" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_tournament_player_notes" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_tournament_player_rounds" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_tournament_reflections" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_tournament_result_marks" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_tournament_reviews" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_tournament_round_lineups" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_tournament_rounds" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_tournaments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."golf_team_terms" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_player_class_settings" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_class_exceptions" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_push_holds" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_push_hold_heartbeat" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_class_hold_dirty" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_conversation_pins" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_division_cohort" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "helm_private"."golf_demo_editors" ENABLE ROW LEVEL SECURITY;

-- Clubhouse Bridge signals: held migration 20261124090000
-- (clubhouse_bridge_signals.sql), WRITTEN — HOLD — NOT APPLIED in production.
-- Generated 2026-11-25 by pg_dump of the file applied to a scratch Postgres 16
-- with stub tables (PR #2611, branch bridge/pr1-spine).

ALTER TABLE "public"."bridge_notes" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."clubhouse_drift" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."clubhouse_session_events" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."clubhouse_sessions" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."clubhouse_signal_hourly" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_tournament_score_notes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."golf_practice_plan_line_done" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_practice_drill_results" ENABLE ROW LEVEL SECURITY;

-- CoachHelm Ask measure (HELD 20261211120000).
ALTER TABLE "public"."golf_coachhelm_chat_feedback" ENABLE ROW LEVEL SECURITY;

-- App Store 1.2 reports and blocks (HELD 20261216120000).
ALTER TABLE "public"."golf_content_reports" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_user_blocks" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_trip_travelers" ENABLE ROW LEVEL SECURITY;

-- From 20261223090000_golf_account_suspensions.sql (HELD)
ALTER TABLE public.golf_account_suspensions ENABLE ROW LEVEL SECURITY;

-- From 20261223090400_golf_message_edit_window.sql (HELD)
ALTER TABLE public.golf_message_edits ENABLE ROW LEVEL SECURITY;

-- From 20261223090500_golf_group_departures.sql (HELD)
ALTER TABLE public.golf_conversation_departures ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_course_same_names" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."golf_round_corrections" ENABLE ROW LEVEL SECURITY;
