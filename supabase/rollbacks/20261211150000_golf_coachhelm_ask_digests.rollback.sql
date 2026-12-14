-- Rollback for 20261211150000_golf_coachhelm_ask_digests.sql.
-- Drops the digests table (its rows, indexes, policy and grants go with it).
-- Nothing else depends on it; the cron and the
-- Ask card read 42P01 / PGRST205 as "not set up" and carry on without it.
drop table if exists public.golf_coachhelm_ask_digests;
