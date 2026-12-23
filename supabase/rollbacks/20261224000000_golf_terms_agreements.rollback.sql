-- Undoes 20261224000000_golf_terms_agreements.sql. The app needs no change
-- first: without the table it signs people up and saves nothing.
--
-- Delete its row from supabase_migrations.schema_migrations as well, or it
-- can't be applied again.
--
-- What it costs. Every agreement saved since is lost, and can't be worked out
-- again. Copy golf_terms_agreements first.
--
-- VERIFY: select 1 where to_regclass('public.golf_terms_agreements') is null
SET LOCAL lock_timeout = '5s';

DROP TABLE IF EXISTS public.golf_terms_agreements;
