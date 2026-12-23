-- A player's own sign-in reads and changes no row of golf_coach_insights
-- (20261223232000_coachhelm_player_reads_through_server.sql). The app serves a
-- player's own open reads on the server. The player's coach, a coach of the
-- player's active team and an admin keep what they had, and so does someone
-- who is both a player and the coach of the read.

BEGIN;
\ir _helpers.sql

SELECT plan(13);

DO $$
DECLARE
  v_org     uuid := '00000000-0000-0000-0000-0000000c5000';
  v_userc   uuid := '00000000-0000-0000-0000-0000000c5001';
  v_coach   uuid := '00000000-0000-0000-0000-0000000c5002';
  v_team    uuid := '00000000-0000-0000-0000-0000000c5003';
  v_userp   uuid := '00000000-0000-0000-0000-0000000c5004';
  v_player  uuid := '00000000-0000-0000-0000-0000000c5005';
  v_userb   uuid := '00000000-0000-0000-0000-0000000c5006';
  v_bcoach  uuid := '00000000-0000-0000-0000-0000000c5007';
  v_bplayer uuid := '00000000-0000-0000-0000-0000000c5008';
  v_admin   uuid := '00000000-0000-0000-0000-0000000c5009';
BEGIN
  INSERT INTO auth.users (id, email, role) VALUES
    (v_userc, 'player-direct-coach@helm.test', 'authenticated'),
    (v_userp, 'player-direct-player@helm.test', 'authenticated'),
    (v_userb, 'player-direct-both@helm.test', 'authenticated'),
    (v_admin, 'player-direct-admin@helm.test', 'authenticated')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.users (id, email, role) VALUES
    (v_userc, 'player-direct-coach@helm.test', 'coach'),
    (v_userp, 'player-direct-player@helm.test', 'player'),
    (v_userb, 'player-direct-both@helm.test', 'coach'),
    (v_admin, 'player-direct-admin@helm.test', 'admin')
  ON CONFLICT (id) DO UPDATE SET role = excluded.role;
  INSERT INTO public.organizations (id, name, type) VALUES
    (v_org, 'pgtap-player-direct-org', 'college')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_coaches (id, user_id, organization_id) VALUES
    (v_coach, v_userc, v_org), (v_bcoach, v_userb, v_org)
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_players (id, user_id) VALUES
    (v_player, v_userp), (v_bplayer, v_userb)
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_teams (id, name, join_code, organization_id, gender)
  VALUES (v_team, 'pgtap-player-direct', 'PGC50A', v_org, 'mens')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_team_coach_staff
    (team_id, coach_id, role, is_primary)
  VALUES (v_team, v_coach, 'head_coach', true)
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_team_members (team_id, player_id, status) VALUES
    (v_team, v_player, 'active')
  ON CONFLICT DO NOTHING;
  -- 10: the coach's read of the player. 11: written by someone else and with no
  -- team, so the coach has it only through the player's team. 12: a read about
  -- the person who is both, written by them as a coach. 13: one about them that
  -- somebody else wrote.
  INSERT INTO public.golf_coach_insights
    (id, coach_id, player_id, team_id, insight_type, title, content,
     priority, category, status)
  VALUES
    ('00000000-0000-0000-0000-0000000c5010', v_coach, v_player, v_team,
     'putting', 'Fixture read', 'synthetic', 'high', 'putting', 'active'),
    ('00000000-0000-0000-0000-0000000c5011', v_bcoach, v_player, NULL,
     'putting', 'Fixture read', 'synthetic', 'high', 'putting', 'active'),
    ('00000000-0000-0000-0000-0000000c5012', v_bcoach, v_bplayer, NULL,
     'putting', 'Fixture read', 'synthetic', 'high', 'putting', 'active'),
    ('00000000-0000-0000-0000-0000000c5013', v_coach, v_bplayer, NULL,
     'putting', 'Fixture read', 'synthetic', 'high', 'putting', 'active');
END $$;

SELECT is(
  (SELECT count(*)::int FROM pg_policies
   WHERE schemaname = 'public' AND tablename = 'golf_coach_insights'
     AND permissive = 'RESTRICTIVE'),
  2,
  'one rule narrows reading and one narrows changing'
);

SELECT is(
  (SELECT count(*)::int FROM pg_policies
   WHERE schemaname = 'public' AND tablename = 'golf_coach_insights'
     AND permissive = 'PERMISSIVE'),
  6,
  'the six older rules are all still there'
);

-- The player.
SET LOCAL role TO authenticated;
SET LOCAL request.jwt.claims TO
  '{"sub": "00000000-0000-0000-0000-0000000c5004", "role": "authenticated"}';

SELECT is(
  (SELECT count(*)::int FROM public.golf_coach_insights),
  0,
  'a player''s own sign-in reads no row'
);

SELECT lives_ok(
  $$UPDATE public.golf_coach_insights SET status = 'dismissed'
    WHERE player_id = '00000000-0000-0000-0000-0000000c5005'$$,
  'a player''s update runs and matches nothing'
);

SELECT lives_ok(
  $$UPDATE public.golf_coach_insights SET status = 'dismissed'$$,
  'nor does one with no condition'
);

-- Their coach.
SET LOCAL request.jwt.claims TO
  '{"sub": "00000000-0000-0000-0000-0000000c5001", "role": "authenticated"}';

SELECT is(
  (SELECT string_agg(right(id::text, 2) || ' ' || status::text, ', ' ORDER BY id)
   FROM public.golf_coach_insights
   WHERE player_id = '00000000-0000-0000-0000-0000000c5005'),
  '10 active, 11 active',
  'the coach reads both, and the player''s updates changed nothing'
);

SELECT lives_ok(
  $$UPDATE public.golf_coach_insights SET status = 'dismissed'
    WHERE id = '00000000-0000-0000-0000-0000000c5010'$$,
  'the coach can still dismiss it'
);

SELECT is(
  (SELECT status::text FROM public.golf_coach_insights
   WHERE id = '00000000-0000-0000-0000-0000000c5010'),
  'dismissed',
  'the coach''s dismiss is saved'
);

-- Someone who is a coach and a player.
SET LOCAL request.jwt.claims TO
  '{"sub": "00000000-0000-0000-0000-0000000c5006", "role": "authenticated"}';

SELECT is(
  (SELECT string_agg(right(id::text, 2), ', ' ORDER BY id)
   FROM public.golf_coach_insights),
  '11, 12',
  'a coach who also plays reads what they have as a coach and nothing else'
);

SELECT lives_ok(
  $$UPDATE public.golf_coach_insights SET status = 'dismissed'
    WHERE id IN ('00000000-0000-0000-0000-0000000c5012',
                 '00000000-0000-0000-0000-0000000c5013')$$,
  'and changes the same'
);

-- An admin.
SET LOCAL request.jwt.claims TO
  '{"sub": "00000000-0000-0000-0000-0000000c5009", "role": "authenticated"}';

SELECT is(
  (SELECT count(*)::int FROM public.golf_coach_insights
   WHERE id::text LIKE '00000000-0000-0000-0000-0000000c50%'),
  4,
  'an admin still reads all of them'
);

SELECT is(
  (SELECT string_agg(right(id::text, 2) || ' ' || status::text, ', ' ORDER BY id)
   FROM public.golf_coach_insights
   WHERE player_id = '00000000-0000-0000-0000-0000000c5008'),
  '12 dismissed, 13 active',
  'the coach who plays changed only the read they wrote'
);

RESET role;
RESET request.jwt.claims;

-- The server's own sign-in, which the app uses for a player's reads.
SET LOCAL role TO service_role;
SELECT is(
  (SELECT count(*)::int FROM public.golf_coach_insights
   WHERE id::text LIKE '00000000-0000-0000-0000-0000000c50%'),
  4,
  'the server reads all of them'
);
RESET role;

SELECT * FROM finish();
ROLLBACK;
