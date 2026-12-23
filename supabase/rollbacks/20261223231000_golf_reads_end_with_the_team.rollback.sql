-- Undoes 20261223231000_golf_reads_end_with_the_team.sql: its two added rules
-- and its function gone, so the rules that were there before decide alone
-- again. No row was changed, so none is put back.
--
-- VERIFY: select 1 where to_regprocedure(
-- VERIFY:   'public.golf_organization_is_current(uuid)') is null
-- VERIFY:   and not exists (select 1 from pg_policies where policyname in (
-- VERIFY:   'golf_coaches_select_current_members',
-- VERIFY:   'golf_round_stats_cache_select_readable_rounds'))
SET LOCAL lock_timeout = '5s';

DROP POLICY golf_coaches_select_current_members ON public.golf_coaches;
DROP POLICY golf_round_stats_cache_select_readable_rounds
ON public.golf_round_stats_cache;
DROP FUNCTION public.golf_organization_is_current(uuid);
