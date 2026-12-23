-- Rollback for 20261223170000_golf_round_corrections.sql.
-- Corrected scores stay corrected. The record of what each hole was before
-- goes with the table: export it first if any row has status 'applied'.
set local lock_timeout = '3s';

drop trigger if exists guard_golf_corrected_round_link
on public.golf_tournament_player_rounds;
drop function if exists helm_private.guard_golf_corrected_round_link();
drop trigger if exists guard_golf_corrected_round_type on public.golf_rounds;
drop function if exists helm_private.guard_golf_corrected_round_type();
drop function if exists helm_private.golf_round_self_corrected(uuid);
drop function if exists public.decide_golf_round_correction(uuid, boolean);
drop function if exists public.request_golf_round_correction(
    uuid, integer, jsonb
);
drop function if exists helm_private.golf_round_counting_team(uuid);
drop function if exists helm_private.golf_correction_is_whole(integer, jsonb);
drop function if exists helm_private.apply_golf_round_correction(
    uuid, integer, jsonb
);
drop function if exists helm_private.golf_hole_snapshot(uuid, integer);
drop table if exists public.golf_round_corrections;
