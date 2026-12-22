-- Time to first open counts an email opened more than a day after it was sent.
--
-- Why. get_crm_time_to_open named its last bucket '86400+' and then cast the
-- text before the '-' to an integer. '86400+' has no '-', so one email opened a
-- day or more later failed the whole call (22P02) and Results showed no times
-- at all. 4 of the 219 tracked opens on 2026-12-22 were that late.
--
-- What. Buckets are numbers from the start; the same six ranges and the same
-- three columns come back. Signature, admin check, SECURITY DEFINER,
-- search_path and grants are unchanged (CREATE OR REPLACE keeps the grants).
--
-- ROLLBACK: the file of the same name, suffix .rollback.sql, in rollbacks/.
-- VERIFY: select 1 from pg_proc
-- VERIFY:   where oid = 'public.get_crm_time_to_open(text)'::regprocedure
-- VERIFY:   and prosecdef and prosrc like '%GROUP BY starts%'
-- VERIFY:   and not has_function_privilege('anon', oid, 'execute');

SET LOCAL lock_timeout = '3s';

CREATE OR REPLACE FUNCTION public.get_crm_time_to_open(
    p_window text DEFAULT '30d'::text
)
RETURNS TABLE (bucket_min integer, bucket_max integer, count integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM users WHERE users.id = auth.uid() AND users.role = 'admin'
  ) THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  WITH window_days AS (
    SELECT (CASE p_window WHEN '7d' THEN now() - interval '7 days' WHEN '30d' THEN now() - interval '30 days' WHEN '90d' THEN now() - interval '90 days' ELSE now() - interval '30 days' END) AS since
  ),
  paired AS (
    SELECT sent.contact_log_id, EXTRACT(EPOCH FROM (MIN(opened.occurred_at) - sent.occurred_at)) AS seconds_to_open
    FROM email_events sent
    JOIN email_events opened ON opened.contact_log_id = sent.contact_log_id AND opened.event_type = 'email.opened' AND opened.occurred_at > sent.occurred_at
    WHERE sent.event_type = 'email.sent' AND sent.occurred_at >= (SELECT since FROM window_days)
    GROUP BY sent.contact_log_id, sent.occurred_at
  ),
  bucketed AS (
    SELECT CASE WHEN seconds_to_open < 60 THEN 0 WHEN seconds_to_open < 600 THEN 60 WHEN seconds_to_open < 3600 THEN 600 WHEN seconds_to_open < 14400 THEN 3600 WHEN seconds_to_open < 86400 THEN 14400 ELSE 86400 END AS starts FROM paired
  )
  SELECT starts, CASE starts WHEN 0 THEN 60 WHEN 60 THEN 600 WHEN 600 THEN 3600 WHEN 3600 THEN 14400 WHEN 14400 THEN 86400 ELSE 999999 END, COUNT(*)::int
  FROM bucketed GROUP BY starts ORDER BY starts;
END;
$function$;
