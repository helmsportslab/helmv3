-- A trip keeps its own list of who travels.
--
-- Why. A trip had no travelers of its own: they were whoever was invited to
-- the calendar event it was linked to. A trip with no event had nobody, so its
-- card said the list "didn't load" and no player saw it as theirs. Deleting
-- the event took every traveler off the trip without a word.
--
-- What.
-- 1. golf_travel_itineraries.whole_team: true, the whole team travels; false,
--    the players in golf_trip_travelers do; null, nobody has said yet.
-- 2. golf_trip_travelers: one row per player on a trip.
-- 3. set_golf_trip_travelers(trip, whole team, players): writes both at once.
--    It runs as the caller, so the policies here decide who may.
--
-- Old trips stay null and none is linked or filled in: whether to is still
-- open. The app reads null as it does today for a trip with an event (that
-- event's invitees), and as the whole team for one without.
--
-- The app from before this never reads either. The app after it works without
-- them and says when a choice can't be kept yet, so either order is safe.
--
-- Rows (counted live 2026-12-22): see the pull request. No row is rewritten:
-- the column is added with no default.
--
-- ROLLBACK: the file of the same name, suffix .rollback.sql, in rollbacks/.
-- VERIFY: select 1 where exists (select 1 from information_schema.columns
-- VERIFY:   where table_schema = 'public' and table_name =
-- VERIFY:   'golf_travel_itineraries' and column_name = 'whole_team')
-- VERIFY:   and (select relrowsecurity from pg_class where oid =
-- VERIFY:   'public.golf_trip_travelers'::regclass)
-- VERIFY:   and (select count(*) from pg_policies where schemaname = 'public'
-- VERIFY:   and tablename = 'golf_trip_travelers') = 5
-- VERIFY:   and not has_table_privilege('anon',
-- VERIFY:   'public.golf_trip_travelers', 'select')
-- VERIFY:   and not has_function_privilege('anon',
-- VERIFY:   'public.set_golf_trip_travelers(uuid, boolean, uuid[])', 'execute')
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.golf_travel_itineraries
ADD COLUMN IF NOT EXISTS whole_team boolean;

COMMENT ON COLUMN public.golf_travel_itineraries.whole_team IS
'True: the whole team travels. False: the players in golf_trip_travelers. '
'Null: never chosen.';

CREATE TABLE public.golf_trip_travelers (
    trip_id uuid NOT NULL
    REFERENCES public.golf_travel_itineraries (id) ON DELETE CASCADE,
    player_id uuid NOT NULL
    REFERENCES public.golf_players (id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (trip_id, player_id)
);

COMMENT ON TABLE public.golf_trip_travelers IS
'Who is on a trip, when its whole_team is false.';
CREATE INDEX idx_golf_trip_travelers_player_id
ON public.golf_trip_travelers (player_id);

ALTER TABLE public.golf_trip_travelers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.golf_trip_travelers FROM anon, public, authenticated;
GRANT SELECT, INSERT, DELETE ON public.golf_trip_travelers TO authenticated;
GRANT ALL ON public.golf_trip_travelers TO service_role;

CREATE POLICY golf_trip_travelers_select_coach ON public.golf_trip_travelers
FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.golf_travel_itineraries AS t
        WHERE t.id = trip_id AND public.is_golf_team_coach(t.team_id)
    )
);

CREATE POLICY golf_trip_travelers_select_own ON public.golf_trip_travelers
FOR SELECT TO authenticated
USING (
    player_id IN (
        SELECT p.id FROM public.golf_players AS p
        WHERE p.user_id = (SELECT auth.uid())
    )
);

-- The player has to be on the trip's own team: the list can't be used to show
-- a trip to anyone else.
CREATE POLICY golf_trip_travelers_insert_coach ON public.golf_trip_travelers
FOR INSERT TO authenticated
WITH CHECK (
    EXISTS (
        SELECT 1
        FROM public.golf_travel_itineraries AS t
        INNER JOIN public.golf_team_members AS m ON t.team_id = m.team_id
        WHERE
            t.id = trip_id
            AND m.player_id = golf_trip_travelers.player_id
            AND m.status = 'active'
            AND public.is_golf_team_coach(t.team_id)
    )
);

CREATE POLICY golf_trip_travelers_delete_coach ON public.golf_trip_travelers
FOR DELETE TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.golf_travel_itineraries AS t
        WHERE t.id = trip_id AND public.is_golf_team_coach(t.team_id)
    )
);

CREATE POLICY admin_read_all ON public.golf_trip_travelers
FOR SELECT TO authenticated
USING ((SELECT public.is_admin()));

-- Both halves in one transaction, so a trip is never "these players" with
-- nobody on it because the second write failed.
CREATE OR REPLACE FUNCTION public.set_golf_trip_travelers(
    p_trip_id uuid,
    p_whole_team boolean,
    p_player_ids uuid []
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  -- Whole team keeps no list: one kept beside it would go stale.
  v_ids uuid[] := CASE WHEN p_whole_team THEN '{}'::uuid[] ELSE coalesce(p_player_ids, '{}'::uuid[]) END;
BEGIN
  IF p_whole_team IS NULL THEN
    RAISE EXCEPTION 'whole team or a list of players is required' USING ERRCODE = '22004';
  END IF;

  UPDATE public.golf_travel_itineraries SET whole_team = p_whole_team WHERE id = p_trip_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not a trip you can change' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.golf_trip_travelers WHERE trip_id = p_trip_id AND NOT (player_id = ANY (v_ids));
  INSERT INTO public.golf_trip_travelers (trip_id, player_id)
  SELECT p_trip_id, x FROM unnest(v_ids) AS x
  ON CONFLICT DO NOTHING;
END;
$$;

REVOKE ALL ON FUNCTION public.set_golf_trip_travelers(uuid, boolean, uuid [])
FROM public, anon;
GRANT EXECUTE ON FUNCTION public.set_golf_trip_travelers(uuid, boolean, uuid [])
TO authenticated, service_role;
