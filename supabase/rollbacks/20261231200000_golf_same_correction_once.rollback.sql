-- Undoes 20261231200000_golf_same_correction_once.sql: two copies of one
-- correction that arrive together are both stored again. No row changes. Delete
-- the ledger row for 20261231200000 in the same transaction.
--
-- VERIFY: select 1 where not exists (select 1 from pg_catalog.pg_trigger
-- VERIFY:   where tgname = 'golf_same_correction_once');
SET LOCAL lock_timeout = '3s';

DROP TRIGGER IF EXISTS golf_same_correction_once
ON public.golf_qualifier_score_corrections;
DROP FUNCTION IF EXISTS public.golf_skip_repeated_correction();
