GRANT ALL ON TABLE "public"."approach_miss_details" TO "authenticated";

GRANT ALL ON TABLE "public"."approach_miss_details" TO "service_role";

GRANT ALL ON TABLE "public"."golf_academic_exclusions" TO "anon";

GRANT ALL ON TABLE "public"."golf_academic_exclusions" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_academic_exclusions" TO "service_role";

GRANT ALL ON TABLE "public"."golf_announcement_acknowledgements" TO "anon";

GRANT ALL ON TABLE "public"."golf_announcement_acknowledgements" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_announcement_acknowledgements" TO "service_role";

GRANT ALL ON TABLE "public"."golf_announcement_documents" TO "anon";

GRANT ALL ON TABLE "public"."golf_announcement_documents" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_announcement_documents" TO "service_role";

GRANT ALL ON TABLE "public"."golf_announcement_recipients" TO "anon";

GRANT ALL ON TABLE "public"."golf_announcement_recipients" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_announcement_recipients" TO "service_role";

GRANT ALL ON TABLE "public"."golf_announcement_tasks" TO "anon";

GRANT ALL ON TABLE "public"."golf_announcement_tasks" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_announcement_tasks" TO "service_role";

GRANT ALL ON TABLE "public"."golf_announcements" TO "anon";

GRANT ALL ON TABLE "public"."golf_announcements" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_announcements" TO "service_role";

GRANT ALL ON TABLE "public"."golf_attendance_summary" TO "anon";

GRANT ALL ON TABLE "public"."golf_attendance_summary" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_attendance_summary" TO "service_role";

GRANT SELECT,INSERT,REFERENCES,DELETE,TRIGGER,MAINTAIN,UPDATE ON TABLE "public"."golf_calendar_feeds" TO "anon";

GRANT SELECT,INSERT,REFERENCES,DELETE,TRIGGER,MAINTAIN,UPDATE ON TABLE "public"."golf_calendar_feeds" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_calendar_feeds" TO "service_role";

GRANT SELECT,INSERT,REFERENCES,DELETE,TRIGGER,MAINTAIN,UPDATE ON TABLE "public"."golf_calendar_notifications" TO "anon";

GRANT SELECT,INSERT,REFERENCES,DELETE,TRIGGER,MAINTAIN,UPDATE ON TABLE "public"."golf_calendar_notifications" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_calendar_notifications" TO "service_role";

GRANT ALL ON TABLE "public"."golf_causal_relationships" TO "anon";

GRANT ALL ON TABLE "public"."golf_causal_relationships" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_causal_relationships" TO "service_role";

GRANT ALL ON TABLE "public"."golf_coach_behavior_log" TO "anon";

GRANT ALL ON TABLE "public"."golf_coach_behavior_log" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_coach_behavior_log" TO "service_role";

GRANT ALL ON TABLE "public"."golf_coach_blocked_time" TO "anon";

GRANT ALL ON TABLE "public"."golf_coach_blocked_time" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_coach_blocked_time" TO "service_role";

GRANT ALL ON TABLE "public"."golf_coach_insights" TO "anon";

GRANT SELECT,INSERT,REFERENCES,DELETE,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."golf_coach_insights" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_coach_insights" TO "service_role";

GRANT UPDATE("status") ON TABLE "public"."golf_coach_insights" TO "authenticated";

GRANT UPDATE("acknowledged_at") ON TABLE "public"."golf_coach_insights" TO "authenticated";

GRANT UPDATE("dismissed") ON TABLE "public"."golf_coach_insights" TO "authenticated";

GRANT UPDATE("dismissed_at") ON TABLE "public"."golf_coach_insights" TO "authenticated";

GRANT UPDATE("resolved_at") ON TABLE "public"."golf_coach_insights" TO "authenticated";

GRANT UPDATE("metadata") ON TABLE "public"."golf_coach_insights" TO "authenticated";

GRANT UPDATE("lifecycle_state") ON TABLE "public"."golf_coach_insights" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_coach_philosophy" TO "anon";

GRANT ALL ON TABLE "public"."golf_coach_philosophy" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_coach_philosophy" TO "service_role";

GRANT ALL ON TABLE "public"."golf_coach_player_intent" TO "anon";

GRANT ALL ON TABLE "public"."golf_coach_player_intent" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_coach_player_intent" TO "service_role";

GRANT ALL ON TABLE "public"."golf_coaches" TO "anon";

GRANT ALL ON TABLE "public"."golf_coaches" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_coaches" TO "service_role";

GRANT SELECT,INSERT,MAINTAIN,UPDATE ON TABLE "public"."golf_coachhelm_action_runs" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_coachhelm_action_runs" TO "service_role";

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE "public"."golf_coachhelm_chat_conversations" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_coachhelm_chat_conversations" TO "service_role";

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE "public"."golf_coachhelm_chat_messages" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_coachhelm_chat_messages" TO "service_role";

GRANT ALL ON TABLE "public"."golf_coachhelm_coach_weights" TO "anon";

GRANT ALL ON TABLE "public"."golf_coachhelm_coach_weights" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_coachhelm_coach_weights" TO "service_role";

GRANT SELECT ON TABLE "public"."golf_coachhelm_ask_digests" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_coachhelm_ask_digests" TO "service_role";

GRANT ALL ON TABLE "public"."golf_coachhelm_llm_budget" TO "anon";

GRANT ALL ON TABLE "public"."golf_coachhelm_llm_budget" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_coachhelm_llm_budget" TO "service_role";

GRANT ALL ON TABLE "public"."golf_coachhelm_llm_calls" TO "anon";

GRANT ALL ON TABLE "public"."golf_coachhelm_llm_calls" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_coachhelm_llm_calls" TO "service_role";

GRANT SELECT ON TABLE "public"."golf_coachhelm_player_state" TO "authenticated";

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."golf_coachhelm_player_state" TO "service_role";

GRANT ALL ON TABLE "public"."golf_coachhelm_settings" TO "anon";

GRANT ALL ON TABLE "public"."golf_coachhelm_settings" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_coachhelm_settings" TO "service_role";

GRANT ALL ON TABLE "public"."golf_confidence_calibration" TO "anon";

GRANT ALL ON TABLE "public"."golf_confidence_calibration" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_confidence_calibration" TO "service_role";

GRANT SELECT,INSERT,DELETE ON TABLE "public"."golf_conversation_participants" TO "authenticated";

GRANT UPDATE("last_read_at") ON TABLE "public"."golf_conversation_participants" TO "authenticated";

GRANT UPDATE("notification_level") ON TABLE "public"."golf_conversation_participants" TO "authenticated";

GRANT UPDATE("muted_until") ON TABLE "public"."golf_conversation_participants" TO "authenticated";

GRANT UPDATE("hidden_at") ON TABLE "public"."golf_conversation_participants" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_conversation_participants" TO "service_role";

GRANT SELECT ON TABLE "public"."golf_conversation_read_marks" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_conversation_read_marks" TO "service_role";

GRANT ALL ON SEQUENCE "public"."golf_conversation_read_marks_id_seq" TO "service_role";

GRANT SELECT,INSERT,DELETE ON TABLE "public"."golf_conversations" TO "authenticated";

GRANT UPDATE("updated_at") ON TABLE "public"."golf_conversations" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_conversations" TO "service_role";

GRANT ALL ON TABLE "public"."golf_course_edit_history" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_course_edit_history" TO "service_role";

GRANT ALL ON TABLE "public"."golf_course_holes" TO "anon";

GRANT ALL ON TABLE "public"."golf_course_holes" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_course_holes" TO "service_role";

GRANT ALL ON TABLE "public"."golf_course_tee_edit_history" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_course_tee_edit_history" TO "service_role";

GRANT ALL ON TABLE "public"."golf_course_tee_holes" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_course_tee_holes" TO "service_role";

GRANT ALL ON TABLE "public"."golf_course_tees" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_course_tees" TO "service_role";

GRANT ALL ON TABLE "public"."golf_courses" TO "anon";

GRANT ALL ON TABLE "public"."golf_courses" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_courses" TO "service_role";

GRANT ALL ON TABLE "public"."golf_demo_sessions" TO "anon";

GRANT ALL ON TABLE "public"."golf_demo_sessions" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_demo_sessions" TO "service_role";

GRANT ALL ON TABLE "public"."golf_document_versions" TO "anon";

GRANT ALL ON TABLE "public"."golf_document_versions" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_document_versions" TO "service_role";

GRANT ALL ON TABLE "public"."golf_documents" TO "anon";

GRANT ALL ON TABLE "public"."golf_documents" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_documents" TO "service_role";

GRANT ALL ON TABLE "public"."golf_drills" TO "anon";

GRANT ALL ON TABLE "public"."golf_drills" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_drills" TO "service_role";

GRANT SELECT,INSERT,REFERENCES,DELETE,TRIGGER,MAINTAIN,UPDATE ON TABLE "public"."golf_event_attendance" TO "anon";

GRANT SELECT,INSERT,REFERENCES,DELETE,TRIGGER,MAINTAIN,UPDATE ON TABLE "public"."golf_event_attendance" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_event_attendance" TO "service_role";

GRANT SELECT,INSERT,REFERENCES,DELETE,TRIGGER,MAINTAIN,UPDATE ON TABLE "public"."golf_event_documents" TO "anon";

GRANT SELECT,INSERT,REFERENCES,DELETE,TRIGGER,MAINTAIN,UPDATE ON TABLE "public"."golf_event_documents" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_event_documents" TO "service_role";

GRANT SELECT,INSERT,REFERENCES,DELETE,TRIGGER,MAINTAIN,UPDATE ON TABLE "public"."golf_events" TO "anon";

GRANT SELECT,INSERT,REFERENCES,DELETE,TRIGGER,MAINTAIN,UPDATE ON TABLE "public"."golf_events" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_events" TO "service_role";

GRANT SELECT,INSERT ON TABLE "public"."golf_focus_area_criteria" TO "authenticated";

GRANT UPDATE("met") ON TABLE "public"."golf_focus_area_criteria" TO "authenticated";

GRANT UPDATE("met_at") ON TABLE "public"."golf_focus_area_criteria" TO "authenticated";

GRANT UPDATE("updated_at") ON TABLE "public"."golf_focus_area_criteria" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_focus_area_criteria" TO "service_role";

GRANT SELECT,INSERT ON TABLE "public"."golf_focus_area_practice_sessions" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_focus_area_practice_sessions" TO "service_role";

GRANT ALL ON TABLE "public"."golf_global_patterns" TO "anon";

GRANT ALL ON TABLE "public"."golf_global_patterns" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_global_patterns" TO "service_role";

GRANT ALL ON TABLE "public"."golf_goal_suggestions" TO "anon";

GRANT ALL ON TABLE "public"."golf_goal_suggestions" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_goal_suggestions" TO "service_role";

GRANT ALL ON TABLE "public"."golf_goals" TO "anon";

GRANT ALL ON TABLE "public"."golf_goals" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_goals" TO "service_role";

GRANT ALL ON TABLE "public"."golf_holes" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_holes" TO "service_role";

GRANT ALL ON TABLE "public"."golf_ingest_connections" TO "anon";

GRANT ALL ON TABLE "public"."golf_ingest_connections" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_ingest_connections" TO "service_role";

GRANT ALL ON TABLE "public"."golf_ingest_sync_log" TO "anon";

GRANT ALL ON TABLE "public"."golf_ingest_sync_log" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_ingest_sync_log" TO "service_role";

GRANT ALL ON TABLE "public"."golf_insight_action" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_insight_action" TO "service_role";

GRANT ALL ON TABLE "public"."golf_insight_drill_attachments" TO "anon";

GRANT ALL ON TABLE "public"."golf_insight_drill_attachments" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_insight_drill_attachments" TO "service_role";

GRANT ALL ON TABLE "public"."golf_insight_effectiveness" TO "anon";

GRANT ALL ON TABLE "public"."golf_insight_effectiveness" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_insight_effectiveness" TO "service_role";

GRANT ALL ON TABLE "public"."golf_insight_exposure" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_insight_exposure" TO "service_role";

GRANT ALL ON TABLE "public"."golf_insight_generation_log" TO "anon";

GRANT ALL ON TABLE "public"."golf_insight_generation_log" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_insight_generation_log" TO "service_role";

GRANT ALL ON TABLE "public"."golf_insight_outcome" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_insight_outcome" TO "service_role";

GRANT ALL ON TABLE "public"."golf_insight_outcome_attribution" TO "anon";

GRANT ALL ON TABLE "public"."golf_insight_outcome_attribution" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_insight_outcome_attribution" TO "service_role";

GRANT ALL ON TABLE "public"."golf_insight_player_feedback" TO "anon";

GRANT ALL ON TABLE "public"."golf_insight_player_feedback" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_insight_player_feedback" TO "service_role";

GRANT ALL ON TABLE "public"."golf_learned_behavior" TO "anon";

GRANT ALL ON TABLE "public"."golf_learned_behavior" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_learned_behavior" TO "service_role";

GRANT ALL ON TABLE "public"."golf_message_attachments" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_message_attachments" TO "service_role";

GRANT ALL ON TABLE "public"."golf_message_mentions" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_message_mentions" TO "service_role";

GRANT ALL ON TABLE "public"."golf_message_reactions" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_message_reactions" TO "service_role";

GRANT ALL ON TABLE "public"."golf_message_responses" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_message_responses" TO "service_role";

GRANT SELECT,INSERT,DELETE ON TABLE "public"."golf_messages" TO "authenticated";

GRANT UPDATE("content") ON TABLE "public"."golf_messages" TO "authenticated";

GRANT UPDATE("edited_at") ON TABLE "public"."golf_messages" TO "authenticated";

GRANT UPDATE("is_deleted") ON TABLE "public"."golf_messages" TO "authenticated";

GRANT UPDATE("payload") ON TABLE "public"."golf_messages" TO "authenticated";

GRANT UPDATE("has_attachments") ON TABLE "public"."golf_messages" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_messages" TO "service_role";

GRANT ALL ON TABLE "public"."golf_metrics" TO "anon";

GRANT ALL ON TABLE "public"."golf_metrics" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_metrics" TO "service_role";

GRANT ALL ON TABLE "public"."golf_patterns_v2" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_patterns_v2" TO "service_role";

GRANT ALL ON TABLE "public"."golf_pga_standards" TO "anon";

GRANT ALL ON TABLE "public"."golf_pga_standards" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_pga_standards" TO "service_role";

GRANT ALL ON TABLE "public"."golf_platform_metrics_daily" TO "anon";

GRANT ALL ON TABLE "public"."golf_platform_metrics_daily" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_platform_metrics_daily" TO "service_role";

GRANT ALL ON TABLE "public"."golf_player_classes" TO "anon";

GRANT ALL ON TABLE "public"."golf_player_classes" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_player_classes" TO "service_role";

GRANT ALL ON TABLE "public"."golf_player_courses" TO "anon";

GRANT ALL ON TABLE "public"."golf_player_courses" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_player_courses" TO "service_role";

GRANT ALL ON TABLE "public"."golf_player_focus_areas" TO "anon";

GRANT ALL ON TABLE "public"."golf_player_focus_areas" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_player_focus_areas" TO "service_role";

GRANT ALL ON TABLE "public"."golf_player_genome" TO "anon";

GRANT ALL ON TABLE "public"."golf_player_genome" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_player_genome" TO "service_role";

GRANT ALL ON TABLE "public"."golf_player_notification_state" TO "anon";

GRANT ALL ON TABLE "public"."golf_player_notification_state" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_player_notification_state" TO "service_role";

GRANT ALL ON TABLE "public"."golf_player_standing" TO "anon";

GRANT ALL ON TABLE "public"."golf_player_standing" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_player_standing" TO "service_role";

GRANT ALL ON TABLE public.golf_player_standing_season TO "service_role";

GRANT ALL ON TABLE public.golf_standing_refresh_queue TO "service_role";

GRANT ALL ON TABLE "public"."golf_player_stats_cache" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_player_stats_cache" TO "service_role";

GRANT ALL ON TABLE "public"."golf_players" TO "anon";

GRANT ALL ON TABLE "public"."golf_players" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_players" TO "service_role";

GRANT ALL ON TABLE "public"."golf_practice_sessions" TO "anon";

GRANT ALL ON TABLE "public"."golf_practice_sessions" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_practice_sessions" TO "service_role";

GRANT ALL ON TABLE "public"."golf_prediction_model_performance" TO "anon";

GRANT ALL ON TABLE "public"."golf_prediction_model_performance" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_prediction_model_performance" TO "service_role";

GRANT ALL ON TABLE "public"."golf_prediction_validations" TO "anon";

GRANT ALL ON TABLE "public"."golf_prediction_validations" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_prediction_validations" TO "service_role";

GRANT ALL ON TABLE "public"."golf_predictions" TO "anon";

GRANT ALL ON TABLE "public"."golf_predictions" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_predictions" TO "service_role";

GRANT ALL ON TABLE "public"."golf_qualifier_entries" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_qualifier_entries" TO "service_role";

REVOKE ALL ON TABLE "public"."golf_qualifier_entry_reasons" FROM "anon", "authenticated";

GRANT SELECT ON TABLE "public"."golf_qualifier_entry_reasons" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_qualifier_entry_reasons" TO "service_role";

GRANT ALL ON TABLE "public"."golf_qualifier_round_courses" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_qualifier_round_courses" TO "service_role";

REVOKE ALL ON TABLE "public"."golf_qualifier_score_corrections" FROM "anon", "authenticated";

GRANT SELECT ON TABLE "public"."golf_qualifier_score_corrections" TO "authenticated";

-- id and corrected_at are the server's: a writer can't pick which wins.
GRANT INSERT ("qualifier_id", "team_id", "player_id", "round_number", "previous_total", "total_score", "score_to_par", "note", "corrected_by") ON TABLE "public"."golf_qualifier_score_corrections" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_qualifier_score_corrections" TO "service_role";

GRANT INSERT, UPDATE, DELETE, REFERENCES, TRIGGER, TRUNCATE ON TABLE "public"."golf_qualifier_selections" TO "authenticated";

-- D-35: every column but coach_reasoning; coaches read it through golf_qualifier_selection_reasons().
GRANT SELECT ("qualifier_id", "player_id", "selection_type", "selected_at", "selected_by_user_id") ON TABLE "public"."golf_qualifier_selections" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_qualifier_selections" TO "service_role";

GRANT ALL ON TABLE "public"."golf_qualifiers" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_qualifiers" TO "service_role";

GRANT ALL ON TABLE "public"."golf_recruit_documents" TO "anon";

GRANT ALL ON TABLE "public"."golf_recruit_documents" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_recruit_documents" TO "service_role";

GRANT ALL ON TABLE "public"."golf_recruits" TO "anon";

GRANT ALL ON TABLE "public"."golf_recruits" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_recruits" TO "service_role";

GRANT ALL ON TABLE "public"."golf_review_events" TO "anon";

GRANT ALL ON TABLE "public"."golf_review_events" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_review_events" TO "service_role";

GRANT SELECT ON TABLE "public"."golf_round_live" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_round_live" TO "service_role";

GRANT SELECT,INSERT,UPDATE ON TABLE "public"."golf_round_live_prefs" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_round_live_prefs" TO "service_role";

GRANT SELECT,USAGE ON SEQUENCE "public"."golf_round_live_seq" TO "service_role";

GRANT ALL ON TABLE "public"."golf_round_recap_locks" TO "service_role";

GRANT SELECT ON TABLE "public"."golf_round_recap_provenance" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_round_recap_provenance" TO "service_role";

GRANT ALL ON TABLE "public"."golf_round_reviews" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_round_reviews" TO "service_role";

GRANT UPDATE("updated_at") ON TABLE "public"."golf_round_reviews" TO "authenticated";

GRANT UPDATE("player_viewed_at") ON TABLE "public"."golf_round_reviews" TO "authenticated";

GRANT UPDATE("player_acknowledged_at") ON TABLE "public"."golf_round_reviews" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_round_stats_cache" TO "anon";

GRANT ALL ON TABLE "public"."golf_round_stats_cache" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_round_stats_cache" TO "service_role";

GRANT ALL ON TABLE "public"."golf_rounds" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_rounds" TO "service_role";

GRANT UPDATE("player_id") ON TABLE "public"."golf_rounds" TO "authenticated";

GRANT UPDATE("team_id") ON TABLE "public"."golf_rounds" TO "authenticated";

GRANT UPDATE("course_id") ON TABLE "public"."golf_rounds" TO "authenticated";

GRANT UPDATE("course_name") ON TABLE "public"."golf_rounds" TO "authenticated";

GRANT UPDATE("course_city") ON TABLE "public"."golf_rounds" TO "authenticated";

GRANT UPDATE("course_state") ON TABLE "public"."golf_rounds" TO "authenticated";

GRANT UPDATE("course_rating") ON TABLE "public"."golf_rounds" TO "authenticated";

GRANT UPDATE("course_slope") ON TABLE "public"."golf_rounds" TO "authenticated";

GRANT UPDATE("tees_played") ON TABLE "public"."golf_rounds" TO "authenticated";

GRANT UPDATE("round_date") ON TABLE "public"."golf_rounds" TO "authenticated";

GRANT UPDATE("round_type") ON TABLE "public"."golf_rounds" TO "authenticated";

GRANT UPDATE("holes_played") ON TABLE "public"."golf_rounds" TO "authenticated";

GRANT UPDATE("total_score") ON TABLE "public"."golf_rounds" TO "authenticated";

GRANT UPDATE("front_nine") ON TABLE "public"."golf_rounds" TO "authenticated";

GRANT UPDATE("back_nine") ON TABLE "public"."golf_rounds" TO "authenticated";

GRANT UPDATE("score_to_par") ON TABLE "public"."golf_rounds" TO "authenticated";

GRANT UPDATE("status") ON TABLE "public"."golf_rounds" TO "authenticated";

GRANT UPDATE("current_hole") ON TABLE "public"."golf_rounds" TO "authenticated";

GRANT UPDATE("total_putts") ON TABLE "public"."golf_rounds" TO "authenticated";

GRANT UPDATE("total_fairways_hit") ON TABLE "public"."golf_rounds" TO "authenticated";

GRANT UPDATE("total_fairways") ON TABLE "public"."golf_rounds" TO "authenticated";

GRANT UPDATE("total_gir") ON TABLE "public"."golf_rounds" TO "authenticated";

GRANT UPDATE("total_gir_possible") ON TABLE "public"."golf_rounds" TO "authenticated";

GRANT UPDATE("weather_conditions") ON TABLE "public"."golf_rounds" TO "authenticated";

GRANT UPDATE("notes") ON TABLE "public"."golf_rounds" TO "authenticated";

GRANT UPDATE("updated_at") ON TABLE "public"."golf_rounds" TO "authenticated";

GRANT UPDATE("qualifier_id") ON TABLE "public"."golf_rounds" TO "authenticated";

GRANT UPDATE("qualifier_round_number") ON TABLE "public"."golf_rounds" TO "authenticated";

GRANT UPDATE("draft_data") ON TABLE "public"."golf_rounds" TO "authenticated";

GRANT UPDATE("total_penalties") ON TABLE "public"."golf_rounds" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_shots" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_shots" TO "service_role";

GRANT ALL ON TABLE "public"."golf_staff_invite_codes" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_staff_invite_codes" TO "service_role";

GRANT ALL ON TABLE "public"."golf_staff_invite_redemptions" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_staff_invite_redemptions" TO "service_role";

GRANT ALL ON TABLE "public"."golf_task_assignments" TO "anon";

GRANT ALL ON TABLE "public"."golf_task_assignments" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_task_assignments" TO "service_role";

GRANT ALL ON TABLE "public"."golf_task_reminders" TO "anon";

GRANT ALL ON TABLE "public"."golf_task_reminders" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_task_reminders" TO "service_role";

GRANT ALL ON TABLE "public"."golf_task_templates" TO "anon";

GRANT ALL ON TABLE "public"."golf_task_templates" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_task_templates" TO "service_role";

GRANT ALL ON TABLE "public"."golf_tasks" TO "anon";

GRANT ALL ON TABLE "public"."golf_tasks" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_tasks" TO "service_role";

GRANT ALL ON TABLE "public"."golf_team_coach_staff" TO "anon";

GRANT ALL ON TABLE "public"."golf_team_coach_staff" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_team_coach_staff" TO "service_role";

GRANT ALL ON TABLE "public"."golf_team_coachhelm_settings" TO "anon";

GRANT ALL ON TABLE "public"."golf_team_coachhelm_settings" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_team_coachhelm_settings" TO "service_role";

GRANT ALL ON TABLE "public"."golf_team_join_requests" TO "anon";

GRANT ALL ON TABLE "public"."golf_team_join_requests" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_team_join_requests" TO "service_role";

GRANT ALL ON TABLE "public"."golf_team_members" TO "anon";

GRANT ALL ON TABLE "public"."golf_team_members" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_team_members" TO "service_role";

GRANT ALL ON TABLE "public"."golf_team_saved_courses" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_team_saved_courses" TO "service_role";

GRANT ALL ON TABLE "public"."golf_team_settings" TO "anon";

GRANT ALL ON TABLE "public"."golf_team_settings" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_team_settings" TO "service_role";

GRANT ALL ON TABLE "public"."golf_teams" TO "anon";

GRANT ALL ON TABLE "public"."golf_teams" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_teams" TO "service_role";

GRANT ALL ON TABLE "public"."golf_travel_budgets" TO "anon";

GRANT ALL ON TABLE "public"."golf_travel_budgets" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_travel_budgets" TO "service_role";

GRANT ALL ON TABLE "public"."golf_travel_expenses" TO "anon";

GRANT ALL ON TABLE "public"."golf_travel_expenses" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_travel_expenses" TO "service_role";

GRANT ALL ON TABLE "public"."golf_travel_itineraries" TO "anon";

GRANT ALL ON TABLE "public"."golf_travel_itineraries" TO "authenticated";

GRANT ALL ON TABLE "public"."golf_travel_itineraries" TO "service_role";

GRANT ALL ON TABLE "public"."putt_details" TO "authenticated";

GRANT ALL ON TABLE "public"."putt_details" TO "service_role";

-- P016 Tournaments: held migrations 20261024100000 (tables), 100100 (RLS)
-- and 100200 (RPCs, lineup guard), WRITTEN — HOLD — NOT APPLIED in production.
-- Generated 2026-10-25 by pg_dump of the three files applied in order to a
-- scratch Postgres 16 (docs/clubhouse/held/data/tournaments.md).

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."golf_saved_comparisons" TO "authenticated";
GRANT ALL ON TABLE "public"."golf_saved_comparisons" TO "service_role";

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."golf_team_seasons" TO "authenticated";
GRANT ALL ON TABLE "public"."golf_team_seasons" TO "service_role";

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."golf_tournament_advice_givers" TO "authenticated";
GRANT ALL ON TABLE "public"."golf_tournament_advice_givers" TO "service_role";

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."golf_tournament_coach_presence" TO "authenticated";
GRANT ALL ON TABLE "public"."golf_tournament_coach_presence" TO "service_role";

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."golf_tournament_entries" TO "authenticated";
GRANT ALL ON TABLE "public"."golf_tournament_entries" TO "service_role";

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."golf_tournament_entry_notes" TO "authenticated";
GRANT ALL ON TABLE "public"."golf_tournament_entry_notes" TO "service_role";

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."golf_tournament_field_scores" TO "authenticated";
GRANT ALL ON TABLE "public"."golf_tournament_field_scores" TO "service_role";

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."golf_tournament_field_teams" TO "authenticated";
GRANT ALL ON TABLE "public"."golf_tournament_field_teams" TO "service_role";

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."golf_tournament_link_dismissals" TO "authenticated";
GRANT ALL ON TABLE "public"."golf_tournament_link_dismissals" TO "service_role";

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."golf_tournament_player_notes" TO "authenticated";
GRANT ALL ON TABLE "public"."golf_tournament_player_notes" TO "service_role";

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."golf_tournament_player_rounds" TO "authenticated";
GRANT ALL ON TABLE "public"."golf_tournament_player_rounds" TO "service_role";

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."golf_tournament_reflections" TO "authenticated";
GRANT ALL ON TABLE "public"."golf_tournament_reflections" TO "service_role";

GRANT SELECT,INSERT ON TABLE "public"."golf_tournament_result_marks" TO "authenticated";
GRANT ALL ON TABLE "public"."golf_tournament_result_marks" TO "service_role";

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."golf_tournament_reviews" TO "authenticated";
GRANT ALL ON TABLE "public"."golf_tournament_reviews" TO "service_role";

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."golf_tournament_round_lineups" TO "authenticated";
GRANT ALL ON TABLE "public"."golf_tournament_round_lineups" TO "service_role";

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."golf_tournament_rounds" TO "authenticated";
GRANT ALL ON TABLE "public"."golf_tournament_rounds" TO "service_role";

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."golf_tournaments" TO "authenticated";
GRANT ALL ON TABLE "public"."golf_tournaments" TO "service_role";


--
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."golf_team_terms" TO "authenticated";
GRANT ALL ON TABLE "public"."golf_team_terms" TO "service_role";

GRANT SELECT,INSERT,UPDATE ON TABLE "public"."golf_player_class_settings" TO "authenticated";
GRANT ALL ON TABLE "public"."golf_player_class_settings" TO "service_role";

GRANT SELECT,INSERT,DELETE ON TABLE "public"."golf_class_exceptions" TO "authenticated";
GRANT ALL ON TABLE "public"."golf_class_exceptions" TO "service_role";

GRANT SELECT ON TABLE "public"."golf_push_holds" TO "authenticated";
GRANT ALL ON TABLE "public"."golf_push_holds" TO "service_role";

GRANT ALL ON TABLE "public"."golf_push_hold_heartbeat" TO "service_role";

GRANT ALL ON TABLE "public"."golf_class_hold_dirty" TO "service_role";

-- Messages v2 package M, M5 (HELD 20261031150000)
GRANT SELECT ON TABLE "public"."golf_conversation_pins" TO "authenticated";
GRANT ALL ON TABLE "public"."golf_conversation_pins" TO "service_role";

-- Ask level comparison (HELD 20261108100000): the division cohort
GRANT SELECT ON TABLE "public"."golf_division_cohort" TO "authenticated";
GRANT ALL ON TABLE "public"."golf_division_cohort" TO "service_role";

REVOKE ALL ON TABLE "public"."golf_tournament_score_notes" FROM "anon";
GRANT ALL ON TABLE "public"."golf_tournament_score_notes" TO "authenticated";
GRANT ALL ON TABLE "public"."golf_tournament_score_notes" TO "service_role";
REVOKE ALL ON TABLE "public"."golf_practice_plan_line_done" FROM "anon", "authenticated";
GRANT SELECT ON TABLE "public"."golf_practice_plan_line_done" TO "authenticated";
GRANT ALL ON TABLE "public"."golf_practice_plan_line_done" TO "service_role";

REVOKE ALL ON TABLE "public"."golf_practice_drill_results" FROM "anon", "authenticated";
GRANT SELECT,DELETE ON TABLE "public"."golf_practice_drill_results" TO "authenticated";
GRANT ALL ON TABLE "public"."golf_practice_drill_results" TO "service_role";

-- CoachHelm Ask measure (HELD 20261211120000).
REVOKE ALL ON TABLE "public"."golf_coachhelm_chat_feedback" FROM "anon";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."golf_coachhelm_chat_feedback" TO "authenticated";
GRANT ALL ON TABLE "public"."golf_coachhelm_chat_feedback" TO "service_role";

REVOKE ALL ON TABLE "public"."golf_content_reports" FROM "anon";
REVOKE ALL ON TABLE "public"."golf_content_reports" FROM "authenticated";
GRANT SELECT ON TABLE "public"."golf_content_reports" TO "authenticated";
GRANT UPDATE("status", "resolved_at", "resolved_by") ON TABLE "public"."golf_content_reports" TO "authenticated";
GRANT ALL ON TABLE "public"."golf_content_reports" TO "service_role";

REVOKE ALL ON TABLE "public"."golf_user_blocks" FROM "anon";
REVOKE ALL ON TABLE "public"."golf_user_blocks" FROM "authenticated";
GRANT SELECT,DELETE ON TABLE "public"."golf_user_blocks" TO "authenticated";
GRANT ALL ON TABLE "public"."golf_user_blocks" TO "service_role";

-- Trip travelers (HELD 20261223080100).
REVOKE ALL ON TABLE "public"."golf_trip_travelers" FROM "anon", "authenticated";
GRANT SELECT,INSERT,DELETE ON TABLE "public"."golf_trip_travelers" TO "authenticated";
GRANT ALL ON TABLE "public"."golf_trip_travelers" TO "service_role";

-- From 20261223090000_golf_account_suspensions.sql (HELD)
REVOKE ALL ON public.golf_account_suspensions FROM public, anon, authenticated;

GRANT SELECT ON public.golf_account_suspensions TO authenticated;

GRANT ALL ON public.golf_account_suspensions TO service_role;

-- From 20261223090200_golf_mark_unread_on_seat.sql (HELD)
GRANT UPDATE (marked_unread_at) ON public.golf_conversation_participants TO authenticated;

-- From 20261223090400_golf_message_edit_window.sql (HELD)
REVOKE ALL ON public.golf_message_edits FROM public, anon, authenticated;

GRANT SELECT ON public.golf_message_edits TO authenticated;

GRANT ALL ON public.golf_message_edits TO service_role;

-- From 20261223090500_golf_group_departures.sql (HELD)
REVOKE ALL ON public.golf_conversation_departures FROM public, anon, authenticated;

GRANT SELECT ON public.golf_conversation_departures TO authenticated;

GRANT ALL ON public.golf_conversation_departures TO service_role;

-- Course names (HELD 20261223160000).
REVOKE ALL ON TABLE "public"."golf_course_same_names" FROM "anon", "authenticated";
GRANT SELECT,INSERT,DELETE ON TABLE "public"."golf_course_same_names" TO "authenticated";
GRANT ALL ON TABLE "public"."golf_course_same_names" TO "service_role";

-- Round corrections (HELD 20261223170000).
REVOKE ALL ON TABLE "public"."golf_round_corrections" FROM "anon", "authenticated";
GRANT SELECT ON TABLE "public"."golf_round_corrections" TO "authenticated";
GRANT ALL ON TABLE "public"."golf_round_corrections" TO "service_role";
