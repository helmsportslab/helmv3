-- pgTAP contracts for 20261223140000_golf_photos_need_a_sign_in.sql (roster-04).
--
-- A profile photo opened for anyone who had its address. Behavioural, on
-- seeded data, read straight from storage.objects as each person:
--   team A: player P1 (active), P2 (active), P3 (inactive); coach C staffed
--   team B: player O (active)
--   N: an account on no team
--
-- Plan arithmetic: 5 structural + 10 behavioural = 15.

BEGIN;
\ir _helpers.sql

SELECT plan(15);

SELECT ok(
  (SELECT NOT public FROM storage.buckets WHERE id = 'avatars'),
  'the avatars bucket is not public: a photo address alone opens nothing'
);

SELECT ok(
  NOT has_function_privilege('anon', 'public.can_see_golf_photo(text)', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.can_see_golf_photo(text)', 'EXECUTE'),
  'can_see_golf_photo is not executable by anon, and is by authenticated'
);

SELECT is(
  (
    SELECT array_agg(policyname::text ORDER BY policyname) FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND cmd = 'SELECT' AND qual LIKE '%avatars%'
  ),
  ARRAY['avatars_select_own_or_team'],
  'one read rule covers the avatars bucket'
);

SELECT ok(
  (
    SELECT roles = '{authenticated}' FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'avatars_select_own_or_team'
  ),
  'the read rule is for signed-in accounts only'
);

SELECT is(
  (
    SELECT count(*)::int FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects'
      AND policyname IN ('Users can upload their own avatar', 'Users can update their own avatar', 'Users can delete their own avatar')
  ),
  3,
  'uploading, replacing and deleting your own photo are unchanged'
);

DO $$
BEGIN
  INSERT INTO auth.users (id, email, role) VALUES
    ('00000000-0000-0000-0000-000018014001', 'p1@photo.test', 'authenticated'),
    ('00000000-0000-0000-0000-000018014002', 'p2@photo.test', 'authenticated'),
    ('00000000-0000-0000-0000-000018014003', 'p3@photo.test', 'authenticated'),
    ('00000000-0000-0000-0000-000018014004', 'o@photo.test', 'authenticated'),
    ('00000000-0000-0000-0000-000018014005', 'c@photo.test', 'authenticated'),
    ('00000000-0000-0000-0000-000018014006', 'n@photo.test', 'authenticated')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.organizations (id, name, type) VALUES
    ('00000000-0000-0000-0000-000018014011', 'Photo Org A', 'college'),
    ('00000000-0000-0000-0000-000018014012', 'Photo Org B', 'college')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_teams (id, name, join_code, organization_id) VALUES
    ('00000000-0000-0000-0000-000018014021', 'Photo Team A', 'PHOT0001', '00000000-0000-0000-0000-000018014011'),
    ('00000000-0000-0000-0000-000018014022', 'Photo Team B', 'PHOT0002', '00000000-0000-0000-0000-000018014012')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_coaches (id, user_id, organization_id) VALUES
    ('00000000-0000-0000-0000-000018014031', '00000000-0000-0000-0000-000018014005', '00000000-0000-0000-0000-000018014011')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_team_coach_staff (team_id, coach_id) VALUES
    ('00000000-0000-0000-0000-000018014021', '00000000-0000-0000-0000-000018014031')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_players (id, user_id, first_name, last_name, graduation_year) VALUES
    ('00000000-0000-0000-0000-000018014041', '00000000-0000-0000-0000-000018014001', 'Pone', 'One', 2027),
    ('00000000-0000-0000-0000-000018014042', '00000000-0000-0000-0000-000018014002', 'Ptwo', 'Two', 2028),
    ('00000000-0000-0000-0000-000018014043', '00000000-0000-0000-0000-000018014003', 'Pthree', 'Three', 2029),
    ('00000000-0000-0000-0000-000018014044', '00000000-0000-0000-0000-000018014004', 'Other', 'Team', 2027)
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_team_members (team_id, player_id, status) VALUES
    ('00000000-0000-0000-0000-000018014021', '00000000-0000-0000-0000-000018014041', 'active'),
    ('00000000-0000-0000-0000-000018014021', '00000000-0000-0000-0000-000018014042', 'active'),
    ('00000000-0000-0000-0000-000018014021', '00000000-0000-0000-0000-000018014043', 'inactive'),
    ('00000000-0000-0000-0000-000018014022', '00000000-0000-0000-0000-000018014044', 'active')
  ON CONFLICT DO NOTHING;

  INSERT INTO storage.objects (bucket_id, name) VALUES
    ('avatars', '00000000-0000-0000-0000-000018014001/avatar-1.jpg'),
    ('avatars', '00000000-0000-0000-0000-000018014003/avatar-1.jpg'),
    ('avatars', '00000000-0000-0000-0000-000018014005/avatar-1.jpg'),
    ('avatars', 'photo-test-stray/avatar-1.jpg');
END $$;

-- What one account can read of the seeded photos: P1's, P3's, C's, the stray's.
CREATE FUNCTION pg_temp.seen(p_folder text) RETURNS int LANGUAGE sql AS $$
  SELECT count(*)::int FROM storage.objects WHERE bucket_id = 'avatars' AND name = p_folder || '/avatar-1.jpg'
$$;

-- As P2, a teammate
SET LOCAL role TO authenticated;
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-000018014002", "role": "authenticated"}';
SELECT is(pg_temp.seen('00000000-0000-0000-0000-000018014001'), 1, 'a teammate gets the photo');
SELECT is(pg_temp.seen('00000000-0000-0000-0000-000018014005'), 1, 'a player gets their coach’s photo');
SELECT is(pg_temp.seen('00000000-0000-0000-0000-000018014003'), 0, 'a player does not get an inactive player’s photo');
SELECT is(pg_temp.seen('photo-test-stray'), 0, 'a file outside a person’s folder is read by nobody');
RESET role;

-- As O, a player on another team
SET LOCAL role TO authenticated;
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-000018014004", "role": "authenticated"}';
SELECT is(pg_temp.seen('00000000-0000-0000-0000-000018014001'), 0, 'a player on another team does not get the photo');
RESET role;

-- As N, signed in and on no team
SET LOCAL role TO authenticated;
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-000018014006", "role": "authenticated"}';
SELECT is(pg_temp.seen('00000000-0000-0000-0000-000018014001'), 0, 'an account on no team does not get the photo');
RESET role;

-- As P3, inactive
SET LOCAL role TO authenticated;
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-000018014003", "role": "authenticated"}';
SELECT is(pg_temp.seen('00000000-0000-0000-0000-000018014003'), 1, 'an inactive player keeps their own photo');
SELECT is(pg_temp.seen('00000000-0000-0000-0000-000018014001'), 0, 'an inactive player no longer gets the team’s photos');
RESET role;

-- As C, the coach
SET LOCAL role TO authenticated;
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-000018014005", "role": "authenticated"}';
SELECT is(pg_temp.seen('00000000-0000-0000-0000-000018014003'), 1, 'a coach gets an inactive player’s photo, as they get the player’s row');
RESET role;

-- Signed out
SET LOCAL role TO anon;
SET LOCAL request.jwt.claims TO '{"role": "anon"}';
SELECT is(pg_temp.seen('00000000-0000-0000-0000-000018014001'), 0, 'signed out, the photo is refused');
RESET role;

SELECT * FROM finish();
ROLLBACK;
