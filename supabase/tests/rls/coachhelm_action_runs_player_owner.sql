-- pgTAP contract for 20261211130000_coachhelm_action_runs_player_owner.sql
-- (CoachHelm Ask player actions, owner 11 Dec 2026).
--
-- The action ledger gains a player owner. What must hold: a player reads and
-- writes only their own rows, only for a team they are an active player on,
-- and never as a coach; a coach never sees or changes a player's row; anon has
-- nothing; every row has exactly one owner. The suite acts as real users
-- through request.jwt.claims.
--
-- Counts after a refused UPDATE are taken with RLS off: as the acting user a
-- refused update and an invisible row both read as 0.
--
-- Plan arithmetic: 4 structural + 2 owner CHECK + 9 player A + 1 player B
-- + 3 coach + 1 anon = 20.

BEGIN;
\ir _helpers.sql

SELECT plan(21);

-- ---------------------------------------------------------------------------
-- Structure
-- ---------------------------------------------------------------------------
SELECT has_column('public',
  'golf_coachhelm_action_runs',
  'player_id',
  'the ledger has a player owner column');
SELECT col_is_null('public',
  'golf_coachhelm_action_runs',
  'coach_id',
  'coach_id is nullable, for a player''s row');
SELECT is(
  (SELECT count(*)::int FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'golf_coachhelm_action_runs'
      -- One policy per command since 20261214160000 (each the OR of the coach
      -- and player rules); before it, three coachhelm_action_runs_player_*.
      AND policyname IN ('coachhelm_action_runs_select', 'coachhelm_action_runs_insert', 'coachhelm_action_runs_update')
      AND roles = '{authenticated}'),
  3,
  'select, insert and update policies carry the player rule, each to authenticated only'
);
-- The coach's delete policy (once part of coach_only FOR ALL, its own policy
-- since 20261214160000) has no grant behind it: the ledger is never erased.
SELECT ok(
  NOT has_table_privilege('authenticated', 'public.golf_coachhelm_action_runs', 'DELETE'),
  'no delete grant: nobody deletes a ledger row through the API'
);

DO $$
BEGIN
  INSERT INTO auth.users (id, email, role) VALUES
    ('00000000-0000-0000-0000-000012110001', 'coach@playerruns.test', 'authenticated'),
    ('00000000-0000-0000-0000-000012110002', 'pa@playerruns.test',    'authenticated'),
    ('00000000-0000-0000-0000-000012110003', 'pb@playerruns.test',    'authenticated')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.organizations (id, name, type) VALUES
    ('00000000-0000-0000-0000-000012110101', 'Player Runs Org', 'college')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_teams (id, name, join_code, organization_id) VALUES
    ('00000000-0000-0000-0000-000012110201', 'Player Runs Team',  'PRUN0001', '00000000-0000-0000-0000-000012110101'),
    ('00000000-0000-0000-0000-000012110202', 'Player Runs Other', 'PRUN0002', '00000000-0000-0000-0000-000012110101')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_coaches (id, user_id, organization_id) VALUES
    ('00000000-0000-0000-0000-000012110301', '00000000-0000-0000-0000-000012110001', '00000000-0000-0000-0000-000012110101')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_team_coach_staff (team_id, coach_id) VALUES
    ('00000000-0000-0000-0000-000012110201', '00000000-0000-0000-0000-000012110301')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_players (id, user_id, first_name, last_name) VALUES
    ('00000000-0000-0000-0000-000012110401', '00000000-0000-0000-0000-000012110002', 'Pat', 'A'),
    ('00000000-0000-0000-0000-000012110402', '00000000-0000-0000-0000-000012110003', 'Pat', 'B')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_team_members (team_id, player_id, status) VALUES
    ('00000000-0000-0000-0000-000012110201', '00000000-0000-0000-0000-000012110401', 'active'),
    ('00000000-0000-0000-0000-000012110201', '00000000-0000-0000-0000-000012110402', 'active')
  ON CONFLICT DO NOTHING;

  -- One coach row and one row for player B, written as the owner (RLS off).
  INSERT INTO public.golf_coachhelm_action_runs (id, coach_id, team_id, tool_name, proposed_input, idempotency_key) VALUES
    ('00000000-0000-0000-0000-000012110501', '00000000-0000-0000-0000-000012110301', '00000000-0000-0000-0000-000012110201', 'create_event', '{}', 'coach-key-1');
  INSERT INTO public.golf_coachhelm_action_runs (id, player_id, team_id, tool_name, proposed_input, idempotency_key) VALUES
    ('00000000-0000-0000-0000-000012110502', '00000000-0000-0000-0000-000012110402', '00000000-0000-0000-0000-000012110201', 'rsvp_event', '{}', 'b-key-1');
END $$;

-- ---------------------------------------------------------------------------
-- Exactly one owner, whoever writes the row
-- ---------------------------------------------------------------------------
SELECT throws_ok(
  $$INSERT INTO public.golf_coachhelm_action_runs (team_id, tool_name, proposed_input, idempotency_key)
    VALUES ('00000000-0000-0000-0000-000012110201', 'rsvp_event', '{}', 'nobody')$$,
  '23514', NULL,
  'a row with no owner is refused'
);
SELECT throws_ok(
  $$INSERT INTO public.golf_coachhelm_action_runs (coach_id, player_id, team_id, tool_name, proposed_input, idempotency_key)
    VALUES ('00000000-0000-0000-0000-000012110301', '00000000-0000-0000-0000-000012110401', '00000000-0000-0000-0000-000012110201', 'rsvp_event', '{}', 'both')$$,
  '23514', NULL,
  'a row with both a coach and a player owner is refused'
);

SET LOCAL role TO authenticated;

-- ---------------------------------------------------------------------------
-- Player A
-- ---------------------------------------------------------------------------
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-000012110002", "role": "authenticated"}';

SELECT lives_ok(
  $$INSERT INTO public.golf_coachhelm_action_runs (id, player_id, team_id, tool_name, proposed_input, idempotency_key)
    VALUES ('00000000-0000-0000-0000-000012110503', '00000000-0000-0000-0000-000012110401', '00000000-0000-0000-0000-000012110201', 'rsvp_event', '{}', 'a-key-1')$$,
  'a player records their own run for their own team'
);
SELECT is(
  (SELECT count(*)::int FROM public.golf_coachhelm_action_runs),
  1,
  'a player reads only their own run: not a teammate''s, not the coach''s'
);
SELECT throws_ok(
  $$INSERT INTO public.golf_coachhelm_action_runs (player_id, team_id, tool_name, proposed_input, idempotency_key)
    VALUES ('00000000-0000-0000-0000-000012110402', '00000000-0000-0000-0000-000012110201', 'rsvp_event', '{}', 'as-b')$$,
  '42501', NULL,
  'a player cannot write a run as a teammate'
);
SELECT throws_ok(
  $$INSERT INTO public.golf_coachhelm_action_runs (coach_id, team_id, tool_name, proposed_input, idempotency_key)
    VALUES ('00000000-0000-0000-0000-000012110301', '00000000-0000-0000-0000-000012110201', 'create_event', '{}', 'as-coach')$$,
  '42501', NULL,
  'a player cannot write a run as the coach'
);
SELECT throws_ok(
  $$INSERT INTO public.golf_coachhelm_action_runs (player_id, team_id, tool_name, proposed_input, idempotency_key)
    VALUES ('00000000-0000-0000-0000-000012110401', '00000000-0000-0000-0000-000012110202', 'rsvp_event', '{}', 'other-team')$$,
  '42501', NULL,
  'a player cannot write a run for a team they do not play on'
);
SELECT lives_ok(
  $$UPDATE public.golf_coachhelm_action_runs SET status = 'approved' WHERE id = '00000000-0000-0000-0000-000012110503'$$,
  'a player can move their own run on (the Confirm claim)'
);
SELECT throws_ok(
  $$UPDATE public.golf_coachhelm_action_runs SET player_id = '00000000-0000-0000-0000-000012110402' WHERE id = '00000000-0000-0000-0000-000012110503'$$,
  '42501', NULL,
  'a player cannot hand their run to a teammate'
);
SELECT throws_ok(
  $$UPDATE public.golf_coachhelm_action_runs SET team_id = '00000000-0000-0000-0000-000012110202' WHERE id = '00000000-0000-0000-0000-000012110503'$$,
  '42501', NULL,
  'a player cannot move their run to a team they do not play on'
);

UPDATE public.golf_coachhelm_action_runs SET status = 'cancelled'
 WHERE id IN ('00000000-0000-0000-0000-000012110502', '00000000-0000-0000-0000-000012110501');
RESET role;
SELECT is(
  (SELECT count(*)::int FROM public.golf_coachhelm_action_runs
    WHERE id IN ('00000000-0000-0000-0000-000012110502', '00000000-0000-0000-0000-000012110501') AND status = 'proposed'),
  2,
  'a player cannot change a teammate''s run or the coach''s'
);
SELECT is(
  (SELECT status FROM public.golf_coachhelm_action_runs WHERE id = '00000000-0000-0000-0000-000012110503'),
  'approved',
  'the player''s own update landed'
);
SET LOCAL role TO authenticated;

-- ---------------------------------------------------------------------------
-- Player B
-- ---------------------------------------------------------------------------
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-000012110003", "role": "authenticated"}';

SELECT is(
  (SELECT count(*)::int FROM public.golf_coachhelm_action_runs WHERE id = '00000000-0000-0000-0000-000012110503'),
  0,
  'a teammate cannot read another player''s run'
);

-- ---------------------------------------------------------------------------
-- The coach
-- ---------------------------------------------------------------------------
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-000012110001", "role": "authenticated"}';

SELECT is(
  (SELECT count(*)::int FROM public.golf_coachhelm_action_runs),
  1,
  'the coach reads only their own run, none of their players'''
);
SELECT throws_ok(
  $$INSERT INTO public.golf_coachhelm_action_runs (player_id, team_id, tool_name, proposed_input, idempotency_key)
    VALUES ('00000000-0000-0000-0000-000012110401', '00000000-0000-0000-0000-000012110201', 'rsvp_event', '{}', 'coach-as-player')$$,
  '42501', NULL,
  'the coach cannot write a run as one of their players'
);

UPDATE public.golf_coachhelm_action_runs SET status = 'cancelled' WHERE id = '00000000-0000-0000-0000-000012110503';
RESET role;
SELECT is(
  (SELECT status FROM public.golf_coachhelm_action_runs WHERE id = '00000000-0000-0000-0000-000012110503'),
  'approved',
  'the coach cannot change a player''s run'
);

-- ---------------------------------------------------------------------------
-- anon
-- ---------------------------------------------------------------------------
SET LOCAL role TO anon;
SELECT throws_ok(
  $$SELECT count(*) FROM public.golf_coachhelm_action_runs$$,
  '42501', NULL,
  'anon has no access to the ledger'
);
RESET role;

SELECT * FROM finish();
ROLLBACK;
