-- Undoes 20261223080100_golf_trip_travelers.sql. The app needs no change
-- first: without the list it reads a trip's travelers from its calendar event,
-- as it did before.
--
-- If 20261223080200_golf_players_read_their_own.sql is applied, undo that
-- first: its rule for who reads a trip uses this list.
--
-- Delete its row from supabase_migrations.schema_migrations as well, or it
-- can't be applied again.
--
-- What it costs. Every traveler list saved since is forgotten. Copy
-- golf_trip_travelers and golf_travel_itineraries (id, whole_team) first if
-- they are wanted.
--
-- VERIFY: select 1 where to_regclass('public.golf_trip_travelers') is null
-- VERIFY:   and not exists (select 1 from information_schema.columns
-- VERIFY:   where table_schema = 'public' and table_name =
-- VERIFY:   'golf_travel_itineraries' and column_name = 'whole_team')
SET LOCAL lock_timeout = '5s';

DROP FUNCTION IF EXISTS public.set_golf_trip_travelers(uuid, boolean, uuid []);
DROP TABLE IF EXISTS public.golf_trip_travelers;
ALTER TABLE public.golf_travel_itineraries DROP COLUMN IF EXISTS whole_team;
