-- Undoes 20261223234500_golf_team_timezone_keeps_clock_times.sql: the two
-- functions gone. The file changed no row, so none is put back; a timezone a
-- coach has changed since stays as they left it, with its events.
--
-- VERIFY: select 1 where to_regprocedure(
-- VERIFY:   'public.golf_team_change_timezone(uuid,text)') is null
-- VERIFY:   and to_regprocedure(
-- VERIFY:   'helm_private.golf_zone_shift_mark(jsonb,text,text)') is null
SET LOCAL lock_timeout = '5s';

DROP FUNCTION IF EXISTS public.golf_team_change_timezone(uuid, text);
DROP FUNCTION IF EXISTS helm_private.golf_zone_shift_mark(jsonb, text, text);
