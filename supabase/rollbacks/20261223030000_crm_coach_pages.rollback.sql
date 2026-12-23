-- Undoes 20261223030000_crm_coach_pages.sql. Deploy the app from before it
-- first: the CRM after it reads the cell column and these tables, and the
-- hourly job writes to them.
--
-- What it costs. Cell numbers, the found athletics sites, who each page listed
-- and every yes and no are lost. Changes that were approved stay on the coach, and
-- coaches who were added stay (source 'staff_page').
-- Copy the cells into phone first if any are wanted:
--   update crm_coaches set phone = cell_phone
--   where phone is null and cell_phone is not null;
-- Then delete its row, or the file can't be applied again:
--   delete from supabase_migrations.schema_migrations
--   where version = '20261223030000';
-- Dropping the proposals takes a short lock on public.users, which every sport
-- reads: run it at a quiet hour.
--
-- VERIFY: select 1 where to_regclass('public.crm_coach_proposals') is null
-- VERIFY:   and to_regclass('public.crm_coach_page_checks') is null
-- VERIFY:   and to_regclass('public.crm_school_pages') is null
-- VERIFY:   and not exists (select 1 from information_schema.columns
-- VERIFY:   where table_schema = 'public' and table_name = 'crm_coaches'
-- VERIFY:   and column_name = 'cell_phone')
-- VERIFY:   and to_regprocedure('public.crm_save_school_read(jsonb)') is null
-- VERIFY:   and to_regprocedure(
-- VERIFY:   'public.crm_decide_coach_proposals(uuid[],boolean)') is null
SET LOCAL lock_timeout = '5s';

DROP FUNCTION public.crm_decide_coach_proposals(uuid[], boolean);
DROP FUNCTION public.crm_save_school_read(jsonb);
DROP TABLE public.crm_coach_proposals;
DROP TABLE public.crm_coach_page_checks;
DROP TABLE public.crm_school_pages;
ALTER TABLE public.crm_coaches DROP COLUMN cell_phone;
