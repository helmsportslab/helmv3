-- Undoes 20261230230500_golf_class_term_by_dates.sql: puts back the function as
-- 20261025070100_golf_class_blocks_functions.sql defined it (the name alone).
-- No row changes. Delete the ledger row for 20261230230500 in the same
-- transaction.
--
-- VERIFY: select 1 where position('mostly covers' in pg_get_functiondef(
-- VERIFY:   'public.golf_class_in_term(text, timestamptz,
-- VERIFY:   public.golf_team_terms)'::regprocedure)) = 0;
SET LOCAL lock_timeout = '5s';

create or replace function public.golf_class_in_term(
    p_semester text, p_created_at timestamptz, p_term public.golf_team_terms
)
returns boolean
language sql
stable
set search_path = public, pg_temp
as $$
  select case
    when p_term.id is null then false
    when nullif(btrim(p_semester), '') is not null
      then lower(btrim(p_semester)) = lower(btrim(p_term.label))
    else p_created_at >= ((p_term.classes_start - 45)::timestamp at time zone p_term.time_zone)
  end
$$;
