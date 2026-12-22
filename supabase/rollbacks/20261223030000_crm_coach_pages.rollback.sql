-- Undoes 20261223030000_crm_coach_pages.sql. Deploy the app from before it
-- first: the CRM after it reads the cell column and these tables, and the
-- hourly job writes to them.
--
-- What it costs. Cell numbers, the found athletics sites, who each page listed
-- and every yes and no are lost. Changes that were approved stay on the coach.
-- Copy the cells into phone first if any are wanted:
--   update crm_coaches set phone = cell_phone
--   where phone is null and cell_phone is not null;
--
-- VERIFY: select 1 where to_regclass('public.crm_coach_proposals') is null
-- VERIFY:   and to_regclass('public.crm_coach_page_checks') is null
-- VERIFY:   and to_regclass('public.crm_school_pages') is null
-- VERIFY:   and not exists (select 1 from information_schema.columns
-- VERIFY:   where table_schema = 'public' and table_name = 'crm_coaches'
-- VERIFY:   and column_name = 'cell_phone')
SET LOCAL lock_timeout = '5s';

DROP FUNCTION public.crm_decide_coach_proposals(uuid [], boolean);
DROP FUNCTION public.crm_save_school_read(jsonb);
DROP TABLE public.crm_coach_proposals;
DROP TABLE public.crm_coach_page_checks;
DROP TABLE public.crm_school_pages;
ALTER TABLE public.crm_coaches DROP COLUMN cell_phone;
