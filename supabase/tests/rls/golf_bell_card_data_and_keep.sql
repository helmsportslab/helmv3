-- pgTAP contract for 20261212150000_golf_bell_card_data_and_keep.sql (the bell's rich card data and Keep until
-- tomorrow). HELD: the migration is written and not applied.
--
-- Proves: the three columns exist with their types and are nullable; RLS is still on for both tables.
-- WRITTEN, NOT RUN where it was authored: run with npm run test:rls before applying.

BEGIN;
\ir _helpers.sql

SELECT plan(8);

SELECT has_column('public', 'golf_calendar_notifications', 'data', 'calendar notifications carry card data');
SELECT col_type_is('public', 'golf_calendar_notifications', 'data', 'jsonb', 'card data is jsonb');
SELECT col_is_null('public', 'golf_calendar_notifications', 'data', 'card data is optional');
SELECT col_type_is('public', 'golf_calendar_notifications', 'snoozed_until', 'timestamp with time zone', 'calendar keep time is timestamptz');
SELECT col_type_is('public', 'notifications', 'snoozed_until', 'timestamp with time zone', 'notification keep time is timestamptz');
SELECT col_is_null('public', 'notifications', 'snoozed_until', 'a keep time is optional');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.notifications'::regclass), 'RLS is still enabled on notifications');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.golf_calendar_notifications'::regclass), 'RLS is still enabled on golf_calendar_notifications');

SELECT * FROM finish();
ROLLBACK;
