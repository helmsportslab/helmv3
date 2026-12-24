-- Undoes 20261224050000_golf_ai_consent_read.sql: the function is gone. It was
-- new, so there is no prior definition and no row to put back. The app after it
-- falls back to the auth admin API, so Ask can again leave a player out when
-- their account cannot be loaded. Delete the ledger row for 20261224050000 in
-- the same transaction.
--
-- VERIFY: select 1 where to_regprocedure(
-- VERIFY:   'public.golf_ai_consent_of(uuid[])') is null
SET LOCAL lock_timeout = '5s';

DROP FUNCTION IF EXISTS public.golf_ai_consent_of(uuid []);
