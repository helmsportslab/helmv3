-- Undoes 20261223140000_golf_photos_need_a_sign_in.sql: photo addresses open
-- for anyone again, and any signed-in account can read any photo.
--
-- The app needs nothing first: /api/golf/photo works either way.
-- Delete its row from supabase_migrations.schema_migrations as well, or it
-- can't be applied again.
--
-- VERIFY: select 1 from storage.buckets where id = 'avatars' and public
-- VERIFY:   and to_regprocedure('public.can_see_golf_photo(text)') is null
-- VERIFY:   and exists (select 1 from pg_policies
-- VERIFY:   where schemaname = 'storage' and tablename = 'objects'
-- VERIFY:   and policyname = 'Avatars accessible to authenticated');
SET LOCAL lock_timeout = '5s';

UPDATE storage.buckets SET public = TRUE
WHERE id = 'avatars';

DROP POLICY IF EXISTS avatars_select_own_or_team ON storage.objects;
DROP POLICY IF EXISTS "Avatars accessible to authenticated" ON storage.objects;
CREATE POLICY "Avatars accessible to authenticated"
ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'avatars');

DROP FUNCTION IF EXISTS public.can_see_golf_photo(text);
