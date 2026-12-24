-- pgTAP for 20261216090000_admin_events_drop_redundant_severity_index.sql.
-- The one-column severity index is gone; the two-column one that replaces it
-- (and that the pg_cron purge and log-retention's per-severity page read
-- range over) is still there with the same key order.

BEGIN;

SELECT plan(3);

SELECT hasnt_index('public', 'admin_events', 'idx_admin_events_severity', 'the redundant one-column severity index is dropped');

SELECT has_index('public', 'admin_events', 'idx_admin_events_severity_created', 'the (severity, created_at) index remains');

SELECT ok(
  (SELECT indexdef FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'idx_admin_events_severity_created')
    LIKE '%(severity, created_at DESC)%',
  'it leads with severity, then created_at'
);

SELECT * FROM finish();
ROLLBACK;
