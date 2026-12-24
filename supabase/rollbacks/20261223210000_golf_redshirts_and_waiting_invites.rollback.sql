-- Undoes 20261223210000_golf_redshirts_and_waiting_invites.sql. This loses
-- what was written since: who was marked a redshirt, and the list of waiting
-- invites. Copy both out first if they matter.
--
-- VERIFY: select 1 where to_regclass('public.golf_player_invites') is null
-- VERIFY:   and not exists (select 1 from information_schema.columns
-- VERIFY:   where table_schema = 'public' and table_name = 'golf_team_members'
-- VERIFY:   and column_name = 'redshirt')
SET LOCAL lock_timeout = '3s';

DROP TABLE public.golf_player_invites;
ALTER TABLE public.golf_team_members DROP COLUMN redshirt;
