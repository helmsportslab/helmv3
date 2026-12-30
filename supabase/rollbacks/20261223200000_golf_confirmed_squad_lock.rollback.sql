-- Undoes 20261223200000_golf_confirmed_squad_lock.sql. The app can stay as it
-- is: it keeps its own checks, so a coach still reads "Reopen the squad first".
--
-- Delete its row from supabase_migrations.schema_migrations as well, or it
-- can't be applied again.
--
-- What it costs. No row changes. A change that skips the app's checks can reach
-- a confirmed squad again, as before.
--
-- VERIFY: select 1 where not exists (select 1 from pg_trigger t
-- VERIFY:   where t.tgname = 'golf_confirmed_squad_lock')
-- VERIFY:   and to_regprocedure(
-- VERIFY:   'helm_private.golf_confirmed_squad_lock()') is null
SET LOCAL lock_timeout = '5s';

DROP TRIGGER IF EXISTS golf_confirmed_squad_lock ON public.golf_qualifiers;
DROP TRIGGER IF EXISTS golf_confirmed_squad_lock
ON public.golf_qualifier_selections;
DROP TRIGGER IF EXISTS golf_confirmed_squad_lock
ON public.golf_qualifier_round_courses;
DROP TRIGGER IF EXISTS golf_confirmed_squad_lock
ON public.golf_qualifier_entries;
DROP FUNCTION IF EXISTS helm_private.golf_confirmed_squad_lock();
