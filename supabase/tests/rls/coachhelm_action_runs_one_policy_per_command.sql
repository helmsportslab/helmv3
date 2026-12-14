-- pgTAP contract for 20261214160000_coachhelm_action_runs_one_policy_per_command.sql
-- (Supabase advisor multiple_permissive_policies, 14 Dec 2026).
--
-- The action ledger's four policies (coach_only FOR ALL plus three player
-- policies) become one permissive policy per command, TO authenticated, each
-- the OR of the coach rule and the player rule. Access must be exactly what
-- it was: a coach reads and writes only their own rows; a player reads,
-- records and changes only their own rows, for a team they actively play on;
-- nobody deletes through the API (no grant), and the delete policy itself
-- reaches only the coach's own rows; anon has nothing.
--
-- Counts and statuses after a refused or invisible UPDATE are read with RLS
-- off (RESET role): as the acting user both read as 0 rows.
--
-- Plan arithmetic: 5 structure + 7 coach + 2 coach tamper check + 7 player
-- + 2 player tamper check + 2 anon + 3 delete policy = 28.

BEGIN;
\ir _helpers.sql

SELECT plan(28);

-- ---------------------------------------------------------------------------
-- Structure
-- ---------------------------------------------------------------------------
SELECT is(
  (SELECT count(*)::int FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'golf_coachhelm_action_runs'),
  4,
  'the ledger has exactly four policies'
);
SELECT results_eq(
  $$SELECT cmd::text FROM pg_policies
     WHERE schemaname = 'public' AND tablename = 'golf_coachhelm_action_runs'
     ORDER BY cmd$$,
  $$VALUES ('DELETE'), ('INSERT'), ('SELECT'), ('UPDATE')$$,
  'one policy per command: select, insert, update, delete'
);
SELECT is(
  (SELECT count(*)::int FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'golf_coachhelm_action_runs' AND cmd = 'ALL'),
  0,
  'no FOR ALL policy'
);
SELECT is(
  (SELECT count(*)::int FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'golf_coachhelm_action_runs'
      AND (roles <> '{authenticated}' OR permissive <> 'PERMISSIVE')),
  0,
  'every policy is permissive and to authenticated only'
);
SELECT is(
  (SELECT position('player_id' IN qual) FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'golf_coachhelm_action_runs' AND cmd = 'DELETE'),
  0,
  'the delete policy has no player branch: players never had delete'
);

DO $$
BEGIN
  INSERT INTO auth.users (id, email, role) VALUES
    ('00000000-0000-0000-0000-000012140001', 'c1@onepolicy.test', 'authenticated'),
    ('00000000-0000-0000-0000-000012140002', 'c2@onepolicy.test', 'authenticated'),
    ('00000000-0000-0000-0000-000012140003', 'pa@onepolicy.test', 'authenticated')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.organizations (id, name, type) VALUES
    ('00000000-0000-0000-0000-000012140101', 'One Policy Org',   'college'),
    ('00000000-0000-0000-0000-000012140102', 'One Policy Other', 'college')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_teams (id, name, join_code, organization_id) VALUES
    ('00000000-0000-0000-0000-000012140201', 'One Policy Team',  'ONEP0001', '00000000-0000-0000-0000-000012140101'),
    ('00000000-0000-0000-0000-000012140202', 'One Policy Other', 'ONEP0002', '00000000-0000-0000-0000-000012140102')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_coaches (id, user_id, organization_id) VALUES
    ('00000000-0000-0000-0000-000012140301', '00000000-0000-0000-0000-000012140001', '00000000-0000-0000-0000-000012140101'),
    ('00000000-0000-0000-0000-000012140302', '00000000-0000-0000-0000-000012140002', '00000000-0000-0000-0000-000012140102')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_team_coach_staff (team_id, coach_id) VALUES
    ('00000000-0000-0000-0000-000012140201', '00000000-0000-0000-0000-000012140301'),
    ('00000000-0000-0000-0000-000012140202', '00000000-0000-0000-0000-000012140302')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_players (id, user_id, first_name, last_name) VALUES
    ('00000000-0000-0000-0000-000012140401', '00000000-0000-0000-0000-000012140003', 'Pat', 'A')
  ON CONFLICT DO NOTHING;

  -- One team per organization (golf_teams_org_gender_uidx). Player A plays on
  -- the first team and is no longer active on the second.
  INSERT INTO public.golf_team_members (team_id, player_id, status) VALUES
    ('00000000-0000-0000-0000-000012140201', '00000000-0000-0000-0000-000012140401', 'active'),
    ('00000000-0000-0000-0000-000012140202', '00000000-0000-0000-0000-000012140401', 'inactive')
  ON CONFLICT DO NOTHING;

  -- Written as the owner (RLS off): coach 1's run, coach 2's run, player A's run.
  INSERT INTO public.golf_coachhelm_action_runs (id, coach_id, team_id, tool_name, proposed_input, idempotency_key) VALUES
    ('00000000-0000-0000-0000-000012140501', '00000000-0000-0000-0000-000012140301', '00000000-0000-0000-0000-000012140201', 'create_event', '{}', 'c1-key-1'),
    ('00000000-0000-0000-0000-000012140502', '00000000-0000-0000-0000-000012140302', '00000000-0000-0000-0000-000012140202', 'create_event', '{}', 'c2-key-1');
  INSERT INTO public.golf_coachhelm_action_runs (id, player_id, team_id, tool_name, proposed_input, idempotency_key) VALUES
    ('00000000-0000-0000-0000-000012140503', '00000000-0000-0000-0000-000012140401', '00000000-0000-0000-0000-000012140201', 'rsvp_event', '{}', 'a-key-1');
END $$;

SET LOCAL role TO authenticated;

-- ---------------------------------------------------------------------------
-- Coach 1
-- ---------------------------------------------------------------------------
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-000012140001", "role": "authenticated"}';

SELECT results_eq(
  $$SELECT id::text FROM public.golf_coachhelm_action_runs ORDER BY id$$,
  $$VALUES ('00000000-0000-0000-0000-000012140501')$$,
  'a coach reads only their own run: not another coach''s, not a player''s'
);
SELECT lives_ok(
  $$INSERT INTO public.golf_coachhelm_action_runs (coach_id, team_id, tool_name, proposed_input, idempotency_key)
    VALUES ('00000000-0000-0000-0000-000012140301', '00000000-0000-0000-0000-000012140201', 'create_event', '{}', 'c1-key-2')$$,
  'a coach records their own run'
);
SELECT throws_ok(
  $$INSERT INTO public.golf_coachhelm_action_runs (coach_id, team_id, tool_name, proposed_input, idempotency_key)
    VALUES ('00000000-0000-0000-0000-000012140302', '00000000-0000-0000-0000-000012140202', 'create_event', '{}', 'as-c2')$$,
  '42501', NULL,
  'a coach cannot write a run as another coach'
);
SELECT throws_ok(
  $$INSERT INTO public.golf_coachhelm_action_runs (player_id, team_id, tool_name, proposed_input, idempotency_key)
    VALUES ('00000000-0000-0000-0000-000012140401', '00000000-0000-0000-0000-000012140201', 'rsvp_event', '{}', 'c1-as-player')$$,
  '42501', NULL,
  'a coach cannot write a run as one of their players'
);
SELECT lives_ok(
  $$UPDATE public.golf_coachhelm_action_runs SET status = 'approved' WHERE id = '00000000-0000-0000-0000-000012140501'$$,
  'a coach can move their own run on'
);
SELECT throws_ok(
  $$UPDATE public.golf_coachhelm_action_runs SET coach_id = '00000000-0000-0000-0000-000012140302' WHERE id = '00000000-0000-0000-0000-000012140501'$$,
  '42501', NULL,
  'a coach cannot hand their run to another coach'
);
SELECT throws_ok(
  $$DELETE FROM public.golf_coachhelm_action_runs WHERE id = '00000000-0000-0000-0000-000012140501'$$,
  '42501', NULL,
  'a coach cannot delete a run through the API (no delete grant)'
);

UPDATE public.golf_coachhelm_action_runs SET status = 'cancelled'
 WHERE id IN ('00000000-0000-0000-0000-000012140502', '00000000-0000-0000-0000-000012140503');
RESET role;
SELECT is(
  (SELECT count(*)::int FROM public.golf_coachhelm_action_runs
    WHERE id IN ('00000000-0000-0000-0000-000012140502', '00000000-0000-0000-0000-000012140503') AND status = 'proposed'),
  2,
  'a coach cannot change another coach''s run or a player''s'
);
SELECT is(
  (SELECT status FROM public.golf_coachhelm_action_runs WHERE id = '00000000-0000-0000-0000-000012140501'),
  'approved',
  'the coach''s own update landed'
);
SET LOCAL role TO authenticated;

-- ---------------------------------------------------------------------------
-- Player A
-- ---------------------------------------------------------------------------
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-000012140003", "role": "authenticated"}';

SELECT results_eq(
  $$SELECT id::text FROM public.golf_coachhelm_action_runs ORDER BY id$$,
  $$VALUES ('00000000-0000-0000-0000-000012140503')$$,
  'a player reads only their own run: no coach''s'
);
SELECT lives_ok(
  $$INSERT INTO public.golf_coachhelm_action_runs (player_id, team_id, tool_name, proposed_input, idempotency_key)
    VALUES ('00000000-0000-0000-0000-000012140401', '00000000-0000-0000-0000-000012140201', 'rsvp_event', '{}', 'a-key-2')$$,
  'a player records their own run for a team they actively play on'
);
SELECT throws_ok(
  $$INSERT INTO public.golf_coachhelm_action_runs (player_id, team_id, tool_name, proposed_input, idempotency_key)
    VALUES ('00000000-0000-0000-0000-000012140401', '00000000-0000-0000-0000-000012140202', 'rsvp_event', '{}', 'a-inactive')$$,
  '42501', NULL,
  'a player cannot write a run for a team they are no longer active on'
);
SELECT throws_ok(
  $$INSERT INTO public.golf_coachhelm_action_runs (coach_id, team_id, tool_name, proposed_input, idempotency_key)
    VALUES ('00000000-0000-0000-0000-000012140301', '00000000-0000-0000-0000-000012140201', 'create_event', '{}', 'a-as-coach')$$,
  '42501', NULL,
  'a player cannot write a run as a coach'
);
SELECT lives_ok(
  $$UPDATE public.golf_coachhelm_action_runs SET status = 'approved' WHERE id = '00000000-0000-0000-0000-000012140503'$$,
  'a player can move their own run on (the Confirm claim)'
);
SELECT throws_ok(
  $$UPDATE public.golf_coachhelm_action_runs SET team_id = '00000000-0000-0000-0000-000012140202' WHERE id = '00000000-0000-0000-0000-000012140503'$$,
  '42501', NULL,
  'a player cannot move their run to a team they are not active on'
);
SELECT throws_ok(
  $$DELETE FROM public.golf_coachhelm_action_runs WHERE id = '00000000-0000-0000-0000-000012140503'$$,
  '42501', NULL,
  'a player cannot delete a run'
);

UPDATE public.golf_coachhelm_action_runs SET status = 'cancelled'
 WHERE id IN ('00000000-0000-0000-0000-000012140501', '00000000-0000-0000-0000-000012140502');
RESET role;
SELECT is(
  (SELECT count(*)::int FROM public.golf_coachhelm_action_runs
    WHERE id IN ('00000000-0000-0000-0000-000012140501', '00000000-0000-0000-0000-000012140502') AND status <> 'cancelled'),
  2,
  'a player cannot change a coach''s run'
);
SELECT is(
  (SELECT status FROM public.golf_coachhelm_action_runs WHERE id = '00000000-0000-0000-0000-000012140503'),
  'approved',
  'the player''s own update landed'
);

-- ---------------------------------------------------------------------------
-- anon
-- ---------------------------------------------------------------------------
SET LOCAL role TO anon;
SET LOCAL request.jwt.claims TO '{"role": "anon"}';
SELECT throws_ok(
  $$SELECT count(*) FROM public.golf_coachhelm_action_runs$$,
  '42501', NULL,
  'anon cannot read the ledger'
);
SELECT throws_ok(
  $$INSERT INTO public.golf_coachhelm_action_runs (player_id, team_id, tool_name, proposed_input, idempotency_key)
    VALUES ('00000000-0000-0000-0000-000012140401', '00000000-0000-0000-0000-000012140201', 'rsvp_event', '{}', 'anon')$$,
  '42501', NULL,
  'anon cannot write the ledger'
);
RESET role;

-- ---------------------------------------------------------------------------
-- The delete policy itself. authenticated has no DELETE grant, so the checks
-- above stop at the grant. Grant it here, inside this rolled-back
-- transaction, to prove the policy alone reaches only the coach's own rows.
-- ---------------------------------------------------------------------------
GRANT DELETE ON public.golf_coachhelm_action_runs TO authenticated;
SET LOCAL role TO authenticated;

SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-000012140003", "role": "authenticated"}';
DELETE FROM public.golf_coachhelm_action_runs WHERE id = '00000000-0000-0000-0000-000012140503';

SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-000012140001", "role": "authenticated"}';
DELETE FROM public.golf_coachhelm_action_runs
 WHERE id IN ('00000000-0000-0000-0000-000012140501', '00000000-0000-0000-0000-000012140502', '00000000-0000-0000-0000-000012140503');
RESET role;

SELECT is(
  (SELECT count(*)::int FROM public.golf_coachhelm_action_runs WHERE id = '00000000-0000-0000-0000-000012140503'),
  1,
  'even with a grant, a player cannot delete their run and a coach cannot delete a player''s'
);
SELECT is(
  (SELECT count(*)::int FROM public.golf_coachhelm_action_runs WHERE id = '00000000-0000-0000-0000-000012140502'),
  1,
  'even with a grant, a coach cannot delete another coach''s run'
);
SELECT is(
  (SELECT count(*)::int FROM public.golf_coachhelm_action_runs WHERE id = '00000000-0000-0000-0000-000012140501'),
  0,
  'with a grant, the delete policy lets a coach delete their own run (the reach FOR ALL gave)'
);

SELECT * FROM finish();
ROLLBACK;
