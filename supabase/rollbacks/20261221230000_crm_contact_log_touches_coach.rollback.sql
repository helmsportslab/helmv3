-- Rollback for 20261221230000_crm_contact_log_touches_coach.sql.
--
-- Restores the previous get_crm_weekly_kpis and removes the trigger. Contacts
-- logged after this runs no longer update the coach unless the app does it.

SET LOCAL lock_timeout = '3s';

DROP TRIGGER IF EXISTS trg_crm_contact_log_touch_coach ON public.crm_contact_log;
DROP FUNCTION IF EXISTS public.crm_contact_log_touch_coach();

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
        AND ee.occurred_at >= w.week_start AND ee.occurred_at < w.week_start + 7
    ),
    'clicked', (
      -- Deduped per message (matches get_crm_funnel) — was raw count(*),
      -- which double-counted repeat clicks of the same email.
      SELECT count(DISTINCT ee.resend_message_id) FROM email_events ee
      WHERE ee.event_type = 'email.clicked'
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
