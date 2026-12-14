-- Rollback for 20261212150000_golf_bell_card_data_and_keep.sql. One transaction.
-- Cost: card data and keep times written since the migration are lost.
BEGIN;
SET lock_timeout = '3s';
ALTER TABLE public.notifications DROP COLUMN IF EXISTS snoozed_until;
ALTER TABLE public.golf_calendar_notifications DROP COLUMN IF EXISTS snoozed_until;
ALTER TABLE public.golf_calendar_notifications DROP COLUMN IF EXISTS data;
COMMIT;
