-- Undoes 20261223010000_crm_templates_shelf_and_mail_history.sql. Deploy the
-- app from before it first: the CRM after it reads these columns. Run it before
-- the rollback of 20261222230000, which removes crm_settings.
--
-- What it costs. Every template is offered again, whichever were put away
-- since. The daily goal and the hourly Gmail job's place in the old mail are
-- lost. The copied subjects stay, because they are true and the notes still
-- hold them too.
--
-- Which ones were the usual one is not restored. On 2026-12-22 the seven that
-- lost it were: Season Progress Check-In (active_conversation), Seasonal
-- Check-In (check_in), Referral Intro (cold_outreach), Post-Call Follow-Up
-- (follow_up), Haven't Heard Back (re_engage), Proposal (close) and Welcome
-- Onboarding (post_close). Pick them again in Templates.
--
-- VERIFY: select 1 where not exists (select 1 from information_schema.columns
-- VERIFY:   where table_schema = 'public' and (table_name, column_name) in
-- VERIFY:   (('crm_email_templates', 'archived_at'),
-- VERIFY:   ('crm_settings', 'older_mail_read_to'),
-- VERIFY:   ('crm_settings', 'older_mail_tries'),
-- VERIFY:   ('crm_settings', 'daily_goal')))
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.crm_email_templates
DROP CONSTRAINT crm_email_templates_archived_not_default,
DROP COLUMN archived_at;

ALTER TABLE public.crm_settings
DROP COLUMN older_mail_read_to,
DROP COLUMN older_mail_tries,
DROP COLUMN daily_goal;
