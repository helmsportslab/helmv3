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
--      travel expense and an itinerary, a baseball coach who uploaded a box
--      score and a document and made an invite code, and a baseball player
--      with an attendance mark can each be deleted; team rows stay, with the
--      creator column NULL; the invite code and the player's own mark go.
--
-- Plan arithmetic: 3 (schema) + 6 (golf coach) + 5 (baseball coach) +
-- 3 (baseball player) = 17. A miscounted plan aborts the runner loop and
-- skips later suites, so this is counted, not eyeballed.

BEGIN;
\ir _helpers.sql

SELECT plan(17);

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

-- ============================================================================
-- SEED. Ids in the 0000000ad0xx range.
--   Golf: org ...ad0001, coach user ...ad0010 (coach ...ad0011),
--         team ...ad0002, player ...ad0020, qualifier ...ad0030,
--         goal ...ad0040, itinerary ...ad0050, expense ...ad0051.
--   Baseball: org ...ad0101, coach user ...ad0110 (coach ...ad0111),
--         player user ...ad0120 (player ...ad0121), team ...ad0102,
--         upload ...ad0130, document ...ad0140, version ...ad0141,
--         invitation ...ad0150, practice ...ad0160, attendance ...ad0161.
-- ============================================================================
DO $$
BEGIN
  INSERT INTO public.organizations (id, name, type) VALUES
    ('00000000-0000-0000-0000-0000000ad001', 'Delete Test Golf Org', 'college'),
    ('00000000-0000-0000-0000-0000000ad101', 'Delete Test Baseball Org', 'college')
  ON CONFLICT DO NOTHING;

  INSERT INTO auth.users (id, email, role) VALUES
    ('00000000-0000-0000-0000-0000000ad010', 'deletegolfcoach@helm.test', 'authenticated'),
    ('00000000-0000-0000-0000-0000000ad110', 'deletebaseballcoach@helm.test', 'authenticated'),
    ('00000000-0000-0000-0000-0000000ad120', 'deletebaseballplayer@helm.test', 'authenticated')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.users (id, email, role) VALUES
    ('00000000-0000-0000-0000-0000000ad010', 'deletegolfcoach@helm.test', 'coach'),
    ('00000000-0000-0000-0000-0000000ad110', 'deletebaseballcoach@helm.test', 'coach'),
    ('00000000-0000-0000-0000-0000000ad120', 'deletebaseballplayer@helm.test', 'player')
  ON CONFLICT DO NOTHING;

  -- Golf ---------------------------------------------------------------------
  INSERT INTO public.golf_coaches (id, user_id, full_name) VALUES
    ('00000000-0000-0000-0000-0000000ad011', '00000000-0000-0000-0000-0000000ad010', 'Delete Golf Coach')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_teams (id, organization_id, name, join_code) VALUES
    ('00000000-0000-0000-0000-0000000ad002', '00000000-0000-0000-0000-0000000ad001', 'Delete Golf Team', 'DELGOLF1')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_players (id, first_name, last_name) VALUES
    ('00000000-0000-0000-0000-0000000ad020', 'Delete', 'Player')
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

-- ============================================================================
-- 3b. The baseball coach deletes their account.
-- ============================================================================

SELECT lives_ok(
  $$DELETE FROM auth.users WHERE id = '00000000-0000-0000-0000-0000000ad110'$$,
  'a baseball coach with a box score upload, a document and an invite code can be deleted'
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

SELECT * FROM finish();
ROLLBACK;
