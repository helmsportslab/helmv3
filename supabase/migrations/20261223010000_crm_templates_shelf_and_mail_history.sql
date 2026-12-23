-- The CRM can put a template away without deleting it, knows how far back it
-- has read the mailbox, and has the subject of every email it logged.
--
-- Why. On 2026-12-22 there were 24 templates. Three did all the sending; 21
-- had been sent once or never, and seven of those were still "the usual one"
-- for their purpose. 446 emails sent in BCC in March and April were logged with
-- their subject only inside the note, so the results called them "No subject".
--
-- What.
-- 1. crm_email_templates.archived_at: set while a template is put away. One
--    that is put away can't be the usual one.
-- 2. The 21 are put away. Nothing is deleted, and each can be brought back.
-- 3. crm_settings.older_mail_read_to: the hourly Gmail job reads a week of old
--    mail per run and keeps its place here. older_mail_tries: how often it has
--    tried a week with a message it couldn't read. crm_settings.daily_goal: how
--    many first emails a day Today counts towards.
-- 4. The 446 subjects are copied out of their notes. The notes stay. Six more
--    notes hold no subject, only a placeholder, and are left alone.
--
-- ROLLBACK: the file of the same name, suffix .rollback.sql, in rollbacks/.
-- VERIFY: select 1 where
-- VERIFY:   (select count(*) from information_schema.columns
-- VERIFY:   where table_schema = 'public' and (table_name, column_name) in
-- VERIFY:   (('crm_email_templates', 'archived_at'),
-- VERIFY:   ('crm_settings', 'older_mail_read_to'),
-- VERIFY:   ('crm_settings', 'older_mail_tries'),
-- VERIFY:   ('crm_settings', 'daily_goal'))) = 4
-- VERIFY:   and exists (select 1 from pg_constraint
-- VERIFY:   where conname = 'crm_email_templates_archived_not_default')
-- VERIFY:   and not exists (select 1 from public.crm_email_templates
-- VERIFY:   where archived_at is not null and is_default)
-- VERIFY:   and not exists (select 1 from public.crm_contact_log
-- VERIFY:   where subject is null and contact_type = 'email'
-- VERIFY:   and notes ~ '^Sent via Gmail \(BCC\): "[^"(][^"]*"$')

SET LOCAL lock_timeout = '5s';

-- 1. --------------------------------------------------------------------------
ALTER TABLE public.crm_email_templates
ADD COLUMN archived_at timestamptz;

COMMENT ON COLUMN public.crm_email_templates.archived_at IS
'When it was put away. The CRM then offers it nowhere, but keeps it.';

-- 2. --------------------------------------------------------------------------
UPDATE public.crm_email_templates
SET archived_at = now(), is_default = FALSE
WHERE
    coalesce(usage_count, 0) <= 1
    AND created_at < '2026-12-22'
    AND NOT EXISTS (
        SELECT 1 FROM public.crm_sequence_steps
        WHERE crm_sequence_steps.template_id = crm_email_templates.id
    );

-- A few dozen rows, written only from the CRM: the scan is over at once, and
-- NOT VALID would buy nothing inside this one transaction.
ALTER TABLE public.crm_email_templates
-- squawk-ignore constraint-missing-not-valid
ADD CONSTRAINT crm_email_templates_archived_not_default
CHECK (archived_at IS NULL OR is_default IS NOT TRUE);

-- 3. --------------------------------------------------------------------------
ALTER TABLE public.crm_settings
ADD COLUMN older_mail_read_to timestamptz,
ADD COLUMN older_mail_tries bigint NOT NULL DEFAULT 0,
ADD COLUMN daily_goal bigint NOT NULL DEFAULT 20
CHECK (daily_goal BETWEEN 0 AND 50);

COMMENT ON COLUMN public.crm_settings.older_mail_read_to IS
'Written by the hourly Gmail job: it has read the mailbox up to here.';
COMMENT ON COLUMN public.crm_settings.older_mail_tries IS
'Written by the hourly Gmail job: failed tries at the week after that.';
COMMENT ON COLUMN public.crm_settings.daily_goal IS
'First emails to send each weekday. 0 turns the count on Today off.';

-- 4. --------------------------------------------------------------------------
UPDATE public.crm_contact_log
SET subject = substring(notes FROM '^Sent via Gmail \(BCC\): "([^"(][^"]*)"$')
WHERE
    subject IS NULL
    AND contact_type = 'email'
    AND notes ~ '^Sent via Gmail \(BCC\): "[^"(][^"]*"$';
