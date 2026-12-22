-- One owner for "this coach was contacted", and CRM-only weekly KPIs.
--
-- Why. Every path that emails a coach writes crm_contact_log, but only some of
-- them also updated crm_coaches. Mail sent by hand from Gmail is logged by the
-- hourly ingest-gmail-replies job and never touched the coach row, so 12 open
-- coaches emailed in September and November 2026 still read "New Lead, never
-- contacted". A trigger on the log covers every writer, present and future.
--
-- What.
--   1. crm_contact_log_touch_coach(): after a contact is logged, move
--      last_contacted_at forward (never back), and take a coach still at
--      new_lead to contacted with a follow-up three days after the contact,
--      the same rule the CRM screen applies (AUTO_FOLLOWUP_DAYS.contacted).
--      Notes and contacts dated in the future are not a contact. An archived
--      coach keeps its status.
--   2. get_crm_weekly_kpis(): opens and clicks count CRM email only
--      (contact_log_id is set). They counted every email Helm sends, so product
--      notifications showed up as outreach engagement.
--
-- Invoker rights on purpose: admins may update crm_coaches under RLS and the
-- jobs use service_role, so the function needs no extra privilege.
--
-- ROLLBACK: the file of the same name, suffix .rollback.sql, in rollbacks/.
-- VERIFY: select 1 from pg_trigger
-- VERIFY:   where tgname = 'trg_crm_contact_log_touch_coach'
-- VERIFY:   and tgrelid = 'public.crm_contact_log'::regclass
-- VERIFY:   and tgenabled = 'O';
-- VERIFY: select 1 from pg_proc where proname = 'get_crm_weekly_kpis'
-- VERIFY:   and prosrc like '%contact_log_id IS NOT NULL%';

SET LOCAL lock_timeout = '3s';

CREATE OR REPLACE FUNCTION public.crm_contact_log_touch_coach()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_at timestamptz := COALESCE(NEW.contact_date, now());
BEGIN
  IF NEW.coach_id IS NULL
     OR NEW.contact_type = 'note'
     OR v_at > now() + interval '5 minutes' THEN
    RETURN NEW;
  END IF;

  UPDATE crm_coaches c
     SET last_contacted_at = GREATEST(c.last_contacted_at, v_at)
   WHERE c.id = NEW.coach_id
     AND (c.last_contacted_at IS NULL OR c.last_contacted_at < v_at);

  UPDATE crm_coaches c
     SET status = 'contacted',
         next_follow_up_at = COALESCE(c.next_follow_up_at, v_at + interval '3 days')
   WHERE c.id = NEW.coach_id
     AND c.status = 'new_lead'
     AND c.is_archived IS NOT TRUE;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.crm_contact_log_touch_coach() FROM public,
anon,
authenticated;

DROP TRIGGER IF EXISTS trg_crm_contact_log_touch_coach
ON public.crm_contact_log;
CREATE TRIGGER trg_crm_contact_log_touch_coach
AFTER INSERT ON public.crm_contact_log
FOR EACH ROW EXECUTE FUNCTION public.crm_contact_log_touch_coach();

CREATE OR REPLACE FUNCTION public.get_crm_weekly_kpis(p_weeks integer DEFAULT 8)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_result jsonb;
  v_weeks integer := LEAST(GREATEST(COALESCE(p_weeks, 8), 1), 26);
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM users WHERE users.id = auth.uid() AND users.role = 'admin'
  ) THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  WITH weeks AS (
    SELECT date_trunc('week', now())::date - (7 * gs) AS week_start
    FROM generate_series(v_weeks - 1, 0, -1) AS gs
  )
  SELECT jsonb_agg(jsonb_build_object(
    'week_start', w.week_start,
    'sent', (
      SELECT count(*) FROM crm_contact_log cl
      WHERE cl.contact_type = 'email'
        AND cl.contact_date >= w.week_start AND cl.contact_date < w.week_start + 7
    ),
    'calls', (
      SELECT count(*) FROM crm_contact_log cl
      WHERE cl.contact_type = 'call'
        AND cl.contact_date >= w.week_start AND cl.contact_date < w.week_start + 7
    ),
    'opened', (
      -- Deduped per message (matches get_crm_funnel) — was raw count(*),
      -- which double-counted repeat opens of the same email.
      SELECT count(DISTINCT ee.resend_message_id) FROM email_events ee
      WHERE ee.event_type = 'email.opened'
        AND ee.contact_log_id IS NOT NULL  -- CRM mail only, not product mail
        AND ee.occurred_at >= w.week_start AND ee.occurred_at < w.week_start + 7
    ),
    'clicked', (
      -- Deduped per message (matches get_crm_funnel) — was raw count(*),
      -- which double-counted repeat clicks of the same email.
      SELECT count(DISTINCT ee.resend_message_id) FROM email_events ee
      WHERE ee.event_type = 'email.clicked'
        AND ee.contact_log_id IS NOT NULL  -- CRM mail only, not product mail
        AND ee.occurred_at >= w.week_start AND ee.occurred_at < w.week_start + 7
    ),
    'replied', (
      SELECT count(*) FROM crm_replies r
      WHERE r.received_at >= w.week_start AND r.received_at < w.week_start + 7
    ),
    'stage_advances', (
      SELECT count(*) FROM crm_stage_transitions t
      WHERE t.source = 'app'
        AND t.to_status IN ('contacted', 'engaged', 'proposal', 'won')
        AND t.changed_at >= w.week_start AND t.changed_at < w.week_start + 7
    )
  ) ORDER BY w.week_start)
  INTO v_result
  FROM weeks w;

  RETURN COALESCE(v_result, '[]'::jsonb);
END;
$function$;
