-- pgTAP contract for 20261216153100_admin_auto_resolve_error_fingerprints_bulk.sql.
--
-- The bulk ledger write must carry the single function's security exactly
-- (SECURITY DEFINER, search_path pg_catalog, public, service_role only) and
-- its semantics item by item: record a new fault, refuse to downgrade a
-- manual resolution, decline an empty fingerprint, and fail one bad item
-- alone (its own error, the rest still recorded), in array order.
--
-- Plan: 6 privileges + 11 behaviour = 17.

BEGIN;
\ir _helpers.sql

SELECT plan(17);

SELECT has_function(
    'public', 'admin_auto_resolve_error_fingerprints', ARRAY['jsonb'],
    'the bulk ledger function exists'
);
SELECT ok(
    (
        SELECT prosecdef FROM pg_proc
        WHERE oid = 'public.admin_auto_resolve_error_fingerprints(jsonb)'::regprocedure
    ),
    'it is SECURITY DEFINER, as the single function is'
);
SELECT is(
    (
        SELECT proconfig FROM pg_proc
        WHERE oid = 'public.admin_auto_resolve_error_fingerprints(jsonb)'::regprocedure
    ),
    ARRAY['search_path=pg_catalog, public'],
    'its search_path is pinned as the single function''s is'
);
SELECT ok(
    NOT has_function_privilege(
        'anon', 'public.admin_auto_resolve_error_fingerprints(jsonb)', 'EXECUTE'
    ),
    'anon cannot call it'
);
SELECT ok(
    NOT has_function_privilege(
        'authenticated', 'public.admin_auto_resolve_error_fingerprints(jsonb)', 'EXECUTE'
    ),
    'authenticated cannot call it'
);
SELECT ok(
    has_function_privilege(
        'service_role', 'public.admin_auto_resolve_error_fingerprints(jsonb)', 'EXECUTE'
    ),
    'the service role may call it'
);

-- A human already resolved this one.
INSERT INTO public.admin_error_resolutions (fingerprint, resolution_source, note)
VALUES ('tap-bulk-manual', 'manual', 'fixed by hand');

CREATE TEMP TABLE tap_bulk_out ON COMMIT DROP AS
SELECT * FROM public.admin_auto_resolve_error_fingerprints(
    jsonb_build_array(
        jsonb_build_object('fingerprint', 'tap-bulk-new', 'last_seen_at', '2026-12-01T00:00:00Z', 'note', 'first'),
        jsonb_build_object('fingerprint', 'tap-bulk-manual', 'last_seen_at', '2026-12-01T00:00:00Z'),
        jsonb_build_object('fingerprint', '   ', 'last_seen_at', '2026-12-01T00:00:00Z'),
        jsonb_build_object('fingerprint', 'tap-bulk-badsha', 'last_seen_at', '2026-12-01T00:00:00Z', 'fixed_in_sha', 'NOT-A-SHA'),
        jsonb_build_object('fingerprint', 'tap-bulk-badts', 'last_seen_at', 'not a time'),
        jsonb_build_object('fingerprint', 'tap-bulk-new', 'last_seen_at', '2026-12-02T00:00:00Z', 'fixed_in_sha', 'abc1234')
    )
);

SELECT is(
    (SELECT array_agg(ord ORDER BY ord) FROM tap_bulk_out),
    ARRAY[0, 1, 2, 3, 4, 5],
    'one result row per item, ord its 0-based position'
);
SELECT is(
    (SELECT array_agg(coalesce(recorded::text, 'error') ORDER BY ord) FROM tap_bulk_out),
    ARRAY['true', 'false', 'false', 'error', 'error', 'true'],
    'recorded, declined (manual), declined (empty), failed, failed, recorded'
);
SELECT ok(
    (SELECT error_message LIKE '%fixed_in_sha%' FROM tap_bulk_out WHERE ord = 3),
    'a fixed_in_sha the CHECK refuses fails that item with its own message'
);
SELECT ok(
    (SELECT error_message IS NOT NULL AND recorded IS NULL FROM tap_bulk_out WHERE ord = 4),
    'an unparseable last_seen_at fails that item alone'
);
SELECT ok(
    (SELECT bool_and(error_message IS NULL) FROM tap_bulk_out WHERE ord IN (0, 1, 2, 5)),
    'the other items carry no error'
);
SELECT is(
    (
        SELECT resolution_source || ':' || note
        FROM public.admin_error_resolutions WHERE fingerprint = 'tap-bulk-manual'
    ),
    'manual:fixed by hand',
    'a manual resolution is never downgraded'
);
SELECT is(
    (
        SELECT resolution_source || ':' || fixed_in_sha || ':' || note || ':'
            || last_seen_at_resolution::date::text
        FROM public.admin_error_resolutions WHERE fingerprint = 'tap-bulk-new'
    ),
    'auto:abc1234:first:2026-12-02',
    'items run in order: the repeat upserts over the first, keeping its note'
);
SELECT is(
    (
        SELECT count(*)::int FROM public.admin_error_resolutions
        WHERE fingerprint IN ('tap-bulk-badsha', 'tap-bulk-badts', '   ', '')
    ),
    0,
    'failed and declined items write nothing'
);
SELECT is(
    (SELECT count(*)::int FROM public.admin_auto_resolve_error_fingerprints('[]'::jsonb)),
    0,
    'an empty array returns no rows'
);
SELECT throws_ok(
    $$ SELECT * FROM public.admin_auto_resolve_error_fingerprints('{}'::jsonb) $$,
    '22023',
    NULL,
    'a non-array is refused'
);
SELECT throws_ok(
    $$ SELECT * FROM public.admin_auto_resolve_error_fingerprints(NULL) $$,
    '22023',
    NULL,
    'NULL is refused'
);

SELECT * FROM finish();
ROLLBACK;
