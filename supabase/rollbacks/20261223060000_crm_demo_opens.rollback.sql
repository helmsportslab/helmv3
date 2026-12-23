-- Undoes 20261223060000_crm_demo_opens.sql. Deploy the app from before it first:
-- the CRM after it reads this table, and the demo's page writes it.
--
-- Delete its row from supabase_migrations.schema_migrations as well, or it
-- can't be applied again.
--
-- What it costs. Who opened the demo link is lost. Who went in is not: that is
-- in golf_demo_sessions.
--
-- VERIFY: select 1 where to_regclass('public.crm_demo_opens') is null
-- VERIFY:   and pg_get_function_result(
-- VERIFY:   'public.get_crm_coach_signs()'::regprocedure) not like '%demo_at%'
-- VERIFY:   and pg_get_functiondef(
-- VERIFY:   'public.get_crm_meeting_path(timestamptz)'::regprocedure)
-- VERIFY:   not like '%crm_demo_opens%'
SET LOCAL lock_timeout = '5s';

DROP FUNCTION public.get_crm_coach_signs();
CREATE FUNCTION public.get_crm_coach_signs()
RETURNS TABLE (
    coach_id uuid,
    asked_at timestamptz,
    replied_at timestamptz,
    toured_at timestamptz,
    opened_at timestamptz,
    times_at timestamptz,
    booked_at timestamptz,
    meeting_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT s.coach_id,
    max(s.at) FILTER (WHERE s.kind = 'request'),
    max(s.at) FILTER (WHERE s.kind = 'reply'),
    max(s.at) FILTER (WHERE s.kind = 'visit'),
    max(s.at) FILTER (WHERE s.kind = 'open'),
    max(s.at) FILTER (WHERE s.kind = 'times'),
    max(s.at) FILTER (WHERE s.kind = 'booked'),
    min(s.at) FILTER (WHERE s.kind = 'meeting')
  FROM (
    SELECT a.coach_id, a.kind, a.answered_at AS at FROM v_crm_answers a
    UNION ALL
    -- Outreach only: a customer opening the product's own mail is not a sign.
    SELECT cl.coach_id, 'open', p.occurred_at
    FROM v_crm_people_events p
    JOIN crm_contact_log cl ON cl.id = p.contact_log_id
    UNION ALL
    -- Not finished yet. After two weeks nobody is asked how it went any more.
    SELECT e.coach_id, 'meeting', e.start_time
    FROM crm_events e
    WHERE e.event_type IN ('demo', 'meeting', 'call')
      AND e.status IN ('scheduled', 'rescheduled')
      AND e.start_time > now() - interval '14 days'
  ) s
  WHERE s.coach_id IS NOT NULL
  GROUP BY s.coach_id;
$function$;

COMMENT ON FUNCTION public.get_crm_coach_signs() IS
'When each coach last asked for a demo, wrote back, toured it, opened the '
'booking page, booked, or opened or clicked an outreach email, and when '
'their first unfinished meeting or call starts. Coaches with none of these '
'have no row.';
REVOKE ALL ON FUNCTION public.get_crm_coach_signs() FROM public,
anon,
authenticated;
GRANT EXECUTE ON FUNCTION public.get_crm_coach_signs() TO service_role;

CREATE OR REPLACE FUNCTION public.get_crm_meeting_path(p_since timestamptz DEFAULT null)
RETURNS TABLE (step text, coach_ids uuid[])
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT d.step, array_agg(DISTINCT d.coach_id)
  FROM (
    SELECT 'contacted' AS step, l.coach_id, l.contact_date AS at
    FROM crm_contact_log l WHERE l.contact_type IN ('email', 'call')
    UNION ALL
    SELECT CASE a.kind
        WHEN 'visit' THEN 'toured'
        WHEN 'times' THEN 'times'
        WHEN 'booked' THEN 'booked'
        ELSE 'answered'
      END, a.coach_id, a.answered_at
    FROM v_crm_answers a
    UNION ALL
    -- Held: finished on the calendar, or logged by hand.
    SELECT 'met', e.coach_id, e.start_time
    FROM crm_events e
    WHERE e.event_type IN ('demo', 'meeting') AND e.status = 'completed'
    UNION ALL
    SELECT 'met', l.coach_id, l.contact_date
    FROM crm_contact_log l WHERE l.contact_type IN ('demo', 'meeting')
    UNION ALL
    SELECT 'no_show', e.coach_id, e.start_time
    FROM crm_events e
    WHERE e.event_type IN ('demo', 'meeting') AND e.status = 'no_show'
  ) d
  WHERE d.coach_id IS NOT NULL AND (p_since IS NULL OR d.at >= p_since)
  GROUP BY d.step;
$function$;

DROP TABLE public.crm_demo_opens;
