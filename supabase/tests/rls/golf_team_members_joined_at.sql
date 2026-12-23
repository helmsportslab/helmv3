-- pgTAP for 20261223190000_golf_team_members_joined_at.sql.
--
-- A player's join date is there whichever way they came onto the team, an
-- explicit date is kept, and the statement that fills old rows touches only the
-- rows with no date.
--
-- Ids use the 0000...0c27xx range.

BEGIN;
\ir _helpers.sql

SELECT plan(7);

SET LOCAL session_replication_role = replica;
INSERT INTO auth.users (id, email, role) VALUES
('00000000-0000-0000-0000-0000000c2701', 'c27-coach@helm.test', 'authenticated'),
('00000000-0000-0000-0000-0000000c2702', 'c27-p1@helm.test', 'authenticated'),
('00000000-0000-0000-0000-0000000c2703', 'c27-p2@helm.test', 'authenticated')
ON CONFLICT DO NOTHING;
INSERT INTO public.users (id, email, role) VALUES
('00000000-0000-0000-0000-0000000c2701', 'c27-coach@helm.test', 'coach'),
('00000000-0000-0000-0000-0000000c2702', 'c27-p1@helm.test', 'player'),
('00000000-0000-0000-0000-0000000c2703', 'c27-p2@helm.test', 'player')
ON CONFLICT DO NOTHING;
INSERT INTO public.organizations (id, name, type)
VALUES ('00000000-0000-0000-0000-0000000c2710', 'C27 Org', 'college');
INSERT INTO public.golf_coaches (id, user_id, organization_id, full_name)
VALUES (
    '00000000-0000-0000-0000-0000000c2711',
    '00000000-0000-0000-0000-0000000c2701',
    '00000000-0000-0000-0000-0000000c2710', 'C27 Coach'
);
INSERT INTO public.golf_teams (id, name, organization_id, join_code)
VALUES (
    '00000000-0000-0000-0000-0000000c2720', 'C27 Team',
    '00000000-0000-0000-0000-0000000c2710', 'C27JOIN'
);
INSERT INTO public.golf_team_coach_staff (team_id, coach_id, role)
VALUES (
    '00000000-0000-0000-0000-0000000c2720',
    '00000000-0000-0000-0000-0000000c2711', 'head_coach'
);
INSERT INTO public.golf_players (id, user_id, first_name, last_name) VALUES
('00000000-0000-0000-0000-0000000c2731', '00000000-0000-0000-0000-0000000c2702', 'One', 'Code'),
('00000000-0000-0000-0000-0000000c2732', '00000000-0000-0000-0000-0000000c2703', 'Two', 'Request'),
('00000000-0000-0000-0000-0000000c2733', NULL, 'Three', 'Dated'),
('00000000-0000-0000-0000-0000000c2734', NULL, 'Four', 'Old');
INSERT INTO public.golf_team_join_requests (player_id, team_id, status)
VALUES (
    '00000000-0000-0000-0000-0000000c2732',
    '00000000-0000-0000-0000-0000000c2720', 'pending'
);
SET LOCAL session_replication_role = origin;

SELECT is(
    (SELECT column_default FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'golf_team_members'
       AND column_name = 'joined_at'),
    'now()', 'a new roster row is dated by default'
);

-- By code: the function leaves joined_at out.
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000c2702","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
    $$ SELECT * FROM public.golf_join_team_with_code('C27JOIN') $$,
    'a player joins by code'
);
RESET ROLE;
SELECT is(
    (SELECT joined_at FROM public.golf_team_members
     WHERE player_id = '00000000-0000-0000-0000-0000000c2731'),
    now(), 'the player who joined by code has a join date'
);

-- By request: the insert acceptJoinRequest makes, as the coach.
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000c2701","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
    $$ INSERT INTO public.golf_team_members (player_id, team_id, status)
       VALUES ('00000000-0000-0000-0000-0000000c2732', '00000000-0000-0000-0000-0000000c2720', 'active') $$,
    'a coach accepts a request'
);
RESET ROLE;
SELECT is(
    (SELECT joined_at FROM public.golf_team_members
     WHERE player_id = '00000000-0000-0000-0000-0000000c2732'),
    now(), 'the player whose request was accepted has a join date'
);

-- The fill, on a row from before the default.
SET LOCAL session_replication_role = replica;
INSERT INTO public.golf_team_members (player_id, team_id, status, joined_at, created_at) VALUES
('00000000-0000-0000-0000-0000000c2733', '00000000-0000-0000-0000-0000000c2720', 'active', '2026-08-20Z', '2026-10-01Z'),
('00000000-0000-0000-0000-0000000c2734', '00000000-0000-0000-0000-0000000c2720', 'inactive', NULL, '2026-09-04Z');
SET LOCAL session_replication_role = origin;
UPDATE public.golf_team_members
SET joined_at = created_at
WHERE joined_at IS NULL AND created_at IS NOT NULL;
SELECT is(
    (SELECT joined_at FROM public.golf_team_members
     WHERE player_id = '00000000-0000-0000-0000-0000000c2734'),
    '2026-09-04Z'::timestamptz, 'an old row gets the day it was made, inactive players too'
);
SELECT is(
    (SELECT joined_at FROM public.golf_team_members
     WHERE player_id = '00000000-0000-0000-0000-0000000c2733'),
    '2026-08-20Z'::timestamptz, 'a date that was there is kept'
);

SELECT * FROM finish();
ROLLBACK;
