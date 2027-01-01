-- A finished tournament round tells a player whether their score counted, also
-- when a teammate's card was kept hole by hole and never submitted.
--
-- Why. A card kept hole by hole stays "in progress" until its player submits
-- it. The coach's pages read such a card as finished once every hole has a
-- score (linkedRoundOf in src/clubhouse/data/tournaments-shape.ts). A player
-- can't read a teammate's holes, and golf_teammate_round_totals gave that round
-- no total, so the player's "counted" line waited, or was wrong, until the
-- teammate submitted.
--
-- What. The same function: same name, arguments, columns, callers and rows.
-- One answer changes. For a card not submitted, it now gives status
-- 'completed' and the sum of the holes when ALL of these hold:
--   * the round is linked to a tournament round its coach has made final;
--   * the caller is an active player of the team in that tournament;
--   * every hole of the tournament's length (and of the card) has a score, and
--     no more: a card of another length has no total, as on the coach's pages.
-- Every other round answers exactly as before.
--
-- Privacy. No new person can call it and no new round is listed. What a
-- teammate newly learns is one number, the total of a finished card in a final
-- round of their own tournament team. They already read that number when the
-- coach typed it in (policy golf_tpr_select, once final) or the player
-- submitted it (this function). Holes, how far an unfinished card has got,
-- notes and statistics stay unreadable.
--
-- Order against the app: any. The live app and the new one already read
-- 'completed' with a total. Without this file the new app says "Waiting on the
-- team's scores" whenever that card could change the answer. The live app
-- leaves the card out, so a player whose score was dropped can be told it
-- counted.
--
-- Risk: LOW. Only a function body changes; no table, policy, grant or row.
-- The file stops if the live body is not the one it was written against.
--
-- pgTAP: supabase/tests/rls/golf_teammate_total_from_full_card.sql
-- ROLLBACK: the file of the same name, suffix .rollback.sql, in rollbacks/.
-- VERIFY: select 1 from pg_catalog.pg_proc p
-- VERIFY:   where p.oid = 'public.golf_teammate_round_totals(uuid[])'
-- VERIFY:   ::regprocedure and p.prosecdef
-- VERIFY:   and p.proconfig @> array['search_path=""']
-- VERIFY:   and position('holes_per_round' in p.prosrc) > 0;
-- VERIFY: select 1 where not has_function_privilege('anon',
-- VERIFY:   'public.golf_teammate_round_totals(uuid[])', 'execute')
-- VERIFY:   and has_function_privilege('authenticated',
-- VERIFY:   'public.golf_teammate_round_totals(uuid[])', 'execute');
SET LOCAL lock_timeout = '3s';

-- Built on 20261202140000's body. Any other body means someone changed the
-- function since, and this file would undo that. Its own body may run again.
DO $$
DECLARE
  v_body text;
BEGIN
  SELECT p.prosrc INTO v_body
  FROM pg_catalog.pg_proc AS p
  WHERE p.oid = pg_catalog.to_regprocedure(
    'public.golf_teammate_round_totals(uuid[])'
  );
  IF v_body IS NULL
    OR pg_catalog.md5(v_body) NOT IN (
      'b3a2d28c8905ae470622c818b02b7f4e', -- 20261202140000
      '1757d32be185c2f23661fcc7177f913b' -- this file
    )
  THEN
    RAISE EXCEPTION
      'golf_teammate_round_totals is not the body this file was built on.'
      USING ERRCODE = '55000';
  END IF;
END;
$$;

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
DECLARE
  v_teams uuid[];
BEGIN
  IF p_round_ids IS NULL OR cardinality(p_round_ids) = 0 THEN
    RETURN;
  END IF;
  IF cardinality(p_round_ids) > 200 THEN
    RAISE EXCEPTION 'golf_teammate_round_totals: at most 200 round ids per call'
      USING ERRCODE = '22023';
  END IF;

  -- The teams the caller is an active player of.
  v_teams := ARRAY(
    SELECT gtm.team_id
    FROM public.golf_team_members AS gtm
    JOIN public.golf_players AS gp ON gp.id = gtm.player_id
    WHERE gp.user_id = (SELECT auth.uid())
      AND gtm.status = 'active'::public.team_member_status
  );

  RETURN QUERY
  SELECT
    gr.id,
    gr.player_id,
    CASE WHEN card.total IS NULL THEN gr.status ELSE 'completed' END,
    coalesce(card.total, gr.total_score)
  FROM public.golf_rounds AS gr
  LEFT JOIN LATERAL (
    -- A card not submitted, with every hole scored, in a final round.
    SELECT sum(h.score)::integer AS total
    FROM public.golf_tournament_player_rounds AS pr
    JOIN public.golf_tournament_rounds AS tr
      ON tr.round_event_id = pr.round_event_id
    JOIN public.golf_tournaments AS t ON t.id = tr.tournament_id
    JOIN public.golf_holes AS h ON h.round_id = pr.round_id
    WHERE gr.status IS DISTINCT FROM 'completed'
      AND pr.round_id = gr.id
      AND pr.player_id = gr.player_id
      AND pr.team_id = ANY (v_teams)
      AND tr.status = 'final'
      AND h.score IS NOT NULL
    GROUP BY t.id, t.holes_per_round
    HAVING count(*) = t.holes_per_round
      AND count(*) >= coalesce(gr.holes_played, 18)
  ) AS card ON true
  WHERE gr.id = ANY (p_round_ids)
    AND (
      gr.player_id IN (
        SELECT gp.id
        FROM public.golf_players AS gp
        WHERE gp.user_id = (SELECT auth.uid())
      )
      OR gr.team_id = ANY (v_teams)
    );
END
$$;

COMMENT ON FUNCTION public.golf_teammate_round_totals(uuid[]) IS
'Id, player, status and total of the given rounds (at most 200 ids): the '
'caller''s own and those on a team they are an active member of. No other '
'column. A tournament card with every hole scored but not submitted reads as '
'completed, with the sum of its holes, once its tournament round is final. '
'Owner decision Q6 (2026-12-02): teammates see score and rank only.';
