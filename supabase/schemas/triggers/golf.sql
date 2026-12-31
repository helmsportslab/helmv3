CREATE OR REPLACE TRIGGER "approach_miss_details_reject_completed_round_mutation" BEFORE INSERT OR DELETE OR UPDATE ON "public"."approach_miss_details" FOR EACH ROW EXECUTE FUNCTION "helm_private"."reject_completed_round_detail_mutation"();

CREATE OR REPLACE TRIGGER "golf_event_documents_team_consistency" BEFORE INSERT OR UPDATE ON "public"."golf_event_documents" FOR EACH ROW EXECUTE FUNCTION "public"."golf_event_documents_assert_same_team"();

CREATE OR REPLACE TRIGGER "golf_events_touch_updated_at" BEFORE UPDATE ON "public"."golf_events" FOR EACH ROW WHEN (((old.* IS DISTINCT FROM new.*) AND (current_setting('helm.change_mark_writer'::text, true) IS DISTINCT FROM 'on'::text))) EXECUTE FUNCTION "public"."touch_updated_at"();

CREATE OR REPLACE TRIGGER "golf_global_patterns_touch" BEFORE UPDATE ON "public"."golf_global_patterns" FOR EACH ROW EXECUTE FUNCTION "public"."touch_updated_at"();

CREATE OR REPLACE TRIGGER "golf_holes_recompute_round_totals" AFTER INSERT OR DELETE OR UPDATE ON "public"."golf_holes" FOR EACH ROW EXECUTE FUNCTION "public"."golf_holes_recompute_round_totals_fn"();

CREATE OR REPLACE TRIGGER "golf_holes_reject_completed_round_mutation" BEFORE INSERT OR DELETE OR UPDATE ON "public"."golf_holes" FOR EACH ROW EXECUTE FUNCTION "helm_private"."reject_completed_round_child_mutation"();

CREATE CONSTRAINT TRIGGER "golf_holes_round_live" AFTER INSERT OR DELETE OR UPDATE OF "score", "par" ON "public"."golf_holes" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "helm_private"."golf_holes_round_live"();

CREATE OR REPLACE TRIGGER "golf_holes_set_gir" BEFORE INSERT OR UPDATE OF "par", "score", "putts", "gir", "up_and_down", "hole_number", "round_id" ON "public"."golf_holes" FOR EACH ROW EXECUTE FUNCTION "public"."golf_holes_set_gir_fn"();

CREATE OR REPLACE TRIGGER "golf_message_responses_poll_guard" BEFORE INSERT OR DELETE OR UPDATE ON "public"."golf_message_responses" FOR EACH ROW EXECUTE FUNCTION "public"."golf_message_responses_poll_guard"();

CREATE OR REPLACE TRIGGER "golf_message_responses_touch" BEFORE INSERT OR UPDATE ON "public"."golf_message_responses" FOR EACH ROW EXECUTE FUNCTION "public"."touch_updated_at"();

CREATE OR REPLACE TRIGGER "golf_messages_poll_freeze" BEFORE INSERT OR UPDATE ON "public"."golf_messages" FOR EACH ROW EXECUTE FUNCTION "public"."golf_messages_poll_freeze"();

CREATE OR REPLACE TRIGGER "golf_players_forget_on_unlink" AFTER UPDATE OF "user_id" ON "public"."golf_players" FOR EACH ROW WHEN ((("old"."user_id" IS NOT NULL) AND ("new"."user_id" IS NULL))) EXECUTE FUNCTION "helm_private"."golf_player_forget_on_unlink"();

CREATE OR REPLACE TRIGGER "golf_players_anonymize_on_unlink" BEFORE UPDATE OF "user_id" ON "public"."golf_players" FOR EACH ROW EXECUTE FUNCTION "public"."golf_player_anonymize_on_unlink"();

CREATE OR REPLACE TRIGGER "golf_qualifier_entries_prevent_active_round_stranding" BEFORE DELETE ON "public"."golf_qualifier_entries" FOR EACH ROW EXECUTE FUNCTION "helm_private"."prevent_qualifier_entry_active_round_stranding"();

CREATE OR REPLACE TRIGGER "golf_qualifiers_prevent_active_round_stranding" BEFORE DELETE ON "public"."golf_qualifiers" FOR EACH ROW EXECUTE FUNCTION "helm_private"."prevent_qualifier_active_round_stranding"();

CREATE OR REPLACE TRIGGER "golf_recruit_documents_same_team" BEFORE INSERT OR UPDATE ON "public"."golf_recruit_documents" FOR EACH ROW EXECUTE FUNCTION "public"."golf_recruit_documents_assert_same_team"();

CREATE OR REPLACE TRIGGER "golf_recruit_documents_touch" BEFORE UPDATE ON "public"."golf_recruit_documents" FOR EACH ROW EXECUTE FUNCTION "public"."golf_recruit_documents_touch_updated_at"();

CREATE OR REPLACE TRIGGER "golf_rounds_guard_lifecycle" BEFORE INSERT OR DELETE OR UPDATE ON "public"."golf_rounds" FOR EACH ROW EXECUTE FUNCTION "helm_private"."guard_golf_round_lifecycle"();

CREATE TRIGGER "golf_rounds_round_live_gone" BEFORE DELETE ON "public"."golf_rounds" FOR EACH ROW WHEN (("old"."status" = 'in_progress'::"text")) EXECUTE FUNCTION "helm_private"."golf_rounds_round_live_gone"();

CREATE CONSTRAINT TRIGGER "golf_rounds_round_live_ins" AFTER INSERT ON "public"."golf_rounds" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN ((("new"."team_id" IS NOT NULL) AND ("new"."status" = 'in_progress'::"text"))) EXECUTE FUNCTION "helm_private"."golf_rounds_round_live"();

CREATE CONSTRAINT TRIGGER "golf_rounds_round_live_upd" AFTER UPDATE OF "status", "round_type", "qualifier_id", "qualifier_round_number", "current_hole", "holes_played", "team_id", "course_name", "draft_data" ON "public"."golf_rounds" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN ((("old"."status" IS DISTINCT FROM "new"."status") OR ("old"."round_type" IS DISTINCT FROM "new"."round_type") OR ("old"."qualifier_id" IS DISTINCT FROM "new"."qualifier_id") OR ("old"."qualifier_round_number" IS DISTINCT FROM "new"."qualifier_round_number") OR ("old"."current_hole" IS DISTINCT FROM "new"."current_hole") OR ("old"."holes_played" IS DISTINCT FROM "new"."holes_played") OR ("old"."team_id" IS DISTINCT FROM "new"."team_id") OR ("old"."course_name" IS DISTINCT FROM "new"."course_name") OR (("old"."draft_data" -> 'holes'::"text") IS DISTINCT FROM ("new"."draft_data" -> 'holes'::"text")) OR (("old"."draft_data" -> 'startHole'::"text") IS DISTINCT FROM ("new"."draft_data" -> 'startHole'::"text")))) EXECUTE FUNCTION "helm_private"."golf_rounds_round_live"();

CREATE OR REPLACE TRIGGER "golf_same_correction_once" BEFORE INSERT ON "public"."golf_qualifier_score_corrections" FOR EACH ROW EXECUTE FUNCTION "public"."golf_skip_repeated_correction"();

CREATE OR REPLACE TRIGGER "golf_shots_reject_completed_round_mutation" BEFORE INSERT OR DELETE OR UPDATE ON "public"."golf_shots" FOR EACH ROW EXECUTE FUNCTION "helm_private"."reject_completed_round_child_mutation"();

CREATE OR REPLACE TRIGGER "golf_shots_refresh_hole_gir" AFTER INSERT OR DELETE OR UPDATE OF "round_id", "hole_number", "shot_number", "result" ON "public"."golf_shots" FOR EACH ROW EXECUTE FUNCTION "public"."golf_shots_refresh_hole_gir_fn"();

CREATE OR REPLACE TRIGGER "golf_task_reminders_updated_at" BEFORE UPDATE ON "public"."golf_task_reminders" FOR EACH ROW EXECUTE FUNCTION "public"."update_golf_task_reminders_updated_at"();

CREATE OR REPLACE TRIGGER "golf_team_join_requests_updated_at" BEFORE UPDATE ON "public"."golf_team_join_requests" FOR EACH ROW EXECUTE FUNCTION "public"."update_golf_team_join_requests_updated_at"();

CREATE OR REPLACE TRIGGER "golf_team_members_prevent_active_round_deactivation" BEFORE UPDATE OF "status" ON "public"."golf_team_members" FOR EACH ROW EXECUTE FUNCTION "helm_private"."prevent_active_team_member_deactivation"();

CREATE OR REPLACE TRIGGER "golf_team_members_prevent_active_round_stranding" BEFORE DELETE ON "public"."golf_team_members" FOR EACH ROW EXECUTE FUNCTION "helm_private"."prevent_team_member_active_round_stranding"();

CREATE OR REPLACE TRIGGER "golf_teams_prevent_active_round_stranding" BEFORE DELETE ON "public"."golf_teams" FOR EACH ROW EXECUTE FUNCTION "helm_private"."prevent_team_active_round_stranding"();

CREATE OR REPLACE TRIGGER "guard_golf_qualifier_round_cap" BEFORE INSERT OR UPDATE OF "num_rounds" ON "public"."golf_qualifiers" FOR EACH ROW EXECUTE FUNCTION "public"."prevent_golf_qualifier_round_cap_regression"();

CREATE OR REPLACE TRIGGER "putt_details_reject_completed_round_mutation" BEFORE INSERT OR DELETE OR UPDATE ON "public"."putt_details" FOR EACH ROW EXECUTE FUNCTION "helm_private"."reject_completed_round_detail_mutation"();

CREATE OR REPLACE TRIGGER "set_document_version_number_trigger" BEFORE INSERT ON "public"."golf_document_versions" FOR EACH ROW WHEN ((("new"."version_number" IS NULL) OR ("new"."version_number" = 0))) EXECUTE FUNCTION "public"."set_document_version_number"();

CREATE OR REPLACE TRIGGER "trg_golf_courses_set_normalized_name" BEFORE INSERT OR UPDATE OF "name" ON "public"."golf_courses" FOR EACH ROW EXECUTE FUNCTION "public"."golf_courses_set_normalized_name"();

CREATE OR REPLACE TRIGGER "trg_golf_task_templates_updated_at" BEFORE UPDATE ON "public"."golf_task_templates" FOR EACH ROW EXECUTE FUNCTION "public"."update_golf_task_templates_updated_at"();

CREATE OR REPLACE TRIGGER "trg_update_message_has_attachments" AFTER INSERT OR DELETE ON "public"."golf_message_attachments" FOR EACH ROW EXECUTE FUNCTION "public"."update_message_has_attachments"();

CREATE OR REPLACE TRIGGER "trg_update_player_stats_complete" AFTER INSERT OR DELETE OR UPDATE ON "public"."golf_round_stats_cache" FOR EACH ROW EXECUTE FUNCTION "public"."update_player_stats_complete"();

CREATE OR REPLACE TRIGGER "trg_update_round_stats_cache" AFTER INSERT OR UPDATE OF "status", "total_score", "score_to_par", "total_putts", "total_fairways_hit", "total_fairways", "total_gir", "total_gir_possible", "round_date", "holes_played" ON "public"."golf_rounds" FOR EACH ROW WHEN (("new"."status" = 'completed'::"text")) EXECUTE FUNCTION "public"."update_round_stats_cache"();

CREATE OR REPLACE TRIGGER "trigger_review_status_change" AFTER UPDATE ON "public"."golf_round_reviews" FOR EACH ROW WHEN (("old"."status" IS DISTINCT FROM "new"."status")) EXECUTE FUNCTION "public"."log_review_status_change"();

CREATE OR REPLACE TRIGGER "trigger_set_calendar_feed_token" BEFORE INSERT ON "public"."golf_calendar_feeds" FOR EACH ROW EXECUTE FUNCTION "public"."set_calendar_feed_token"();

CREATE OR REPLACE TRIGGER "update_approach_miss_details_updated_at" BEFORE UPDATE ON "public"."approach_miss_details" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();

CREATE OR REPLACE TRIGGER "update_document_version_info_trigger" AFTER INSERT ON "public"."golf_document_versions" FOR EACH ROW EXECUTE FUNCTION "public"."update_document_version_info"();

CREATE OR REPLACE TRIGGER "update_golf_academic_exclusions_updated_at" BEFORE UPDATE ON "public"."golf_academic_exclusions" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();

CREATE OR REPLACE TRIGGER "update_golf_announcements_updated_at" BEFORE UPDATE ON "public"."golf_announcements" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();

CREATE OR REPLACE TRIGGER "update_golf_attendance_summary_updated_at" BEFORE UPDATE ON "public"."golf_attendance_summary" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();

CREATE OR REPLACE TRIGGER "update_golf_calendar_feeds_updated_at" BEFORE UPDATE ON "public"."golf_calendar_feeds" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();

CREATE OR REPLACE TRIGGER "update_golf_causal_relationships_timestamp" BEFORE UPDATE ON "public"."golf_causal_relationships" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();

CREATE OR REPLACE TRIGGER "update_golf_coach_blocked_time_updated_at" BEFORE UPDATE ON "public"."golf_coach_blocked_time" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();

CREATE OR REPLACE TRIGGER "update_golf_coach_insights_updated_at" BEFORE UPDATE ON "public"."golf_coach_insights" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();

CREATE OR REPLACE TRIGGER "update_golf_confidence_calibration_timestamp" BEFORE UPDATE ON "public"."golf_confidence_calibration" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();

CREATE OR REPLACE TRIGGER "update_golf_message_attachments_updated_at" BEFORE UPDATE ON "public"."golf_message_attachments" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();

CREATE OR REPLACE TRIGGER "update_golf_player_stats_cache_updated_at" BEFORE UPDATE ON "public"."golf_player_stats_cache" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();

CREATE OR REPLACE TRIGGER "update_golf_round_reviews_updated_at" BEFORE UPDATE ON "public"."golf_round_reviews" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();

CREATE OR REPLACE TRIGGER "update_golf_round_stats_cache_updated_at" BEFORE UPDATE ON "public"."golf_round_stats_cache" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();

CREATE OR REPLACE TRIGGER "update_golf_shots_updated_at" BEFORE UPDATE ON "public"."golf_shots" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();

CREATE OR REPLACE TRIGGER "update_golf_team_coachhelm_settings_updated_at" BEFORE UPDATE ON "public"."golf_team_coachhelm_settings" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();

CREATE OR REPLACE TRIGGER "update_golf_team_members_updated_at" BEFORE UPDATE ON "public"."golf_team_members" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at"();

CREATE OR REPLACE TRIGGER "update_golf_team_settings_updated_at" BEFORE UPDATE ON "public"."golf_team_settings" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();

CREATE OR REPLACE TRIGGER "update_golf_travel_budgets_updated_at" BEFORE UPDATE ON "public"."golf_travel_budgets" FOR EACH ROW EXECUTE FUNCTION "public"."update_golf_expenses_updated_at"();

CREATE OR REPLACE TRIGGER "update_golf_travel_expenses_updated_at" BEFORE UPDATE ON "public"."golf_travel_expenses" FOR EACH ROW EXECUTE FUNCTION "public"."update_golf_expenses_updated_at"();

CREATE OR REPLACE TRIGGER "update_golf_travel_itineraries_updated_at" BEFORE UPDATE ON "public"."golf_travel_itineraries" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();

CREATE OR REPLACE TRIGGER "update_putt_details_updated_at" BEFORE UPDATE ON "public"."putt_details" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();

CREATE OR REPLACE TRIGGER "golf_coaches_guard_organization_id" BEFORE INSERT OR UPDATE OF "organization_id" ON "public"."golf_coaches" FOR EACH ROW EXECUTE FUNCTION "public"."guard_coach_organization_id"();

CREATE OR REPLACE TRIGGER "golf_team_terms_guard" BEFORE INSERT OR UPDATE ON "public"."golf_team_terms" FOR EACH ROW EXECUTE FUNCTION "public"."golf_team_terms_guard"();

CREATE OR REPLACE TRIGGER "golf_class_exceptions_guard" BEFORE INSERT ON "public"."golf_class_exceptions" FOR EACH ROW EXECUTE FUNCTION "public"."golf_class_exceptions_guard"();

CREATE OR REPLACE TRIGGER "golf_class_hold_mark_dirty" AFTER INSERT OR DELETE OR UPDATE ON "public"."golf_class_exceptions" FOR EACH ROW EXECUTE FUNCTION "public"."golf_class_hold_mark_dirty"();

CREATE OR REPLACE TRIGGER "golf_class_hold_mark_dirty" AFTER INSERT OR DELETE OR UPDATE ON "public"."golf_team_terms" FOR EACH ROW EXECUTE FUNCTION "public"."golf_class_hold_mark_dirty"();

CREATE OR REPLACE TRIGGER "golf_class_hold_mark_dirty" AFTER INSERT OR DELETE OR UPDATE ON "public"."golf_player_class_settings" FOR EACH ROW EXECUTE FUNCTION "public"."golf_class_hold_mark_dirty"();

CREATE OR REPLACE TRIGGER "golf_class_hold_mark_dirty" AFTER INSERT OR DELETE OR UPDATE ON "public"."golf_player_classes" FOR EACH ROW EXECUTE FUNCTION "public"."golf_class_hold_mark_dirty"();

CREATE OR REPLACE TRIGGER "golf_class_hold_mark_dirty" AFTER INSERT OR DELETE OR UPDATE ON "public"."golf_event_attendance" FOR EACH ROW EXECUTE FUNCTION "public"."golf_class_hold_mark_dirty"();

CREATE OR REPLACE TRIGGER "golf_messages_notify_anyway_insert" BEFORE INSERT ON "public"."golf_messages" FOR EACH ROW WHEN (("new"."notify_anyway" OR ("new"."notify_anyway_pushed_at" IS NOT NULL))) EXECUTE FUNCTION "public"."golf_messages_notify_anyway_guard"();

CREATE OR REPLACE TRIGGER "golf_messages_notify_anyway_update" BEFORE UPDATE OF "notify_anyway", "notify_anyway_pushed_at" ON "public"."golf_messages" FOR EACH ROW WHEN ((("new"."notify_anyway" IS DISTINCT FROM "old"."notify_anyway") OR ("new"."notify_anyway_pushed_at" IS DISTINCT FROM "old"."notify_anyway_pushed_at"))) EXECUTE FUNCTION "public"."golf_messages_notify_anyway_guard"();
CREATE OR REPLACE TRIGGER "golf_participants_read_mark" AFTER UPDATE OF "last_read_at" ON "public"."golf_conversation_participants" FOR EACH ROW WHEN ((("new"."last_read_at" IS NOT NULL) AND (("old"."last_read_at" IS NULL) OR ("new"."last_read_at" > "old"."last_read_at")))) EXECUTE FUNCTION "public"."golf_record_read_mark"();

CREATE OR REPLACE TRIGGER "golf_participants_read_marks_on_leave" AFTER DELETE ON "public"."golf_conversation_participants" FOR EACH ROW EXECUTE FUNCTION "public"."golf_forget_read_marks"();

CREATE OR REPLACE TRIGGER "golf_events_change_mark" BEFORE INSERT OR UPDATE ON "public"."golf_events" FOR EACH ROW EXECUTE FUNCTION "public"."golf_events_change_mark"();

-- P016 Tournaments: held migrations 20261024100000 (tables), 100100 (RLS)
-- and 100200 (RPCs, lineup guard), WRITTEN — HOLD — NOT APPLIED in production.
-- Generated 2026-10-25 by pg_dump of the three files applied in order to a
-- scratch Postgres 16 (docs/clubhouse/held/data/tournaments.md).

CREATE OR REPLACE TRIGGER "golf_tcp_touch" BEFORE UPDATE ON "public"."golf_tournament_coach_presence" FOR EACH ROW EXECUTE FUNCTION "public"."touch_updated_at"();

CREATE OR REPLACE TRIGGER "golf_ten_touch" BEFORE UPDATE ON "public"."golf_tournament_entry_notes" FOR EACH ROW EXECUTE FUNCTION "public"."touch_updated_at"();

CREATE OR REPLACE TRIGGER "golf_tournament_advice_givers_team_guard" BEFORE INSERT OR UPDATE ON "public"."golf_tournament_advice_givers" FOR EACH ROW EXECUTE FUNCTION "helm_private"."guard_tournament_team"();

CREATE OR REPLACE TRIGGER "golf_tournament_coach_presence_team_guard" BEFORE INSERT OR UPDATE ON "public"."golf_tournament_coach_presence" FOR EACH ROW EXECUTE FUNCTION "helm_private"."guard_tournament_team"();

CREATE OR REPLACE TRIGGER "golf_tournament_entries_lineup_guard" BEFORE INSERT OR DELETE OR UPDATE ON "public"."golf_tournament_entries" FOR EACH ROW EXECUTE FUNCTION "helm_private"."guard_tournament_lineup"();

CREATE OR REPLACE TRIGGER "golf_tournament_entries_team_guard" BEFORE INSERT OR UPDATE ON "public"."golf_tournament_entries" FOR EACH ROW EXECUTE FUNCTION "helm_private"."guard_tournament_team"();

CREATE OR REPLACE TRIGGER "golf_tournament_entries_touch" BEFORE UPDATE ON "public"."golf_tournament_entries" FOR EACH ROW EXECUTE FUNCTION "public"."touch_updated_at"();

CREATE OR REPLACE TRIGGER "golf_tournament_entry_notes_team_guard" BEFORE INSERT OR UPDATE ON "public"."golf_tournament_entry_notes" FOR EACH ROW EXECUTE FUNCTION "helm_private"."guard_tournament_team"();

CREATE OR REPLACE TRIGGER "golf_tournament_link_dismissals_team_guard" BEFORE INSERT OR UPDATE ON "public"."golf_tournament_link_dismissals" FOR EACH ROW EXECUTE FUNCTION "helm_private"."guard_tournament_team"();

CREATE OR REPLACE TRIGGER "golf_tournament_player_notes_team_guard" BEFORE INSERT OR UPDATE ON "public"."golf_tournament_player_notes" FOR EACH ROW EXECUTE FUNCTION "helm_private"."guard_tournament_team"();

CREATE OR REPLACE TRIGGER "golf_tournament_player_rounds_team_guard" BEFORE INSERT OR UPDATE ON "public"."golf_tournament_player_rounds" FOR EACH ROW EXECUTE FUNCTION "helm_private"."guard_tournament_team"();

CREATE OR REPLACE TRIGGER "golf_tournament_reflections_team_guard" BEFORE INSERT OR UPDATE ON "public"."golf_tournament_reflections" FOR EACH ROW EXECUTE FUNCTION "helm_private"."guard_tournament_team"();

CREATE OR REPLACE TRIGGER "golf_tournament_result_marks_team_guard" BEFORE INSERT OR UPDATE ON "public"."golf_tournament_result_marks" FOR EACH ROW EXECUTE FUNCTION "helm_private"."guard_tournament_team"();

CREATE OR REPLACE TRIGGER "golf_tournament_reviews_touch" BEFORE UPDATE ON "public"."golf_tournament_reviews" FOR EACH ROW EXECUTE FUNCTION "public"."touch_updated_at"();

CREATE OR REPLACE TRIGGER "golf_tournament_round_lineups_lineup_guard" BEFORE INSERT OR DELETE OR UPDATE ON "public"."golf_tournament_round_lineups" FOR EACH ROW EXECUTE FUNCTION "helm_private"."guard_tournament_lineup"();

CREATE OR REPLACE TRIGGER "golf_tournament_round_lineups_team_guard" BEFORE INSERT OR UPDATE ON "public"."golf_tournament_round_lineups" FOR EACH ROW EXECUTE FUNCTION "helm_private"."guard_tournament_team"();

CREATE OR REPLACE TRIGGER "golf_tournament_rounds_team_guard" BEFORE INSERT OR UPDATE ON "public"."golf_tournament_rounds" FOR EACH ROW EXECUTE FUNCTION "helm_private"."guard_tournament_team"();

CREATE OR REPLACE TRIGGER "golf_tournaments_touch" BEFORE UPDATE ON "public"."golf_tournaments" FOR EACH ROW EXECUTE FUNCTION "helm_private"."touch_tournament_version"();

CREATE OR REPLACE TRIGGER "golf_tpn_touch" BEFORE UPDATE ON "public"."golf_tournament_player_notes" FOR EACH ROW EXECUTE FUNCTION "public"."touch_updated_at"();

CREATE OR REPLACE TRIGGER "golf_tpr_touch" BEFORE UPDATE ON "public"."golf_tournament_player_rounds" FOR EACH ROW EXECUTE FUNCTION "public"."touch_updated_at"();

CREATE OR REPLACE TRIGGER "golf_tref_touch" BEFORE UPDATE ON "public"."golf_tournament_reflections" FOR EACH ROW EXECUTE FUNCTION "public"."touch_updated_at"();
-- P-5 (HELD 20261025040000 / 20261025040100)
CREATE OR REPLACE TRIGGER "golf_events_tournament_round_guard" BEFORE UPDATE OF "event_type", "team_id", "recurring", "recurrence_rule", "parent_event_id", "status", "title", "location", "course_id" ON "public"."golf_events" FOR EACH ROW WHEN (("old"."event_type" = 'tournament'::"text")) EXECUTE FUNCTION "helm_private"."guard_tournament_round_event"();

CREATE CONSTRAINT TRIGGER "golf_events_tournament_round_sync" AFTER UPDATE OF "start_time", "end_time", "all_day", "status" ON "public"."golf_events" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN ((("new"."event_type" = 'tournament'::"text") AND (("old"."start_time" IS DISTINCT FROM "new"."start_time") OR ("old"."all_day" IS DISTINCT FROM "new"."all_day") OR (("old"."status" = 'cancelled'::"text") AND ("new"."status" IS DISTINCT FROM 'cancelled'::"text"))))) EXECUTE FUNCTION "helm_private"."sync_tournament_round_from_event"();

-- Messages privacy fixes (HELD 20261107090000 / 20261107090100): identity guards, client sessions only
CREATE OR REPLACE TRIGGER "golf_participants_identity_guard" BEFORE UPDATE ON "public"."golf_conversation_participants" FOR EACH ROW WHEN ((("old"."id" IS DISTINCT FROM "new"."id") OR ("old"."conversation_id" IS DISTINCT FROM "new"."conversation_id") OR ("old"."user_id" IS DISTINCT FROM "new"."user_id") OR ("old"."joined_at" IS DISTINCT FROM "new"."joined_at"))) EXECUTE FUNCTION "public"."golf_participants_identity_guard"();

-- Messages privacy fixes (HELD 20261107090000): a new participant row starts from the defaults, client sessions only
CREATE OR REPLACE TRIGGER "golf_participants_insert_guard" BEFORE INSERT ON "public"."golf_conversation_participants" FOR EACH ROW EXECUTE FUNCTION "public"."golf_participants_insert_guard"();

CREATE OR REPLACE TRIGGER "golf_conversations_identity_guard" BEFORE UPDATE ON "public"."golf_conversations" FOR EACH ROW WHEN ((("old"."id" IS DISTINCT FROM "new"."id") OR ("old"."created_by" IS DISTINCT FROM "new"."created_by") OR ("old"."team_id" IS DISTINCT FROM "new"."team_id") OR ("old"."is_team_chat" IS DISTINCT FROM "new"."is_team_chat") OR ("old"."is_team_channel" IS DISTINCT FROM "new"."is_team_channel") OR ("old"."created_at" IS DISTINCT FROM "new"."created_at"))) EXECUTE FUNCTION "public"."golf_conversations_identity_guard"();

CREATE OR REPLACE TRIGGER "golf_messages_identity_guard" BEFORE UPDATE ON "public"."golf_messages" FOR EACH ROW WHEN ((("old"."id" IS DISTINCT FROM "new"."id") OR ("old"."conversation_id" IS DISTINCT FROM "new"."conversation_id") OR ("old"."sender_id" IS DISTINCT FROM "new"."sender_id") OR ("old"."created_at" IS DISTINCT FROM "new"."created_at") OR ("old"."kind" IS DISTINCT FROM "new"."kind") OR ("old"."reply_to_id" IS DISTINCT FROM "new"."reply_to_id"))) EXECUTE FUNCTION "public"."golf_messages_identity_guard"();

-- Team channel auto-join (HELD 20261110090200)
CREATE OR REPLACE TRIGGER "golf_team_members_join_team_channel" AFTER INSERT OR UPDATE OF "status" ON "public"."golf_team_members" FOR EACH ROW WHEN (("new"."status" = 'active'::"public"."team_member_status")) EXECUTE FUNCTION "helm_private"."golf_team_channel_join_member"();

CREATE OR REPLACE TRIGGER "golf_team_coach_staff_join_team_channel" AFTER INSERT ON "public"."golf_team_coach_staff" FOR EACH ROW EXECUTE FUNCTION "helm_private"."golf_team_channel_join_staff"();

-- Leaving a team (HELD 20261110090400): out of the team's channel and team chats when the last role on the team ends
CREATE OR REPLACE TRIGGER "golf_team_members_leave_team_chats" AFTER UPDATE OF "status" ON "public"."golf_team_members" FOR EACH ROW WHEN ((("old"."status" = 'active'::"public"."team_member_status") AND ("new"."status" IS DISTINCT FROM 'active'::"public"."team_member_status"))) EXECUTE FUNCTION "helm_private"."golf_team_chats_leave_member"();

CREATE OR REPLACE TRIGGER "golf_team_members_delete_leave_team_chats" AFTER DELETE ON "public"."golf_team_members" FOR EACH ROW EXECUTE FUNCTION "helm_private"."golf_team_chats_leave_member"();

-- Coach roster writes (HELD 20261110090700): identity guards on the roster and on join requests, client sessions only
CREATE OR REPLACE TRIGGER "golf_team_join_requests_identity_guard" BEFORE UPDATE ON "public"."golf_team_join_requests" FOR EACH ROW WHEN ((("old"."id" IS DISTINCT FROM "new"."id") OR ("old"."team_id" IS DISTINCT FROM "new"."team_id") OR ("old"."player_id" IS DISTINCT FROM "new"."player_id") OR (("new"."status" = 'pending'::"text") AND ("old"."status" IS DISTINCT FROM 'pending'::"text")))) EXECUTE FUNCTION "public"."golf_team_join_requests_identity_guard"();

CREATE OR REPLACE TRIGGER "golf_team_members_identity_guard" BEFORE UPDATE ON "public"."golf_team_members" FOR EACH ROW WHEN ((("old"."id" IS DISTINCT FROM "new"."id") OR ("old"."team_id" IS DISTINCT FROM "new"."team_id") OR ("old"."player_id" IS DISTINCT FROM "new"."player_id"))) EXECUTE FUNCTION "public"."golf_team_members_identity_guard"();

CREATE OR REPLACE TRIGGER "golf_team_coach_staff_leave_team_chats" AFTER DELETE ON "public"."golf_team_coach_staff" FOR EACH ROW EXECUTE FUNCTION "helm_private"."golf_team_chats_leave_staff"();

-- Messages v2 package M, M5 (HELD 20261031150000): leaving or hiding a conversation unpins it
CREATE OR REPLACE TRIGGER "golf_participants_unpin_on_leave" AFTER DELETE ON "public"."golf_conversation_participants" FOR EACH ROW EXECUTE FUNCTION "helm_private"."golf_unpin_on_participant_change"();

CREATE OR REPLACE TRIGGER "golf_participants_unpin_on_hide" AFTER UPDATE OF "hidden_at" ON "public"."golf_conversation_participants" FOR EACH ROW WHEN ((("new"."hidden_at" IS NOT NULL) AND ("old"."hidden_at" IS NULL))) EXECUTE FUNCTION "helm_private"."golf_unpin_on_participant_change"();

-- Demo write guard (HELD 20261115211100, DD-13): signed-in accounts cannot write demo-team rows
CREATE OR REPLACE TRIGGER "golf_demo_write_guard" BEFORE INSERT OR DELETE OR UPDATE ON "public"."golf_announcements" FOR EACH ROW EXECUTE FUNCTION "helm_private"."golf_demo_write_guard"();

CREATE OR REPLACE TRIGGER "golf_demo_write_guard" BEFORE INSERT OR DELETE OR UPDATE ON "public"."golf_documents" FOR EACH ROW EXECUTE FUNCTION "helm_private"."golf_demo_write_guard"();

CREATE OR REPLACE TRIGGER "golf_demo_write_guard" BEFORE INSERT OR DELETE OR UPDATE ON "public"."golf_event_attendance" FOR EACH ROW EXECUTE FUNCTION "helm_private"."golf_demo_write_guard"('event_id', 'golf_events');

CREATE OR REPLACE TRIGGER "golf_event_attendance_player_guard" BEFORE INSERT OR UPDATE ON "public"."golf_event_attendance" FOR EACH ROW EXECUTE FUNCTION "helm_private"."golf_event_attendance_player_guard"();

CREATE OR REPLACE TRIGGER "golf_demo_write_guard" BEFORE INSERT OR DELETE OR UPDATE ON "public"."golf_events" FOR EACH ROW EXECUTE FUNCTION "helm_private"."golf_demo_write_guard"();

CREATE OR REPLACE TRIGGER "golf_demo_write_guard" BEFORE INSERT OR DELETE OR UPDATE ON "public"."golf_holes" FOR EACH ROW EXECUTE FUNCTION "helm_private"."golf_demo_write_guard"('round_id', 'golf_rounds');

CREATE OR REPLACE TRIGGER "golf_demo_write_guard" BEFORE INSERT OR DELETE OR UPDATE ON "public"."golf_message_attachments" FOR EACH ROW EXECUTE FUNCTION "helm_private"."golf_demo_write_guard"('message_id', 'golf_messages');

CREATE OR REPLACE TRIGGER "golf_demo_write_guard" BEFORE INSERT OR DELETE OR UPDATE ON "public"."golf_messages" FOR EACH ROW EXECUTE FUNCTION "helm_private"."golf_demo_write_guard"('conversation_id', 'golf_conversations');

CREATE OR REPLACE TRIGGER "golf_demo_write_guard" BEFORE INSERT OR DELETE OR UPDATE ON "public"."golf_practice_plans" FOR EACH ROW EXECUTE FUNCTION "helm_private"."golf_demo_write_guard"();

CREATE OR REPLACE TRIGGER "golf_demo_write_guard" BEFORE INSERT OR DELETE OR UPDATE ON "public"."golf_qualifier_entries" FOR EACH ROW EXECUTE FUNCTION "helm_private"."golf_demo_write_guard"('qualifier_id', 'golf_qualifiers');

CREATE OR REPLACE TRIGGER "golf_demo_write_guard" BEFORE INSERT OR DELETE OR UPDATE ON "public"."golf_qualifiers" FOR EACH ROW EXECUTE FUNCTION "helm_private"."golf_demo_write_guard"();

CREATE OR REPLACE TRIGGER "golf_demo_write_guard" BEFORE INSERT OR DELETE OR UPDATE ON "public"."golf_rounds" FOR EACH ROW EXECUTE FUNCTION "helm_private"."golf_demo_write_guard"();

CREATE OR REPLACE TRIGGER "golf_demo_write_guard" BEFORE INSERT OR DELETE OR UPDATE ON "public"."golf_shots" FOR EACH ROW EXECUTE FUNCTION "helm_private"."golf_demo_write_guard"('round_id', 'golf_rounds');

CREATE OR REPLACE TRIGGER "golf_demo_write_guard" BEFORE INSERT OR DELETE OR UPDATE ON "public"."golf_task_assignments" FOR EACH ROW EXECUTE FUNCTION "helm_private"."golf_demo_write_guard"('task_id', 'golf_tasks');

CREATE OR REPLACE TRIGGER "golf_demo_write_guard" BEFORE INSERT OR DELETE OR UPDATE ON "public"."golf_tasks" FOR EACH ROW EXECUTE FUNCTION "helm_private"."golf_demo_write_guard"();

CREATE OR REPLACE TRIGGER "golf_demo_write_guard" BEFORE INSERT OR DELETE OR UPDATE ON "public"."golf_team_members" FOR EACH ROW EXECUTE FUNCTION "helm_private"."golf_demo_write_guard"();

CREATE OR REPLACE TRIGGER "golf_demo_write_guard" BEFORE INSERT OR DELETE OR UPDATE ON "public"."golf_tournament_entries" FOR EACH ROW EXECUTE FUNCTION "helm_private"."golf_demo_write_guard"();

CREATE OR REPLACE TRIGGER "golf_demo_write_guard" BEFORE INSERT OR DELETE OR UPDATE ON "public"."golf_tournaments" FOR EACH ROW EXECUTE FUNCTION "helm_private"."golf_demo_write_guard"();

CREATE OR REPLACE TRIGGER "golf_demo_write_guard" BEFORE INSERT OR DELETE OR UPDATE ON "public"."golf_travel_itineraries" FOR EACH ROW EXECUTE FUNCTION "helm_private"."golf_demo_write_guard"();

-- P016 Tournaments results integrity (HELD 20261202130000): a final, cancelled or official round freezes its scores (a_ runs first), and a score note moves to the coach-only table (b_).
CREATE OR REPLACE TRIGGER "golf_tpr_a_freeze" BEFORE INSERT OR DELETE OR UPDATE ON "public"."golf_tournament_player_rounds" FOR EACH ROW EXECUTE FUNCTION "helm_private"."guard_tournament_score_write"();

CREATE OR REPLACE TRIGGER "golf_tpr_b_note_private" BEFORE INSERT OR UPDATE ON "public"."golf_tournament_player_rounds" FOR EACH ROW EXECUTE FUNCTION "helm_private"."tournament_score_note_private"();

-- Our own field row: every tournament ends its transaction with the is_us golf_tournament_field_teams row.
CREATE CONSTRAINT TRIGGER "golf_tournaments_us_row" AFTER INSERT ON "public"."golf_tournaments" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "helm_private"."ensure_tournament_us_row"();

-- P016 (HELD 20261202130000): the linked GolfHelm round is the card, so its holes freeze with a final or cancelled tournament round and with an official event.
CREATE OR REPLACE TRIGGER "golf_holes_tournament_freeze" BEFORE INSERT OR DELETE OR UPDATE ON "public"."golf_holes" FOR EACH ROW EXECUTE FUNCTION "helm_private"."guard_tournament_linked_holes"();

CREATE OR REPLACE TRIGGER "golf_shots_tournament_freeze" BEFORE INSERT OR DELETE OR UPDATE ON "public"."golf_shots" FOR EACH ROW EXECUTE FUNCTION "helm_private"."guard_tournament_linked_holes"();
-- Practice (HELD 20261201100000): any publish or take-down clears a scheduled publish.
CREATE OR REPLACE TRIGGER "golf_practice_plans_publish_at_clear" BEFORE UPDATE OF "published_version", "taken_down_at" ON "public"."golf_practice_plans" FOR EACH ROW EXECUTE FUNCTION "public"."golf_practice_plans_publish_at_clear"();

CREATE OR REPLACE TRIGGER "golf_events_plan_same_team" BEFORE INSERT OR UPDATE OF "plan_id", "team_id" ON "public"."golf_events" FOR EACH ROW EXECUTE FUNCTION "public"."golf_events_plan_same_team"();

-- Practice (HELD 20261217200000): moving the event carries the plan's own time; a published version carries it.
CREATE OR REPLACE TRIGGER "golf_events_shift_practice_plan_time" AFTER UPDATE OF "start_time" ON "public"."golf_events" FOR EACH ROW EXECUTE FUNCTION "public"."golf_events_shift_practice_plan_time"();

CREATE OR REPLACE TRIGGER "golf_practice_plan_versions_own_time" BEFORE INSERT ON "public"."golf_practice_plan_versions" FOR EACH ROW EXECUTE FUNCTION "public"."golf_practice_plan_versions_own_time"();

CREATE OR REPLACE TRIGGER "golf_practice_plan_versions_score_format" BEFORE INSERT ON "public"."golf_practice_plan_versions" FOR EACH ROW EXECUTE FUNCTION "public"."golf_practice_plan_versions_score_format"();

CREATE OR REPLACE TRIGGER "golf_demo_write_guard" BEFORE INSERT OR DELETE OR UPDATE ON "public"."golf_content_reports" FOR EACH ROW EXECUTE FUNCTION "helm_private"."golf_demo_write_guard"();

CREATE OR REPLACE TRIGGER "golf_messages_removed_guard" BEFORE UPDATE OF "is_deleted", "content", "payload" ON "public"."golf_messages" FOR EACH ROW WHEN (("old"."is_deleted" IS TRUE)) EXECUTE FUNCTION "public"."golf_messages_removed_guard"();

-- Post marks (HELD 20261223080000).
CREATE OR REPLACE TRIGGER "golf_documents_mark_posts" BEFORE DELETE ON "public"."golf_documents" FOR EACH ROW EXECUTE FUNCTION "helm_private"."golf_documents_mark_posts"();

-- The server's own marks on a player (HELD 20261223235000).
CREATE OR REPLACE TRIGGER "golf_players_server_marks" BEFORE INSERT OR UPDATE OF "is_test", "anonymized_at" ON "public"."golf_players" FOR EACH ROW EXECUTE FUNCTION "helm_private"."golf_players_server_marks"();

CREATE OR REPLACE TRIGGER "golf_announcements_mark_edited" BEFORE UPDATE ON "public"."golf_announcements" FOR EACH ROW WHEN ((("old"."published_at" IS NOT NULL) AND (("old"."title" IS DISTINCT FROM "new"."title") OR ("old"."body" IS DISTINCT FROM "new"."body")))) EXECUTE FUNCTION "helm_private"."golf_announcements_mark_edited"();

CREATE OR REPLACE TRIGGER "golf_messages_sync_bell" AFTER UPDATE OF "content", "is_deleted" ON "public"."golf_messages" FOR EACH ROW WHEN ((("old"."content" IS DISTINCT FROM "new"."content") OR ("old"."is_deleted" IS DISTINCT FROM "new"."is_deleted"))) EXECUTE FUNCTION "helm_private"."golf_messages_sync_bell"();

-- An edit follows where the alert's owner starts to read (HELD 20261223221000).
CREATE OR REPLACE TRIGGER "golf_calendar_notifications_seat_start" BEFORE UPDATE OF "message" ON "public"."golf_calendar_notifications" FOR EACH ROW WHEN ((("old"."message_id" IS NOT NULL) AND ("old"."message" IS DISTINCT FROM "new"."message"))) EXECUTE FUNCTION "helm_private"."golf_calendar_notifications_seat_start"();

CREATE OR REPLACE TRIGGER "golf_participants_seat_start" BEFORE INSERT ON "public"."golf_conversation_participants" FOR EACH ROW EXECUTE FUNCTION "public"."golf_participants_seat_start"();

-- Course names (HELD 20261223160000).
CREATE OR REPLACE TRIGGER "golf_demo_write_guard" BEFORE INSERT OR DELETE OR UPDATE ON "public"."golf_course_same_names" FOR EACH ROW EXECUTE FUNCTION "helm_private"."golf_demo_write_guard"();

-- Confirmed squad (HELD 20261223200000).
CREATE OR REPLACE TRIGGER "golf_confirmed_squad_lock" AFTER INSERT OR DELETE OR UPDATE OF "qualifier_id", "player_id", "status" ON "public"."golf_qualifier_entries" FOR EACH ROW EXECUTE FUNCTION "helm_private"."golf_confirmed_squad_lock"('qualifier_id', 'player_id', 'status');

CREATE OR REPLACE TRIGGER "golf_confirmed_squad_lock" AFTER INSERT OR DELETE OR UPDATE ON "public"."golf_qualifier_round_courses" FOR EACH ROW EXECUTE FUNCTION "helm_private"."golf_confirmed_squad_lock"('qualifier_id', 'round_number', 'course_id', 'course_name', 'tee_id');

CREATE OR REPLACE TRIGGER "golf_confirmed_squad_lock" AFTER INSERT OR DELETE OR UPDATE ON "public"."golf_qualifier_selections" FOR EACH ROW EXECUTE FUNCTION "helm_private"."golf_confirmed_squad_lock"('qualifier_id', 'player_id', 'selection_type', 'coach_reasoning');

CREATE OR REPLACE TRIGGER "golf_confirmed_squad_lock" AFTER UPDATE OF "selection_slots_total", "selection_slots_coach_pick", "num_rounds", "course_id", "course_name" ON "public"."golf_qualifiers" FOR EACH ROW WHEN ((("old"."selection_state" = 'selected'::"text") AND ("new"."selection_state" = 'selected'::"text") AND (("old"."selection_slots_total" IS DISTINCT FROM "new"."selection_slots_total") OR ("old"."selection_slots_coach_pick" IS DISTINCT FROM "new"."selection_slots_coach_pick") OR ("old"."num_rounds" IS DISTINCT FROM "new"."num_rounds") OR ("old"."course_id" IS DISTINCT FROM "new"."course_id") OR ("old"."course_name" IS DISTINCT FROM "new"."course_name")))) EXECUTE FUNCTION "helm_private"."golf_confirmed_squad_lock"();

-- Reports follow the seat (HELD 20261223220000).
CREATE OR REPLACE TRIGGER "golf_content_reports_seat_start" BEFORE INSERT ON "public"."golf_content_reports" FOR EACH ROW EXECUTE FUNCTION "helm_private"."golf_content_reports_seat_start"();

-- From 20261223090400_golf_message_edit_window.sql (HELD)
CREATE TRIGGER golf_messages_edit_window
BEFORE UPDATE OF content ON public.golf_messages
FOR EACH ROW EXECUTE FUNCTION public.golf_messages_edit_window();

CREATE TRIGGER golf_messages_keep_history
AFTER UPDATE OF content, is_deleted ON public.golf_messages
FOR EACH ROW EXECUTE FUNCTION public.golf_messages_keep_history();

-- From 20261223090500_golf_group_departures.sql (HELD)
CREATE TRIGGER golf_participants_clear_departure
AFTER INSERT ON public.golf_conversation_participants
FOR EACH ROW EXECUTE FUNCTION public.golf_participants_clear_departure();

-- From 20261223090700_golf_message_rules.sql (HELD)
CREATE TRIGGER golf_messages_rules
BEFORE INSERT OR UPDATE OF content ON public.golf_messages
FOR EACH ROW EXECUTE FUNCTION public.golf_messages_rules();

-- Round corrections (HELD 20261223170000).
CREATE OR REPLACE TRIGGER "golf_demo_write_guard" BEFORE INSERT OR DELETE OR UPDATE ON "public"."golf_round_corrections" FOR EACH ROW EXECUTE FUNCTION "helm_private"."golf_demo_write_guard"();

CREATE OR REPLACE TRIGGER "guard_golf_corrected_round_link" BEFORE INSERT OR UPDATE OF "round_id" ON "public"."golf_tournament_player_rounds" FOR EACH ROW EXECUTE FUNCTION "helm_private"."guard_golf_corrected_round_link"();

CREATE OR REPLACE TRIGGER "guard_golf_corrected_round_type" BEFORE UPDATE OF "round_type", "qualifier_id" ON "public"."golf_rounds" FOR EACH ROW EXECUTE FUNCTION "helm_private"."guard_golf_corrected_round_type"();
