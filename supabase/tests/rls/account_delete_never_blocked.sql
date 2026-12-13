-- Account deletion is never blocked by a foreign key
-- (migration 20261213140000_account_delete_attribution_set_null.sql).
--
-- App Store guideline 5.1.1(v): in-app account deletion must complete.
-- DELETE /api/account/delete deletes the auth user with one
-- auth.admin.deleteUser call; that single statement cascades to public.users,
-- golf_coaches, baseball_coaches and baseball_players. This suite proves:
--
--   1. No foreign key reachable from auth.users through ON DELETE CASCADE has
--      a delete rule that can stop the cascade (NO ACTION / RESTRICT), and no
--      ON DELETE SET NULL sits on a NOT NULL column (which fails with 23502).
--      A new attribution column added without a delete rule fails here.
--   2. The named blockers carry the rule the migration gives them.
--   3. Behaviour: a golf coach who created a goal, a qualifier selection, a
--      travel expense, an itinerary and a team conversation, a baseball coach
--      who uploaded a box score and a document, made an invite code and
--      created a lineup, a camp, a development plan, a task, an announcement,
--      a stat upload, a task template, an itinerary and a team conversation,
--      and a baseball player with an attendance mark can each be deleted.
--      Team rows stay, with the creator column NULL, and so do the players'
--      rows under them (lineup spot, camp registration, task assignment, a
--      player's message); the invite code, the player's own mark and each
--      person's own messages go.
--   4. A deleted golf player's row stays for the team, anonymized; a deleted
--      Lift Lab athlete's row stays with its name cleared.
--
-- Plan arithmetic: 5 (schema) + 8 (golf coach) + 14 (baseball coach) +
-- 3 (baseball player) + 2 (golf player) + 2 (lifting athlete) = 34. A
-- miscounted plan aborts the runner loop and skips later suites, so this is
-- counted, not eyeballed.

BEGIN;
\ir _helpers.sql

SELECT plan(34);

-- ============================================================================
-- 1-2. Schema.
-- ============================================================================

SELECT is(
  (
    WITH RECURSIVE fks AS (
      SELECT
        c.conname::text AS conname,
        c.conrelid,
        c.confrelid,
        c.confdeltype,
        bool_and(a.attnotnull) AS notnull
      FROM pg_constraint c
      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
      WHERE c.contype = 'f'
      GROUP BY c.oid, c.conname, c.conrelid, c.confrelid, c.confdeltype
    ),
    reach (rel) AS (
      SELECT 'auth.users'::regclass::oid
      UNION
      SELECT f.conrelid FROM fks f JOIN reach r ON f.confrelid = r.rel WHERE f.confdeltype = 'c'
    )
    SELECT coalesce(array_agg(f.conname ORDER BY f.conname), '{}'::text[])
    FROM fks f
    WHERE f.confrelid IN (SELECT rel FROM reach)
      AND (f.confdeltype IN ('a', 'r') OR (f.confdeltype = 'n' AND f.notnull))
  ),
  '{}'::text[],
  'no foreign key can block the cascade from auth.users (no NO ACTION/RESTRICT, no SET NULL on a NOT NULL column)'
);

SELECT is(
  (
    SELECT coalesce(array_agg(c.conname::text ORDER BY c.conname), '{}'::text[])
    FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
    WHERE c.contype = 'f'
      AND c.conname IN (
        'golf_goals_created_by_user_id_fkey',
        'golf_qualifier_selections_selected_by_user_id_fkey',
        'golf_travel_expenses_created_by_fkey',
        'baseball_box_score_uploads_coach_id_fkey',
        'baseball_player_stats_coach_id_fkey'
      )
      AND c.confdeltype = 'n'
      AND NOT a.attnotnull
  ),
  ARRAY[
    'baseball_box_score_uploads_coach_id_fkey',
    'baseball_player_stats_coach_id_fkey',
    'golf_goals_created_by_user_id_fkey',
    'golf_qualifier_selections_selected_by_user_id_fkey',
    'golf_travel_expenses_created_by_fkey'
  ]::text[],
  'goal, qualifier selection, travel expense, box score and stat-line creators are nullable and ON DELETE SET NULL'
);

SELECT is(
  (SELECT confdeltype::text FROM pg_constraint
     WHERE conname = 'baseball_team_invitations_created_by_coach_id_fkey'),
  'c',
  'a leaving coach''s invite codes cascade away with the coach'
);

SELECT is(
  (
    SELECT count(*)::int
    FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
    WHERE c.contype = 'f'
      AND c.confdeltype = 'n'
      AND NOT a.attnotnull
      AND c.conname IN (
        'baseball_announcements_created_by_id_fkey',
        'baseball_camps_coach_id_fkey',
        'baseball_conversations_created_by_fkey',
        'golf_conversations_created_by_fkey',
        'baseball_developmental_plans_coach_id_fkey',
        'baseball_stat_uploads_coach_id_fkey',
        'baseball_task_templates_created_by_id_fkey',
        'baseball_tasks_created_by_id_fkey',
        'baseball_team_lineups_created_by_coach_id_fkey',
        'baseball_travel_itineraries_created_by_id_fkey'
      )
  ),
  10,
  'the ten team-content creator columns are nullable and ON DELETE SET NULL (they used to CASCADE)'
);

SELECT has_trigger(
  'public', 'helm_lifting_athletes', 'helm_lifting_athletes_anonymize_on_unlink',
  'helm_lifting_athletes clears the name when its user is deleted'
);

-- ============================================================================
-- SEED. Ids in the 0000000ad0xx range.
--   Golf: org ...ad0001, coach user ...ad0010 (coach ...ad0011),
--         team ...ad0002, player user ...ad0021 (player ...ad0020),
--         qualifier ...ad0030, goal ...ad0040, itinerary ...ad0050,
--         expense ...ad0051, conversation ...ad0060 (messages ...ad0061
--         coach, ...ad0062 player).
--   Baseball: org ...ad0101, coach user ...ad0110 (coach ...ad0111),
--         player user ...ad0120 (player ...ad0121), team ...ad0102,
--         upload ...ad0130, document ...ad0140, version ...ad0141,
--         invitation ...ad0150, practice ...ad0160, attendance ...ad0161,
--         conversation ...ad0170 (messages ...ad0171 coach, ...ad0172
--         player), lineup ...ad0180 (spot ...ad0181), camp ...ad0182
--         (registration ...ad0183), plan ...ad0184, task ...ad0185
--         (assignment ...ad0186), announcement ...ad0187, stat upload
--         ...ad0190, task template ...ad0191, itinerary ...ad0192.
--   Lift Lab: org ...ad0201, athlete user ...ad0210 (athlete ...ad0211).
-- ============================================================================
DO $$
BEGIN
  INSERT INTO public.organizations (id, name, type) VALUES
    ('00000000-0000-0000-0000-0000000ad001', 'Delete Test Golf Org', 'college'),
    ('00000000-0000-0000-0000-0000000ad101', 'Delete Test Baseball Org', 'college'),
    ('00000000-0000-0000-0000-0000000ad201', 'Delete Test Lifting Org', 'college')
  ON CONFLICT DO NOTHING;

  INSERT INTO auth.users (id, email, role) VALUES
    ('00000000-0000-0000-0000-0000000ad010', 'deletegolfcoach@helm.test', 'authenticated'),
    ('00000000-0000-0000-0000-0000000ad110', 'deletebaseballcoach@helm.test', 'authenticated'),
    ('00000000-0000-0000-0000-0000000ad120', 'deletebaseballplayer@helm.test', 'authenticated'),
    ('00000000-0000-0000-0000-0000000ad021', 'deletegolfplayer@helm.test', 'authenticated'),
    ('00000000-0000-0000-0000-0000000ad210', 'deleteliftathlete@helm.test', 'authenticated')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.users (id, email, role) VALUES
    ('00000000-0000-0000-0000-0000000ad010', 'deletegolfcoach@helm.test', 'coach'),
    ('00000000-0000-0000-0000-0000000ad110', 'deletebaseballcoach@helm.test', 'coach'),
    ('00000000-0000-0000-0000-0000000ad120', 'deletebaseballplayer@helm.test', 'player'),
    ('00000000-0000-0000-0000-0000000ad021', 'deletegolfplayer@helm.test', 'player'),
    ('00000000-0000-0000-0000-0000000ad210', 'deleteliftathlete@helm.test', 'player')
  ON CONFLICT DO NOTHING;

  -- Golf ---------------------------------------------------------------------
  INSERT INTO public.golf_coaches (id, user_id, full_name) VALUES
    ('00000000-0000-0000-0000-0000000ad011', '00000000-0000-0000-0000-0000000ad010', 'Delete Golf Coach')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_teams (id, organization_id, name, join_code) VALUES
    ('00000000-0000-0000-0000-0000000ad002', '00000000-0000-0000-0000-0000000ad001', 'Delete Golf Team', 'DELGOLF1')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_players (id, user_id, first_name, last_name, email) VALUES
    ('00000000-0000-0000-0000-0000000ad020', '00000000-0000-0000-0000-0000000ad021',
     'Delete', 'Player', 'deletegolfplayer@helm.test')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_metrics (metric_id, display_label, unit, direction, category) VALUES
    ('pgtap_account_delete_metric', 'pgTAP account delete metric', 'strokes', 'lower_better', 'scoring')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_goals
    (id, player_id, team_id, created_by_user_id, coach_id_if_assigned, creator_role, metric_id, title, category, ends_at)
  VALUES
    ('00000000-0000-0000-0000-0000000ad040', '00000000-0000-0000-0000-0000000ad020',
     '00000000-0000-0000-0000-0000000ad002', '00000000-0000-0000-0000-0000000ad010',
     '00000000-0000-0000-0000-0000000ad011', 'coach', 'pgtap_account_delete_metric',
     'Lower scoring average', 'scoring', now() + interval '30 days');

  INSERT INTO public.golf_qualifiers (id, team_id, name, start_date) VALUES
    ('00000000-0000-0000-0000-0000000ad030', '00000000-0000-0000-0000-0000000ad002', 'Delete Qualifier', current_date);

  INSERT INTO public.golf_qualifier_selections (qualifier_id, player_id, selection_type, selected_by_user_id) VALUES
    ('00000000-0000-0000-0000-0000000ad030', '00000000-0000-0000-0000-0000000ad020', 'coach_pick',
     '00000000-0000-0000-0000-0000000ad010');

  INSERT INTO public.golf_travel_itineraries (id, team_id, created_by) VALUES
    ('00000000-0000-0000-0000-0000000ad050', '00000000-0000-0000-0000-0000000ad002',
     '00000000-0000-0000-0000-0000000ad011');

  INSERT INTO public.golf_travel_expenses (id, team_id, itinerary_id, description, amount, created_by) VALUES
    ('00000000-0000-0000-0000-0000000ad051', '00000000-0000-0000-0000-0000000ad002',
     '00000000-0000-0000-0000-0000000ad050', 'Hotel', 120, '00000000-0000-0000-0000-0000000ad010');

  INSERT INTO public.golf_conversations (id, created_by, team_id) VALUES
    ('00000000-0000-0000-0000-0000000ad060', '00000000-0000-0000-0000-0000000ad010',
     '00000000-0000-0000-0000-0000000ad002');

  INSERT INTO public.golf_conversation_participants (conversation_id, user_id) VALUES
    ('00000000-0000-0000-0000-0000000ad060', '00000000-0000-0000-0000-0000000ad010'),
    ('00000000-0000-0000-0000-0000000ad060', '00000000-0000-0000-0000-0000000ad021');

  INSERT INTO public.golf_messages (id, conversation_id, sender_id, content) VALUES
    ('00000000-0000-0000-0000-0000000ad061', '00000000-0000-0000-0000-0000000ad060',
     '00000000-0000-0000-0000-0000000ad010', 'Tee times are posted'),
    ('00000000-0000-0000-0000-0000000ad062', '00000000-0000-0000-0000-0000000ad060',
     '00000000-0000-0000-0000-0000000ad021', 'Thanks coach');

  -- Baseball -----------------------------------------------------------------
  INSERT INTO public.baseball_coaches (id, user_id, coach_type, full_name) VALUES
    ('00000000-0000-0000-0000-0000000ad111', '00000000-0000-0000-0000-0000000ad110', 'college', 'Delete Baseball Coach')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.baseball_players (id, user_id, player_type, recruiting_activated) VALUES
    ('00000000-0000-0000-0000-0000000ad121', '00000000-0000-0000-0000-0000000ad120', 'college', false)
  ON CONFLICT DO NOTHING;

  INSERT INTO public.baseball_teams (id, organization_id, name, team_type, join_code) VALUES
    ('00000000-0000-0000-0000-0000000ad102', '00000000-0000-0000-0000-0000000ad101', 'Delete Baseball Team', 'college', 'DELBASE1')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.baseball_box_score_uploads (id, team_id, coach_id, filename) VALUES
    ('00000000-0000-0000-0000-0000000ad130', '00000000-0000-0000-0000-0000000ad102',
     '00000000-0000-0000-0000-0000000ad111', 'game1.csv');

  INSERT INTO public.baseball_documents (id, team_id, title, file_url, uploaded_by) VALUES
    ('00000000-0000-0000-0000-0000000ad140', '00000000-0000-0000-0000-0000000ad102', 'Playbook',
     'https://example.test/playbook.pdf', '00000000-0000-0000-0000-0000000ad110');

  INSERT INTO public.baseball_document_versions (id, document_id, file_url, uploaded_by) VALUES
    ('00000000-0000-0000-0000-0000000ad141', '00000000-0000-0000-0000-0000000ad140',
     'https://example.test/playbook-v1.pdf', '00000000-0000-0000-0000-0000000ad110');

  INSERT INTO public.baseball_team_invitations (id, team_id, code, created_by_coach_id) VALUES
    ('00000000-0000-0000-0000-0000000ad150', '00000000-0000-0000-0000-0000000ad102', 'DELINV01',
     '00000000-0000-0000-0000-0000000ad111');

  INSERT INTO public.baseball_practices (id, team_id, title) VALUES
    ('00000000-0000-0000-0000-0000000ad160', '00000000-0000-0000-0000-0000000ad102', 'Delete practice');

  INSERT INTO public.baseball_practice_attendance (id, team_id, practice_id, player_id, status) VALUES
    ('00000000-0000-0000-0000-0000000ad161', '00000000-0000-0000-0000-0000000ad102',
     '00000000-0000-0000-0000-0000000ad160', '00000000-0000-0000-0000-0000000ad121', 'present');

  INSERT INTO public.baseball_conversations (id, created_by, team_id) VALUES
    ('00000000-0000-0000-0000-0000000ad170', '00000000-0000-0000-0000-0000000ad110',
     '00000000-0000-0000-0000-0000000ad102');

  INSERT INTO public.baseball_conversation_participants (conversation_id, user_id) VALUES
    ('00000000-0000-0000-0000-0000000ad170', '00000000-0000-0000-0000-0000000ad110'),
    ('00000000-0000-0000-0000-0000000ad170', '00000000-0000-0000-0000-0000000ad120');

  INSERT INTO public.baseball_messages (id, conversation_id, sender_id, content) VALUES
    ('00000000-0000-0000-0000-0000000ad171', '00000000-0000-0000-0000-0000000ad170',
     '00000000-0000-0000-0000-0000000ad110', 'Bus leaves at 7'),
    ('00000000-0000-0000-0000-0000000ad172', '00000000-0000-0000-0000-0000000ad170',
     '00000000-0000-0000-0000-0000000ad120', 'On it');

  INSERT INTO public.baseball_team_lineups (id, team_id, created_by_coach_id, name) VALUES
    ('00000000-0000-0000-0000-0000000ad180', '00000000-0000-0000-0000-0000000ad102',
     '00000000-0000-0000-0000-0000000ad111', 'Delete lineup');

  INSERT INTO public.baseball_lineup_positions (id, lineup_id, batting_order, player_id) VALUES
    ('00000000-0000-0000-0000-0000000ad181', '00000000-0000-0000-0000-0000000ad180', 1,
     '00000000-0000-0000-0000-0000000ad121');

  INSERT INTO public.baseball_camps (id, coach_id, name, start_date, end_date) VALUES
    ('00000000-0000-0000-0000-0000000ad182', '00000000-0000-0000-0000-0000000ad111', 'Delete camp',
     current_date + 30, current_date + 32);

  INSERT INTO public.baseball_camp_registrations (id, camp_id, player_id) VALUES
    ('00000000-0000-0000-0000-0000000ad183', '00000000-0000-0000-0000-0000000ad182',
     '00000000-0000-0000-0000-0000000ad121');

  INSERT INTO public.baseball_developmental_plans (id, coach_id, player_id, team_id, title) VALUES
    ('00000000-0000-0000-0000-0000000ad184', '00000000-0000-0000-0000-0000000ad111',
     '00000000-0000-0000-0000-0000000ad121', '00000000-0000-0000-0000-0000000ad102', 'Delete plan');

  INSERT INTO public.baseball_tasks (id, team_id, title, created_by_id) VALUES
    ('00000000-0000-0000-0000-0000000ad185', '00000000-0000-0000-0000-0000000ad102', 'Delete task',
     '00000000-0000-0000-0000-0000000ad111');

  INSERT INTO public.baseball_task_assignments (id, task_id, player_id) VALUES
    ('00000000-0000-0000-0000-0000000ad186', '00000000-0000-0000-0000-0000000ad185',
     '00000000-0000-0000-0000-0000000ad121');

  INSERT INTO public.baseball_announcements (id, team_id, title, content, created_by_id) VALUES
    ('00000000-0000-0000-0000-0000000ad187', '00000000-0000-0000-0000-0000000ad102', 'Delete notice',
     'Practice moved', '00000000-0000-0000-0000-0000000ad111');

  INSERT INTO public.baseball_stat_uploads (id, coach_id, team_id, filename) VALUES
    ('00000000-0000-0000-0000-0000000ad190', '00000000-0000-0000-0000-0000000ad111',
     '00000000-0000-0000-0000-0000000ad102', 'stats.csv');

  INSERT INTO public.baseball_task_templates (id, team_id, title, created_by_id) VALUES
    ('00000000-0000-0000-0000-0000000ad191', '00000000-0000-0000-0000-0000000ad102', 'Delete template',
     '00000000-0000-0000-0000-0000000ad111');

  INSERT INTO public.baseball_travel_itineraries (id, team_id, event_name, created_by) VALUES
    ('00000000-0000-0000-0000-0000000ad192', '00000000-0000-0000-0000-0000000ad102', 'Delete trip',
     '00000000-0000-0000-0000-0000000ad111');

  -- Lift Lab -----------------------------------------------------------------
  INSERT INTO public.helm_lifting_athletes (id, organization_id, sport, user_id, first_name, last_name) VALUES
    ('00000000-0000-0000-0000-0000000ad211', '00000000-0000-0000-0000-0000000ad201', 'golf',
     '00000000-0000-0000-0000-0000000ad210', 'Lift', 'Athlete');
END
$$;

-- ============================================================================
-- 3a. The golf coach deletes their account.
-- ============================================================================

SELECT lives_ok(
  $$DELETE FROM auth.users WHERE id = '00000000-0000-0000-0000-0000000ad010'$$,
  'a golf coach with a goal, a qualifier selection, an itinerary and a travel expense can be deleted'
);

SELECT is(
  (SELECT count(*)::int FROM public.golf_goals
     WHERE id = '00000000-0000-0000-0000-0000000ad040'
       AND created_by_user_id IS NULL AND coach_id_if_assigned IS NULL),
  1,
  'the goal stays with the player, its creator and assigning coach set to NULL'
);

SELECT is(
  (SELECT count(*)::int FROM public.golf_qualifier_selections
     WHERE qualifier_id = '00000000-0000-0000-0000-0000000ad030' AND selected_by_user_id IS NULL),
  1,
  'the qualifier selection stays, its selector set to NULL'
);

SELECT is(
  (SELECT count(*)::int FROM public.golf_travel_expenses
     WHERE id = '00000000-0000-0000-0000-0000000ad051' AND created_by IS NULL),
  1,
  'the travel expense stays with the team, its creator set to NULL'
);

SELECT is(
  (SELECT count(*)::int FROM public.golf_travel_itineraries
     WHERE id = '00000000-0000-0000-0000-0000000ad050' AND created_by IS NULL),
  1,
  'the itinerary stays with the team, its creator set to NULL'
);

SELECT is(
  (SELECT count(*)::int FROM public.users WHERE id = '00000000-0000-0000-0000-0000000ad010')
  + (SELECT count(*)::int FROM public.golf_coaches WHERE id = '00000000-0000-0000-0000-0000000ad011'),
  0,
  'the golf coach''s users row and coach profile are gone'
);

SELECT is(
  (SELECT count(*)::int FROM public.golf_conversations
     WHERE id = '00000000-0000-0000-0000-0000000ad060' AND created_by IS NULL)
  + (SELECT count(*)::int FROM public.golf_messages WHERE id = '00000000-0000-0000-0000-0000000ad062'),
  2,
  'the golf team conversation stays, its creator set to NULL, with the player''s message in it'
);

SELECT is(
  (SELECT count(*)::int FROM public.golf_messages WHERE id = '00000000-0000-0000-0000-0000000ad061'),
  0,
  'the golf coach''s own message goes with the coach (sender_id stays ON DELETE CASCADE)'
);

-- ============================================================================
-- 3b. The baseball coach deletes their account.
-- ============================================================================

SELECT lives_ok(
  $$DELETE FROM auth.users WHERE id = '00000000-0000-0000-0000-0000000ad110'$$,
  'a baseball coach with uploads, a document, an invite code and team content can be deleted'
);

SELECT is(
  (SELECT count(*)::int FROM public.baseball_box_score_uploads
     WHERE id = '00000000-0000-0000-0000-0000000ad130' AND coach_id IS NULL),
  1,
  'the box score upload stays with the team, its coach set to NULL'
);

SELECT is(
  (SELECT count(*)::int FROM public.baseball_documents
     WHERE id = '00000000-0000-0000-0000-0000000ad140' AND uploaded_by IS NULL),
  1,
  'the team document stays, its uploader set to NULL'
);

SELECT is(
  (SELECT count(*)::int FROM public.baseball_document_versions
     WHERE id = '00000000-0000-0000-0000-0000000ad141' AND uploaded_by IS NULL),
  1,
  'the document version stays, its uploader set to NULL'
);

SELECT is(
  (SELECT count(*)::int FROM public.baseball_team_invitations
     WHERE id = '00000000-0000-0000-0000-0000000ad150'),
  0,
  'the coach''s invite code is gone'
);

SELECT is(
  (SELECT count(*)::int FROM public.baseball_team_lineups
     WHERE id = '00000000-0000-0000-0000-0000000ad180' AND created_by_coach_id IS NULL)
  + (SELECT count(*)::int FROM public.baseball_lineup_positions WHERE id = '00000000-0000-0000-0000-0000000ad181'),
  2,
  'the lineup stays, its coach set to NULL, with the player''s spot in it'
);

SELECT is(
  (SELECT count(*)::int FROM public.baseball_camps
     WHERE id = '00000000-0000-0000-0000-0000000ad182' AND coach_id IS NULL)
  + (SELECT count(*)::int FROM public.baseball_camp_registrations WHERE id = '00000000-0000-0000-0000-0000000ad183'),
  2,
  'the camp stays, its coach set to NULL, with the player''s registration'
);

SELECT is(
  (SELECT count(*)::int FROM public.baseball_developmental_plans
     WHERE id = '00000000-0000-0000-0000-0000000ad184' AND coach_id IS NULL),
  1,
  'the development plan stays with the player, its coach set to NULL'
);

SELECT is(
  (SELECT count(*)::int FROM public.baseball_tasks
     WHERE id = '00000000-0000-0000-0000-0000000ad185' AND created_by_id IS NULL)
  + (SELECT count(*)::int FROM public.baseball_task_assignments WHERE id = '00000000-0000-0000-0000-0000000ad186'),
  2,
  'the task stays, its creator set to NULL, with the player''s assignment'
);

SELECT is(
  (SELECT count(*)::int FROM public.baseball_announcements
     WHERE id = '00000000-0000-0000-0000-0000000ad187' AND created_by_id IS NULL),
  1,
  'the announcement stays with the team, its creator set to NULL'
);

SELECT is(
  (SELECT count(*)::int FROM public.baseball_stat_uploads
     WHERE id = '00000000-0000-0000-0000-0000000ad190' AND coach_id IS NULL)
  + (SELECT count(*)::int FROM public.baseball_task_templates
       WHERE id = '00000000-0000-0000-0000-0000000ad191' AND created_by_id IS NULL)
  + (SELECT count(*)::int FROM public.baseball_travel_itineraries
       WHERE id = '00000000-0000-0000-0000-0000000ad192' AND created_by IS NULL),
  3,
  'the stat upload, task template and itinerary stay with the team, their creator set to NULL'
);

SELECT is(
  (SELECT count(*)::int FROM public.baseball_conversations
     WHERE id = '00000000-0000-0000-0000-0000000ad170' AND created_by IS NULL),
  1,
  'the baseball team conversation stays, its creator set to NULL'
);

SELECT is(
  (SELECT count(*)::int FROM public.baseball_messages WHERE id = '00000000-0000-0000-0000-0000000ad172'),
  1,
  'the player''s message in that conversation stays'
);

SELECT is(
  (SELECT count(*)::int FROM public.baseball_messages WHERE id = '00000000-0000-0000-0000-0000000ad171'),
  0,
  'the baseball coach''s own message goes with the coach (sender_id stays ON DELETE CASCADE)'
);

-- ============================================================================
-- 3c. The baseball player deletes their account.
-- ============================================================================

SELECT lives_ok(
  $$DELETE FROM auth.users WHERE id = '00000000-0000-0000-0000-0000000ad120'$$,
  'a baseball player with a practice attendance mark can be deleted'
);

SELECT is(
  (SELECT count(*)::int FROM public.baseball_practice_attendance
     WHERE id = '00000000-0000-0000-0000-0000000ad161'),
  0,
  'the player''s own attendance mark goes with the player'
);

SELECT is(
  (SELECT count(*)::int FROM public.baseball_practices
     WHERE id = '00000000-0000-0000-0000-0000000ad160'),
  1,
  'the team''s practice stays'
);

-- ============================================================================
-- 4a. The golf player deletes their account: the row stays, anonymized.
-- ============================================================================

SELECT lives_ok(
  $$DELETE FROM auth.users WHERE id = '00000000-0000-0000-0000-0000000ad021'$$,
  'a golf player can be deleted'
);

SELECT is(
  (SELECT count(*)::int FROM public.golf_players
     WHERE id = '00000000-0000-0000-0000-0000000ad020'
       AND user_id IS NULL AND first_name IS NULL AND email IS NULL AND anonymized_at IS NOT NULL),
  1,
  'the golf player row stays for the team with first_name and email cleared and anonymized_at stamped'
);

-- ============================================================================
-- 4b. The Lift Lab athlete deletes their account: the name goes.
-- ============================================================================

SELECT lives_ok(
  $$DELETE FROM auth.users WHERE id = '00000000-0000-0000-0000-0000000ad210'$$,
  'a Lift Lab athlete can be deleted'
);

SELECT is(
  (SELECT count(*)::int FROM public.helm_lifting_athletes
     WHERE id = '00000000-0000-0000-0000-0000000ad211'
       AND user_id IS NULL AND first_name IS NULL AND last_name IS NULL AND anonymized_at IS NOT NULL),
  1,
  'the lifting athlete row stays with first_name and last_name cleared and anonymized_at stamped'
);

SELECT * FROM finish();
ROLLBACK;
