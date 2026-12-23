-- Undoes 20261223190000_golf_team_members_joined_at.sql.
--
-- Takes the default away, so a new roster row has no join date again. The dates
-- already filled in stay: each is the day its row was made, and the app reads a
-- missing date and a true one alike.
--
-- Delete its row from supabase_migrations.schema_migrations as well, or it
-- can't be applied again.
--
-- VERIFY: select 1 from information_schema.columns
-- VERIFY:   where table_schema = 'public'
-- VERIFY:   and table_name = 'golf_team_members'
-- VERIFY:   and column_name = 'joined_at' and column_default is null;
SET LOCAL lock_timeout = '3s';

ALTER TABLE public.golf_team_members
ALTER COLUMN joined_at DROP DEFAULT;
