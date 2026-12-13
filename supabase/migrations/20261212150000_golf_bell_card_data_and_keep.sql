-- STATUS: WRITTEN, NOT APPLIED (HOLD, see HELD.md). Needs Nick's yes.
-- Written 12 Dec 2026 for the phone bell's one-at-a-time sheet
--   (docs/clubhouse/notifications, DATA-CONTRACT.md; clubhouse_bell_focus).
--
-- Apply: npm run db:apply --
--   supabase/migrations/20261212150000_golf_bell_card_data_and_keep.sql
--   after npm run test:rls passes (the pgTAP file is
--   supabase/tests/rls/golf_bell_card_data_and_keep.sql).
--
-- Risk: LOW. Three nullable columns are added; nothing is backfilled, nothing
--   is rewritten (a nullable column without a default is a catalog change,
--   no table scan). No policy, grant, index, trigger or function changes.
--
-- What:
--   golf_calendar_notifications.data jsonb
--       The rich card keys for event and message rows (DATA-CONTRACT.md:
--       sender_id, sender_name, thread_name, excerpt, starts_at, event_title,
--       location, time_label, previous_time_label, reply_note, status_label).
--       public.notifications already has data jsonb, which carries the keys
--       for the other kinds. The read picks only the contract's keys
--       (notificationPreviewData in unified-notifications-model.ts).
--   notifications.snoozed_until timestamptz
--   golf_calendar_notifications.snoozed_until timestamptz
--       "Keep until tomorrow" (SPEC 3): the item stays unread and counted
--       and leaves the focus run until this time (6:00 AM local next day).
--       The first build keeps it on the device (localStorage); this column is
--       where it moves so it follows the person across devices.
--
-- Code that reads it: nothing yet. The read selects these columns only once
--   this is applied (a select of a column that is not there fails the feed);
--   the writers that fill data are server work per kind, after this lands.
--   With the migration unapplied every card falls back to title and body.
--
-- RLS: unchanged. Both tables already restrict rows to their user_id; the new
--   columns are on rows the reader can already see.
--
-- VERIFY: select 1 where (select count(*) from information_schema.columns
-- VERIFY:   where table_schema = 'public'
-- VERIFY:   and ((table_name = 'golf_calendar_notifications'
-- VERIFY:       and column_name in ('data', 'snoozed_until'))
-- VERIFY:     or (table_name = 'notifications'
-- VERIFY:       and column_name = 'snoozed_until'))) = 3;
--
-- ROLLBACK (one transaction; supabase/rollbacks/
--   20261212150000_golf_bell_card_data_and_keep.rollback.sql): drop the three
--   columns. Cost: any card data and keep times written since are lost; the
--   cards fall back to title and body and kept items show as unread.

-- No BEGIN or COMMIT in this file: db:apply runs the whole file and its ledger
-- row in one transaction.
SET lock_timeout = '3s';

ALTER TABLE public.golf_calendar_notifications
ADD COLUMN IF NOT EXISTS data jsonb;

ALTER TABLE public.golf_calendar_notifications
ADD COLUMN IF NOT EXISTS snoozed_until timestamptz;

ALTER TABLE public.notifications
ADD COLUMN IF NOT EXISTS snoozed_until timestamptz;

COMMENT ON COLUMN public.golf_calendar_notifications.data IS
'Rich bell card keys (docs/clubhouse/notifications/DATA-CONTRACT.md); '
'read through notificationPreviewData, which keeps only the contract keys.';
COMMENT ON COLUMN public.golf_calendar_notifications.snoozed_until IS
'Keep until tomorrow: unread and counted, '
'out of the bell''s focus run until this time.';
COMMENT ON COLUMN public.notifications.snoozed_until IS
'Keep until tomorrow: unread and counted, '
'out of the bell''s focus run until this time.';
