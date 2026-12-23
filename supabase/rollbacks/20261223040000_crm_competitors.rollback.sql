-- Undoes 20261223040000_crm_competitors.sql. Deploy the app from before it
-- first: the CRM after it reads these tables.
--
-- Delete its row from supabase_migrations.schema_migrations as well, or it
-- can't be applied again.
--
-- What it costs. The research can be imported again from its file. What coaches
-- said (crm_school_answers) and the names that were matched (crm_school_names)
-- are lost, so export both before running this.
--
-- VERIFY: select 1 where to_regclass('public.crm_competitors') is null
-- VERIFY:   and to_regclass('public.crm_school_evidence') is null
-- VERIFY:   and to_regclass('public.crm_school_answers') is null
-- VERIFY:   and to_regclass('public.crm_school_names') is null
-- VERIFY:   and to_regclass('public.v_crm_school_uses') is null
-- VERIFY:   and to_regprocedure('public.crm_school_key(text)') is null
-- VERIFY:   and to_regprocedure(
-- VERIFY:   'public.import_crm_competitor_research(jsonb, jsonb, boolean)')
-- VERIFY:   is null
SET LOCAL lock_timeout = '5s';

DROP FUNCTION public.import_crm_competitor_research(jsonb, jsonb, boolean);
DROP VIEW public.v_crm_school_uses;
DROP TABLE public.crm_school_names;
DROP TABLE public.crm_school_answers;
DROP TABLE public.crm_school_evidence;
DROP TABLE public.crm_competitors;
DROP FUNCTION public.crm_school_key(text);
