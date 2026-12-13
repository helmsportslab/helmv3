-- Rollback for 20261213140000_account_delete_attribution_set_null.sql. One transaction.
-- Rows removed by cascades after apply cannot be restored: this puts the
-- rules back, it does not bring back anything a deletion already removed.
-- Restores the pre-migration delete rules (NO ACTION; CASCADE kept where
-- production already had it) and the NOT NULLs.
-- Cost: account deletion is blocked again for coaches with these rows (409 /
-- 500 from DELETE /api/account/delete until the route is reverted too).
-- It FAILS while any column below holds a NULL left by a completed deletion;
-- that is deliberate: decide what those rows should point at before forcing it.
BEGIN;
SET LOCAL lock_timeout = '2s';

ALTER TABLE public.golf_goals
DROP CONSTRAINT golf_goals_created_by_user_id_fkey,
ADD CONSTRAINT golf_goals_created_by_user_id_fkey FOREIGN KEY (created_by_user_id) REFERENCES public.users (id),
ALTER COLUMN created_by_user_id SET NOT NULL,
DROP CONSTRAINT golf_goals_coach_id_if_assigned_fkey,
ADD CONSTRAINT golf_goals_coach_id_if_assigned_fkey FOREIGN KEY (coach_id_if_assigned) REFERENCES public.golf_coaches (id),
DROP CONSTRAINT golf_goals_origin_insight_id_fkey,
ADD CONSTRAINT golf_goals_origin_insight_id_fkey FOREIGN KEY (origin_insight_id) REFERENCES public.golf_coach_insights (id);

ALTER TABLE public.golf_qualifier_selections
DROP CONSTRAINT golf_qualifier_selections_selected_by_user_id_fkey,
ADD CONSTRAINT golf_qualifier_selections_selected_by_user_id_fkey FOREIGN KEY (selected_by_user_id) REFERENCES public.users (id),
ALTER COLUMN selected_by_user_id SET NOT NULL;

ALTER TABLE public.golf_travel_expenses
DROP CONSTRAINT golf_travel_expenses_created_by_fkey,
ADD CONSTRAINT golf_travel_expenses_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users (id),
ALTER COLUMN created_by SET NOT NULL;

ALTER TABLE public.baseball_box_score_uploads
DROP CONSTRAINT baseball_box_score_uploads_coach_id_fkey,
ADD CONSTRAINT baseball_box_score_uploads_coach_id_fkey FOREIGN KEY (coach_id) REFERENCES public.baseball_coaches (id),
ALTER COLUMN coach_id SET NOT NULL;

ALTER TABLE public.baseball_player_stats
DROP CONSTRAINT baseball_player_stats_coach_id_fkey,
ADD CONSTRAINT baseball_player_stats_coach_id_fkey FOREIGN KEY (coach_id) REFERENCES public.baseball_coaches (id),
ALTER COLUMN coach_id SET NOT NULL;

ALTER TABLE public.baseball_documents ALTER COLUMN uploaded_by SET NOT NULL;
ALTER TABLE public.baseball_document_versions ALTER COLUMN uploaded_by SET NOT NULL;

ALTER TABLE public.crm_automations
DROP CONSTRAINT crm_automations_created_by_fkey,
ADD CONSTRAINT crm_automations_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users (id),
ALTER COLUMN created_by SET NOT NULL;

ALTER TABLE public.crm_notes
DROP CONSTRAINT crm_notes_author_id_fkey,
ADD CONSTRAINT crm_notes_author_id_fkey FOREIGN KEY (author_id) REFERENCES auth.users (id),
ALTER COLUMN author_id SET NOT NULL;

ALTER TABLE public.crm_segments
DROP CONSTRAINT crm_segments_created_by_fkey,
ADD CONSTRAINT crm_segments_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users (id),
ALTER COLUMN created_by SET NOT NULL;

ALTER TABLE public.crm_sequence_enrollments
DROP CONSTRAINT crm_sequence_enrollments_enrolled_by_fkey,
ADD CONSTRAINT crm_sequence_enrollments_enrolled_by_fkey FOREIGN KEY (enrolled_by) REFERENCES auth.users (id),
ALTER COLUMN enrolled_by SET NOT NULL;

ALTER TABLE public.crm_sequences
DROP CONSTRAINT crm_sequences_created_by_fkey,
ADD CONSTRAINT crm_sequences_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users (id),
ALTER COLUMN created_by SET NOT NULL;

ALTER TABLE public.crm_tasks
DROP CONSTRAINT crm_tasks_created_by_fkey,
ADD CONSTRAINT crm_tasks_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users (id),
ALTER COLUMN created_by SET NOT NULL,
DROP CONSTRAINT crm_tasks_assignee_id_fkey,
ADD CONSTRAINT crm_tasks_assignee_id_fkey FOREIGN KEY (assignee_id) REFERENCES auth.users (id);

ALTER TABLE public.baseball_games
DROP CONSTRAINT baseball_games_created_by_fkey,
ADD CONSTRAINT baseball_games_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.baseball_coaches (id);

ALTER TABLE public.baseball_practice_blocks
DROP CONSTRAINT baseball_practice_blocks_coach_owner_id_fkey,
ADD CONSTRAINT baseball_practice_blocks_coach_owner_id_fkey FOREIGN KEY (coach_owner_id) REFERENCES public.baseball_coaches (id);

ALTER TABLE public.baseball_postgame_reviews
DROP CONSTRAINT baseball_postgame_reviews_coach_id_fkey,
ADD CONSTRAINT baseball_postgame_reviews_coach_id_fkey FOREIGN KEY (coach_id) REFERENCES public.baseball_coaches (id);

ALTER TABLE public.golf_academic_exclusions
DROP CONSTRAINT golf_academic_exclusions_excluded_by_fkey,
ADD CONSTRAINT golf_academic_exclusions_excluded_by_fkey FOREIGN KEY (excluded_by) REFERENCES public.golf_coaches (id);

ALTER TABLE public.golf_announcements
DROP CONSTRAINT golf_announcements_created_by_fkey,
ADD CONSTRAINT golf_announcements_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.golf_coaches (id);

ALTER TABLE public.golf_goal_suggestions
DROP CONSTRAINT golf_goal_suggestions_origin_insight_id_fkey,
ADD CONSTRAINT golf_goal_suggestions_origin_insight_id_fkey FOREIGN KEY (origin_insight_id) REFERENCES public.golf_coach_insights (id);

ALTER TABLE public.golf_travel_itineraries
DROP CONSTRAINT golf_travel_itineraries_created_by_fkey,
ADD CONSTRAINT golf_travel_itineraries_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.golf_coaches (id);

ALTER TABLE public.golf_task_templates
DROP CONSTRAINT golf_task_templates_created_by_fkey,
ADD CONSTRAINT golf_task_templates_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users (id);

ALTER TABLE public.golf_team_coachhelm_settings
DROP CONSTRAINT golf_team_coachhelm_settings_disabled_by_fkey,
ADD CONSTRAINT golf_team_coachhelm_settings_disabled_by_fkey FOREIGN KEY (disabled_by) REFERENCES public.users (id);

ALTER TABLE public.crm_coaches
DROP CONSTRAINT crm_coaches_archived_by_fkey,
ADD CONSTRAINT crm_coaches_archived_by_fkey FOREIGN KEY (archived_by) REFERENCES public.users (id),
DROP CONSTRAINT crm_coaches_created_by_fkey,
ADD CONSTRAINT crm_coaches_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users (id);

ALTER TABLE public.crm_contact_log
DROP CONSTRAINT crm_contact_log_created_by_fkey,
ADD CONSTRAINT crm_contact_log_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users (id);

ALTER TABLE public.crm_email_templates
DROP CONSTRAINT crm_email_templates_created_by_fkey,
ADD CONSTRAINT crm_email_templates_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users (id);

ALTER TABLE public.crm_events
DROP CONSTRAINT crm_events_created_by_fkey,
ADD CONSTRAINT crm_events_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users (id);

ALTER TABLE public.crm_email_suppressions
DROP CONSTRAINT crm_email_suppressions_suppressed_by_fkey,
ADD CONSTRAINT crm_email_suppressions_suppressed_by_fkey FOREIGN KEY (suppressed_by) REFERENCES auth.users (id);

ALTER TABLE public.baseball_team_invitations
DROP CONSTRAINT baseball_team_invitations_created_by_coach_id_fkey,
ADD CONSTRAINT baseball_team_invitations_created_by_coach_id_fkey FOREIGN KEY (created_by_coach_id) REFERENCES public.baseball_coaches (id);

ALTER TABLE public.baseball_practice_attendance
DROP CONSTRAINT baseball_practice_attendance_player_id_fkey,
ADD CONSTRAINT baseball_practice_attendance_player_id_fkey FOREIGN KEY (player_id) REFERENCES public.baseball_players (id);

-- baseball_practice_lineup_slots.player_id and baseball_postgame_review_items.player_id
-- stay ON DELETE CASCADE: that is what production had before the migration.

-- Group 1c: back to NOT NULL + ON DELETE CASCADE (the pre-migration rule).
ALTER TABLE public.baseball_announcements
DROP CONSTRAINT baseball_announcements_created_by_id_fkey,
ADD CONSTRAINT baseball_announcements_created_by_id_fkey FOREIGN KEY (created_by_id) REFERENCES public.baseball_coaches (id) ON DELETE CASCADE,
ALTER COLUMN created_by_id SET NOT NULL;

ALTER TABLE public.baseball_camps
DROP CONSTRAINT baseball_camps_coach_id_fkey,
ADD CONSTRAINT baseball_camps_coach_id_fkey FOREIGN KEY (coach_id) REFERENCES public.baseball_coaches (id) ON DELETE CASCADE,
ALTER COLUMN coach_id SET NOT NULL;

ALTER TABLE public.baseball_conversations
DROP CONSTRAINT baseball_conversations_created_by_fkey,
ADD CONSTRAINT baseball_conversations_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users (id) ON DELETE CASCADE,
ALTER COLUMN created_by SET NOT NULL;

ALTER TABLE public.golf_conversations
DROP CONSTRAINT golf_conversations_created_by_fkey,
ADD CONSTRAINT golf_conversations_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users (id) ON DELETE CASCADE,
ALTER COLUMN created_by SET NOT NULL;

ALTER TABLE public.baseball_developmental_plans
DROP CONSTRAINT baseball_developmental_plans_coach_id_fkey,
ADD CONSTRAINT baseball_developmental_plans_coach_id_fkey FOREIGN KEY (coach_id) REFERENCES public.baseball_coaches (id) ON DELETE CASCADE,
ALTER COLUMN coach_id SET NOT NULL;

ALTER TABLE public.baseball_stat_uploads
DROP CONSTRAINT baseball_stat_uploads_coach_id_fkey,
ADD CONSTRAINT baseball_stat_uploads_coach_id_fkey FOREIGN KEY (coach_id) REFERENCES public.baseball_coaches (id) ON DELETE CASCADE,
ALTER COLUMN coach_id SET NOT NULL;

ALTER TABLE public.baseball_task_templates
DROP CONSTRAINT baseball_task_templates_created_by_id_fkey,
ADD CONSTRAINT baseball_task_templates_created_by_id_fkey FOREIGN KEY (created_by_id) REFERENCES public.baseball_coaches (id) ON DELETE CASCADE,
ALTER COLUMN created_by_id SET NOT NULL;

ALTER TABLE public.baseball_tasks
DROP CONSTRAINT baseball_tasks_created_by_id_fkey,
ADD CONSTRAINT baseball_tasks_created_by_id_fkey FOREIGN KEY (created_by_id) REFERENCES public.baseball_coaches (id) ON DELETE CASCADE,
ALTER COLUMN created_by_id SET NOT NULL;

ALTER TABLE public.baseball_team_lineups
DROP CONSTRAINT baseball_team_lineups_created_by_coach_id_fkey,
ADD CONSTRAINT baseball_team_lineups_created_by_coach_id_fkey FOREIGN KEY (created_by_coach_id) REFERENCES public.baseball_coaches (id) ON DELETE CASCADE,
ALTER COLUMN created_by_coach_id SET NOT NULL;

ALTER TABLE public.baseball_travel_itineraries
DROP CONSTRAINT baseball_travel_itineraries_created_by_id_fkey,
ADD CONSTRAINT baseball_travel_itineraries_created_by_id_fkey FOREIGN KEY (created_by) REFERENCES public.baseball_coaches (id) ON DELETE CASCADE,
ALTER COLUMN created_by SET NOT NULL;

-- Group 3: the Lift Lab trigger and its function. anonymized_at stays (a
-- nullable column; dropping it would discard the record of who was
-- anonymized).
DROP TRIGGER IF EXISTS helm_lifting_athletes_anonymize_on_unlink ON public.helm_lifting_athletes;
DROP FUNCTION IF EXISTS helm_private.helm_lifting_athlete_anonymize();

COMMIT;
