-- Undoes 20261231200500_golf_teammate_total_from_full_card.sql: puts back the
-- function as 20261202140000 defined it, so a card kept hole by hole has no
-- total for a teammate until it is submitted. No row changes. Delete the ledger
-- row for 20261231200500 in the same transaction.
--
-- VERIFY: select 1 from pg_catalog.pg_proc p
-- VERIFY:   where p.oid = 'public.golf_teammate_round_totals(uuid[])'
-- VERIFY:   ::regprocedure
-- VERIFY:   and md5(p.prosrc) = 'b3a2d28c8905ae470622c818b02b7f4e';
SET LOCAL lock_timeout = '3s';

-- noqa: disable=all
CREATE OR REPLACE FUNCTION public.golf_teammate_round_totals(p_round_ids uuid[])
RETURNS TABLE (
  id uuid,
  player_id uuid,
  status text,
  total_score integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_column
BEGIN
  IF p_round_ids IS NULL OR cardinality(p_round_ids) = 0 THEN
    RETURN;
  END IF;
  IF cardinality(p_round_ids) > 200 THEN
    RAISE EXCEPTION 'golf_teammate_round_totals: at most 200 round ids per call'
      USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  SELECT gr.id, gr.player_id, gr.status, gr.total_score
  FROM public.golf_rounds AS gr
  WHERE gr.id = ANY (p_round_ids)
    AND (
      gr.player_id IN (
        SELECT gp.id
        FROM public.golf_players AS gp
        WHERE gp.user_id = (SELECT auth.uid())
      )
      OR gr.team_id IN (
        SELECT gtm.team_id
        FROM public.golf_team_members AS gtm
        JOIN public.golf_players AS gp ON gp.id = gtm.player_id
        WHERE gp.user_id = (SELECT auth.uid())
          AND gtm.status = 'active'::public.team_member_status
      )
    );
END
$$;

COMMENT ON FUNCTION public.golf_teammate_round_totals(uuid[])
IS 'Id, player, status and total of the given rounds (at most 200 ids): the caller''s own and those on a team they are an active member of. No other column. Owner decision Q6 (2026-12-02): teammates see score and rank only.';
-- noqa: enable=all
