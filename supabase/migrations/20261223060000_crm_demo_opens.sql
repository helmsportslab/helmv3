-- The CRM can say who opened the link to the live demo, not only who went in.
--
-- Why. A visit is written down once someone has filled in the demo's form, so
-- a coach who opened the link and left was nobody at all. They are the ones
-- worth a call.
--
-- What.
-- 1. crm_demo_opens: one row each time a coach's own demo link is opened.
--    Admins read it; only the server writes it. The same shape and rules as
--    crm_booking_opens.
-- 2. get_crm_coach_signs also returns demo_at, last, so the app from before
--    this, which reads by name, is not affected.
-- 3. get_crm_meeting_path has the step 'looked'. The app from before this
--    leaves out a step it doesn't know.
--
-- Opening the link is not an answer, so v_crm_answers stays as it is: a coach
-- who only looked still gets a follow-up.
--
-- ROLLBACK: the file of the same name, suffix .rollback.sql, in rollbacks/.
-- VERIFY: select 1 from pg_class
-- VERIFY:   where oid = 'public.crm_demo_opens'::regclass and relrowsecurity
-- VERIFY:   and not has_table_privilege('anon', oid, 'select')
-- VERIFY:   and not has_table_privilege('authenticated', oid, 'insert')
-- VERIFY:   and has_table_privilege('authenticated', oid, 'select')
-- VERIFY:   and has_table_privilege('service_role', oid, 'insert')
-- VERIFY:   and exists (select 1 from pg_policies where tablename =
-- VERIFY:   'crm_demo_opens' and policyname =
-- VERIFY:   'Admins can view demo link opens')
-- VERIFY:   and pg_get_function_result(
-- VERIFY:   'public.get_crm_coach_signs()'::regprocedure) like '%demo_at%'
-- VERIFY:   and pg_get_functiondef(
-- VERIFY:   'public.get_crm_meeting_path(timestamptz)'::regprocedure)
-- VERIFY:   like '%crm_demo_opens%'
-- VERIFY:   and not has_function_privilege('authenticated',
-- VERIFY:   'public.get_crm_coach_signs()', 'execute')
-- VERIFY:   and has_function_privilege('service_role',
-- VERIFY:   'public.get_crm_coach_signs()', 'execute')
-- VERIFY:   and not has_function_privilege('authenticated',
-- VERIFY:   'public.get_crm_meeting_path(timestamptz)', 'execute')
-- VERIFY:   and has_function_privilege('service_role',
-- VERIFY:   'public.get_crm_meeting_path(timestamptz)', 'execute')

SET LOCAL lock_timeout = '5s';

-- 1. --------------------------------------------------------------------------
CREATE TABLE public.crm_demo_opens (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    coach_id uuid NOT NULL REFERENCES public.crm_coaches (id) ON DELETE CASCADE,
    source text NOT NULL DEFAULT '' CHECK (char_length(source) <= 40),
    traffic_quality text NOT NULL DEFAULT 'unknown' CHECK (
        traffic_quality IN ('automated', 'likely_human', 'unknown')
    ),
    opened_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.crm_demo_opens IS
'A coach''s own link to the live demo was opened. automated when a mail '
'scanner opened it. Going in is a row in golf_demo_sessions.';
CREATE INDEX idx_crm_demo_opens_coach_id ON public.crm_demo_opens (coach_id);
ALTER TABLE public.crm_demo_opens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.crm_demo_opens FROM anon, public, authenticated;
GRANT SELECT ON public.crm_demo_opens TO authenticated;
GRANT ALL ON public.crm_demo_opens TO service_role;

CREATE POLICY "Admins can view demo link opens" ON public.crm_demo_opens
FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.users
        WHERE
            users.id = (SELECT auth.uid())
            AND users.role = 'admin'::public.user_role
    )
);

-- 2. --------------------------------------------------------------------------
-- As in 20261223020000, with demo_at added.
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
    meeting_at timestamptz,
    demo_at timestamptz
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
    min(s.at) FILTER (WHERE s.kind = 'meeting'),
    max(s.at) FILTER (WHERE s.kind = 'demo')
  FROM (
    SELECT a.coach_id, a.kind, a.answered_at AS at FROM v_crm_answers a
    UNION ALL
    -- Outreach only: a customer opening the product's own mail is not a sign.
    SELECT cl.coach_id, 'open', p.occurred_at
    FROM v_crm_people_events p
    JOIN crm_contact_log cl ON cl.id = p.contact_log_id
    UNION ALL
    SELECT o.coach_id, 'demo', o.opened_at
    FROM crm_demo_opens o
    WHERE o.traffic_quality <> 'automated'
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
'When each coach last asked for a demo, wrote back, toured it, opened its '
'link, opened the booking page, booked, or opened or clicked an outreach '
'email, and when their first unfinished meeting or call starts. Coaches with '
'none of these have no row.';
REVOKE ALL ON FUNCTION public.get_crm_coach_signs() FROM public,
anon,
authenticated;
GRANT EXECUTE ON FUNCTION public.get_crm_coach_signs() TO service_role;

-- 3. --------------------------------------------------------------------------
-- As in 20261223020000, with looked added.
CREATE OR REPLACE FUNCTION public.get_crm_meeting_path(
    p_since timestamptz DEFAULT null
)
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
    -- Whoever went in had the door open, also from a link without their name.
    SELECT 'looked', o.coach_id, o.opened_at
    FROM crm_demo_opens o WHERE o.traffic_quality <> 'automated'
    UNION ALL
    SELECT 'looked', a.coach_id, a.answered_at
    FROM v_crm_answers a WHERE a.kind = 'visit'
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
