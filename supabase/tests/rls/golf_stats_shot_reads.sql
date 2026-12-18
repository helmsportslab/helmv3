-- pgTAP contract for 20261216153200_golf_stats_shot_reads.sql.
--
-- golf_round_tracked_holes and golf_round_putts replace paged golf_shots
-- reads in the Clubhouse stats loaders. They must read as the caller
-- (SECURITY INVOKER, so golf_shots RLS still decides), be callable by
-- authenticated and not anon, and answer with the app's own filters: a
-- usable shot (type, lie, distance before > 0, and an end), first-shot vs
-- any-shot holes, and putts of 0 to 120 ft with a result, in shot id order.
--
-- golf_shots' round_id has a foreign key to golf_rounds; the scenarios turn
-- foreign keys and triggers off for this transaction
-- (session_replication_role = replica) so no round needs building.
--
-- Plan: 8 privileges + 6 behaviour = 14.

BEGIN;
\ir _helpers.sql

SELECT plan(14);

SELECT has_function(
    'public', 'golf_round_tracked_holes', ARRAY['uuid[]'],
    'golf_round_tracked_holes exists'
);
SELECT has_function(
    'public', 'golf_round_putts', ARRAY['uuid[]'],
    'golf_round_putts exists'
);
SELECT ok(
    NOT (
        SELECT bool_or(prosecdef) FROM pg_proc
        WHERE oid IN (
            'public.golf_round_tracked_holes(uuid[])'::regprocedure,
            'public.golf_round_putts(uuid[])'::regprocedure
        )
    ),
    'both are SECURITY INVOKER: golf_shots RLS applies'
);
SELECT ok(
    (
        SELECT bool_and(proconfig = ARRAY['search_path=""'] AND provolatile = 's')
        FROM pg_proc
        WHERE oid IN (
            'public.golf_round_tracked_holes(uuid[])'::regprocedure,
            'public.golf_round_putts(uuid[])'::regprocedure
        )
    ),
    'both pin an empty search_path and are STABLE'
);
SELECT ok(
    NOT has_function_privilege('anon', 'public.golf_round_tracked_holes(uuid[])', 'EXECUTE'),
    'anon cannot call golf_round_tracked_holes'
);
SELECT ok(
    NOT has_function_privilege('anon', 'public.golf_round_putts(uuid[])', 'EXECUTE'),
    'anon cannot call golf_round_putts'
);
SELECT ok(
    has_function_privilege('authenticated', 'public.golf_round_tracked_holes(uuid[])', 'EXECUTE'),
    'authenticated may call golf_round_tracked_holes'
);
SELECT ok(
    has_function_privilege('authenticated', 'public.golf_round_putts(uuid[])', 'EXECUTE'),
    'authenticated may call golf_round_putts'
);

SET LOCAL session_replication_role = replica;

-- Round A (…0a): hole 1 shot 1 usable; hole 2 shot 1 has no type, shot 2 is a
-- holed putt with no distance after; hole 3 shot 1 holed by result
-- ('hole': golf_shots_result_check allows it and not 'holed'). Round B
-- (…0b): only a shot from 0 ft before (not usable). Round C (…0c) is not asked.
INSERT INTO public.golf_shots (
    id, round_id, hole_number, shot_number, shot_type, lie_before,
    distance_to_hole_before, distance_to_hole_after, result, putt_made,
    putt_distance_feet
) VALUES
(
    '00000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-00000000000a',
    1, 1, 'tee', 'tee', 400, 150, NULL, NULL, NULL
),
(
    '00000000-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-00000000000a',
    1, 2, 'putting', 'green', 10, NULL, NULL, NULL, 10
),
(
    '00000000-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-00000000000a',
    2, 1, NULL, 'tee', 380, 120, NULL, NULL, NULL
),
(
    '00000000-0000-4000-8000-000000000004', 'aaaaaaaa-0000-4000-8000-00000000000a',
    2, 2, 'putting', 'green', 4, NULL, NULL, true, 4.5
),
(
    '00000000-0000-4000-8000-000000000005', 'aaaaaaaa-0000-4000-8000-00000000000a',
    3, 1, 'tee', 'tee', 160, NULL, 'hole', NULL, NULL
),
(
    '00000000-0000-4000-8000-000000000006', 'aaaaaaaa-0000-4000-8000-00000000000a',
    3, 2, 'putting', 'green', 50, 1, NULL, false, 150
),
(
    '00000000-0000-4000-8000-000000000007', 'aaaaaaaa-0000-4000-8000-00000000000b',
    1, 1, 'putting', 'green', 0, NULL, NULL, false, 0
),
(
    '00000000-0000-4000-8000-000000000008', 'aaaaaaaa-0000-4000-8000-00000000000c',
    1, 1, 'putting', 'green', 12, NULL, NULL, true, 12
);

SELECT is(
    public.golf_round_tracked_holes(ARRAY[
        'aaaaaaaa-0000-4000-8000-00000000000a',
        'aaaaaaaa-0000-4000-8000-00000000000b'
    ]::uuid []),
    '[{"round_id": "aaaaaaaa-0000-4000-8000-00000000000a", "first": 2, "any": 3}]'::jsonb,
    'first-shot holes (1, 3) and any-shot holes (1, 2, 3); a round with no usable shot has no row'
);
SELECT is(
    public.golf_round_putts(ARRAY[
        'aaaaaaaa-0000-4000-8000-00000000000a',
        'aaaaaaaa-0000-4000-8000-00000000000b'
    ]::uuid []),
    '[["aaaaaaaa-0000-4000-8000-00000000000a", 4.5, true], ["aaaaaaaa-0000-4000-8000-00000000000b", 0, false]]'::jsonb,
    'putts with a result and 0 to 120 ft, in shot id order; none from a round not asked'
);
SELECT is(
    public.golf_round_tracked_holes(ARRAY[]::uuid []),
    '[]'::jsonb,
    'no rounds: an empty array, not NULL'
);
SELECT is(
    public.golf_round_putts(ARRAY[]::uuid []),
    '[]'::jsonb,
    'no rounds: an empty array, not NULL'
);

-- As a signed-in user who coaches and plays on nothing: RLS hides every row.
SET LOCAL ROLE authenticated;
SELECT set_config(
    'request.jwt.claims',
    '{"sub": "bbbbbbbb-0000-4000-8000-0000000000ff", "role": "authenticated"}',
    true
);
SELECT is(
    public.golf_round_tracked_holes(ARRAY['aaaaaaaa-0000-4000-8000-00000000000a']::uuid []),
    '[]'::jsonb,
    'a user who may not read the shots gets nothing from golf_round_tracked_holes'
);
SELECT is(
    public.golf_round_putts(ARRAY['aaaaaaaa-0000-4000-8000-00000000000a']::uuid []),
    '[]'::jsonb,
    'a user who may not read the shots gets nothing from golf_round_putts'
);
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
