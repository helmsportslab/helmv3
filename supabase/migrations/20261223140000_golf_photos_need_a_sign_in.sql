-- A profile photo needs a sign-in, and is only for the person and their team.
--
-- STATUS: WRITTEN, NOT APPLIED (HOLD, see HELD.md).
--
-- Why. The `avatars` bucket is public, so a photo's address opens for anyone
-- who has it, signed in or not, and any signed-in account can read any photo.
-- The privacy page promises the team only.
--
-- What.
-- 1. can_see_golf_photo(owner): is this photo's owner me, someone on a team I
--    am active on, a player of a team I coach, or a coach I share a team with.
--    A coach keeps reading an inactive player on the same terms as their row
--    (user_coaches_inactive_golf_member).
-- 2. The bucket's read rule asks it, in place of "any signed-in account".
-- 3. The bucket stops being public.
-- Uploading, replacing and deleting your own photo are unchanged.
--
-- Count, production, 2026-12-22, read only: 15 files from 11 people in the
-- bucket. 12 files belong to golf players, all on a team today; 8 are in use.
-- No coach and no BaseballHelm or Lift Lab profile uses a photo from it.
--
-- ORDER: only after the release that reads photos through /api/golf/photo is
-- live. Before that the app still draws the public address, and those 8
-- players would see their initials. A copy the content network already holds
-- can still open for up to an hour afterwards (photos are stored with
-- cache-control 3600).
--
-- ROLLBACK:
--   supabase/rollbacks/20261223140000_golf_photos_need_a_sign_in.rollback.sql
-- VERIFY: select 1 from storage.buckets
-- VERIFY:   where id = 'avatars' and public is false
-- VERIFY:   and not has_function_privilege('anon',
-- VERIFY:   'public.can_see_golf_photo(text)', 'execute')
-- VERIFY:   and has_function_privilege('authenticated',
-- VERIFY:   'public.can_see_golf_photo(text)', 'execute')
-- VERIFY:   and not exists (select 1 from pg_policies
-- VERIFY:   where schemaname = 'storage' and tablename = 'objects'
-- VERIFY:   and policyname = 'Avatars accessible to authenticated')
-- VERIFY:   and exists (select 1 from pg_policies
-- VERIFY:   where schemaname = 'storage' and tablename = 'objects'
-- VERIFY:   and policyname = 'avatars_select_own_or_team'
-- VERIFY:   and qual like '%can_see_golf_photo%');
SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.can_see_golf_photo(p_owner text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH photo AS (
    -- A folder that isn't an account id belongs to nobody.
    SELECT CASE
      WHEN p_owner ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
        THEN p_owner::uuid
    END AS owner_id
  ),

  -- The teams the person asking is on today, as a player or as staff.
  my_teams AS (
    SELECT m.team_id
    FROM public.golf_team_members AS m
    INNER JOIN public.golf_players AS p ON m.player_id = p.id
    WHERE p.user_id = (SELECT auth.uid()) AND m.status = 'active'
    UNION
    SELECT s.team_id
    FROM public.golf_team_coach_staff AS s
    INNER JOIN public.golf_coaches AS c ON s.coach_id = c.id
    WHERE c.user_id = (SELECT auth.uid())
  )

  SELECT
    COALESCE((SELECT photo.owner_id FROM photo) = (SELECT auth.uid()), FALSE)
    OR EXISTS (
      SELECT 1
      FROM photo
      INNER JOIN public.golf_players AS p ON photo.owner_id = p.user_id
      INNER JOIN public.golf_team_members AS m ON p.id = m.player_id
      WHERE m.status = 'active' AND m.team_id IN (SELECT t.team_id FROM my_teams AS t)
    )
    OR EXISTS (
      SELECT 1
      FROM photo
      INNER JOIN public.golf_players AS p ON photo.owner_id = p.user_id
      WHERE public.user_coaches_inactive_golf_member(p.id)
    )
    OR EXISTS (
      SELECT 1
      FROM photo
      INNER JOIN public.golf_coaches AS c ON photo.owner_id = c.user_id
      INNER JOIN public.golf_team_coach_staff AS s ON c.id = s.coach_id
      WHERE s.team_id IN (SELECT t.team_id FROM my_teams AS t)
    );
$$;

COMMENT ON FUNCTION public.can_see_golf_photo(text) IS
'Read rule for the avatars bucket: the owner (the folder name, an account id) is the person asking or on a team with them.';

REVOKE ALL ON FUNCTION public.can_see_golf_photo(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.can_see_golf_photo(text)
TO authenticated, service_role;

DROP POLICY IF EXISTS "Avatars accessible to authenticated" ON storage.objects;
DROP POLICY IF EXISTS avatars_select_own_or_team ON storage.objects;
CREATE POLICY avatars_select_own_or_team
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'avatars'
  AND public.can_see_golf_photo((storage.foldername(name))[1])
);

UPDATE storage.buckets SET public = FALSE
WHERE id = 'avatars';
