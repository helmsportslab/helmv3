REVOKE ALL ON FUNCTION "helm_private"."configure_trace_context"("p_round_data" "jsonb") FROM PUBLIC;

REVOKE ALL ON FUNCTION "helm_private"."email_pattern"("p_email" "text") FROM PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "helm_private"."golf_holes_round_live"() FROM PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "helm_private"."golf_player_forget"("p_player_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "helm_private"."golf_player_forget_on_unlink"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "helm_private"."golf_player_unlink_rules"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "helm_private"."golf_without_notes"("p_items" "jsonb") FROM PUBLIC;

REVOKE ALL ON FUNCTION "helm_private"."golf_live_broadcast"("p_topic" "text", "p_event" "text", "p_payload" "jsonb") FROM PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "helm_private"."golf_round_live_emit"("p_new" "public"."golf_round_live", "p_old_team" "uuid", "p_old_share" "text", "p_changed" "jsonb", "p_late" boolean) FROM PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "helm_private"."golf_round_live_refresh"("p_round_id" "uuid", "p_quiet" boolean) FROM PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "helm_private"."golf_round_live_touch"("p_round_id" "uuid") FROM PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "helm_private"."golf_rounds_round_live"() FROM PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "helm_private"."golf_rounds_round_live_gone"() FROM PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "helm_private"."golf_team_today"("p_team" "uuid") FROM PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "helm_private"."guard_golf_round_lifecycle"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "helm_private"."prevent_qualifier_entry_active_round_stranding"() FROM PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "helm_private"."prevent_active_team_member_deactivation"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "helm_private"."reject_completed_round_child_mutation"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "helm_private"."reject_completed_round_detail_mutation"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "helm_private"."save_round_ai_recap"("p_round_id" "uuid", "p_recap" "text", "p_actor_user_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "helm_private"."trace_checkpoint"("p_step_key" "text", "p_parent_step_key" "text", "p_phase" "text", "p_status" "text", "p_metadata" "jsonb") FROM PUBLIC;

REVOKE ALL ON FUNCTION "helm_private"."trace_exception_checkpoint"("p_round_data" "jsonb", "p_step_key" "text", "p_parent_step_key" "text", "p_sqlstate" "text", "p_message" "text") FROM PUBLIC;

REVOKE ALL ON FUNCTION "helm_private"."trace_safe_metadata"("p_metadata" "jsonb") FROM PUBLIC;

REVOKE ALL ON FUNCTION "helm_private"."log_details_hold"("p_details" "jsonb", "p_key" "text", "p_value" "text") FROM PUBLIC;

REVOKE ALL ON FUNCTION "helm_private"."log_details_without_person"("p_details" "jsonb", "p_pattern" "text") FROM PUBLIC;

REVOKE ALL ON FUNCTION "helm_private"."users_forget_in_logs"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "helm_private"."without_email"("p_text" "text", "p_pattern" "text") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."finish_account_deletion_request"("p_id" "uuid", "p_answer" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."finish_account_deletion_request"("p_id" "uuid", "p_answer" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."__admin_rollup_b_gate"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."__admin_rollup_b_gate"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."admin_auto_resolve_error_fingerprint"("p_fingerprint" "text", "p_last_seen_at" timestamp with time zone, "p_fixed_in_sha" "text", "p_note" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."admin_auto_resolve_error_fingerprint"("p_fingerprint" "text", "p_last_seen_at" timestamp with time zone, "p_fixed_in_sha" "text", "p_note" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."admin_mark_error_regressed"("p_fingerprint" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."admin_mark_error_regressed"("p_fingerprint" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."admin_resolve_error_fingerprint"("p_fingerprint" "text", "p_pr_number" integer, "p_pr_url" "text", "p_fixed_in_sha" "text", "p_note" "text", "p_last_seen_at" timestamp with time zone) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."admin_resolve_error_fingerprint"("p_fingerprint" "text", "p_pr_number" integer, "p_pr_url" "text", "p_fixed_in_sha" "text", "p_note" "text", "p_last_seen_at" timestamp with time zone) TO "authenticated";

GRANT ALL ON FUNCTION "public"."admin_resolve_error_fingerprint"("p_fingerprint" "text", "p_pr_number" integer, "p_pr_url" "text", "p_fixed_in_sha" "text", "p_note" "text", "p_last_seen_at" timestamp with time zone) TO "service_role";

REVOKE ALL ON FUNCTION "public"."admin_unresolve_error_fingerprint"("p_fingerprint" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."admin_unresolve_error_fingerprint"("p_fingerprint" "text") TO "authenticated";

GRANT ALL ON FUNCTION "public"."admin_unresolve_error_fingerprint"("p_fingerprint" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."baseball_accept_staff_invite"("p_token" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."baseball_accept_staff_invite"("p_token" "text") TO "authenticated";

GRANT ALL ON FUNCTION "public"."baseball_accept_staff_invite"("p_token" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."baseball_announcement_has_recipients"("p_announcement_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."baseball_announcement_has_recipients"("p_announcement_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."baseball_announcement_has_recipients"("p_announcement_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."baseball_announcement_is_recipient"("p_announcement_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."baseball_announcement_is_recipient"("p_announcement_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."baseball_announcement_is_recipient"("p_announcement_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."baseball_can_invite_staff"("p_team_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."baseball_can_invite_staff"("p_team_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."baseball_can_invite_staff"("p_team_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."baseball_conversation_has_other_participant"("p_conversation_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."baseball_conversation_has_other_participant"("p_conversation_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."baseball_conversation_has_other_participant"("p_conversation_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."baseball_conversation_on_my_team"("p_conversation_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."baseball_conversation_on_my_team"("p_conversation_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."baseball_conversation_on_my_team"("p_conversation_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."baseball_is_announcement_coach"("p_announcement_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."baseball_is_announcement_coach"("p_announcement_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."baseball_is_announcement_coach"("p_announcement_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."baseball_players_guard_recruiting_activated"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."baseball_players_guard_recruiting_activated"() TO "anon";

GRANT ALL ON FUNCTION "public"."baseball_players_guard_recruiting_activated"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."baseball_players_guard_recruiting_activated"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."baseball_register_for_camp"("p_camp_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."baseball_register_for_camp"("p_camp_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."baseball_register_for_camp"("p_camp_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."baseball_replace_lineup_positions"("p_lineup_id" "uuid", "p_name" "text", "p_positions" "jsonb") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."baseball_replace_lineup_positions"("p_lineup_id" "uuid", "p_name" "text", "p_positions" "jsonb") TO "authenticated";

GRANT ALL ON FUNCTION "public"."baseball_replace_lineup_positions"("p_lineup_id" "uuid", "p_name" "text", "p_positions" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."baseball_staff_has_note_capability"("p_team_id" "uuid", "p_capability" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."baseball_staff_has_note_capability"("p_team_id" "uuid", "p_capability" "text") TO "authenticated";

GRANT ALL ON FUNCTION "public"."baseball_staff_has_note_capability"("p_team_id" "uuid", "p_capability" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."bridge_baseball_coach_lifting_access"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."bridge_baseball_coach_lifting_access"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."bridge_baseball_coach_lifting_revoke_on_delete"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."bridge_baseball_coach_lifting_revoke_on_delete"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."calculate_round_strokes_gained"("p_round_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."calculate_round_strokes_gained"("p_round_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."can_delete_organization"("p_org_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."can_delete_organization"("p_org_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."can_delete_organization"("p_org_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."can_insert_baseball_team_member"("p_team_id" "uuid", "p_status" "public"."team_member_status") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."can_insert_baseball_team_member"("p_team_id" "uuid", "p_status" "public"."team_member_status") TO "authenticated";

GRANT ALL ON FUNCTION "public"."can_insert_baseball_team_member"("p_team_id" "uuid", "p_status" "public"."team_member_status") TO "service_role";

REVOKE ALL ON FUNCTION "public"."can_manage_baseball_lift_group"("p_team_id" "uuid", "p_group_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."can_manage_baseball_lift_group"("p_team_id" "uuid", "p_group_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."can_manage_baseball_lift_group"("p_team_id" "uuid", "p_group_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."can_notify_baseball_user"("p_target_user_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."can_notify_baseball_user"("p_target_user_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."can_notify_baseball_user"("p_target_user_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."can_read_golf_shot_detail"("p_shot_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."can_read_golf_shot_detail"("p_shot_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."can_read_golf_shot_detail"("p_shot_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."can_view_baseball_player"("p_player_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."can_view_baseball_player"("p_player_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."can_view_baseball_player"("p_player_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."can_view_baseball_player"("p_team_id" "uuid", "p_player_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."can_view_baseball_player"("p_team_id" "uuid", "p_player_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."can_view_baseball_player"("p_team_id" "uuid", "p_player_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."check_rate_limit_atomic"("p_key" "text", "p_window_ms" bigint, "p_max_attempts" integer, "p_block_ms" bigint) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."check_rate_limit_atomic"("p_key" "text", "p_window_ms" bigint, "p_max_attempts" integer, "p_block_ms" bigint) TO "service_role";

REVOKE ALL ON FUNCTION "public"."claim_round_recap_lock"("p_round_id" "uuid", "p_revision" integer, "p_kind" "text", "p_ttl_seconds" integer) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."claim_round_recap_lock"("p_round_id" "uuid", "p_revision" integer, "p_kind" "text", "p_ttl_seconds" integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."clear_deleted_person_from_logs"("p_request" "uuid") FROM PUBLIC, "anon", "authenticated";

GRANT ALL ON FUNCTION "public"."clear_deleted_person_from_logs"("p_request" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."coach_id_for_team"("p_team_id" "uuid", "p_user_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."coach_id_for_team"("p_team_id" "uuid", "p_user_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."coach_id_for_team"("p_team_id" "uuid", "p_user_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."coach_organization_is_claimable"("p_org_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."coach_organization_is_claimable"("p_org_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."coach_organization_is_claimable"("p_org_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."current_coach_id"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."current_coach_id"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."current_coach_id"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."current_player_id"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."current_player_id"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."current_player_id"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."extract_email_click_from_event"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."extract_email_click_from_event"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."find_baseball_player_by_email_for_roster"("p_team_id" "uuid", "p_email" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."find_baseball_player_by_email_for_roster"("p_team_id" "uuid", "p_email" "text") TO "authenticated";

GRANT ALL ON FUNCTION "public"."find_baseball_player_by_email_for_roster"("p_team_id" "uuid", "p_email" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_active_sessions"("p_user_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_active_sessions"("p_user_id" "uuid") TO "service_role";

GRANT ALL ON FUNCTION "public"."get_active_sessions"("p_user_id" "uuid") TO "authenticated";

REVOKE ALL ON FUNCTION "public"."get_admin_analytics_rollup"("p_ago7d" timestamp with time zone, "p_ago30d" timestamp with time zone, "p_ago12w" timestamp with time zone) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_admin_analytics_rollup"("p_ago7d" timestamp with time zone, "p_ago30d" timestamp with time zone, "p_ago12w" timestamp with time zone) TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_admin_analytics_rollup"("p_ago7d" timestamp with time zone, "p_ago30d" timestamp with time zone, "p_ago12w" timestamp with time zone) TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_admin_baseball_rollup"("p_ago30d" timestamp with time zone) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_admin_baseball_rollup"("p_ago30d" timestamp with time zone) TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_admin_baseball_rollup"("p_ago30d" timestamp with time zone) TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_admin_coachhelm_rollup"("p_ago7d" timestamp with time zone, "p_ago30d" timestamp with time zone, "p_ago12w" timestamp with time zone) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_admin_coachhelm_rollup"("p_ago7d" timestamp with time zone, "p_ago30d" timestamp with time zone, "p_ago12w" timestamp with time zone) TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_admin_coachhelm_rollup"("p_ago7d" timestamp with time zone, "p_ago30d" timestamp with time zone, "p_ago12w" timestamp with time zone) TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_admin_dashboard_rollup"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_admin_dashboard_rollup"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_admin_dashboard_rollup"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_admin_errors_rollup"("p_ago7d" timestamp with time zone, "p_ago24h" timestamp with time zone) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_admin_errors_rollup"("p_ago7d" timestamp with time zone, "p_ago24h" timestamp with time zone) TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_admin_errors_rollup"("p_ago7d" timestamp with time zone, "p_ago24h" timestamp with time zone) TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_admin_event_summary"("p_days_back" integer) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_admin_event_summary"("p_days_back" integer) TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_admin_event_summary"("p_days_back" integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_admin_feature_adoption_rollup"("p_ago30d" timestamp with time zone) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_admin_feature_adoption_rollup"("p_ago30d" timestamp with time zone) TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_admin_feature_adoption_rollup"("p_ago30d" timestamp with time zone) TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_admin_platform_stat_averages"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_admin_platform_stat_averages"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_admin_platform_stat_averages"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_admin_rounds_rollup"("p_today" timestamp with time zone, "p_ago24h" timestamp with time zone, "p_ago7d" timestamp with time zone, "p_ago14d" timestamp with time zone, "p_ago30d" timestamp with time zone, "p_ago60d" timestamp with time zone, "p_ago12w" timestamp with time zone) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_admin_rounds_rollup"("p_today" timestamp with time zone, "p_ago24h" timestamp with time zone, "p_ago7d" timestamp with time zone, "p_ago14d" timestamp with time zone, "p_ago30d" timestamp with time zone, "p_ago60d" timestamp with time zone, "p_ago12w" timestamp with time zone) TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_admin_rounds_rollup"("p_today" timestamp with time zone, "p_ago24h" timestamp with time zone, "p_ago7d" timestamp with time zone, "p_ago14d" timestamp with time zone, "p_ago30d" timestamp with time zone, "p_ago60d" timestamp with time zone, "p_ago12w" timestamp with time zone) TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_admin_teams_scoring_rollup"("p_ago7d" timestamp with time zone) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_admin_teams_scoring_rollup"("p_ago7d" timestamp with time zone) TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_admin_teams_scoring_rollup"("p_ago7d" timestamp with time zone) TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_admin_users_rollup"("p_ago7d" timestamp with time zone, "p_ago14d" timestamp with time zone, "p_ago30d" timestamp with time zone, "p_ago12w" timestamp with time zone) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_admin_users_rollup"("p_ago7d" timestamp with time zone, "p_ago14d" timestamp with time zone, "p_ago30d" timestamp with time zone, "p_ago12w" timestamp with time zone) TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_admin_users_rollup"("p_ago7d" timestamp with time zone, "p_ago14d" timestamp with time zone, "p_ago30d" timestamp with time zone, "p_ago12w" timestamp with time zone) TO "service_role";

GRANT ALL ON FUNCTION "public"."get_api_performance_summary"("days_back" integer) TO "anon";

GRANT ALL ON FUNCTION "public"."get_api_performance_summary"("days_back" integer) TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_api_performance_summary"("days_back" integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_audit_log_recent"("limit_count" integer) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_audit_log_recent"("limit_count" integer) TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_audit_log_recent"("limit_count" integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_baseball_conversations_with_details"("p_user_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_baseball_conversations_with_details"("p_user_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_baseball_conversations_with_details"("p_user_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_baseball_public_player_stats"("p_player_id" "uuid", "p_season_year" integer) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_baseball_public_player_stats"("p_player_id" "uuid", "p_season_year" integer) TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_baseball_public_player_stats"("p_player_id" "uuid", "p_season_year" integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_baseball_team_join_context"("p_team_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_baseball_team_join_context"("p_team_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_baseball_team_join_context"("p_team_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_coach_effectiveness_metrics"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_coach_effectiveness_metrics"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_coach_effectiveness_metrics"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_coach_today_schedule"("p_team_id" "uuid", "p_today_start" timestamp with time zone, "p_today_end" timestamp with time zone) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_coach_today_schedule"("p_team_id" "uuid", "p_today_start" timestamp with time zone, "p_today_end" timestamp with time zone) TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_coach_today_schedule"("p_team_id" "uuid", "p_today_start" timestamp with time zone, "p_today_end" timestamp with time zone) TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_crm_click_destinations"("p_window" "text", "p_limit" integer) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_crm_click_destinations"("p_window" "text", "p_limit" integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_crm_coach_email_events"("p_coach_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_crm_coach_email_events"("p_coach_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_crm_coach_stage_history"("p_coach_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_crm_coach_stage_history"("p_coach_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_crm_coach_stage_history"("p_coach_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_crm_email_stats"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_crm_email_stats"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_crm_email_stats"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_crm_email_stats_detailed"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_crm_email_stats_detailed"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_crm_events_in_range"("p_start" timestamp with time zone, "p_end" timestamp with time zone) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_crm_events_in_range"("p_start" timestamp with time zone, "p_end" timestamp with time zone) TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_crm_events_in_range"("p_start" timestamp with time zone, "p_end" timestamp with time zone) TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_crm_coach_signs"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_crm_coach_signs"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_ai_consent_of"("p_user_ids" "uuid"[]) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."golf_ai_consent_of"("p_user_ids" "uuid"[]) TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_crm_email_results"("p_since" timestamp with time zone) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_crm_email_results"("p_since" timestamp with time zone) TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_crm_meeting_path"("p_since" timestamp with time zone) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_crm_meeting_path"("p_since" timestamp with time zone) TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_crm_funnel"("p_window" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_crm_funnel"("p_window" "text") TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_crm_funnel"("p_window" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_crm_stage_ages"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_crm_stage_ages"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_crm_stage_ages"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_crm_template_performance"("p_window" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_crm_template_performance"("p_window" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_crm_time_to_open"("p_window" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_crm_time_to_open"("p_window" "text") TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_crm_time_to_open"("p_window" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."crm_school_key"("name" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."crm_school_key"("name" "text") TO "authenticated";

GRANT ALL ON FUNCTION "public"."crm_school_key"("name" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."crm_contact_log_touch_coach"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."crm_contact_log_touch_coach"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."crm_decide_coach_proposals"("p_ids" "uuid"[], "p_approve" boolean) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."crm_decide_coach_proposals"("p_ids" "uuid"[], "p_approve" boolean) TO "authenticated";

REVOKE ALL ON FUNCTION "public"."crm_save_school_read"("p_read" "jsonb") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."crm_save_school_read"("p_read" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_crm_weekly_kpis"("p_weeks" integer) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_crm_weekly_kpis"("p_weeks" integer) TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_crm_weekly_kpis"("p_weeks" integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_current_golf_player_id"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_current_golf_player_id"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_current_golf_player_id"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_current_player_team_ids"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_current_player_team_ids"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_current_player_team_ids"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_db_telemetry"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_db_telemetry"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_db_telemetry"() TO "service_role";

GRANT ALL ON FUNCTION "public"."get_enhanced_system_health"() TO "anon";

GRANT ALL ON FUNCTION "public"."get_enhanced_system_health"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_enhanced_system_health"() TO "service_role";

GRANT ALL ON FUNCTION "public"."get_error_summary"("days_back" integer) TO "anon";

GRANT ALL ON FUNCTION "public"."get_error_summary"("days_back" integer) TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_error_summary"("days_back" integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_feature_health"("p_features" "jsonb") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_feature_health"("p_features" "jsonb") TO "service_role";

GRANT ALL ON FUNCTION "public"."get_feature_health"("p_features" "jsonb") TO "authenticated";

REVOKE ALL ON FUNCTION "public"."get_golf_conversations_with_details"("p_user_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_golf_conversations_with_details"("p_user_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_golf_conversations_with_details"("p_user_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_golf_message_attachments"("p_message_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_golf_message_attachments"("p_message_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_golf_message_attachments"("p_message_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_my_baseball_conversation_ids"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_my_baseball_conversation_ids"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_my_baseball_conversation_ids"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_my_baseball_player_id"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_my_baseball_player_id"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_my_baseball_player_id"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_my_coach_id"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_my_coach_id"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_my_coach_id"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_my_player_id"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_my_player_id"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_my_player_id"() TO "service_role";

GRANT ALL ON FUNCTION "public"."get_onboarding_funnel_analysis"() TO "anon";

GRANT ALL ON FUNCTION "public"."get_onboarding_funnel_analysis"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_onboarding_funnel_analysis"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_pending_task_reminders"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_pending_task_reminders"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_platform_health_stats"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_platform_health_stats"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_platform_health_stats"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_player_hub_announcements"("p_team_id" "uuid", "p_player_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_player_hub_announcements"("p_team_id" "uuid", "p_player_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_player_hub_announcements"("p_team_id" "uuid", "p_player_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_player_hub_events"("p_team_id" "uuid", "p_player_id" "uuid", "p_since" timestamp with time zone) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_player_hub_events"("p_team_id" "uuid", "p_player_id" "uuid", "p_since" timestamp with time zone) TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_player_hub_events"("p_team_id" "uuid", "p_player_id" "uuid", "p_since" timestamp with time zone) TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_player_stats_summary"("p_player_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_player_stats_summary"("p_player_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_player_stats_summary"("p_player_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_qualifier_leaderboard"("qualifier_uuid" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_qualifier_leaderboard"("qualifier_uuid" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_qualifier_leaderboard"("qualifier_uuid" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_resend_activity_stats"("p_window" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_resend_activity_stats"("p_window" "text") TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_resend_activity_stats"("p_window" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_resend_domain_breakdown"("p_window" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_resend_domain_breakdown"("p_window" "text") TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_resend_domain_breakdown"("p_window" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_shot_data_quality"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_shot_data_quality"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_shot_data_quality"() TO "service_role";

GRANT ALL ON FUNCTION "public"."get_team_health_dashboard"() TO "anon";

GRANT ALL ON FUNCTION "public"."get_team_health_dashboard"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_team_health_dashboard"() TO "service_role";

GRANT ALL ON FUNCTION "public"."get_user_engagement_summary"("time_range_days" integer) TO "anon";

GRANT ALL ON FUNCTION "public"."get_user_engagement_summary"("time_range_days" integer) TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_user_engagement_summary"("time_range_days" integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_user_golf_organization_id"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_user_golf_organization_id"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_user_golf_organization_id"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_user_golf_team_ids"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_user_golf_team_ids"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_user_golf_team_ids"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_user_last_active"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_user_last_active"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_users_with_auth"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."get_users_with_auth"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."get_users_with_auth"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_announcement_addressed_to_me"("p_announcement_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."golf_announcement_addressed_to_me"("p_announcement_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."golf_announcement_addressed_to_me"("p_announcement_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_conversation_created_by_me"("p_conversation_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."golf_conversation_created_by_me"("p_conversation_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."golf_conversation_created_by_me"("p_conversation_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_conversation_has_me"("p_conversation_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."golf_conversation_has_me"("p_conversation_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."golf_conversation_has_me"("p_conversation_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_conversation_has_other_participant"("p_conversation_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."golf_conversation_has_other_participant"("p_conversation_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."golf_conversation_has_other_participant"("p_conversation_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_conversation_on_my_team"("p_conversation_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."golf_conversation_on_my_team"("p_conversation_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."golf_conversation_on_my_team"("p_conversation_id" "uuid") TO "service_role";

GRANT ALL ON FUNCTION "public"."golf_courses_set_normalized_name"() TO "anon";

GRANT ALL ON FUNCTION "public"."golf_courses_set_normalized_name"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."golf_courses_set_normalized_name"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_event_documents_assert_same_team"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."golf_event_documents_assert_same_team"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_holes_recompute_round_totals_fn"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."golf_holes_recompute_round_totals_fn"() TO "service_role";

GRANT ALL ON FUNCTION "public"."golf_holes_set_gir_fn"() TO "anon";

GRANT ALL ON FUNCTION "public"."golf_holes_set_gir_fn"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."golf_holes_set_gir_fn"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_join_team_with_code"("p_code" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."golf_join_team_with_code"("p_code" "text") TO "authenticated";

GRANT ALL ON FUNCTION "public"."golf_join_team_with_code"("p_code" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_message_responses_poll_guard"() FROM PUBLIC, "anon", "authenticated";

GRANT ALL ON FUNCTION "public"."golf_message_responses_poll_guard"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_messages_poll_freeze"() FROM PUBLIC, "anon", "authenticated";

GRANT ALL ON FUNCTION "public"."golf_messages_poll_freeze"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_my_join_requests"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."golf_my_join_requests"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."golf_my_join_requests"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_normalize_name"("p" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."golf_normalize_name"("p" "text") TO "authenticated";

GRANT ALL ON FUNCTION "public"."golf_normalize_name"("p" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_organization_is_current"("p_org_id" "uuid") FROM PUBLIC, "anon";

GRANT ALL ON FUNCTION "public"."golf_organization_is_current"("p_org_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."golf_organization_is_current"("p_org_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_qualifier_board_rounds"("p_qualifier_ids" "uuid"[]) FROM PUBLIC, "anon";

GRANT EXECUTE ON FUNCTION "public"."golf_qualifier_board_rounds"("p_qualifier_ids" "uuid"[]) TO "authenticated", "service_role";

REVOKE ALL ON FUNCTION "public"."golf_qualifier_selection_reasons"("p_qualifier_id" "uuid") FROM PUBLIC, "anon";

GRANT EXECUTE ON FUNCTION "public"."golf_qualifier_selection_reasons"("p_qualifier_id" "uuid") TO "authenticated", "service_role";

REVOKE ALL ON FUNCTION "public"."golf_qualifier_corrected_scores"("p_qualifier_ids" "uuid"[]) FROM PUBLIC, "anon";

GRANT EXECUTE ON FUNCTION "public"."golf_qualifier_corrected_scores"("p_qualifier_ids" "uuid"[]) TO "authenticated", "service_role";

REVOKE ALL ON FUNCTION "public"."golf_set_qualifier_entry_status"("p_qualifier_id" "uuid", "p_player_id" "uuid", "p_status" "text", "p_reason" "text") FROM PUBLIC, "anon";

GRANT EXECUTE ON FUNCTION "public"."golf_set_qualifier_entry_status"("p_qualifier_id" "uuid", "p_player_id" "uuid", "p_status" "text", "p_reason" "text") TO "authenticated", "service_role";

REVOKE ALL ON FUNCTION "public"."golf_qualifier_entrant_names"("p_qualifier_ids" "uuid"[]) FROM PUBLIC, "anon";

GRANT EXECUTE ON FUNCTION "public"."golf_qualifier_entrant_names"("p_qualifier_ids" "uuid"[]) TO "authenticated", "service_role";

REVOKE ALL ON FUNCTION "public"."golf_player_anonymize_on_unlink"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."golf_player_anonymize_on_unlink"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."golf_player_anonymize_on_unlink"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_live_topic_allowed"("p_topic" "text") FROM PUBLIC, "anon", "authenticated";

GRANT ALL ON FUNCTION "public"."golf_live_topic_allowed"("p_topic" "text") TO "authenticated";

GRANT ALL ON FUNCTION "public"."golf_live_topic_allowed"("p_topic" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_live_viewer_on_course"("p_team" "uuid") FROM PUBLIC, "anon", "authenticated";

GRANT ALL ON FUNCTION "public"."golf_live_viewer_on_course"("p_team" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."golf_live_viewer_on_course"("p_team" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_round_live_set_next_share"("p_share" "text", "p_remember" boolean) FROM PUBLIC, "anon", "authenticated";

GRANT ALL ON FUNCTION "public"."golf_round_live_set_next_share"("p_share" "text", "p_remember" boolean) TO "authenticated";

GRANT ALL ON FUNCTION "public"."golf_round_live_set_next_share"("p_share" "text", "p_remember" boolean) TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_round_live_set_share"("p_round_id" "uuid", "p_share" "text", "p_remember" boolean) FROM PUBLIC, "anon", "authenticated";

GRANT ALL ON FUNCTION "public"."golf_round_live_set_share"("p_round_id" "uuid", "p_share" "text", "p_remember" boolean) TO "authenticated";

GRANT ALL ON FUNCTION "public"."golf_round_live_set_share"("p_round_id" "uuid", "p_share" "text", "p_remember" boolean) TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_readable_round_ids"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."golf_readable_round_ids"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."golf_readable_round_ids"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_shot_detail_round_ids"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."golf_shot_detail_round_ids"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."golf_shot_detail_round_ids"() TO "service_role";

GRANT ALL ON FUNCTION "public"."golf_recruit_documents_assert_same_team"() TO "anon";

GRANT ALL ON FUNCTION "public"."golf_recruit_documents_assert_same_team"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."golf_recruit_documents_assert_same_team"() TO "service_role";

GRANT ALL ON FUNCTION "public"."golf_recruit_documents_touch_updated_at"() TO "anon";

GRANT ALL ON FUNCTION "public"."golf_recruit_documents_touch_updated_at"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."golf_recruit_documents_touch_updated_at"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_teammate_round_totals"("p_round_ids" "uuid"[]) FROM PUBLIC, "anon";

GRANT EXECUTE ON FUNCTION "public"."golf_teammate_round_totals"("p_round_ids" "uuid"[]) TO "authenticated", "service_role";

REVOKE ALL ON FUNCTION "public"."golf_team_by_join_code"("p_code" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."golf_team_by_join_code"("p_code" "text") TO "authenticated";

GRANT ALL ON FUNCTION "public"."golf_team_by_join_code"("p_code" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."guard_baseball_team_organization_id"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."guard_baseball_team_organization_id"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."guard_baseball_team_organization_id"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."guard_coach_organization_id"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."guard_coach_organization_id"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."guard_coach_organization_id"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."guard_lifting_coach_self_update"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."guard_lifting_coach_self_update"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."guard_lifting_coach_self_update"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."guard_users_role_self_change"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."guard_users_role_self_change"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."handle_new_user"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."has_any_baseball_team_membership"("p_team_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."has_any_baseball_team_membership"("p_team_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."has_any_baseball_team_membership"("p_team_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."has_baseball_staff_capability"("p_team_id" "uuid", "p_capability" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."has_baseball_staff_capability"("p_team_id" "uuid", "p_capability" "text") TO "authenticated";

GRANT ALL ON FUNCTION "public"."has_baseball_staff_capability"("p_team_id" "uuid", "p_capability" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."heartbeat"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."heartbeat"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."heartbeat"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."helm_debug_db_health_snapshot"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."helm_debug_db_health_snapshot"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."helm_debug_db_lock_snapshot"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."helm_debug_db_lock_snapshot"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."helm_debug_db_table_snapshot"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."helm_debug_db_table_snapshot"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."helm_debug_finalize_trace"("p_trace_id" "uuid", "p_status" "text", "p_metadata" "jsonb") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."helm_debug_finalize_trace"("p_trace_id" "uuid", "p_status" "text", "p_metadata" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."helm_debug_get_trace"("p_trace_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."helm_debug_get_trace"("p_trace_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."helm_debug_list_traces"("p_limit" integer, "p_workflow" "text", "p_round_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."helm_debug_list_traces"("p_limit" integer, "p_workflow" "text", "p_round_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."helm_debug_prune"("p_retention_days" integer) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."helm_debug_prune"("p_retention_days" integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."helm_debug_prune_observability"("p_error_events_retention_days" integer, "p_health_samples_retention_days" integer, "p_stat_deltas_retention_days" integer, "p_prior_state_retention_days" integer) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."helm_debug_prune_observability"("p_error_events_retention_days" integer, "p_health_samples_retention_days" integer, "p_stat_deltas_retention_days" integer, "p_prior_state_retention_days" integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."helm_debug_read_db_error_events"("p_limit" integer, "p_since" timestamp with time zone, "p_min_severity" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."helm_debug_read_db_error_events"("p_limit" integer, "p_since" timestamp with time zone, "p_min_severity" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."helm_debug_read_db_health_history"("p_limit" integer) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."helm_debug_read_db_health_history"("p_limit" integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."helm_debug_read_db_lock_incidents"("p_limit" integer) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."helm_debug_read_db_lock_incidents"("p_limit" integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."helm_debug_read_db_platform_history"("p_limit" integer) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."helm_debug_read_db_platform_history"("p_limit" integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."helm_debug_read_db_stat_deltas"("p_regression_lookback_hours" integer) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."helm_debug_read_db_stat_deltas"("p_regression_lookback_hours" integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."helm_debug_read_db_table_health"("p_limit" integer) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."helm_debug_read_db_table_health"("p_limit" integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."helm_debug_read_jobs_health"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."helm_debug_read_jobs_health"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."helm_debug_read_observability_sizes"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."helm_debug_read_observability_sizes"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."helm_debug_record_trace_step"("p_trace_id" "uuid", "p_step_key" "text", "p_layer" "text", "p_status" "text", "p_requiredness" "text", "p_metadata" "jsonb") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."helm_debug_record_trace_step"("p_trace_id" "uuid", "p_step_key" "text", "p_layer" "text", "p_status" "text", "p_requiredness" "text", "p_metadata" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."helm_debug_start_trace"("p_trace_id" "uuid", "p_workflow" "text", "p_environment" "text", "p_metadata" "jsonb") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."helm_debug_start_trace"("p_trace_id" "uuid", "p_workflow" "text", "p_environment" "text", "p_metadata" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."helm_debug_stat_statements_snapshot"("p_limit" integer) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."helm_debug_stat_statements_snapshot"("p_limit" integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."helm_lifting_accept_invite"("p_token" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."helm_lifting_accept_invite"("p_token" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."helm_lifting_accept_invite"("p_token" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."helm_lifting_assign_team"("p_org" "uuid", "p_sport" "text", "p_team_id" "uuid", "p_team_name" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."helm_lifting_assign_team"("p_org" "uuid", "p_sport" "text", "p_team_id" "uuid", "p_team_name" "text") TO "authenticated";

GRANT ALL ON FUNCTION "public"."helm_lifting_assign_team"("p_org" "uuid", "p_sport" "text", "p_team_id" "uuid", "p_team_name" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."helm_lifting_can_edit_org"("p_org" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."helm_lifting_can_edit_org"("p_org" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."helm_lifting_can_edit_org"("p_org" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."helm_lifting_can_invite_coach"("p_org" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."helm_lifting_can_invite_coach"("p_org" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."helm_lifting_can_invite_coach"("p_org" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."helm_lifting_can_view_org"("p_org" "uuid", "p_sport" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."helm_lifting_can_view_org"("p_org" "uuid", "p_sport" "text") TO "authenticated";

GRANT ALL ON FUNCTION "public"."helm_lifting_can_view_org"("p_org" "uuid", "p_sport" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."helm_lifting_coach_for_org"("p_org" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."helm_lifting_coach_for_org"("p_org" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."helm_lifting_coach_for_org"("p_org" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."helm_lifting_is_head_coach_viewer"("p_org" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."helm_lifting_is_head_coach_viewer"("p_org" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."helm_lifting_is_head_coach_viewer"("p_org" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."helm_lifting_is_my_athlete"("p_athlete" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."helm_lifting_is_my_athlete"("p_athlete" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."helm_lifting_is_my_athlete"("p_athlete" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."helm_lifting_mark_athlete_onboarded"("p_athlete_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."helm_lifting_mark_athlete_onboarded"("p_athlete_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."helm_lifting_mark_athlete_onboarded"("p_athlete_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."helm_lifting_sync_org_athletes"("p_org" "uuid", "p_sport" "text", "p_team_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."helm_lifting_sync_org_athletes"("p_org" "uuid", "p_sport" "text", "p_team_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."helm_lifting_sync_org_athletes"("p_org" "uuid", "p_sport" "text", "p_team_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."hypopg_reset"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."hypopg_reset"() TO "anon";

GRANT ALL ON FUNCTION "public"."hypopg_reset"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."hypopg_reset"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."import_crm_competitor_research"("p_products" "jsonb", "p_proofs" "jsonb", "p_apply" boolean) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."import_crm_competitor_research"("p_products" "jsonb", "p_proofs" "jsonb", "p_apply" boolean) TO "service_role";

REVOKE ALL ON FUNCTION "public"."ingest_external_round_atomic"("p_round" "jsonb", "p_holes" "jsonb", "p_shots" "jsonb") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."ingest_external_round_atomic"("p_round" "jsonb", "p_holes" "jsonb", "p_shots" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."is_admin"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."is_admin"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."is_admin"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."is_baseball_player_recruiting_discoverable"("p_player_id" "uuid", "p_player_type" "public"."baseball_player_type", "p_activated" boolean) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."is_baseball_player_recruiting_discoverable"("p_player_id" "uuid", "p_player_type" "public"."baseball_player_type", "p_activated" boolean) TO "authenticated";

GRANT ALL ON FUNCTION "public"."is_baseball_player_recruiting_discoverable"("p_player_id" "uuid", "p_player_type" "public"."baseball_player_type", "p_activated" boolean) TO "service_role";

REVOKE ALL ON FUNCTION "public"."is_baseball_primary_coach"("p_team_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."is_baseball_primary_coach"("p_team_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."is_baseball_primary_coach"("p_team_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."is_baseball_team_coach"("team_uuid" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."is_baseball_team_coach"("team_uuid" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."is_baseball_team_coach"("team_uuid" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."is_baseball_team_coach_v2"("p_team_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."is_baseball_team_coach_v2"("p_team_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."is_baseball_team_coach_v2"("p_team_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."is_baseball_team_member"("team_uuid" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."is_baseball_team_member"("team_uuid" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."is_baseball_team_member"("team_uuid" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."is_baseball_team_member_v2"("p_team_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."is_baseball_team_member_v2"("p_team_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."is_baseball_team_member_v2"("p_team_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."is_baseball_team_player"("team_uuid" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."is_baseball_team_player"("team_uuid" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."is_baseball_team_player"("team_uuid" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."is_baseball_team_staff"("p_team_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."is_baseball_team_staff"("p_team_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."is_baseball_team_staff"("p_team_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."is_golf_coach"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."is_golf_coach"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."is_golf_coach"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."is_golf_team_coach"("team_uuid" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."is_golf_team_coach"("team_uuid" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."is_golf_team_coach"("team_uuid" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."is_golf_team_head_coach"("team_uuid" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."is_golf_team_head_coach"("team_uuid" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."is_golf_team_head_coach"("team_uuid" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."is_golf_team_player"("team_uuid" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."is_golf_team_player"("team_uuid" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."is_golf_team_player"("team_uuid" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."is_golf_team_primary_coach"("team_uuid" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."is_golf_team_primary_coach"("team_uuid" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."is_golf_team_primary_coach"("team_uuid" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."is_in_team"("team_uuid" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."is_in_team"("team_uuid" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."is_in_team"("team_uuid" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."is_super_admin"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."is_super_admin"() TO "service_role";

GRANT ALL ON FUNCTION "public"."is_super_admin"() TO "authenticated";

REVOKE ALL ON FUNCTION "public"."is_team_coach"("team_uuid" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."is_team_coach"("team_uuid" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."is_team_coach"("team_uuid" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."is_team_player"("team_uuid" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."is_team_player"("team_uuid" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."is_team_player"("team_uuid" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."is_user_on_team"("p_user_id" "uuid", "p_team_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."is_user_on_team"("p_user_id" "uuid", "p_team_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."is_user_on_team"("p_user_id" "uuid", "p_team_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."log_crm_stage_transition"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."log_crm_stage_transition"() TO "service_role";

GRANT ALL ON FUNCTION "public"."log_review_status_change"() TO "anon";

GRANT ALL ON FUNCTION "public"."log_review_status_change"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."log_review_status_change"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."mark_golf_messages_read"("p_conversation_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."mark_golf_messages_read"("p_conversation_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."mark_golf_messages_read"("p_conversation_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."mark_player_stats_stale"("p_player_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."mark_player_stats_stale"("p_player_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."mark_task_reminder_sent"("p_task_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."mark_task_reminder_sent"("p_task_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."owns_golf_shot"("p_shot_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."owns_golf_shot"("p_shot_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."owns_golf_shot"("p_shot_id" "uuid") TO "service_role";

GRANT ALL ON FUNCTION "public"."prevent_golf_qualifier_round_cap_regression"() TO "anon";

GRANT ALL ON FUNCTION "public"."prevent_golf_qualifier_round_cap_regression"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."prevent_golf_qualifier_round_cap_regression"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."prune_stale_player_standing"("p_team_ids" "uuid"[], "p_cutoff" timestamp with time zone) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."prune_stale_player_standing"("p_team_ids" "uuid"[], "p_cutoff" timestamp with time zone) TO "service_role";

REVOKE ALL ON FUNCTION "public"."recalculate_baseball_season_stats"("p_player_id" "uuid", "p_team_id" "uuid", "p_season_year" integer) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."recalculate_baseball_season_stats"("p_player_id" "uuid", "p_team_id" "uuid", "p_season_year" integer) TO "authenticated";

GRANT ALL ON FUNCTION "public"."recalculate_baseball_season_stats"("p_player_id" "uuid", "p_team_id" "uuid", "p_season_year" integer) TO "service_role";

GRANT ALL ON FUNCTION "public"."recalculate_round_strokes_gained"("p_round_id" "uuid") TO "anon";

GRANT ALL ON FUNCTION "public"."recalculate_round_strokes_gained"("p_round_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."recalculate_round_strokes_gained"("p_round_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."recalculate_team_baseball_season_stats"("p_team_id" "uuid", "p_season_year" integer) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."recalculate_team_baseball_season_stats"("p_team_id" "uuid", "p_season_year" integer) TO "authenticated";

GRANT ALL ON FUNCTION "public"."recalculate_team_baseball_season_stats"("p_team_id" "uuid", "p_season_year" integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."reclassify_golf_round"("p_round_id" "uuid", "p_round_type" "text", "p_qualifier_id" "uuid", "p_qualifier_round_number" integer) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."reclassify_golf_round"("p_round_id" "uuid", "p_round_type" "text", "p_qualifier_id" "uuid", "p_qualifier_round_number" integer) TO "authenticated";

GRANT ALL ON FUNCTION "public"."reclassify_golf_round"("p_round_id" "uuid", "p_round_type" "text", "p_qualifier_id" "uuid", "p_qualifier_round_number" integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."recompute_golf_round_totals"("p_round_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."recompute_golf_round_totals"("p_round_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."recompute_team_sg"("p_team_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."recompute_team_sg"("p_team_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."record_db_error_event"("p_service" "text", "p_environment" "text", "p_runtime" "text", "p_feature" "text", "p_action" "text", "p_operation" "text", "p_severity" "text", "p_expectedness" "text", "p_retryability" "text", "p_fingerprint" "text", "p_normalized_message" "text", "p_terminal" boolean, "p_release_sha" "text", "p_sport" "text", "p_journey" "text", "p_relation_name" "text", "p_rpc_name" "text", "p_function_name" "text", "p_bucket_class" "text", "p_error_code" "text", "p_sqlstate" "text", "p_postgrest_code" "text", "p_auth_code" "text", "p_storage_code" "text", "p_http_status" integer, "p_safe_details" "text", "p_safe_hint" "text", "p_helm_trace_id" "text", "p_sentry_trace_id" "text", "p_sentry_span_id" "text", "p_duration_ms" integer, "p_attempt" integer, "p_safe_metadata" "jsonb", "p_force_individual_row" boolean) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."record_db_error_event"("p_service" "text", "p_environment" "text", "p_runtime" "text", "p_feature" "text", "p_action" "text", "p_operation" "text", "p_severity" "text", "p_expectedness" "text", "p_retryability" "text", "p_fingerprint" "text", "p_normalized_message" "text", "p_terminal" boolean, "p_release_sha" "text", "p_sport" "text", "p_journey" "text", "p_relation_name" "text", "p_rpc_name" "text", "p_function_name" "text", "p_bucket_class" "text", "p_error_code" "text", "p_sqlstate" "text", "p_postgrest_code" "text", "p_auth_code" "text", "p_storage_code" "text", "p_http_status" integer, "p_safe_details" "text", "p_safe_hint" "text", "p_helm_trace_id" "text", "p_sentry_trace_id" "text", "p_sentry_span_id" "text", "p_duration_ms" integer, "p_attempt" integer, "p_safe_metadata" "jsonb", "p_force_individual_row" boolean) TO "service_role";

REVOKE ALL ON FUNCTION "public"."record_db_health_sample"("p_stats_reset_at" timestamp with time zone, "p_connections_total" integer, "p_connections_active" integer, "p_connections_idle_in_tx" integer, "p_connections_waiting_lock" integer, "p_connections_pct_max" numeric, "p_longest_active_ms" integer, "p_longest_idle_in_tx_ms" integer, "p_longest_lock_wait_ms" integer, "p_xact_commit" bigint, "p_xact_rollback" bigint, "p_deadlocks" bigint, "p_conflicts" bigint, "p_tup_returned" bigint, "p_tup_fetched" bigint, "p_tup_inserted" bigint, "p_tup_updated" bigint, "p_tup_deleted" bigint, "p_temp_files" bigint, "p_temp_bytes" bigint, "p_blks_read" bigint, "p_blks_hit" bigint, "p_db_size_bytes" bigint, "p_xact_commit_delta" bigint, "p_xact_rollback_delta" bigint, "p_deadlocks_delta" bigint, "p_conflicts_delta" bigint, "p_tup_returned_delta" bigint, "p_tup_fetched_delta" bigint, "p_tup_inserted_delta" bigint, "p_tup_updated_delta" bigint, "p_tup_deleted_delta" bigint, "p_temp_files_delta" bigint, "p_temp_bytes_delta" bigint, "p_blks_read_delta" bigint, "p_blks_hit_delta" bigint, "p_cache_hit_ratio" numeric, "p_collector_status" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."record_db_health_sample"("p_stats_reset_at" timestamp with time zone, "p_connections_total" integer, "p_connections_active" integer, "p_connections_idle_in_tx" integer, "p_connections_waiting_lock" integer, "p_connections_pct_max" numeric, "p_longest_active_ms" integer, "p_longest_idle_in_tx_ms" integer, "p_longest_lock_wait_ms" integer, "p_xact_commit" bigint, "p_xact_rollback" bigint, "p_deadlocks" bigint, "p_conflicts" bigint, "p_tup_returned" bigint, "p_tup_fetched" bigint, "p_tup_inserted" bigint, "p_tup_updated" bigint, "p_tup_deleted" bigint, "p_temp_files" bigint, "p_temp_bytes" bigint, "p_blks_read" bigint, "p_blks_hit" bigint, "p_db_size_bytes" bigint, "p_xact_commit_delta" bigint, "p_xact_rollback_delta" bigint, "p_deadlocks_delta" bigint, "p_conflicts_delta" bigint, "p_tup_returned_delta" bigint, "p_tup_fetched_delta" bigint, "p_tup_inserted_delta" bigint, "p_tup_updated_delta" bigint, "p_tup_deleted_delta" bigint, "p_temp_files_delta" bigint, "p_temp_bytes_delta" bigint, "p_blks_read_delta" bigint, "p_blks_hit_delta" bigint, "p_cache_hit_ratio" numeric, "p_collector_status" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."record_db_lock_incident"("p_kind" "text", "p_severity" "text", "p_role_class" "text", "p_wait_ms" integer, "p_blocked_query_class" "text", "p_blocking_query_class" "text", "p_blocked_pid_count" integer, "p_relation_name" "text", "p_feature" "text", "p_action" "text", "p_release_sha" "text", "p_helm_trace_id" "text", "p_safe_metadata" "jsonb") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."record_db_lock_incident"("p_kind" "text", "p_severity" "text", "p_role_class" "text", "p_wait_ms" integer, "p_blocked_query_class" "text", "p_blocking_query_class" "text", "p_blocked_pid_count" integer, "p_relation_name" "text", "p_feature" "text", "p_action" "text", "p_release_sha" "text", "p_helm_trace_id" "text", "p_safe_metadata" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."record_db_platform_sample"("p_db_up" smallint, "p_cpu_pct" numeric, "p_memory_pct" numeric, "p_connections_used" integer, "p_connections_max" integer, "p_pool_saturation_pct" numeric, "p_wal_or_replication_lag_seconds" numeric, "p_io_pressure" numeric, "p_db_size_bytes" bigint, "p_autovacuum_or_bloat_signal" numeric, "p_postgrest_pool_used" integer, "p_postgrest_pool_max" integer, "p_postgrest_pool_saturation_pct" numeric, "p_auth_pool_used" integer, "p_auth_pool_max" integer, "p_auth_pool_saturation_pct" numeric, "p_realtime_subscriptions" integer, "p_source_status" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."record_db_platform_sample"("p_db_up" smallint, "p_cpu_pct" numeric, "p_memory_pct" numeric, "p_connections_used" integer, "p_connections_max" integer, "p_pool_saturation_pct" numeric, "p_wal_or_replication_lag_seconds" numeric, "p_io_pressure" numeric, "p_db_size_bytes" bigint, "p_autovacuum_or_bloat_signal" numeric, "p_postgrest_pool_used" integer, "p_postgrest_pool_max" integer, "p_postgrest_pool_saturation_pct" numeric, "p_auth_pool_used" integer, "p_auth_pool_max" integer, "p_auth_pool_saturation_pct" numeric, "p_realtime_subscriptions" integer, "p_source_status" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."record_db_stat_snapshot"("p_sampled_at" timestamp with time zone, "p_stats_reset_at" timestamp with time zone, "p_delta_rows" "jsonb", "p_prior_state_rows" "jsonb") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."record_db_stat_snapshot"("p_sampled_at" timestamp with time zone, "p_stats_reset_at" timestamp with time zone, "p_delta_rows" "jsonb", "p_prior_state_rows" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."record_db_table_samples"("p_rows" "jsonb") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."record_db_table_samples"("p_rows" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."record_round_coachhelm_terminal_state"("p_round_id" "uuid", "p_analyzed_at" timestamp with time zone, "p_failed_at" timestamp with time zone, "p_failure_reason" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."record_round_coachhelm_terminal_state"("p_round_id" "uuid", "p_analyzed_at" timestamp with time zone, "p_failed_at" timestamp with time zone, "p_failure_reason" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."refresh_crm_coach_engagement"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."refresh_crm_coach_engagement"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."refresh_player_standing"("p_team_ids" "uuid"[]) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."refresh_player_standing"("p_team_ids" "uuid"[]) TO "service_role";

REVOKE ALL ON FUNCTION "public"."refresh_player_standing_round_metrics"("p_team_ids" "uuid"[]) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."refresh_player_standing_round_metrics"("p_team_ids" "uuid"[]) TO "service_role";

REVOKE ALL ON FUNCTION "public"."refresh_player_standing_shot_metrics"("p_team_ids" "uuid"[]) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."refresh_player_standing_shot_metrics"("p_team_ids" "uuid"[]) TO "service_role";

REVOKE ALL ON FUNCTION "public"."refresh_player_stats_cache"("p_player_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."refresh_player_stats_cache"("p_player_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."release_baseball_team_invitation_redemption"("p_invitation_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."release_baseball_team_invitation_redemption"("p_invitation_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."release_round_recap_lock"("p_round_id" "uuid", "p_revision" integer, "p_kind" "text", "p_holder_token" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."release_round_recap_lock"("p_round_id" "uuid", "p_revision" integer, "p_kind" "text", "p_holder_token" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."resolve_admin_event"("p_event_ids" "uuid"[]) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."resolve_admin_event"("p_event_ids" "uuid"[]) TO "service_role";

GRANT ALL ON FUNCTION "public"."resolve_admin_event"("p_event_ids" "uuid"[]) TO "authenticated";

REVOKE ALL ON FUNCTION "public"."resolve_baseball_team_by_join_code"("p_join_code" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."resolve_baseball_team_by_join_code"("p_join_code" "text") TO "authenticated";

GRANT ALL ON FUNCTION "public"."resolve_baseball_team_by_join_code"("p_join_code" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."resolve_baseball_team_invitation_by_code"("p_code" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."resolve_baseball_team_invitation_by_code"("p_code" "text") TO "authenticated";

GRANT ALL ON FUNCTION "public"."resolve_baseball_team_invitation_by_code"("p_code" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."revoke_user_sessions"("p_user_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."revoke_user_sessions"("p_user_id" "uuid") TO "service_role";

GRANT ALL ON FUNCTION "public"."revoke_user_sessions"("p_user_id" "uuid") TO "authenticated";

REVOKE ALL ON FUNCTION "public"."run_integrity_checks"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."run_integrity_checks"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."save_baseball_full_box_score"("p_game_id" "uuid", "p_batting" "jsonb", "p_pitching" "jsonb", "p_our_score" integer, "p_opponent_score" integer) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."save_baseball_full_box_score"("p_game_id" "uuid", "p_batting" "jsonb", "p_pitching" "jsonb", "p_our_score" integer, "p_opponent_score" integer) TO "authenticated";

GRANT ALL ON FUNCTION "public"."save_baseball_full_box_score"("p_game_id" "uuid", "p_batting" "jsonb", "p_pitching" "jsonb", "p_our_score" integer, "p_opponent_score" integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."save_partial_round_atomic"("p_round_id" "uuid", "p_round_data" "jsonb", "p_holes" "jsonb", "p_shots" "jsonb", "p_putt_details" "jsonb", "p_approach_details" "jsonb", "p_expected_updated_at" timestamp with time zone) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."save_partial_round_atomic"("p_round_id" "uuid", "p_round_data" "jsonb", "p_holes" "jsonb", "p_shots" "jsonb", "p_putt_details" "jsonb", "p_approach_details" "jsonb", "p_expected_updated_at" timestamp with time zone) TO "authenticated";

GRANT ALL ON FUNCTION "public"."save_partial_round_atomic"("p_round_id" "uuid", "p_round_data" "jsonb", "p_holes" "jsonb", "p_shots" "jsonb", "p_putt_details" "jsonb", "p_approach_details" "jsonb", "p_expected_updated_at" timestamp with time zone) TO "service_role";

REVOKE ALL ON FUNCTION "public"."save_round_ai_recap"("p_round_id" "uuid", "p_recap" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."save_round_ai_recap"("p_round_id" "uuid", "p_recap" "text") TO "authenticated";

GRANT ALL ON FUNCTION "public"."save_round_ai_recap"("p_round_id" "uuid", "p_recap" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."select_stalest_teams"("p_limit" integer) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."select_stalest_teams"("p_limit" integer) TO "service_role";

REVOKE ALL ON FUNCTION public.golf_season_start(text, timestamptz) FROM PUBLIC;

GRANT ALL ON FUNCTION public.golf_season_start(text, timestamptz) TO "service_role";

REVOKE ALL ON FUNCTION public.mark_team_standing_dirty(uuid) FROM PUBLIC;

GRANT ALL ON FUNCTION public.mark_team_standing_dirty(uuid) TO "service_role";

REVOKE ALL ON FUNCTION public.select_dirty_standing_teams(integer, integer, integer) FROM PUBLIC;

GRANT ALL ON FUNCTION public.select_dirty_standing_teams(integer, integer, integer) TO "service_role";

REVOKE ALL ON FUNCTION public.clear_dirty_standing_teams(uuid[], timestamptz[]) FROM PUBLIC;

GRANT ALL ON FUNCTION public.clear_dirty_standing_teams(uuid[], timestamptz[]) TO "service_role";

REVOKE ALL ON FUNCTION public.refresh_player_standing_season(uuid[]) FROM PUBLIC;

GRANT ALL ON FUNCTION public.refresh_player_standing_season(uuid[]) TO "service_role";

REVOKE ALL ON FUNCTION "public"."set_calendar_feed_token"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."set_calendar_feed_token"() TO "service_role";

GRANT ALL ON FUNCTION "public"."set_document_version_number"() TO "anon";

GRANT ALL ON FUNCTION "public"."set_document_version_number"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."set_document_version_number"() TO "service_role";

GRANT ALL ON FUNCTION "public"."sg_baseline_scale"("p_key" "text") TO "anon";

GRANT ALL ON FUNCTION "public"."sg_baseline_scale"("p_key" "text") TO "authenticated";

GRANT ALL ON FUNCTION "public"."sg_baseline_scale"("p_key" "text") TO "service_role";

GRANT ALL ON FUNCTION "public"."sg_estimate_from_holes"("p_round_id" "uuid") TO "anon";

GRANT ALL ON FUNCTION "public"."sg_estimate_from_holes"("p_round_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."sg_estimate_from_holes"("p_round_id" "uuid") TO "service_role";

GRANT ALL ON FUNCTION "public"."sg_expected_strokes"("p_lie" "text", "p_distance_yards" numeric) TO "anon";

GRANT ALL ON FUNCTION "public"."sg_expected_strokes"("p_lie" "text", "p_distance_yards" numeric) TO "authenticated";

GRANT ALL ON FUNCTION "public"."sg_expected_strokes"("p_lie" "text", "p_distance_yards" numeric) TO "service_role";

GRANT ALL ON FUNCTION "public"."sg_expected_strokes"("p_lie" "text", "p_distance_yards" numeric, "p_scale" numeric) TO "anon";

GRANT ALL ON FUNCTION "public"."sg_expected_strokes"("p_lie" "text", "p_distance_yards" numeric, "p_scale" numeric) TO "authenticated";

GRANT ALL ON FUNCTION "public"."sg_expected_strokes"("p_lie" "text", "p_distance_yards" numeric, "p_scale" numeric) TO "service_role";

GRANT ALL ON FUNCTION "public"."sg_normalize_lie"("p_lie" "text") TO "anon";

GRANT ALL ON FUNCTION "public"."sg_normalize_lie"("p_lie" "text") TO "authenticated";

GRANT ALL ON FUNCTION "public"."sg_normalize_lie"("p_lie" "text") TO "service_role";

GRANT ALL ON FUNCTION "public"."sg_scale_for_player"("p_player_id" "uuid") TO "anon";

GRANT ALL ON FUNCTION "public"."sg_scale_for_player"("p_player_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."sg_scale_for_player"("p_player_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."shares_my_baseball_organization"("p_org_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."shares_my_baseball_organization"("p_org_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."shares_my_baseball_organization"("p_org_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."shares_my_golf_organization"("p_org_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."shares_my_golf_organization"("p_org_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."shares_my_golf_organization"("p_org_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."stamp_organization_creator"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."stamp_organization_creator"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."stamp_organization_creator"() TO "service_role";

GRANT ALL ON FUNCTION "public"."stop_sequences_on_reply"() TO "anon";

GRANT ALL ON FUNCTION "public"."stop_sequences_on_reply"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."stop_sequences_on_reply"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."submit_round_atomic"("p_round_id" "uuid", "p_round_data" "jsonb", "p_holes" "jsonb", "p_shots" "jsonb", "p_putt_details" "jsonb", "p_approach_details" "jsonb") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."submit_round_atomic"("p_round_id" "uuid", "p_round_data" "jsonb", "p_holes" "jsonb", "p_shots" "jsonb", "p_putt_details" "jsonb", "p_approach_details" "jsonb") TO "authenticated";

GRANT ALL ON FUNCTION "public"."submit_round_atomic"("p_round_id" "uuid", "p_round_data" "jsonb", "p_holes" "jsonb", "p_shots" "jsonb", "p_putt_details" "jsonb", "p_approach_details" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."sync_coach_last_email_event"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."sync_coach_last_email_event"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."sync_email_snapshot_from_event"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."sync_email_snapshot_from_event"() TO "service_role";

GRANT ALL ON FUNCTION "public"."touch_updated_at"() TO "anon";

GRANT ALL ON FUNCTION "public"."touch_updated_at"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."touch_updated_at"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."try_redeem_baseball_team_invitation"("p_invitation_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."try_redeem_baseball_team_invitation"("p_invitation_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."try_redeem_baseball_team_invitation"("p_invitation_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."unresolve_admin_event"("p_event_ids" "uuid"[]) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."unresolve_admin_event"("p_event_ids" "uuid"[]) TO "authenticated";

GRANT ALL ON FUNCTION "public"."unresolve_admin_event"("p_event_ids" "uuid"[]) TO "service_role";

GRANT ALL ON FUNCTION "public"."update_crm_automations_updated_at"() TO "anon";

GRANT ALL ON FUNCTION "public"."update_crm_automations_updated_at"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."update_crm_automations_updated_at"() TO "service_role";

GRANT ALL ON FUNCTION "public"."update_crm_coaches_updated_at"() TO "anon";

GRANT ALL ON FUNCTION "public"."update_crm_coaches_updated_at"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."update_crm_coaches_updated_at"() TO "service_role";

GRANT ALL ON FUNCTION "public"."update_crm_events_updated_at"() TO "anon";

GRANT ALL ON FUNCTION "public"."update_crm_events_updated_at"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."update_crm_events_updated_at"() TO "service_role";

GRANT ALL ON FUNCTION "public"."update_crm_google_tokens_updated_at"() TO "anon";

GRANT ALL ON FUNCTION "public"."update_crm_google_tokens_updated_at"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."update_crm_google_tokens_updated_at"() TO "service_role";

GRANT ALL ON FUNCTION "public"."update_crm_notes_updated_at"() TO "anon";

GRANT ALL ON FUNCTION "public"."update_crm_notes_updated_at"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."update_crm_notes_updated_at"() TO "service_role";

GRANT ALL ON FUNCTION "public"."update_crm_segments_updated_at"() TO "anon";

GRANT ALL ON FUNCTION "public"."update_crm_segments_updated_at"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."update_crm_segments_updated_at"() TO "service_role";

GRANT ALL ON FUNCTION "public"."update_crm_sequences_updated_at"() TO "anon";

GRANT ALL ON FUNCTION "public"."update_crm_sequences_updated_at"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."update_crm_sequences_updated_at"() TO "service_role";

GRANT ALL ON FUNCTION "public"."update_crm_tasks_updated_at"() TO "anon";

GRANT ALL ON FUNCTION "public"."update_crm_tasks_updated_at"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."update_crm_tasks_updated_at"() TO "service_role";

GRANT ALL ON FUNCTION "public"."update_device_tokens_updated_at"() TO "anon";

GRANT ALL ON FUNCTION "public"."update_device_tokens_updated_at"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."update_device_tokens_updated_at"() TO "service_role";

GRANT ALL ON FUNCTION "public"."update_document_version_info"() TO "anon";

GRANT ALL ON FUNCTION "public"."update_document_version_info"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."update_document_version_info"() TO "service_role";

GRANT ALL ON FUNCTION "public"."update_golf_expenses_updated_at"() TO "anon";

GRANT ALL ON FUNCTION "public"."update_golf_expenses_updated_at"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."update_golf_expenses_updated_at"() TO "service_role";

GRANT ALL ON FUNCTION "public"."update_golf_task_reminders_updated_at"() TO "anon";

GRANT ALL ON FUNCTION "public"."update_golf_task_reminders_updated_at"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."update_golf_task_reminders_updated_at"() TO "service_role";

GRANT ALL ON FUNCTION "public"."update_golf_task_templates_updated_at"() TO "anon";

GRANT ALL ON FUNCTION "public"."update_golf_task_templates_updated_at"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."update_golf_task_templates_updated_at"() TO "service_role";

GRANT ALL ON FUNCTION "public"."update_golf_team_join_requests_updated_at"() TO "anon";

GRANT ALL ON FUNCTION "public"."update_golf_team_join_requests_updated_at"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."update_golf_team_join_requests_updated_at"() TO "service_role";

GRANT ALL ON FUNCTION "public"."update_message_has_attachments"() TO "anon";

GRANT ALL ON FUNCTION "public"."update_message_has_attachments"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."update_message_has_attachments"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."update_player_distance_proximity"("p_player_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."update_player_distance_proximity"("p_player_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."update_player_putt_make_pct"("p_player_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."update_player_putt_make_pct"("p_player_id" "uuid") TO "service_role";

-- Pure helpers: callable by authenticated because update_player_stats_strokes_gained
-- is SECURITY INVOKER and reached over RPC; no anon/PUBLIC access.
REVOKE ALL ON FUNCTION "public"."golf_round_is_countable"("p_status" "text", "p_holes_played" integer, "p_total_score" integer, "p_front_nine" integer, "p_back_nine" integer, "p_total_putts" integer, "p_strokes_gained_total" numeric) FROM PUBLIC, "anon";
GRANT EXECUTE ON FUNCTION "public"."golf_round_is_countable"("p_status" "text", "p_holes_played" integer, "p_total_score" integer, "p_front_nine" integer, "p_back_nine" integer, "p_total_putts" integer, "p_strokes_gained_total" numeric) TO "authenticated", "service_role";
REVOKE ALL ON FUNCTION "public"."golf_round_canonical_total"("p_total_score" integer, "p_front_nine" integer, "p_back_nine" integer) FROM PUBLIC, "anon";
GRANT EXECUTE ON FUNCTION "public"."golf_round_canonical_total"("p_total_score" integer, "p_front_nine" integer, "p_back_nine" integer) TO "authenticated", "service_role";
REVOKE ALL ON FUNCTION "public"."golf_round_is_score_countable"("p_status" "text", "p_holes_played" integer, "p_total_score" integer, "p_front_nine" integer, "p_back_nine" integer, "p_total_putts" integer, "p_strokes_gained_total" numeric) FROM PUBLIC, "anon";
GRANT EXECUTE ON FUNCTION "public"."golf_round_is_score_countable"("p_status" "text", "p_holes_played" integer, "p_total_score" integer, "p_front_nine" integer, "p_back_nine" integer, "p_total_putts" integer, "p_strokes_gained_total" numeric) TO "authenticated", "service_role";

REVOKE ALL ON FUNCTION "public"."update_player_stats_complete"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."update_player_stats_complete"() TO "service_role";

GRANT ALL ON FUNCTION "public"."update_player_stats_strokes_gained"("p_player_id" "uuid") TO "anon";

GRANT ALL ON FUNCTION "public"."update_player_stats_strokes_gained"("p_player_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."update_player_stats_strokes_gained"("p_player_id" "uuid") TO "service_role";

GRANT ALL ON FUNCTION "public"."update_push_subscriptions_updated_at"() TO "anon";

GRANT ALL ON FUNCTION "public"."update_push_subscriptions_updated_at"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."update_push_subscriptions_updated_at"() TO "service_role";

GRANT ALL ON FUNCTION "public"."update_qualifier_leaderboard"("p_qualifier_id" "uuid") TO "anon";

GRANT ALL ON FUNCTION "public"."update_qualifier_leaderboard"("p_qualifier_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."update_qualifier_leaderboard"("p_qualifier_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."update_round_stats_cache"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."update_round_stats_cache"() TO "service_role";

GRANT ALL ON FUNCTION "public"."update_updated_at"() TO "anon";

GRANT ALL ON FUNCTION "public"."update_updated_at"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."update_updated_at"() TO "service_role";

GRANT ALL ON FUNCTION "public"."update_updated_at_column"() TO "anon";

GRANT ALL ON FUNCTION "public"."update_updated_at_column"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."update_updated_at_column"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."update_user_last_seen"("target_user_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."update_user_last_seen"("target_user_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."update_user_last_seen"("target_user_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."user_conversation_ids"("p_user_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."user_conversation_ids"("p_user_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."user_conversation_ids"("p_user_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."user_has_pending_join_request_to_coach_team"("check_player_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."user_has_pending_join_request_to_coach_team"("check_player_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."user_has_pending_join_request_to_coach_team"("check_player_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."user_is_coach_of_golf_player"("check_player_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."user_is_coach_of_golf_player"("check_player_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."user_is_coach_of_golf_player"("check_player_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."user_is_golf_team_member"("check_team_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."user_is_golf_team_member"("check_team_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."user_is_golf_team_member"("check_team_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."user_is_teammate_of_golf_player"("check_player_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."user_is_teammate_of_golf_player"("check_player_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."user_is_teammate_of_golf_player"("check_player_id" "uuid") TO "service_role";

GRANT ALL ON FUNCTION "public"."validate_notification_preferences"() TO "anon";

GRANT ALL ON FUNCTION "public"."validate_notification_preferences"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."validate_notification_preferences"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."verify_coach_owns_player"("p_player_id" "uuid", "p_user_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."verify_coach_owns_player"("p_player_id" "uuid", "p_user_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."verify_coach_owns_player"("p_player_id" "uuid", "p_user_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."verify_coach_owns_team"("p_team_id" "uuid", "p_user_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."verify_coach_owns_team"("p_team_id" "uuid", "p_user_id" "uuid") TO "authenticated";

GRANT ALL ON FUNCTION "public"."verify_coach_owns_team"("p_team_id" "uuid", "p_user_id" "uuid") TO "service_role";

GRANT ALL ON FUNCTION "public"."write_suppression_on_unsubscribe"() TO "anon";

GRANT ALL ON FUNCTION "public"."write_suppression_on_unsubscribe"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."write_suppression_on_unsubscribe"() TO "service_role";

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "authenticated";

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "service_role";


REVOKE ALL ON FUNCTION "public"."golf_import_player_classes"("p_player_id" "uuid", "p_team_id" "uuid", "p_term" "text", "p_rows" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."golf_import_player_classes"("p_player_id" "uuid", "p_team_id" "uuid", "p_term" "text", "p_rows" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."golf_import_player_classes"("p_player_id" "uuid", "p_team_id" "uuid", "p_term" "text", "p_rows" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_team_terms_guard"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."golf_team_terms_guard"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."golf_team_terms_guard"() FROM "authenticated";
REVOKE ALL ON FUNCTION "public"."golf_player_shares_class_status"(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."golf_player_shares_class_status"(uuid, uuid) FROM "anon";
GRANT ALL ON FUNCTION "public"."golf_player_shares_class_status"(uuid, uuid) TO "authenticated";
GRANT ALL ON FUNCTION "public"."golf_player_shares_class_status"(uuid, uuid) TO "service_role";
REVOKE ALL ON FUNCTION "public"."golf_class_exceptions_guard"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."golf_class_exceptions_guard"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."golf_class_exceptions_guard"() FROM "authenticated";
REVOKE ALL ON FUNCTION "public"."golf_class_blocks_internal"(uuid, date, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."golf_class_blocks_internal"(uuid, date, uuid) FROM "anon";
REVOKE ALL ON FUNCTION "public"."golf_class_blocks_internal"(uuid, date, uuid) FROM "authenticated";
GRANT ALL ON FUNCTION "public"."golf_class_blocks_internal"(uuid, date, uuid) TO "service_role";
REVOKE ALL ON FUNCTION "public"."golf_class_holds_live"(timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."golf_class_holds_live"(timestamptz) FROM "anon";
REVOKE ALL ON FUNCTION "public"."golf_class_holds_live"(timestamptz) FROM "authenticated";
GRANT ALL ON FUNCTION "public"."golf_class_holds_live"(timestamptz) TO "service_role";
REVOKE ALL ON FUNCTION "public"."golf_class_day_players_internal"(uuid, date, uuid, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."golf_class_day_players_internal"(uuid, date, uuid, timestamptz) FROM "anon";
REVOKE ALL ON FUNCTION "public"."golf_class_day_players_internal"(uuid, date, uuid, timestamptz) FROM "authenticated";
GRANT ALL ON FUNCTION "public"."golf_class_day_players_internal"(uuid, date, uuid, timestamptz) TO "service_role";
REVOKE ALL ON FUNCTION "public"."golf_team_class_day"(uuid, date) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."golf_team_class_day"(uuid, date) FROM "anon";
GRANT ALL ON FUNCTION "public"."golf_team_class_day"(uuid, date) TO "authenticated";
GRANT ALL ON FUNCTION "public"."golf_team_class_day"(uuid, date) TO "service_role";
REVOKE ALL ON FUNCTION "public"."golf_my_class_day"(date) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."golf_my_class_day"(date) FROM "anon";
GRANT ALL ON FUNCTION "public"."golf_my_class_day"(date) TO "authenticated";
GRANT ALL ON FUNCTION "public"."golf_my_class_day"(date) TO "service_role";
REVOKE ALL ON FUNCTION "public"."golf_class_hold_until"(uuid, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."golf_class_hold_until"(uuid, timestamptz) FROM "anon";
REVOKE ALL ON FUNCTION "public"."golf_class_hold_until"(uuid, timestamptz) FROM "authenticated";
GRANT ALL ON FUNCTION "public"."golf_class_hold_until"(uuid, timestamptz) TO "service_role";
REVOKE ALL ON FUNCTION "public"."golf_class_term_at"(uuid, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."golf_class_term_at"(uuid, timestamptz) FROM "anon";
REVOKE ALL ON FUNCTION "public"."golf_class_term_at"(uuid, timestamptz) FROM "authenticated";
GRANT ALL ON FUNCTION "public"."golf_class_term_at"(uuid, timestamptz) TO "service_role";
REVOKE ALL ON FUNCTION "public"."golf_class_player_team"(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."golf_class_player_team"(uuid) FROM "anon";
REVOKE ALL ON FUNCTION "public"."golf_class_player_team"(uuid) FROM "authenticated";
GRANT ALL ON FUNCTION "public"."golf_class_player_team"(uuid) TO "service_role";
REVOKE ALL ON FUNCTION "public"."golf_player_on_course"(uuid, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."golf_player_on_course"(uuid, timestamptz) FROM "anon";
REVOKE ALL ON FUNCTION "public"."golf_player_on_course"(uuid, timestamptz) FROM "authenticated";
GRANT ALL ON FUNCTION "public"."golf_player_on_course"(uuid, timestamptz) TO "service_role";
REVOKE ALL ON FUNCTION "public"."golf_class_hold_mark_dirty"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."golf_class_hold_mark_dirty"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."golf_class_hold_mark_dirty"() FROM "authenticated";
REVOKE ALL ON FUNCTION "public"."golf_push_holds_beat"(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."golf_push_holds_beat"(text) FROM "anon";
REVOKE ALL ON FUNCTION "public"."golf_push_holds_beat"(text) FROM "authenticated";
GRANT ALL ON FUNCTION "public"."golf_push_holds_beat"(text) TO "service_role";
REVOKE ALL ON FUNCTION "public"."golf_push_hold_put"(uuid, uuid, text, text, text, text, text, jsonb, uuid, uuid, timestamptz, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."golf_push_hold_put"(uuid, uuid, text, text, text, text, text, jsonb, uuid, uuid, timestamptz, text) FROM "anon";
REVOKE ALL ON FUNCTION "public"."golf_push_hold_put"(uuid, uuid, text, text, text, text, text, jsonb, uuid, uuid, timestamptz, text) FROM "authenticated";
GRANT ALL ON FUNCTION "public"."golf_push_hold_put"(uuid, uuid, text, text, text, text, text, jsonb, uuid, uuid, timestamptz, text) TO "service_role";
REVOKE ALL ON FUNCTION "public"."golf_push_holds_cancel"(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."golf_push_holds_cancel"(uuid, uuid) FROM "anon";
REVOKE ALL ON FUNCTION "public"."golf_push_holds_cancel"(uuid, uuid) FROM "authenticated";
GRANT ALL ON FUNCTION "public"."golf_push_holds_cancel"(uuid, uuid) TO "service_role";
REVOKE ALL ON FUNCTION "public"."golf_push_holds_claim"(uuid, integer, timestamptz, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."golf_push_holds_claim"(uuid, integer, timestamptz, text) FROM "anon";
REVOKE ALL ON FUNCTION "public"."golf_push_holds_claim"(uuid, integer, timestamptz, text) FROM "authenticated";
GRANT ALL ON FUNCTION "public"."golf_push_holds_claim"(uuid, integer, timestamptz, text) TO "service_role";
REVOKE ALL ON FUNCTION "public"."golf_push_holds_claim_failed"(uuid, integer, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."golf_push_holds_claim_failed"(uuid, integer, timestamptz) FROM "anon";
REVOKE ALL ON FUNCTION "public"."golf_push_holds_claim_failed"(uuid, integer, timestamptz) FROM "authenticated";
GRANT ALL ON FUNCTION "public"."golf_push_holds_claim_failed"(uuid, integer, timestamptz) TO "service_role";
REVOKE ALL ON FUNCTION "public"."golf_push_holds_claim_user"(uuid, uuid, text, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."golf_push_holds_claim_user"(uuid, uuid, text, boolean) FROM "anon";
REVOKE ALL ON FUNCTION "public"."golf_push_holds_claim_user"(uuid, uuid, text, boolean) FROM "authenticated";
GRANT ALL ON FUNCTION "public"."golf_push_holds_claim_user"(uuid, uuid, text, boolean) TO "service_role";
REVOKE ALL ON FUNCTION "public"."golf_push_holds_mark"(uuid, uuid[], text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."golf_push_holds_mark"(uuid, uuid[], text) FROM "anon";
REVOKE ALL ON FUNCTION "public"."golf_push_holds_mark"(uuid, uuid[], text) FROM "authenticated";
GRANT ALL ON FUNCTION "public"."golf_push_holds_mark"(uuid, uuid[], text) TO "service_role";
REVOKE ALL ON FUNCTION "public"."golf_push_holds_unclaim"(uuid, uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."golf_push_holds_unclaim"(uuid, uuid[]) FROM "anon";
REVOKE ALL ON FUNCTION "public"."golf_push_holds_unclaim"(uuid, uuid[]) FROM "authenticated";
GRANT ALL ON FUNCTION "public"."golf_push_holds_unclaim"(uuid, uuid[]) TO "service_role";
REVOKE ALL ON FUNCTION "public"."golf_push_holds_reconcile"(timestamptz, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."golf_push_holds_reconcile"(timestamptz, boolean) FROM "anon";
REVOKE ALL ON FUNCTION "public"."golf_push_holds_reconcile"(timestamptz, boolean) FROM "authenticated";
GRANT ALL ON FUNCTION "public"."golf_push_holds_reconcile"(timestamptz, boolean) TO "service_role";
REVOKE ALL ON FUNCTION "public"."golf_push_holds_cleanup"(interval) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."golf_push_holds_cleanup"(interval) FROM "anon";
REVOKE ALL ON FUNCTION "public"."golf_push_holds_cleanup"(interval) FROM "authenticated";
GRANT ALL ON FUNCTION "public"."golf_push_holds_cleanup"(interval) TO "service_role";
REVOKE ALL ON FUNCTION "public"."golf_push_holds_release_mine"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."golf_push_holds_release_mine"() FROM "anon";
GRANT ALL ON FUNCTION "public"."golf_push_holds_release_mine"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."golf_push_holds_release_mine"() TO "service_role";
REVOKE ALL ON FUNCTION "public"."golf_messages_notify_anyway_guard"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."golf_messages_notify_anyway_guard"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."golf_messages_notify_anyway_guard"() FROM "authenticated";
REVOKE ALL ON FUNCTION "public"."golf_forget_read_marks"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."golf_forget_read_marks"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_message_seen_times"("p_message_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."golf_message_seen_times"("p_message_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."golf_message_seen_times"("p_message_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_read_marks_visible"("p_conversation_id" "uuid", "p_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."golf_read_marks_visible"("p_conversation_id" "uuid", "p_user_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."golf_read_marks_visible"("p_conversation_id" "uuid", "p_user_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_record_read_mark"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."golf_record_read_mark"() TO "service_role";

-- P-14 change marks (20261025080000): the trigger function and the capability probe are not callable by clients.
REVOKE ALL ON FUNCTION "public"."golf_events_change_mark"() FROM PUBLIC, "anon", "authenticated";
REVOKE ALL ON FUNCTION "public"."golf_coachhelm_adjust_budget"("p_coach_id" "uuid", "p_date" "date", "p_delta" numeric, "p_task" "text", "p_task_usd" numeric, "p_budget_if_new" numeric) FROM PUBLIC, "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."golf_coachhelm_adjust_budget"("p_coach_id" "uuid", "p_date" "date", "p_delta" numeric, "p_task" "text", "p_task_usd" numeric, "p_budget_if_new" numeric) TO "service_role";
REVOKE ALL ON FUNCTION "public"."golf_coachhelm_reserve_budget"("p_coach_id" "uuid", "p_date" "date", "p_estimate" numeric, "p_budget_if_new" numeric) FROM PUBLIC, "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."golf_coachhelm_reserve_budget"("p_coach_id" "uuid", "p_date" "date", "p_estimate" numeric, "p_budget_if_new" numeric) TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_change_marks_capability"() FROM PUBLIC, "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."golf_change_marks_capability"() TO "service_role";

-- P016 Tournaments: held migrations 20261024100000 (tables), 100100 (RLS)
-- and 100200 (RPCs, lineup guard), WRITTEN — HOLD — NOT APPLIED in production.
-- Generated 2026-10-25 by pg_dump of the three files applied in order to a
-- scratch Postgres 16 (docs/clubhouse/held/data/tournaments.md).

REVOKE ALL ON FUNCTION "helm_private"."guard_tournament_lineup"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "helm_private"."guard_tournament_team"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "helm_private"."touch_tournament_version"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "helm_private"."tournament_assert"("p_ok" boolean, "p_message" "text") FROM PUBLIC;

REVOKE ALL ON FUNCTION "helm_private"."tournament_assert_member"("p_team_id" "uuid", "p_player_id" "uuid") FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."golf_tournament_create"("p_payload" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."golf_tournament_create"("p_payload" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."golf_tournament_create"("p_payload" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_tournament_delete"("p_id" "uuid", "p_unlink" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."golf_tournament_delete"("p_id" "uuid", "p_unlink" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."golf_tournament_delete"("p_id" "uuid", "p_unlink" boolean) TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_tournament_link_candidates"("p_team_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."golf_tournament_link_candidates"("p_team_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."golf_tournament_link_candidates"("p_team_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_tournament_lock_lineup"("p_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."golf_tournament_lock_lineup"("p_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."golf_tournament_lock_lineup"("p_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_tournament_mark"("p_id" "uuid", "p_state" "text", "p_reason" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."golf_tournament_mark"("p_id" "uuid", "p_state" "text", "p_reason" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."golf_tournament_mark"("p_id" "uuid", "p_state" "text", "p_reason" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_tournament_publish"("p_id" "uuid", "p_at" timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."golf_tournament_publish"("p_id" "uuid", "p_at" timestamp with time zone) TO "authenticated";
GRANT ALL ON FUNCTION "public"."golf_tournament_publish"("p_id" "uuid", "p_at" timestamp with time zone) TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_tournament_round_is_final"("p_round_event_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."golf_tournament_round_is_final"("p_round_event_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."golf_tournament_round_is_final"("p_round_event_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_tournament_set_entries"("p_id" "uuid", "p_entries" "jsonb", "p_version" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."golf_tournament_set_entries"("p_id" "uuid", "p_entries" "jsonb", "p_version" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."golf_tournament_set_entries"("p_id" "uuid", "p_entries" "jsonb", "p_version" integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_tournament_set_round_status"("p_round_event_id" "uuid", "p_status" "text", "p_reason" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."golf_tournament_set_round_status"("p_round_event_id" "uuid", "p_status" "text", "p_reason" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."golf_tournament_set_round_status"("p_round_event_id" "uuid", "p_status" "text", "p_reason" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_tournament_substitute"("p_round_event_id" "uuid", "p_out" "uuid", "p_in" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."golf_tournament_substitute"("p_round_event_id" "uuid", "p_out" "uuid", "p_in" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."golf_tournament_substitute"("p_round_event_id" "uuid", "p_out" "uuid", "p_in" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_tournament_update"("p_id" "uuid", "p_payload" "jsonb", "p_version" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."golf_tournament_update"("p_id" "uuid", "p_payload" "jsonb", "p_version" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."golf_tournament_update"("p_id" "uuid", "p_payload" "jsonb", "p_version" integer) TO "service_role";

-- P-5 (HELD 20261025040000 / 20261025040100)
REVOKE ALL ON FUNCTION "public"."golf_team_timezone"("p_team_id" "uuid") FROM PUBLIC, "anon";
GRANT ALL ON FUNCTION "public"."golf_team_timezone"("p_team_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."golf_team_timezone"("p_team_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_tournament_create_from_calendar"("p" "jsonb") FROM PUBLIC, "anon";
GRANT ALL ON FUNCTION "public"."golf_tournament_create_from_calendar"("p" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."golf_tournament_create_from_calendar"("p" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_tournament_update_round"("p_round_event_id" "uuid", "p" "jsonb", "p_expected_version" integer) FROM PUBLIC, "anon";
GRANT ALL ON FUNCTION "public"."golf_tournament_update_round"("p_round_event_id" "uuid", "p" "jsonb", "p_expected_version" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."golf_tournament_update_round"("p_round_event_id" "uuid", "p" "jsonb", "p_expected_version" integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_tournament_set_cancelled"("p_tournament_id" "uuid", "p_round_event_id" "uuid", "p_cancelled" boolean, "p_reason" "text", "p_expected_version" integer) FROM PUBLIC, "anon";
GRANT ALL ON FUNCTION "public"."golf_tournament_set_cancelled"("p_tournament_id" "uuid", "p_round_event_id" "uuid", "p_cancelled" boolean, "p_reason" "text", "p_expected_version" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."golf_tournament_set_cancelled"("p_tournament_id" "uuid", "p_round_event_id" "uuid", "p_cancelled" boolean, "p_reason" "text", "p_expected_version" integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_tournament_untrack"("p_tournament_id" "uuid", "p_expected_version" integer) FROM PUBLIC, "anon";
GRANT ALL ON FUNCTION "public"."golf_tournament_untrack"("p_tournament_id" "uuid", "p_expected_version" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."golf_tournament_untrack"("p_tournament_id" "uuid", "p_expected_version" integer) TO "service_role";

REVOKE ALL ON FUNCTION "helm_private"."guard_tournament_round_event"() FROM PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "helm_private"."sync_tournament_round_from_event"() FROM PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "helm_private"."sync_tournament_round_titles"() FROM PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "helm_private"."sync_round_event_fields"() FROM PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."golf_tournament_my_lineup"("p_tournament_id" "uuid") FROM PUBLIC, "anon";
GRANT ALL ON FUNCTION "public"."golf_tournament_my_lineup"("p_tournament_id" "uuid") TO "authenticated";

-- Messages v2 package M (HELD 20261107090300): typing on a private topic
REVOKE ALL ON FUNCTION "public"."golf_typing_topic_allowed"("p_topic" "text") FROM PUBLIC, "anon";
GRANT ALL ON FUNCTION "public"."golf_typing_topic_allowed"("p_topic" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."golf_typing_topic_allowed"("p_topic" "text") TO "service_role";

-- Messages v2 package M, M5 (HELD 20261031150000)
REVOKE ALL ON FUNCTION "helm_private"."golf_pin_limit"() FROM PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "helm_private"."golf_pins_lock"("p_user" "uuid", "p_team" "uuid") FROM PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "helm_private"."golf_pins_compact"("p_user" "uuid", "p_team" "uuid") FROM PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "helm_private"."golf_pins_broadcast"("p_user" "uuid", "p_team" "uuid") FROM PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "helm_private"."golf_pins_list"("p_user" "uuid", "p_team" "uuid") FROM PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "helm_private"."golf_unpin_on_participant_change"() FROM PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."golf_pin_conversation"("p_conversation_id" "uuid", "p_pinned" boolean) FROM PUBLIC, "anon";
GRANT ALL ON FUNCTION "public"."golf_pin_conversation"("p_conversation_id" "uuid", "p_pinned" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."golf_pin_conversation"("p_conversation_id" "uuid", "p_pinned" boolean) TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_reorder_conversation_pins"("p_team_id" "uuid", "p_order" "uuid"[]) FROM PUBLIC, "anon";
GRANT ALL ON FUNCTION "public"."golf_reorder_conversation_pins"("p_team_id" "uuid", "p_order" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."golf_reorder_conversation_pins"("p_team_id" "uuid", "p_order" "uuid"[]) TO "service_role";


-- Messages v2 package M (HELD 20261107090400 / 20261107090500)
REVOKE ALL ON FUNCTION "public"."golf_player_next_class"("p_team_id" "uuid", "p_player_id" "uuid", "p_from" timestamp with time zone) FROM PUBLIC, "anon";
GRANT ALL ON FUNCTION "public"."golf_player_next_class"("p_team_id" "uuid", "p_player_id" "uuid", "p_from" timestamp with time zone) TO "authenticated";
GRANT ALL ON FUNCTION "public"."golf_player_next_class"("p_team_id" "uuid", "p_player_id" "uuid", "p_from" timestamp with time zone) TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_search_messages"("p_query" "text", "p_conversation_id" "uuid", "p_limit" integer) FROM PUBLIC, "anon";
GRANT ALL ON FUNCTION "public"."golf_search_messages"("p_query" "text", "p_conversation_id" "uuid", "p_limit" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."golf_search_messages"("p_query" "text", "p_conversation_id" "uuid", "p_limit" integer) TO "service_role";

-- Ask level comparison (HELD 20261108100000): the division cohort
REVOKE ALL ON FUNCTION "public"."college_level_of"("p_division" "text") FROM PUBLIC, "anon";
GRANT ALL ON FUNCTION "public"."college_level_of"("p_division" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."college_level_of"("p_division" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."refresh_division_cohort"() FROM PUBLIC, "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."refresh_division_cohort"() TO "service_role";

-- Messages privacy fixes (HELD 20261107090000 to 20261107090200)
REVOKE ALL ON FUNCTION "public"."golf_participants_identity_guard"() FROM PUBLIC, "anon";
GRANT ALL ON FUNCTION "public"."golf_participants_identity_guard"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."golf_participants_identity_guard"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_participants_insert_guard"() FROM PUBLIC, "anon";
GRANT ALL ON FUNCTION "public"."golf_participants_insert_guard"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."golf_participants_insert_guard"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_conversations_identity_guard"() FROM PUBLIC, "anon";
GRANT ALL ON FUNCTION "public"."golf_conversations_identity_guard"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."golf_conversations_identity_guard"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_messages_identity_guard"() FROM PUBLIC, "anon";
GRANT ALL ON FUNCTION "public"."golf_messages_identity_guard"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."golf_messages_identity_guard"() TO "service_role";


-- 20261017003000 (applied 2026-10-21; missing from this mirror until 2026-11-10)
REVOKE ALL ON FUNCTION "public"."golf_user_in_conversation_team_audience"("p_conversation_id" "uuid", "p_user_id" "uuid") FROM PUBLIC, "anon";
GRANT ALL ON FUNCTION "public"."golf_user_in_conversation_team_audience"("p_conversation_id" "uuid", "p_user_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."golf_user_in_conversation_team_audience"("p_conversation_id" "uuid", "p_user_id" "uuid") TO "service_role";

-- Team channel auto-join (HELD 20261110090200)
REVOKE ALL ON FUNCTION "helm_private"."golf_team_channel_join_member"() FROM PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "helm_private"."golf_team_channel_join_staff"() FROM PUBLIC, "anon", "authenticated";

-- Team channel for every team (HELD 20261110090300)
REVOKE ALL ON FUNCTION "helm_private"."golf_ensure_team_channel"("p_team_id" "uuid") FROM PUBLIC, "anon", "authenticated";

-- Leaving a team (HELD 20261110090400)
REVOKE ALL ON FUNCTION "helm_private"."golf_team_remove_departed"("p_team_id" "uuid", "p_user_id" "uuid") FROM PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "helm_private"."golf_team_chats_leave_member"() FROM PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "helm_private"."golf_team_chats_leave_staff"() FROM PUBLIC, "anon", "authenticated";

-- Team channel backfill (HELD 20261110090500)
REVOKE ALL ON FUNCTION "helm_private"."golf_team_channel_backfill"() FROM PUBLIC, "anon", "authenticated";

-- Team link on participant INSERT (HELD 20261110090600)
REVOKE ALL ON FUNCTION "public"."golf_conversation_team_link_ok"("p_conversation_id" "uuid") FROM PUBLIC, "anon";
GRANT EXECUTE ON FUNCTION "public"."golf_conversation_team_link_ok"("p_conversation_id" "uuid") TO "authenticated";
GRANT EXECUTE ON FUNCTION "public"."golf_conversation_team_link_ok"("p_conversation_id" "uuid") TO "service_role";

-- Coach roster writes (HELD 20261110090700)
REVOKE ALL ON FUNCTION "public"."golf_team_join_requests_identity_guard"() FROM PUBLIC, "anon";
GRANT ALL ON FUNCTION "public"."golf_team_join_requests_identity_guard"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."golf_team_join_requests_identity_guard"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_team_members_identity_guard"() FROM PUBLIC, "anon";
GRANT ALL ON FUNCTION "public"."golf_team_members_identity_guard"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."golf_team_members_identity_guard"() TO "service_role";

REVOKE ALL ON FUNCTION "helm_private"."golf_hole_sand_save_tour"("p_hole_id" "uuid") FROM PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "helm_private"."golf_backfill_sand_save_tour"() FROM PUBLIC, "anon", "authenticated";
REVOKE ALL ON FUNCTION "helm_private"."golf_backfill_scrambling_sand_saves"() FROM PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."golf_hole_gir"("p_par" integer, "p_score" integer, "p_putts" integer, "p_shot_to_green" integer) FROM PUBLIC, "anon";
GRANT ALL ON FUNCTION "public"."golf_hole_gir"("p_par" integer, "p_score" integer, "p_putts" integer, "p_shot_to_green" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."golf_hole_gir"("p_par" integer, "p_score" integer, "p_putts" integer, "p_shot_to_green" integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_hole_shot_to_green"("p_round_id" "uuid", "p_hole_number" integer, "p_score" integer) FROM PUBLIC, "anon";
GRANT ALL ON FUNCTION "public"."golf_hole_shot_to_green"("p_round_id" "uuid", "p_hole_number" integer, "p_score" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."golf_hole_shot_to_green"("p_round_id" "uuid", "p_hole_number" integer, "p_score" integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_skip_repeated_correction"() FROM PUBLIC, "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."golf_skip_repeated_correction"() TO "service_role";
REVOKE ALL ON FUNCTION "public"."golf_shots_refresh_hole_gir_fn"() FROM PUBLIC, "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."golf_shots_refresh_hole_gir_fn"() TO "service_role";

REVOKE ALL ON FUNCTION "helm_private"."golf_backfill_one_gir_rule"() FROM PUBLIC, "anon", "authenticated";
-- Demo team generator (HELD 20261115211000) and demo write guard (HELD 20261115211100)
REVOKE ALL ON FUNCTION "helm_private"."golf_demo_team_id"() FROM PUBLIC, "anon", "authenticated";
REVOKE ALL ON FUNCTION "helm_private"."golf_demo_tables"() FROM PUBLIC, "anon", "authenticated";
REVOKE ALL ON FUNCTION "helm_private"."golf_demo_parent"("p_table" "text", OUT "parent_table" "text", OUT "fk_column" "text") FROM PUBLIC, "anon", "authenticated";
REVOKE ALL ON FUNCTION "helm_private"."golf_demo_pk"("p_table" "text") FROM PUBLIC, "anon", "authenticated";
REVOKE ALL ON FUNCTION "helm_private"."golf_demo_key_sql"("p_table" "text", "p_source" "text") FROM PUBLIC, "anon", "authenticated";
REVOKE ALL ON FUNCTION "helm_private"."golf_demo_check"("p_team" "uuid", "p_table" "text") FROM PUBLIC, "anon", "authenticated";
REVOKE ALL ON FUNCTION "helm_private"."golf_demo_marks"("p_table" "text") FROM PUBLIC, "anon", "authenticated";
REVOKE ALL ON FUNCTION "helm_private"."golf_demo_write_guard"() FROM PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "helm_private"."golf_event_attendance_player_guard"() FROM PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "helm_private"."golf_replies_close_at"("p_start" timestamp with time zone, "p_end" timestamp with time zone, "p_all_day" boolean, "p_time_zone" "text") FROM PUBLIC, "anon", "authenticated";
REVOKE ALL ON FUNCTION "public"."golf_demo_begin"("p_team" "uuid", "p_prune" boolean) FROM PUBLIC, "anon", "authenticated";
REVOKE ALL ON FUNCTION "public"."golf_demo_apply"("p_team" "uuid", "p_table" "text", "p_items" "jsonb", "p_version" integer) FROM PUBLIC, "anon", "authenticated";
REVOKE ALL ON FUNCTION "public"."golf_demo_remove"("p_team" "uuid", "p_table" "text", "p_keys" "jsonb") FROM PUBLIC, "anon", "authenticated";
REVOKE ALL ON FUNCTION "public"."golf_demo_finish_rounds"("p_team" "uuid", "p_rounds" "jsonb", "p_version" integer) FROM PUBLIC, "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."golf_demo_begin"("p_team" "uuid", "p_prune" boolean) TO "service_role";
GRANT ALL ON FUNCTION "public"."golf_demo_apply"("p_team" "uuid", "p_table" "text", "p_items" "jsonb", "p_version" integer) TO "service_role";
GRANT ALL ON FUNCTION "public"."golf_demo_remove"("p_team" "uuid", "p_table" "text", "p_keys" "jsonb") TO "service_role";
GRANT ALL ON FUNCTION "public"."golf_demo_finish_rounds"("p_team" "uuid", "p_rounds" "jsonb", "p_version" integer) TO "service_role";

-- Clubhouse Bridge signals: held migration 20261124090000
-- (clubhouse_bridge_signals.sql), WRITTEN — HOLD — NOT APPLIED in production.
-- Generated 2026-11-25 by pg_dump of the file applied to a scratch Postgres 16
-- with stub tables (PR #2611, branch bridge/pr1-spine).

REVOKE ALL ON FUNCTION "public"."clubhouse_bucket_quantile"("p_buckets" integer[], "p_q" numeric) FROM PUBLIC, "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."clubhouse_bucket_quantile"("p_buckets" integer[], "p_q" numeric) TO "service_role";

REVOKE ALL ON FUNCTION "public"."clubhouse_forget_user"("p_user" "uuid") FROM PUBLIC, "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."clubhouse_forget_user"("p_user" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."clubhouse_ingest_signals"("p_batch" "jsonb") FROM PUBLIC, "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."clubhouse_ingest_signals"("p_batch" "jsonb") TO "service_role";
REVOKE ALL ON FUNCTION "public"."clubhouse_ingest_signals_v2"("p_batch" "jsonb") FROM PUBLIC, "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."clubhouse_ingest_signals_v2"("p_batch" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."clubhouse_signals_prune"() FROM PUBLIC, "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."clubhouse_signals_prune"() TO "service_role";

REVOKE ALL ON FUNCTION "helm_private"."tournament_score_note_private"() FROM PUBLIC, "anon", "authenticated";
REVOKE ALL ON FUNCTION "helm_private"."guard_tournament_score_write"() FROM PUBLIC, "anon", "authenticated";
REVOKE ALL ON FUNCTION "helm_private"."guard_tournament_linked_holes"() FROM PUBLIC, "anon", "authenticated";
REVOKE ALL ON FUNCTION "helm_private"."ensure_tournament_us_row"() FROM PUBLIC, "anon", "authenticated";
REVOKE ALL ON FUNCTION "helm_private"."helm_lifting_athlete_anonymize"() FROM PUBLIC, "anon", "authenticated";
-- Practice (HELD 20261201090000, 20261201100000, 20261201100500, 20261201140000).
REVOKE ALL ON FUNCTION "public"."golf_practice_plan_player_body"("p_body" "jsonb", "p_player" "uuid") FROM PUBLIC, "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."golf_practice_plan_player_body"("p_body" "jsonb", "p_player" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_practice_plan_player_rows"(uuid, uuid, timestamptz, timestamptz) FROM PUBLIC, "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."golf_practice_plan_player_rows"(uuid, uuid, timestamptz, timestamptz) TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_practice_plan_player_live"(uuid, timestamptz, timestamptz) FROM PUBLIC, "anon";
GRANT EXECUTE ON FUNCTION "public"."golf_practice_plan_player_live"(uuid, timestamptz, timestamptz) TO "authenticated", "service_role";

REVOKE ALL ON FUNCTION "public"."golf_practice_plan_player_view"(uuid) FROM PUBLIC, "anon";
GRANT EXECUTE ON FUNCTION "public"."golf_practice_plan_player_view"(uuid) TO "authenticated", "service_role";

REVOKE ALL ON FUNCTION "public"."golf_practice_plan_version_is_live"(uuid, integer) FROM PUBLIC, "anon";
GRANT EXECUTE ON FUNCTION "public"."golf_practice_plan_version_is_live"(uuid, integer) TO "authenticated", "service_role";

REVOKE ALL ON FUNCTION "public"."golf_practice_plans_publish_at_clear"() FROM PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."golf_practice_plan_set_publish_at"(uuid, timestamptz) FROM PUBLIC, "anon";
GRANT EXECUTE ON FUNCTION "public"."golf_practice_plan_set_publish_at"(uuid, timestamptz) TO "authenticated", "service_role";

-- Practice (HELD 20261217200000): a plan's own time (O-2).
REVOKE ALL ON FUNCTION "public"."golf_practice_plan_set_time"(uuid, timestamptz, timestamptz) FROM PUBLIC, "anon";
GRANT EXECUTE ON FUNCTION "public"."golf_practice_plan_set_time"(uuid, timestamptz, timestamptz) TO "authenticated", "service_role";

REVOKE ALL ON FUNCTION "public"."golf_practice_plan_windows"(uuid[]) FROM PUBLIC, "anon";
GRANT EXECUTE ON FUNCTION "public"."golf_practice_plan_windows"(uuid[]) TO "authenticated", "service_role";

REVOKE ALL ON FUNCTION "public"."golf_events_shift_practice_plan_time"() FROM PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."golf_practice_plan_versions_own_time"() FROM PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."golf_practice_plan_versions_score_format"() FROM PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."golf_practice_plan_cards"(uuid[]) FROM PUBLIC, "anon";
GRANT EXECUTE ON FUNCTION "public"."golf_practice_plan_cards"(uuid[]) TO "authenticated", "service_role";

REVOKE ALL ON FUNCTION "public"."golf_practice_plan_publish_scheduled"(uuid, integer, jsonb, boolean) FROM PUBLIC, "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."golf_practice_plan_publish_scheduled"(uuid, integer, jsonb, boolean) TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_practice_plan_clear_publish_at"(uuid, timestamptz) FROM PUBLIC, "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."golf_practice_plan_clear_publish_at"(uuid, timestamptz) TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_practice_line_done_set"(uuid, text, boolean) FROM PUBLIC, "anon";
GRANT EXECUTE ON FUNCTION "public"."golf_practice_line_done_set"(uuid, text, boolean) TO "authenticated", "service_role";

REVOKE ALL ON FUNCTION "public"."golf_practice_plan_scored_drills"(uuid) FROM PUBLIC, "anon";
GRANT EXECUTE ON FUNCTION "public"."golf_practice_plan_scored_drills"(uuid) TO "authenticated", "service_role";

REVOKE ALL ON FUNCTION "public"."golf_practice_drill_result_record"(uuid, text, uuid, uuid, integer) FROM PUBLIC, "anon";
GRANT EXECUTE ON FUNCTION "public"."golf_practice_drill_result_record"(uuid, text, uuid, uuid, integer) TO "authenticated", "service_role";

REVOKE ALL ON FUNCTION "public"."golf_practice_drill_result_dates"(uuid[]) FROM PUBLIC, "anon";
GRANT EXECUTE ON FUNCTION "public"."golf_practice_drill_result_dates"(uuid[]) TO "authenticated", "service_role";

REVOKE ALL ON FUNCTION "public"."golf_events_plan_same_team"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "public"."golf_coachhelm_shown_reads"("p_team_id" "uuid", "p_since" timestamp with time zone) FROM PUBLIC, "anon";
GRANT EXECUTE ON FUNCTION "public"."golf_coachhelm_shown_reads"("p_team_id" "uuid", "p_since" timestamp with time zone) TO "authenticated", "service_role";

REVOKE ALL ON FUNCTION "public"."admin_auto_resolve_error_fingerprints"("p_items" "jsonb") FROM PUBLIC, "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."admin_auto_resolve_error_fingerprints"("p_items" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_round_tracked_holes"("p_round_ids" "uuid"[]) FROM PUBLIC, "anon";
GRANT EXECUTE ON FUNCTION "public"."golf_round_tracked_holes"("p_round_ids" "uuid"[]) TO "authenticated";

REVOKE ALL ON FUNCTION "public"."golf_round_putts"("p_round_ids" "uuid"[]) FROM PUBLIC, "anon";
GRANT EXECUTE ON FUNCTION "public"."golf_round_putts"("p_round_ids" "uuid"[]) TO "authenticated";

-- App Store 1.2 reports and blocks (HELD 20261216120000).
REVOKE ALL ON FUNCTION "public"."golf_blocked_between"("p_a" "uuid", "p_b" "uuid") FROM PUBLIC, "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."golf_blocked_between"("p_a" "uuid", "p_b" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_block_user"("p_blocked" "uuid") FROM PUBLIC, "anon";
GRANT EXECUTE ON FUNCTION "public"."golf_block_user"("p_blocked" "uuid") TO "authenticated", "service_role";

REVOKE ALL ON FUNCTION "public"."golf_blocked_people"() FROM PUBLIC, "anon";
GRANT EXECUTE ON FUNCTION "public"."golf_blocked_people"() TO "authenticated", "service_role";

REVOKE ALL ON FUNCTION "public"."golf_report_message"("p_message_id" "uuid", "p_reason" "text", "p_note" "text") FROM PUBLIC, "anon";
GRANT EXECUTE ON FUNCTION "public"."golf_report_message"("p_message_id" "uuid", "p_reason" "text", "p_note" "text") TO "authenticated", "service_role";

REVOKE ALL ON FUNCTION "public"."golf_moderate_delete_message"("p_message_id" "uuid") FROM PUBLIC, "anon";
GRANT EXECUTE ON FUNCTION "public"."golf_moderate_delete_message"("p_message_id" "uuid") TO "authenticated", "service_role";

REVOKE ALL ON FUNCTION "public"."golf_messages_removed_guard"() FROM PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."set_golf_trip_travelers"("p_trip_id" "uuid", "p_whole_team" boolean, "p_player_ids" "uuid"[]) FROM PUBLIC, "anon";
GRANT EXECUTE ON FUNCTION "public"."set_golf_trip_travelers"("p_trip_id" "uuid", "p_whole_team" boolean, "p_player_ids" "uuid"[]) TO "authenticated", "service_role";

REVOKE ALL ON FUNCTION "public"."golf_task_assigned_to_me"("p_task_id" "uuid") FROM PUBLIC, "anon";
GRANT EXECUTE ON FUNCTION "public"."golf_task_assigned_to_me"("p_task_id" "uuid") TO "authenticated", "service_role";

REVOKE ALL ON FUNCTION "public"."golf_trip_has_me"("p_trip_id" "uuid") FROM PUBLIC, "anon";
GRANT EXECUTE ON FUNCTION "public"."golf_trip_has_me"("p_trip_id" "uuid") TO "authenticated", "service_role";

REVOKE ALL ON FUNCTION "public"."golf_team_trips_in_brief"("p_team_id" "uuid") FROM PUBLIC, "anon";
GRANT EXECUTE ON FUNCTION "public"."golf_team_trips_in_brief"("p_team_id" "uuid") TO "authenticated", "service_role";

REVOKE ALL ON FUNCTION "helm_private"."golf_documents_mark_posts"() FROM PUBLIC, "anon", "authenticated";
REVOKE ALL ON FUNCTION "helm_private"."golf_players_server_marks"() FROM PUBLIC, "anon", "authenticated";
REVOKE ALL ON FUNCTION "helm_private"."baseball_staff_invite_accept_owner"() FROM PUBLIC, "anon", "authenticated";
REVOKE ALL ON FUNCTION "helm_private"."golf_announcements_mark_edited"() FROM PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."hidden_from_me"("p_message" "public"."golf_messages") FROM PUBLIC, "anon";
GRANT ALL ON FUNCTION "public"."hidden_from_me"("p_message" "public"."golf_messages") TO "authenticated";
GRANT ALL ON FUNCTION "public"."hidden_from_me"("p_message" "public"."golf_messages") TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_my_seat_starts"() FROM PUBLIC, "anon";
GRANT ALL ON FUNCTION "public"."golf_my_seat_starts"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."golf_my_seat_starts"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_deleted_message_files"("p_message_id" "uuid") FROM PUBLIC, "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."golf_deleted_message_files"("p_message_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_message_file_readable"("p_name" "text", "p_owner" "uuid") FROM PUBLIC, "anon";
GRANT ALL ON FUNCTION "public"."golf_message_file_readable"("p_name" "text", "p_owner" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."golf_message_file_readable"("p_name" "text", "p_owner" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."golf_participants_seat_start"() FROM PUBLIC, "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."golf_participants_seat_start"() TO "service_role";

REVOKE ALL ON FUNCTION "helm_private"."golf_messages_sync_bell"() FROM PUBLIC, "anon", "authenticated";

-- Confirmed squad (HELD 20261223200000).
REVOKE ALL ON FUNCTION "helm_private"."golf_confirmed_squad_lock"() FROM PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "helm_private"."golf_content_reports_seat_start"() FROM PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "helm_private"."golf_calendar_notifications_seat_start"() FROM PUBLIC, "anon", "authenticated";

-- From 20261223090000_golf_account_suspensions.sql (HELD)
REVOKE EXECUTE ON FUNCTION public.golf_is_suspended() FROM public, anon;

GRANT EXECUTE ON FUNCTION public.golf_is_suspended() TO authenticated, service_role;

-- From 20261223090300_golf_group_rename_and_hand_over.sql (HELD)
REVOKE EXECUTE ON FUNCTION public.golf_group_admin_ready() FROM public, anon;

GRANT EXECUTE ON FUNCTION public.golf_group_admin_ready() TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.golf_rename_group(uuid, text) FROM public, anon;

REVOKE EXECUTE ON FUNCTION public.golf_hand_over_group(uuid, uuid) FROM public, anon;

GRANT EXECUTE ON FUNCTION public.golf_rename_group(uuid, text) TO authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.golf_hand_over_group(uuid, uuid) TO authenticated, service_role;

-- From 20261223090400_golf_message_edit_window.sql (HELD)
REVOKE EXECUTE ON FUNCTION public.golf_messages_keep_history() FROM public, anon, authenticated;

-- From 20261223090500_golf_group_departures.sql (HELD)
REVOKE EXECUTE ON FUNCTION public.golf_participants_clear_departure() FROM public, anon, authenticated;

-- From 20261223090700_golf_message_rules.sql (HELD)
REVOKE EXECUTE ON FUNCTION public.golf_conversation_can_leave(uuid) FROM public, anon;

GRANT EXECUTE ON FUNCTION public.golf_conversation_can_leave(uuid) TO authenticated, service_role;

-- Round corrections (HELD 20261223170000).
REVOKE ALL ON FUNCTION "helm_private"."golf_hole_snapshot"("p_round_id" "uuid", "p_hole_number" integer) FROM PUBLIC, "anon", "authenticated";
REVOKE ALL ON FUNCTION "helm_private"."apply_golf_round_correction"("p_round_id" "uuid", "p_hole_number" integer, "p_after" "jsonb") FROM PUBLIC, "anon", "authenticated";
REVOKE ALL ON FUNCTION "helm_private"."golf_correction_is_whole"("p_hole_number" integer, "p_after" "jsonb") FROM PUBLIC, "anon", "authenticated";
REVOKE ALL ON FUNCTION "helm_private"."golf_round_counting_team"("p_round_id" "uuid") FROM PUBLIC, "anon", "authenticated";
REVOKE ALL ON FUNCTION "helm_private"."golf_round_self_corrected"("p_round_id" "uuid") FROM PUBLIC, "anon", "authenticated";
REVOKE ALL ON FUNCTION "helm_private"."guard_golf_corrected_round_type"() FROM PUBLIC, "anon", "authenticated";
REVOKE ALL ON FUNCTION "helm_private"."guard_golf_corrected_round_link"() FROM PUBLIC, "anon", "authenticated";
REVOKE ALL ON FUNCTION "public"."request_golf_round_correction"("p_round_id" "uuid", "p_hole_number" integer, "p_after" "jsonb", "p_seen_shots" "uuid"[], "p_seen_corrections" integer) FROM PUBLIC, "anon";
GRANT ALL ON FUNCTION "public"."request_golf_round_correction"("p_round_id" "uuid", "p_hole_number" integer, "p_after" "jsonb", "p_seen_shots" "uuid"[], "p_seen_corrections" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."request_golf_round_correction"("p_round_id" "uuid", "p_hole_number" integer, "p_after" "jsonb", "p_seen_shots" "uuid"[], "p_seen_corrections" integer) TO "service_role";
REVOKE ALL ON FUNCTION "public"."decide_golf_round_correction"("p_correction_id" "uuid", "p_approve" boolean) FROM PUBLIC, "anon";
GRANT ALL ON FUNCTION "public"."decide_golf_round_correction"("p_correction_id" "uuid", "p_approve" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."decide_golf_round_correction"("p_correction_id" "uuid", "p_approve" boolean) TO "service_role";
