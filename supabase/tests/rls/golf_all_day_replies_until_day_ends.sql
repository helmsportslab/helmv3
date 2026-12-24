-- pgTAP contract for when an event stops taking replies
-- (20261223150000_golf_all_day_replies_until_day_ends.sql, held: see HELD.md).
--
-- An all-day event takes a player's reply until midnight in the team's time
-- zone after its last day. A timed one still closes as it starts, and every
-- other refusal of the attendance guard still stands
-- (golf_event_attendance_player_guard.sql covers those in full).
--
-- Plan arithmetic: 3 structural + 8 rule (fixed dates) + 7 player = 18.

BEGIN;
\ir _helpers.sql

SELECT plan(18);

-- ============================================================================
-- Seed. Ids use the 0000...0184xxx range. Dates are the team's own today and
-- the days around it, stored at midnight UTC as the app stores an all-day
-- event, so no result depends on the hour the test runs.
--   users:  coach 01; player A 02
--   events: ER runs from two days ago to today; ET today only; EY yesterday
--           only; EZ two days ago to yesterday; ED like ER, deadline passed;
--           EC like ER, cancelled; EP timed, started an hour ago
-- ============================================================================
DO $$
DECLARE
  v_today timestamptz := ((now() AT TIME ZONE 'America/Los_Angeles')::date)::timestamp AT TIME ZONE 'UTC';
BEGIN
  INSERT INTO auth.users (id, email, role) VALUES
    ('00000000-0000-0000-0000-000000184001', 'coach@alldayreply.test',   'authenticated'),
    ('00000000-0000-0000-0000-000000184002', 'playera@alldayreply.test', 'authenticated')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.organizations (id, name, type) VALUES
    ('00000000-0000-0000-0000-000000184201', 'All Day Reply Org', 'college')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_teams (id, name, join_code, organization_id) VALUES
    ('00000000-0000-0000-0000-000000184301', 'All Day Reply Team', 'GALLDAY1', '00000000-0000-0000-0000-000000184201')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_team_settings (team_id, timezone) VALUES
    ('00000000-0000-0000-0000-000000184301', 'America/Los_Angeles')
  ON CONFLICT (team_id) DO UPDATE SET timezone = EXCLUDED.timezone;

  INSERT INTO public.golf_coaches (id, user_id, organization_id) VALUES
    ('00000000-0000-0000-0000-000000184401', '00000000-0000-0000-0000-000000184001', '00000000-0000-0000-0000-000000184201')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_team_coach_staff (team_id, coach_id) VALUES
    ('00000000-0000-0000-0000-000000184301', '00000000-0000-0000-0000-000000184401')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_players (id, user_id, first_name, last_name) VALUES
    ('00000000-0000-0000-0000-000000184502', '00000000-0000-0000-0000-000000184002', 'Play', 'Era')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_team_members (team_id, player_id, status) VALUES
    ('00000000-0000-0000-0000-000000184301', '00000000-0000-0000-0000-000000184502', 'active')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_events (id, team_id, title, event_type, start_time, end_time, all_day, rsvp_deadline, cancelled_at, status) VALUES
    ('00000000-0000-0000-0000-000000184601', '00000000-0000-0000-0000-000000184301', 'ER', 'other', v_today - interval '2 days', v_today, true, NULL, NULL, 'confirmed'),
    ('00000000-0000-0000-0000-000000184602', '00000000-0000-0000-0000-000000184301', 'ET', 'other', v_today, NULL, true, NULL, NULL, 'confirmed'),
    ('00000000-0000-0000-0000-000000184603', '00000000-0000-0000-0000-000000184301', 'EY', 'other', v_today - interval '1 day', NULL, true, NULL, NULL, 'confirmed'),
    ('00000000-0000-0000-0000-000000184604', '00000000-0000-0000-0000-000000184301', 'EZ', 'other', v_today - interval '2 days', v_today - interval '1 day', true, NULL, NULL, 'confirmed'),
    ('00000000-0000-0000-0000-000000184605', '00000000-0000-0000-0000-000000184301', 'ED', 'other', v_today - interval '2 days', v_today, true, now() - interval '1 hour', NULL, 'confirmed'),
    ('00000000-0000-0000-0000-000000184606', '00000000-0000-0000-0000-000000184301', 'EC', 'other', v_today - interval '2 days', v_today, true, NULL, now(), 'cancelled'),
    ('00000000-0000-0000-0000-000000184607', '00000000-0000-0000-0000-000000184301', 'EP', 'practice', now() - interval '1 hour', now() + interval '1 hour', false, NULL, NULL, 'confirmed')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_event_attendance (event_id, player_id, status)
  SELECT e.id, '00000000-0000-0000-0000-000000184502', 'pending'
    FROM public.golf_events e
   WHERE e.team_id = '00000000-0000-0000-0000-000000184301'
  ON CONFLICT DO NOTHING;
END $$;

-- ============================================================================
-- Structural
-- ============================================================================
SELECT ok(
  NOT has_function_privilege('authenticated', 'helm_private.golf_replies_close_at(timestamptz, timestamptz, boolean, text)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'helm_private.golf_replies_close_at(timestamptz, timestamptz, boolean, text)', 'EXECUTE'),
  'the reply rule is not executable by authenticated or anon'
);
SELECT ok(
  EXISTS (
    SELECT 1 FROM pg_proc p
    WHERE p.pronamespace = 'helm_private'::regnamespace
      AND p.proname = 'golf_event_attendance_player_guard'
      AND p.prosecdef
      AND p.proconfig = ARRAY['search_path=""']
  )
  AND NOT has_function_privilege('authenticated', 'helm_private.golf_event_attendance_player_guard()', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'helm_private.golf_event_attendance_player_guard()', 'EXECUTE'),
  'the guard is still SECURITY DEFINER with search_path = "" and not executable'
);
SELECT ok(
  EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'public.golf_event_attendance'::regclass
      AND tgname = 'golf_event_attendance_player_guard'
      AND NOT tgisinternal
  ),
  'golf_event_attendance still carries the guard trigger'
);

-- ============================================================================
-- The rule, on fixed dates. The same cases as
-- src/lib/calendar/__tests__/reply-lock.test.ts.
-- ============================================================================
SELECT is(
  helm_private.golf_replies_close_at('2026-12-23 00:00+00', NULL, true, 'America/New_York'),
  '2026-12-24 05:00+00'::timestamptz,
  'an all-day event closes at midnight Eastern after its day'
);
SELECT is(
  helm_private.golf_replies_close_at('2026-12-23 00:00+00', '2026-12-23 00:00+00', true, 'America/Los_Angeles'),
  '2026-12-24 08:00+00'::timestamptz,
  'and at midnight Pacific for a Pacific team'
);
SELECT is(
  helm_private.golf_replies_close_at('2026-12-23 00:00+00', NULL, true, 'Europe/Madrid'),
  '2026-12-23 23:00+00'::timestamptz,
  'east of UTC the day ends sooner than 24 hours after its stored start'
);
SELECT is(
  helm_private.golf_replies_close_at('2026-10-30 00:00+00', '2026-11-01 00:00+00', true, 'America/New_York'),
  '2026-11-02 05:00+00'::timestamptz,
  'a run of days closes after the last one, across a clock change'
);
SELECT is(
  helm_private.golf_replies_close_at('2026-12-23 00:00+00', '2026-12-20 00:00+00', true, 'America/New_York'),
  '2026-12-24 05:00+00'::timestamptz,
  'an end before the start reads as no end'
);
SELECT is(
  helm_private.golf_replies_close_at('2026-12-23 20:00+00', '2026-12-23 22:00+00', false, 'America/New_York'),
  '2026-12-23 20:00+00'::timestamptz,
  'a timed event closes as it starts'
);
SELECT is(
  helm_private.golf_replies_close_at('2026-12-23 20:00+00', NULL, NULL, NULL),
  '2026-12-23 20:00+00'::timestamptz,
  'an event with no all-day answer is a timed one'
);
SELECT is(
  helm_private.golf_replies_close_at(NULL, NULL, true, 'America/New_York'),
  NULL::timestamptz,
  'no start is no close'
);

-- ============================================================================
-- The player, through the guard
-- ============================================================================
SET LOCAL role TO authenticated;
SET LOCAL request.jwt.claims TO
  '{"sub": "00000000-0000-0000-0000-000000184002", "role": "authenticated"}';

SELECT lives_ok(
  $$INSERT INTO public.golf_event_attendance (event_id, player_id, status, rsvp_at)
    VALUES ('00000000-0000-0000-0000-000000184601', '00000000-0000-0000-0000-000000184502', 'accepted', now())
    ON CONFLICT (event_id, player_id) DO UPDATE SET status = EXCLUDED.status, rsvp_at = EXCLUDED.rsvp_at$$,
  'a player can answer on the last day of an event that began two days ago'
);
SELECT lives_ok(
  $$UPDATE public.golf_event_attendance SET status = 'declined', rsvp_at = now()
    WHERE event_id = '00000000-0000-0000-0000-000000184602'
      AND player_id = '00000000-0000-0000-0000-000000184502'$$,
  'a player can answer an all-day event at any hour of its day'
);
SELECT throws_ok(
  $$UPDATE public.golf_event_attendance SET status = 'accepted', rsvp_at = now()
    WHERE event_id = '00000000-0000-0000-0000-000000184603'
      AND player_id = '00000000-0000-0000-0000-000000184502'$$,
  '42501', 'golf_event_attendance: the event has started',
  'a player cannot answer yesterday''s all-day event'
);
SELECT throws_ok(
  $$UPDATE public.golf_event_attendance SET status = 'accepted', rsvp_at = now()
    WHERE event_id = '00000000-0000-0000-0000-000000184604'
      AND player_id = '00000000-0000-0000-0000-000000184502'$$,
  '42501', 'golf_event_attendance: the event has started',
  'or one whose last day was yesterday'
);
SELECT throws_ok(
  $$UPDATE public.golf_event_attendance SET status = 'accepted', rsvp_at = now()
    WHERE event_id = '00000000-0000-0000-0000-000000184605'
      AND player_id = '00000000-0000-0000-0000-000000184502'$$,
  '42501', 'golf_event_attendance: the RSVP deadline has passed',
  'a passed deadline still closes a running all-day event'
);
SELECT throws_ok(
  $$UPDATE public.golf_event_attendance SET status = 'accepted', rsvp_at = now()
    WHERE event_id = '00000000-0000-0000-0000-000000184606'
      AND player_id = '00000000-0000-0000-0000-000000184502'$$,
  '42501', 'golf_event_attendance: the event is cancelled',
  'and so does cancelling it'
);
SELECT throws_ok(
  $$UPDATE public.golf_event_attendance SET status = 'accepted', rsvp_at = now()
    WHERE event_id = '00000000-0000-0000-0000-000000184607'
      AND player_id = '00000000-0000-0000-0000-000000184502'$$,
  '42501', 'golf_event_attendance: the event has started',
  'a timed event still closes as it starts'
);
RESET role;
RESET request.jwt.claims;

SELECT * FROM finish();
ROLLBACK;
