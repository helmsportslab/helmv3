-- STATUS: WRITTEN, NOT APPLIED. Apply after merge and review
--   (docs/operations/APPLY_PATH.md):
--   npm run db:apply --
--   supabase/migrations/20261213140000_account_delete_attribution_set_null.sql
-- pgTAP: supabase/tests/rls/account_delete_never_blocked.sql
--
-- WHY. App Store guideline 5.1.1(v): an app that lets people create an
-- account must let them delete it in the app. DELETE /api/account/delete
-- returned 409 "contact support" for any coach whose account had created a
-- goal, a qualifier selection, a travel expense or a box score upload, because
-- those rows point at the user with a NOT NULL, ON DELETE NO ACTION foreign
-- key. Deleting the auth user (which cascades to public.users and on to
-- golf_coaches / baseball_coaches / baseball_players) failed on them.
--
-- WHAT. Every foreign key reachable from auth.users by ON DELETE CASCADE that
-- could block that cascade, found on production and staging with a recursive
-- walk over pg_constraint (2026-12-13), gets a delete rule that cannot block:
--
--   1. Team-owned rows the person created: the "who did this" column becomes
--      nullable and ON DELETE SET NULL. The row stays with its team; every
--      policy on these tables reads team_id (or the player), never the
--      creator, so the team keeps seeing it. Nulling, not reassigning to the
--      head coach: the head coach did not create the row, the sibling
--      attribution columns in this schema are already SET NULL, and no code
--      needs an owner to read or edit these rows.
--        NOT NULL today, made nullable:
--          golf_goals.created_by_user_id               -> users
--          golf_qualifier_selections.selected_by_user_id -> users
--          golf_travel_expenses.created_by             -> users
--          baseball_box_score_uploads.coach_id         -> baseball_coaches
--          baseball_player_stats.coach_id              -> baseball_coaches
--          baseball_documents.uploaded_by              -> users (was SET NULL
--          baseball_document_versions.uploaded_by      -> users  on NOT NULL,
--                                                        which fails 23502)
--          crm_automations.created_by                  -> auth.users
--          crm_notes.author_id                         -> auth.users
--          crm_segments.created_by                     -> auth.users
--          crm_sequence_enrollments.enrolled_by        -> auth.users
--          crm_sequences.created_by                    -> auth.users
--          crm_tasks.created_by                        -> auth.users
--        Already nullable, NO ACTION today (the route nulled these by hand
--        before deleting; now the database does it in the same statement):
--          baseball_games.created_by, baseball_practice_blocks.coach_owner_id,
--          baseball_postgame_reviews.coach_id          -> baseball_coaches
--          golf_academic_exclusions.excluded_by, golf_announcements.created_by,
--          golf_goals.coach_id_if_assigned,
--          golf_travel_itineraries.created_by          -> golf_coaches
--          golf_goals.origin_insight_id,
--          golf_goal_suggestions.origin_insight_id     -> golf_coach_insights
--            (the coach's insights cascade away with the coach; the goal and
--            the suggestion stay)
--          golf_task_templates.created_by,
--          golf_team_coachhelm_settings.disabled_by,
--          crm_coaches.archived_by, crm_coaches.created_by,
--          crm_contact_log.created_by, crm_email_templates.created_by,
--          crm_events.created_by                       -> users
--          crm_email_suppressions.suppressed_by,
--          crm_tasks.assignee_id                       -> auth.users
--   2. ON DELETE CASCADE where the row has no meaning without its parent:
--          baseball_team_invitations.created_by_coach_id -> baseball_coaches
--            (the route already deleted a leaving coach's invite codes; this
--            makes the same rule part of the one delete statement)
--          baseball_practice_attendance.player_id      -> baseball_players
--            (a deleted player's own attendance marks, like every other
--            baseball_players child, which already cascade)
--          baseball_practice_lineup_slots.player_id,
--          baseball_postgame_review_items.player_id    -> baseball_players
--            (already CASCADE on production; staging drifted to NO ACTION.
--            Restated so both databases end the same.)
--
-- Every constraint keeps its name, columns and target; only the delete rule
-- (and, in group 1, NOT NULL) changes. No policy, grant, function, trigger,
-- index or data changes. Nothing is backfilled.
--
-- LOCKS. Each ALTER takes ACCESS EXCLUSIVE on its table and SHARE ROW
-- EXCLUSIVE on the referenced one for the rest of the transaction. The largest
-- table here is ~2,400 rows (crm_coaches), so each validating scan is
-- milliseconds; NOT VALID would buy nothing inside one transaction.
--
-- CODE ORDER. src/app/api/account/delete/route.ts (same PR) deletes the
-- account with one auth.admin.deleteUser call and no longer nulls these
-- columns first. Apply this right after the PR merges: until it is applied
-- that call fails for the affected coaches, atomically (nothing is removed),
-- and the person sees a retry message.
--
-- ROLLBACK: supabase/rollbacks/
-- ROLLBACK: 20261213140000_account_delete_attribution_set_null.rollback.sql
-- ROLLBACK: restores NO ACTION and the NOT NULLs; it fails while any of those
-- ROLLBACK: columns holds a NULL left by a deletion, by design.
--
-- VERIFY: select 1 where not exists (select 1 from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1] where c.contype = 'f' and c.conname in ('golf_goals_created_by_user_id_fkey', 'golf_qualifier_selections_selected_by_user_id_fkey', 'golf_travel_expenses_created_by_fkey', 'baseball_box_score_uploads_coach_id_fkey', 'baseball_player_stats_coach_id_fkey', 'crm_notes_author_id_fkey') and (c.confdeltype <> 'n' or a.attnotnull)); -- noqa: LT05
-- VERIFY: select 1 from pg_constraint where conname = 'baseball_team_invitations_created_by_coach_id_fkey' and confdeltype = 'c'; -- noqa: LT05
-- VERIFY: select 1 where not exists (select 1 from pg_attribute where attrelid in ('public.baseball_documents'::regclass, 'public.baseball_document_versions'::regclass) and attname = 'uploaded_by' and attnotnull); -- noqa: LT05

SET LOCAL lock_timeout = '5s';

-- ---------------------------------------------------------------------------
-- 1a. NOT NULL attribution columns: nullable, ON DELETE SET NULL.
-- Each FK is re-added with a validating scan on a table of at most a few
-- hundred rows; DROP NOT NULL is the point of the change (a deleted creator
-- leaves NULL behind).
-- ---------------------------------------------------------------------------

ALTER TABLE public.golf_goals
-- squawk-ignore ban-drop-not-null
ALTER COLUMN created_by_user_id DROP NOT NULL,
DROP CONSTRAINT IF EXISTS golf_goals_created_by_user_id_fkey,
-- squawk-ignore adding-foreign-key-constraint, constraint-missing-not-valid
ADD CONSTRAINT golf_goals_created_by_user_id_fkey
FOREIGN KEY (created_by_user_id) REFERENCES public.users (id) ON DELETE SET NULL;

ALTER TABLE public.golf_qualifier_selections
-- squawk-ignore ban-drop-not-null
ALTER COLUMN selected_by_user_id DROP NOT NULL,
DROP CONSTRAINT IF EXISTS golf_qualifier_selections_selected_by_user_id_fkey,
-- squawk-ignore adding-foreign-key-constraint, constraint-missing-not-valid
ADD CONSTRAINT golf_qualifier_selections_selected_by_user_id_fkey
FOREIGN KEY (selected_by_user_id) REFERENCES public.users (id) ON DELETE SET NULL;

ALTER TABLE public.golf_travel_expenses
-- squawk-ignore ban-drop-not-null
ALTER COLUMN created_by DROP NOT NULL,
DROP CONSTRAINT IF EXISTS golf_travel_expenses_created_by_fkey,
-- squawk-ignore adding-foreign-key-constraint, constraint-missing-not-valid
ADD CONSTRAINT golf_travel_expenses_created_by_fkey
FOREIGN KEY (created_by) REFERENCES public.users (id) ON DELETE SET NULL;

ALTER TABLE public.baseball_box_score_uploads
-- squawk-ignore ban-drop-not-null
ALTER COLUMN coach_id DROP NOT NULL,
DROP CONSTRAINT IF EXISTS baseball_box_score_uploads_coach_id_fkey,
-- squawk-ignore adding-foreign-key-constraint, constraint-missing-not-valid
ADD CONSTRAINT baseball_box_score_uploads_coach_id_fkey
FOREIGN KEY (coach_id) REFERENCES public.baseball_coaches (id) ON DELETE SET NULL;

ALTER TABLE public.baseball_player_stats
-- squawk-ignore ban-drop-not-null
ALTER COLUMN coach_id DROP NOT NULL,
DROP CONSTRAINT IF EXISTS baseball_player_stats_coach_id_fkey,
-- squawk-ignore adding-foreign-key-constraint, constraint-missing-not-valid
ADD CONSTRAINT baseball_player_stats_coach_id_fkey
FOREIGN KEY (coach_id) REFERENCES public.baseball_coaches (id) ON DELETE SET NULL;

-- Already ON DELETE SET NULL, but on a NOT NULL column, so the SET NULL itself
-- failed (23502) for any coach who had uploaded a document.
ALTER TABLE public.baseball_documents
-- squawk-ignore ban-drop-not-null
ALTER COLUMN uploaded_by DROP NOT NULL;

ALTER TABLE public.baseball_document_versions
-- squawk-ignore ban-drop-not-null
ALTER COLUMN uploaded_by DROP NOT NULL;

ALTER TABLE public.crm_automations
-- squawk-ignore ban-drop-not-null
ALTER COLUMN created_by DROP NOT NULL,
DROP CONSTRAINT IF EXISTS crm_automations_created_by_fkey,
-- squawk-ignore adding-foreign-key-constraint, constraint-missing-not-valid
ADD CONSTRAINT crm_automations_created_by_fkey
FOREIGN KEY (created_by) REFERENCES auth.users (id) ON DELETE SET NULL;

ALTER TABLE public.crm_notes
-- squawk-ignore ban-drop-not-null
ALTER COLUMN author_id DROP NOT NULL,
DROP CONSTRAINT IF EXISTS crm_notes_author_id_fkey,
-- squawk-ignore adding-foreign-key-constraint, constraint-missing-not-valid
ADD CONSTRAINT crm_notes_author_id_fkey
FOREIGN KEY (author_id) REFERENCES auth.users (id) ON DELETE SET NULL;

ALTER TABLE public.crm_segments
-- squawk-ignore ban-drop-not-null
ALTER COLUMN created_by DROP NOT NULL,
DROP CONSTRAINT IF EXISTS crm_segments_created_by_fkey,
-- squawk-ignore adding-foreign-key-constraint, constraint-missing-not-valid
ADD CONSTRAINT crm_segments_created_by_fkey
FOREIGN KEY (created_by) REFERENCES auth.users (id) ON DELETE SET NULL;

ALTER TABLE public.crm_sequence_enrollments
-- squawk-ignore ban-drop-not-null
ALTER COLUMN enrolled_by DROP NOT NULL,
DROP CONSTRAINT IF EXISTS crm_sequence_enrollments_enrolled_by_fkey,
-- squawk-ignore adding-foreign-key-constraint, constraint-missing-not-valid
ADD CONSTRAINT crm_sequence_enrollments_enrolled_by_fkey
FOREIGN KEY (enrolled_by) REFERENCES auth.users (id) ON DELETE SET NULL;

ALTER TABLE public.crm_sequences
-- squawk-ignore ban-drop-not-null
ALTER COLUMN created_by DROP NOT NULL,
DROP CONSTRAINT IF EXISTS crm_sequences_created_by_fkey,
-- squawk-ignore adding-foreign-key-constraint, constraint-missing-not-valid
ADD CONSTRAINT crm_sequences_created_by_fkey
FOREIGN KEY (created_by) REFERENCES auth.users (id) ON DELETE SET NULL;

ALTER TABLE public.crm_tasks
-- squawk-ignore ban-drop-not-null
ALTER COLUMN created_by DROP NOT NULL,
DROP CONSTRAINT IF EXISTS crm_tasks_created_by_fkey,
-- squawk-ignore adding-foreign-key-constraint, constraint-missing-not-valid
ADD CONSTRAINT crm_tasks_created_by_fkey
FOREIGN KEY (created_by) REFERENCES auth.users (id) ON DELETE SET NULL,
DROP CONSTRAINT IF EXISTS crm_tasks_assignee_id_fkey,
-- squawk-ignore adding-foreign-key-constraint, constraint-missing-not-valid
ADD CONSTRAINT crm_tasks_assignee_id_fkey
FOREIGN KEY (assignee_id) REFERENCES auth.users (id) ON DELETE SET NULL;

-- ---------------------------------------------------------------------------
-- 1b. Nullable attribution columns: NO ACTION -> ON DELETE SET NULL.
-- ---------------------------------------------------------------------------

ALTER TABLE public.baseball_games
DROP CONSTRAINT IF EXISTS baseball_games_created_by_fkey,
-- squawk-ignore adding-foreign-key-constraint, constraint-missing-not-valid
ADD CONSTRAINT baseball_games_created_by_fkey
FOREIGN KEY (created_by) REFERENCES public.baseball_coaches (id) ON DELETE SET NULL;

ALTER TABLE public.baseball_practice_blocks
DROP CONSTRAINT IF EXISTS baseball_practice_blocks_coach_owner_id_fkey,
-- squawk-ignore adding-foreign-key-constraint, constraint-missing-not-valid
ADD CONSTRAINT baseball_practice_blocks_coach_owner_id_fkey
FOREIGN KEY (coach_owner_id) REFERENCES public.baseball_coaches (id) ON DELETE SET NULL;

ALTER TABLE public.baseball_postgame_reviews
DROP CONSTRAINT IF EXISTS baseball_postgame_reviews_coach_id_fkey,
-- squawk-ignore adding-foreign-key-constraint, constraint-missing-not-valid
ADD CONSTRAINT baseball_postgame_reviews_coach_id_fkey
FOREIGN KEY (coach_id) REFERENCES public.baseball_coaches (id) ON DELETE SET NULL;

ALTER TABLE public.golf_academic_exclusions
DROP CONSTRAINT IF EXISTS golf_academic_exclusions_excluded_by_fkey,
-- squawk-ignore adding-foreign-key-constraint, constraint-missing-not-valid
ADD CONSTRAINT golf_academic_exclusions_excluded_by_fkey
FOREIGN KEY (excluded_by) REFERENCES public.golf_coaches (id) ON DELETE SET NULL;

ALTER TABLE public.golf_announcements
DROP CONSTRAINT IF EXISTS golf_announcements_created_by_fkey,
-- squawk-ignore adding-foreign-key-constraint, constraint-missing-not-valid
ADD CONSTRAINT golf_announcements_created_by_fkey
FOREIGN KEY (created_by) REFERENCES public.golf_coaches (id) ON DELETE SET NULL;

ALTER TABLE public.golf_goals
DROP CONSTRAINT IF EXISTS golf_goals_coach_id_if_assigned_fkey,
-- squawk-ignore adding-foreign-key-constraint, constraint-missing-not-valid
ADD CONSTRAINT golf_goals_coach_id_if_assigned_fkey
FOREIGN KEY (coach_id_if_assigned) REFERENCES public.golf_coaches (id) ON DELETE SET NULL,
DROP CONSTRAINT IF EXISTS golf_goals_origin_insight_id_fkey,
-- squawk-ignore adding-foreign-key-constraint, constraint-missing-not-valid
ADD CONSTRAINT golf_goals_origin_insight_id_fkey
FOREIGN KEY (origin_insight_id) REFERENCES public.golf_coach_insights (id) ON DELETE SET NULL;

ALTER TABLE public.golf_goal_suggestions
DROP CONSTRAINT IF EXISTS golf_goal_suggestions_origin_insight_id_fkey,
-- squawk-ignore adding-foreign-key-constraint, constraint-missing-not-valid
ADD CONSTRAINT golf_goal_suggestions_origin_insight_id_fkey
FOREIGN KEY (origin_insight_id) REFERENCES public.golf_coach_insights (id) ON DELETE SET NULL;

ALTER TABLE public.golf_travel_itineraries
DROP CONSTRAINT IF EXISTS golf_travel_itineraries_created_by_fkey,
-- squawk-ignore adding-foreign-key-constraint, constraint-missing-not-valid
ADD CONSTRAINT golf_travel_itineraries_created_by_fkey
FOREIGN KEY (created_by) REFERENCES public.golf_coaches (id) ON DELETE SET NULL;

ALTER TABLE public.golf_task_templates
DROP CONSTRAINT IF EXISTS golf_task_templates_created_by_fkey,
-- squawk-ignore adding-foreign-key-constraint, constraint-missing-not-valid
ADD CONSTRAINT golf_task_templates_created_by_fkey
FOREIGN KEY (created_by) REFERENCES public.users (id) ON DELETE SET NULL;

ALTER TABLE public.golf_team_coachhelm_settings
DROP CONSTRAINT IF EXISTS golf_team_coachhelm_settings_disabled_by_fkey,
-- squawk-ignore adding-foreign-key-constraint, constraint-missing-not-valid
ADD CONSTRAINT golf_team_coachhelm_settings_disabled_by_fkey
FOREIGN KEY (disabled_by) REFERENCES public.users (id) ON DELETE SET NULL;

ALTER TABLE public.crm_coaches
DROP CONSTRAINT IF EXISTS crm_coaches_archived_by_fkey,
-- squawk-ignore adding-foreign-key-constraint, constraint-missing-not-valid
ADD CONSTRAINT crm_coaches_archived_by_fkey
FOREIGN KEY (archived_by) REFERENCES public.users (id) ON DELETE SET NULL,
DROP CONSTRAINT IF EXISTS crm_coaches_created_by_fkey,
-- squawk-ignore adding-foreign-key-constraint, constraint-missing-not-valid
ADD CONSTRAINT crm_coaches_created_by_fkey
FOREIGN KEY (created_by) REFERENCES public.users (id) ON DELETE SET NULL;

ALTER TABLE public.crm_contact_log
DROP CONSTRAINT IF EXISTS crm_contact_log_created_by_fkey,
-- squawk-ignore adding-foreign-key-constraint, constraint-missing-not-valid
ADD CONSTRAINT crm_contact_log_created_by_fkey
FOREIGN KEY (created_by) REFERENCES public.users (id) ON DELETE SET NULL;

ALTER TABLE public.crm_email_templates
DROP CONSTRAINT IF EXISTS crm_email_templates_created_by_fkey,
-- squawk-ignore adding-foreign-key-constraint, constraint-missing-not-valid
ADD CONSTRAINT crm_email_templates_created_by_fkey
FOREIGN KEY (created_by) REFERENCES public.users (id) ON DELETE SET NULL;

ALTER TABLE public.crm_events
DROP CONSTRAINT IF EXISTS crm_events_created_by_fkey,
-- squawk-ignore adding-foreign-key-constraint, constraint-missing-not-valid
ADD CONSTRAINT crm_events_created_by_fkey
FOREIGN KEY (created_by) REFERENCES public.users (id) ON DELETE SET NULL;

ALTER TABLE public.crm_email_suppressions
DROP CONSTRAINT IF EXISTS crm_email_suppressions_suppressed_by_fkey,
-- squawk-ignore adding-foreign-key-constraint, constraint-missing-not-valid
ADD CONSTRAINT crm_email_suppressions_suppressed_by_fkey
FOREIGN KEY (suppressed_by) REFERENCES auth.users (id) ON DELETE SET NULL;

-- ---------------------------------------------------------------------------
-- 2. Rows that mean nothing without their parent: ON DELETE CASCADE.
-- ---------------------------------------------------------------------------

ALTER TABLE public.baseball_team_invitations
DROP CONSTRAINT IF EXISTS baseball_team_invitations_created_by_coach_id_fkey,
-- squawk-ignore adding-foreign-key-constraint, constraint-missing-not-valid
ADD CONSTRAINT baseball_team_invitations_created_by_coach_id_fkey
FOREIGN KEY (created_by_coach_id) REFERENCES public.baseball_coaches (id) ON DELETE CASCADE;

ALTER TABLE public.baseball_practice_attendance
DROP CONSTRAINT IF EXISTS baseball_practice_attendance_player_id_fkey,
-- squawk-ignore adding-foreign-key-constraint, constraint-missing-not-valid
ADD CONSTRAINT baseball_practice_attendance_player_id_fkey
FOREIGN KEY (player_id) REFERENCES public.baseball_players (id) ON DELETE CASCADE;

ALTER TABLE public.baseball_practice_lineup_slots
DROP CONSTRAINT IF EXISTS baseball_practice_lineup_slots_player_id_fkey,
-- squawk-ignore adding-foreign-key-constraint, constraint-missing-not-valid
ADD CONSTRAINT baseball_practice_lineup_slots_player_id_fkey
FOREIGN KEY (player_id) REFERENCES public.baseball_players (id) ON DELETE CASCADE;

ALTER TABLE public.baseball_postgame_review_items
DROP CONSTRAINT IF EXISTS baseball_postgame_review_items_player_id_fkey,
-- squawk-ignore adding-foreign-key-constraint, constraint-missing-not-valid
ADD CONSTRAINT baseball_postgame_review_items_player_id_fkey
FOREIGN KEY (player_id) REFERENCES public.baseball_players (id) ON DELETE CASCADE;
