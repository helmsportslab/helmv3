-- pgTAP contract for 20261216090100_golf_coachhelm_shown_reads_aggregate_first.sql.
--
-- The rewrite finds each read's newest exposure with max(shown_at) and then
-- reads the ladder off that exposure. What must still hold (the contract of
-- 20261021090000 and 20261115141500): one row per read shown to the team's
-- active players since p_since, dated from its newest non-hub_signal exposure,
-- with the ladder that exposure recorded; nothing for a read seen only on
-- hub_signal, before p_since, or by a player no longer active; nothing for a
-- caller who is not a coach of the team; no EXECUTE for anon.
--
-- Plan: 2 structural + 5 coach + 1 other coach + 1 anon = 9.

BEGIN;
\ir _helpers.sql

SELECT plan(9);

SELECT ok(
  pg_get_functiondef('public.golf_coachhelm_shown_reads(uuid, timestamptz)'::regprocedure) LIKE '%max(e.shown_at)%',
  'the function aggregates to the newest exposure per read before reading the ladder'
);
SELECT ok(
  NOT has_function_privilege('anon', 'public.golf_coachhelm_shown_reads(uuid, timestamptz)', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.golf_coachhelm_shown_reads(uuid, timestamptz)', 'EXECUTE'),
  'authenticated may execute it, anon may not'
);

DO $$
BEGIN
  INSERT INTO auth.users (id, email, role) VALUES
    ('00000000-0000-0000-0000-000012160001', 'coach@shownreads.test', 'authenticated'),
    ('00000000-0000-0000-0000-000012160002', 'other@shownreads.test', 'authenticated'),
    ('00000000-0000-0000-0000-000012160003', 'pa@shownreads.test',    'authenticated'),
    ('00000000-0000-0000-0000-000012160004', 'pb@shownreads.test',    'authenticated')
  ON CONFLICT DO NOTHING;

  -- Two organizations: golf_teams_org_gender_uidx allows one team per
  -- (organization, gender).
  INSERT INTO public.organizations (id, name, type) VALUES
    ('00000000-0000-0000-0000-000012160101', 'Shown Reads Org',   'college'),
    ('00000000-0000-0000-0000-000012160102', 'Shown Reads Other', 'college')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_teams (id, name, join_code, organization_id) VALUES
    ('00000000-0000-0000-0000-000012160201', 'Shown Reads Team',  'SHRD0001', '00000000-0000-0000-0000-000012160101'),
    ('00000000-0000-0000-0000-000012160202', 'Shown Reads Other', 'SHRD0002', '00000000-0000-0000-0000-000012160102')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_coaches (id, user_id, organization_id) VALUES
    ('00000000-0000-0000-0000-000012160301', '00000000-0000-0000-0000-000012160001', '00000000-0000-0000-0000-000012160101'),
    ('00000000-0000-0000-0000-000012160302', '00000000-0000-0000-0000-000012160002', '00000000-0000-0000-0000-000012160102')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_team_coach_staff (team_id, coach_id) VALUES
    ('00000000-0000-0000-0000-000012160201', '00000000-0000-0000-0000-000012160301'),
    ('00000000-0000-0000-0000-000012160202', '00000000-0000-0000-0000-000012160302')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_players (id, user_id, first_name, last_name) VALUES
    ('00000000-0000-0000-0000-000012160401', '00000000-0000-0000-0000-000012160003', 'Pat', 'A'),
    ('00000000-0000-0000-0000-000012160402', '00000000-0000-0000-0000-000012160004', 'Pat', 'B')
  ON CONFLICT DO NOTHING;

  -- A is active; B has left the team.
  INSERT INTO public.golf_team_members (team_id, player_id, status) VALUES
    ('00000000-0000-0000-0000-000012160201', '00000000-0000-0000-0000-000012160401', 'active'),
    ('00000000-0000-0000-0000-000012160201', '00000000-0000-0000-0000-000012160402', 'inactive')
  ON CONFLICT DO NOTHING;

  -- Reads: 1 shown twice (older 'watch', newer 'act', and a still newer hub_signal
  -- exposure that must not count); 2 shown only on hub_signal; 3 shown only before
  -- p_since; 4 shown only to the inactive player.
  -- Each with its own signature: golf_coach_insights_dedup_key is unique on
  -- (signature, player_id, coach_id, team_id) and NULLs do not make rows distinct.
  INSERT INTO public.golf_coach_insights (id, team_id, player_id, insight_type, title, signature) VALUES
    ('00000000-0000-0000-0000-000012160501', '00000000-0000-0000-0000-000012160201', '00000000-0000-0000-0000-000012160401', 'pattern_detected', 'Read one', 'pgtap-shown-reads-1'),
    ('00000000-0000-0000-0000-000012160502', '00000000-0000-0000-0000-000012160201', '00000000-0000-0000-0000-000012160401', 'pattern_detected', 'Read two', 'pgtap-shown-reads-2'),
    ('00000000-0000-0000-0000-000012160503', '00000000-0000-0000-0000-000012160201', '00000000-0000-0000-0000-000012160401', 'pattern_detected', 'Read three', 'pgtap-shown-reads-3'),
    ('00000000-0000-0000-0000-000012160504', '00000000-0000-0000-0000-000012160201', '00000000-0000-0000-0000-000012160402', 'pattern_detected', 'Read four', 'pgtap-shown-reads-4');

  INSERT INTO public.golf_insight_exposure (insight_id, player_id, surface, shown_at, rank_factors) VALUES
    ('00000000-0000-0000-0000-000012160501', '00000000-0000-0000-0000-000012160401', 'coach_feed', '2026-09-02T12:00:00Z', '{"ladder":"watch"}'),
    ('00000000-0000-0000-0000-000012160501', '00000000-0000-0000-0000-000012160401', NULL,         '2026-09-05T12:00:00Z', '{"ladder":"act"}'),
    ('00000000-0000-0000-0000-000012160501', '00000000-0000-0000-0000-000012160401', 'hub_signal', '2026-09-09T12:00:00Z', '{"ladder":"hub"}'),
    ('00000000-0000-0000-0000-000012160502', '00000000-0000-0000-0000-000012160401', 'hub_signal', '2026-09-03T12:00:00Z', '{"ladder":"hub"}'),
    ('00000000-0000-0000-0000-000012160503', '00000000-0000-0000-0000-000012160401', 'coach_feed', '2026-07-15T12:00:00Z', '{"ladder":"watch"}'),
    ('00000000-0000-0000-0000-000012160504', '00000000-0000-0000-0000-000012160402', 'coach_feed', '2026-09-04T12:00:00Z', '{"ladder":"act"}');
END $$;

-- As the team's coach.
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000012160001","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT is(
  (SELECT count(*)::int FROM public.golf_coachhelm_shown_reads('00000000-0000-0000-0000-000012160201', '2026-08-01T00:00:00Z')),
  1,
  'one row: hub_signal-only, before-the-season and inactive-player reads are left out'
);
SELECT is(
  (SELECT insight_id FROM public.golf_coachhelm_shown_reads('00000000-0000-0000-0000-000012160201', '2026-08-01T00:00:00Z')),
  '00000000-0000-0000-0000-000012160501'::uuid,
  'the row is the read shown on a counted surface'
);
SELECT is(
  (SELECT last_shown_at FROM public.golf_coachhelm_shown_reads('00000000-0000-0000-0000-000012160201', '2026-08-01T00:00:00Z')),
  '2026-09-05T12:00:00Z'::timestamptz,
  'dated from its newest non-hub_signal exposure'
);
SELECT is(
  (SELECT shown_ladder FROM public.golf_coachhelm_shown_reads('00000000-0000-0000-0000-000012160201', '2026-08-01T00:00:00Z')),
  'act',
  'with the ladder that newest exposure recorded'
);
SELECT is(
  (SELECT count(*)::int FROM public.golf_coachhelm_shown_reads('00000000-0000-0000-0000-000012160201', '2026-07-01T00:00:00Z')),
  2,
  'an earlier p_since brings the July read back'
);

-- As a coach of another team.
RESET ROLE;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000012160002","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT is(
  (SELECT count(*)::int FROM public.golf_coachhelm_shown_reads('00000000-0000-0000-0000-000012160201', '2026-07-01T00:00:00Z')),
  0,
  'a coach of another team gets no rows'
);

-- anon.
RESET ROLE;
SET LOCAL ROLE anon;
SELECT throws_ok(
  $$ SELECT * FROM public.golf_coachhelm_shown_reads('00000000-0000-0000-0000-000012160201', '2026-07-01T00:00:00Z') $$,
  '42501',
  NULL,
  'anon cannot call it'
);

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
