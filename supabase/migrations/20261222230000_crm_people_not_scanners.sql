-- The CRM counts people instead of mail scanners, says what each email led to,
-- and has a place for the sender's own details.
--
-- Why. A school's mail filter opens every link in a message before the coach
-- sees it. On 2026-12-22, 357 of the 382 emails counted as clicked had been
-- clicked within a minute of delivery, and 145 of the 219 opens came within ten
-- seconds. The app already leaves those out of demo visits (PREFETCH_LATENCY_MS
-- in src/lib/crm/engagement-quality.ts); the weekly numbers, the interest score
-- and the template results still counted them.
--
-- What.
-- 1. v_crm_people_events: the opens and clicks at least two minutes after the
--    message first arrived. SQL that needs the rule reads this view.
-- 2. v_crm_coach_activity and get_crm_weekly_kpis read opens and clicks from
--    it. Columns, signature, admin check, security and grants are unchanged.
-- 3. v_crm_answers: who asked for a demo, wrote back or toured it, and when.
--    Automatic replies and automated visits are left out.
-- 4. get_crm_email_results: what each email led to, by template, or by subject
--    when it had none.
-- 5. get_crm_coach_signs: the last time each coach did each of those things, or
--    opened one of our emails.
-- 6. crm_settings: one row with the sign-off, booking link and postal address
--    that outreach carries. Admins only.
--
-- 3, 4 and 5 are for the server only: they read demo visits, which signed-in
-- users can't.
--
-- ROLLBACK: the file of the same name, suffix .rollback.sql, in rollbacks/.
-- VERIFY: select 1 from pg_class
-- VERIFY:   where oid = 'public.crm_settings'::regclass and relrowsecurity
-- VERIFY:   and not has_table_privilege('anon', oid, 'select')
-- VERIFY:   and not has_table_privilege('anon', 'public.v_crm_people_events',
-- VERIFY:   'select')
-- VERIFY:   and pg_get_viewdef('public.v_crm_coach_activity'::regclass) like
-- VERIFY:   '%v_crm_people_events%'
-- VERIFY:   and not has_table_privilege('authenticated',
-- VERIFY:   'public.v_crm_answers', 'select')
-- VERIFY:   and not has_function_privilege('authenticated',
-- VERIFY:   'public.get_crm_email_results(timestamptz)', 'execute')
-- VERIFY:   and not has_function_privilege('authenticated',
-- VERIFY:   'public.get_crm_coach_signs()', 'execute')
-- VERIFY:   and not has_table_privilege('anon', 'public.v_crm_answers',
-- VERIFY:   'select')
-- VERIFY:   and not has_function_privilege('anon',
-- VERIFY:   'public.get_crm_email_results(timestamptz)', 'execute')
-- VERIFY:   and not has_function_privilege('anon',
-- VERIFY:   'public.get_crm_coach_signs()', 'execute')
-- VERIFY:   and not has_table_privilege('authenticated', oid, 'delete')
-- VERIFY:   and has_table_privilege('service_role', oid, 'select')
-- VERIFY:   and has_table_privilege('service_role', 'public.v_crm_answers',
-- VERIFY:   'select')
-- VERIFY:   and has_table_privilege('service_role',
-- VERIFY:   'public.v_crm_people_events', 'select')
-- VERIFY:   and has_function_privilege('service_role',
-- VERIFY:   'public.get_crm_email_results(timestamptz)', 'execute')
-- VERIFY:   and has_function_privilege('service_role',
-- VERIFY:   'public.get_crm_coach_signs()', 'execute')
-- VERIFY:   and (select prosrc like '%v_crm_people_events%' from pg_proc where
-- VERIFY:   oid = 'public.get_crm_weekly_kpis(integer)'::regprocedure)
-- VERIFY:   and exists (select 1 from pg_policies where tablename =
-- VERIFY:   'crm_settings' and policyname = 'Admins can manage CRM settings')
-- VERIFY:   and 3 = (select count(*) from pg_class v where v.relname in
-- VERIFY:   ('v_crm_people_events', 'v_crm_answers', 'v_crm_coach_activity')
-- VERIFY:   and v.reloptions @> array['security_invoker=true']);

SET LOCAL lock_timeout = '3s';

-- 1. --------------------------------------------------------------------------
CREATE VIEW public.v_crm_people_events
WITH (security_invoker = true)
AS
SELECT
    ev.id,
    ev.contact_log_id,
    ev.resend_message_id,
    ev.event_type,
    ev.recipient_email,
    ev.occurred_at
FROM public.email_events AS ev
WHERE ev.event_type IN ('email.opened', 'email.clicked')
-- No delivery to measure from means nobody knows, and that never counts.
AND ev.occurred_at >= (
    SELECT min(d.occurred_at) FROM public.email_events AS d
    WHERE
        d.resend_message_id = ev.resend_message_id
        AND d.event_type = 'email.delivered'
) + interval '2 minutes';

COMMENT ON VIEW public.v_crm_people_events IS
'Email opens and clicks by a person: at least two minutes after delivery. '
'Earlier ones are mail scanners.';
REVOKE ALL ON public.v_crm_people_events FROM anon, public, authenticated;
GRANT SELECT ON public.v_crm_people_events TO authenticated, service_role;

-- 2. --------------------------------------------------------------------------
-- As in 20261221230200, with the last condition of the email arm added.
CREATE OR REPLACE VIEW public.v_crm_coach_activity
WITH (security_invoker = true)
AS
SELECT
    l.coach_id,
    'outbound_email'::text AS signal,
    l.contact_type::text AS detail,
    l.created_at AS occurred_at,
    1 AS weight,
    l.subject AS context
FROM public.crm_contact_log AS l
WHERE l.coach_id IS NOT null
UNION ALL
SELECT
    coalesce(cl.coach_id, c.id) AS coach_id,
    'email_'::text
    || replace(ev.event_type, 'email.'::text, ''::text) AS signal,
    ev.event_type AS detail,
    ev.occurred_at,
    CASE ev.event_type
        WHEN 'email.clicked'::text THEN 2
        WHEN 'email.opened'::text THEN 2
        WHEN 'email.bounced'::text THEN 0
        ELSE 1
    END AS weight,
    ev.recipient_email AS context
FROM public.email_events AS ev
LEFT JOIN public.crm_contact_log AS cl ON cl.id = ev.contact_log_id
LEFT JOIN public.crm_coaches AS c ON lower(c.email) = lower(ev.recipient_email)
WHERE
    coalesce(cl.coach_id, c.id) IS NOT null
    AND (
        ev.event_type NOT IN ('email.opened', 'email.clicked')
        OR ev.id IN (SELECT p.id FROM public.v_crm_people_events AS p)
    )
UNION ALL
SELECT
    coalesce(s.crm_coach_id, c.id) AS coach_id,
    'demo_entered'::text AS signal,
    'demo_session'::text AS detail,
    s.entered_at AS occurred_at,
    10 AS weight,
    s.school AS context
FROM public.golf_demo_sessions AS s
LEFT JOIN public.crm_coaches AS c ON lower(c.email) = lower(s.email)
WHERE
    coalesce(s.crm_coach_id, c.id) IS NOT null
    AND s.traffic_quality IS DISTINCT FROM 'automated'::text
UNION ALL
SELECT
    r.coach_id,
    'reply_received'::text AS signal,
    'inbound_reply'::text AS detail,
    r.received_at AS occurred_at,
    20 AS weight,
    r.subject AS context
FROM public.crm_replies AS r
WHERE r.coach_id IS NOT null
UNION ALL
SELECT
    t.coach_id,
    'stage_change'::text AS signal,
    t.to_status AS detail,
    t.changed_at AS occurred_at,
    3 AS weight,
    t.from_status AS context
FROM public.crm_stage_transitions AS t
WHERE t.coach_id IS NOT null
UNION ALL
SELECT
    n.coach_id,
    'note'::text AS signal,
    coalesce(n.kind, 'note'::text) AS detail,
    n.created_at AS occurred_at,
    1 AS weight,
    "left"(n.body, 120) AS context
FROM public.crm_notes AS n
WHERE n.coach_id IS NOT null;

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
      -- Once per message, however often it was opened.
      SELECT count(DISTINCT ee.resend_message_id) FROM v_crm_people_events ee
      WHERE ee.event_type = 'email.opened'
        AND ee.contact_log_id IS NOT NULL  -- CRM mail only, not product mail
        AND ee.occurred_at >= w.week_start AND ee.occurred_at < w.week_start + 7
    ),
    'clicked', (
      SELECT count(DISTINCT ee.resend_message_id) FROM v_crm_people_events ee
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

-- 3. --------------------------------------------------------------------------
CREATE VIEW public.v_crm_answers
WITH (security_invoker = true)
AS
SELECT
    'request'::text AS kind,
    q.id,
    coalesce(q.crm_coach_id, c.id) AS coach_id,
    q.created_at AS answered_at
FROM public.demo_requests AS q
LEFT JOIN public.crm_coaches AS c ON lower(c.email) = lower(q.email)
UNION ALL
SELECT
    'reply' AS kind,
    r.id,
    r.coach_id,
    r.received_at
FROM public.crm_replies AS r
-- The same words as AUTO_REPLY in src/lib/crm/activity-model.ts.
WHERE
    coalesce(r.subject, '')
    !~* '^\s*(automatic (reply|response)|auto[- ]?reply|autoreply|'
    'accepted:|declined:|tentative:|undeliverable)|\yout of (the )?office\y'
UNION ALL
SELECT
    'visit' AS kind,
    d.id,
    coalesce(d.crm_coach_id, c.id) AS coach_id,
    d.entered_at
FROM public.golf_demo_sessions AS d
LEFT JOIN public.crm_coaches AS c ON lower(c.email) = lower(d.email)
WHERE d.traffic_quality IS DISTINCT FROM 'automated';

COMMENT ON VIEW public.v_crm_answers IS
'What people did in answer to outreach: asked for a demo, wrote back, or '
'toured it. Automatic replies and automated visits are left out; a visit '
'nobody could classify counts.';
REVOKE ALL ON public.v_crm_answers FROM anon, public, authenticated;
GRANT SELECT ON public.v_crm_answers TO service_role;

-- 4. --------------------------------------------------------------------------
CREATE FUNCTION public.get_crm_email_results(p_since timestamptz DEFAULT null)
RETURNS TABLE (
    template_id uuid,
    template_name text,
    subject text,
    sent integer,
    tracked integer,
    delivered integer,
    bounced integer,
    opens_reported boolean,
    opened integer,
    clicked integer,
    visited integer,
    answered integer,
    last_sent_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path TO 'public', 'pg_temp'
AS $function$
  WITH mail AS (
    -- Older emails carry no template id, so those are matched on the subject,
    -- with the coach's school turned back into the detail it was filled from.
    SELECT cl.id, cl.coach_id, cl.contact_date AS sent_at, cl.resend_message_id, s.subject,
      COALESCE(by_id.id, by_subject.id) AS template_id
    FROM crm_contact_log cl
    LEFT JOIN crm_coaches c ON c.id = cl.coach_id
    CROSS JOIN LATERAL (
      SELECT CASE WHEN c.school <> '' THEN replace(cl.subject, c.school, '{school}') ELSE cl.subject END AS subject
    ) s
    LEFT JOIN crm_email_templates by_id ON by_id.id::text = cl.metadata->>'template_id'
    LEFT JOIN LATERAL (
      SELECT t.id FROM crm_email_templates t
      WHERE cl.metadata->>'template_id' IS NULL AND t.subject IN (cl.subject, s.subject)
      ORDER BY t.usage_count DESC NULLS LAST, t.created_at
      LIMIT 1
    ) by_subject ON true
    WHERE cl.contact_type = 'email'
  ),
  report AS (
    SELECT ee.contact_log_id AS mail_id,
      bool_or(ee.event_type = 'email.delivered') AS delivered,
      bool_or(ee.event_type = 'email.bounced') AS bounced,
      bool_or(ee.event_type = 'email.opened') AS any_open
    FROM email_events ee
    WHERE ee.contact_log_id IS NOT NULL
    GROUP BY 1
  ),
  people AS (
    SELECT p.contact_log_id AS mail_id, bool_or(p.event_type = 'email.clicked') AS clicked
    FROM v_crm_people_events p
    WHERE p.contact_log_id IS NOT NULL
    GROUP BY 1
  ),
  -- An answer belongs to the last email before it, within three weeks.
  answers AS (
    SELECT DISTINCT ON (a.kind, a.id) a.kind, m.id AS mail_id
    FROM v_crm_answers a
    JOIN mail m ON m.coach_id = a.coach_id AND m.sent_at <= a.answered_at AND m.sent_at > a.answered_at - interval '21 days'
    ORDER BY a.kind, a.id, m.sent_at DESC
  )
  SELECT
    m.template_id,
    max(t.name),
    COALESCE(max(t.subject), max(m.subject)),
    count(*)::integer,
    count(m.resend_message_id)::integer,
    count(*) FILTER (WHERE r.delivered AND NOT r.bounced)::integer,
    count(*) FILTER (WHERE r.bounced)::integer,
    COALESCE(bool_or(r.any_open), false),
    count(p.mail_id) FILTER (WHERE NOT r.bounced)::integer,
    count(*) FILTER (WHERE p.clicked AND NOT r.bounced)::integer,
    count(*) FILTER (WHERE EXISTS (SELECT 1 FROM answers a WHERE a.mail_id = m.id AND a.kind = 'visit'))::integer,
    count(*) FILTER (WHERE EXISTS (SELECT 1 FROM answers a WHERE a.mail_id = m.id AND a.kind IN ('reply', 'request')))::integer,
    max(m.sent_at)
  FROM mail m
  LEFT JOIN crm_email_templates t ON t.id = m.template_id
  LEFT JOIN report r ON r.mail_id = m.id
  LEFT JOIN people p ON p.mail_id = m.id
  WHERE p_since IS NULL OR m.sent_at >= p_since
  GROUP BY m.template_id, CASE WHEN m.template_id IS NULL THEN m.subject END
  ORDER BY count(*) DESC;
$function$;

COMMENT ON FUNCTION public.get_crm_email_results(timestamptz) IS
'What each CRM email led to, by template or by subject. Opens and clicks '
'are people only; an answer counts for the last email before it, within 21 '
'days.';
REVOKE ALL ON FUNCTION public.get_crm_email_results(timestamptz) FROM public,
anon,
authenticated;
GRANT EXECUTE ON FUNCTION public.get_crm_email_results(
    timestamptz
) TO service_role;

-- 5. --------------------------------------------------------------------------
CREATE FUNCTION public.get_crm_coach_signs()
RETURNS TABLE (
    coach_id uuid,
    asked_at timestamptz,
    replied_at timestamptz,
    toured_at timestamptz,
    opened_at timestamptz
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
    max(s.at) FILTER (WHERE s.kind = 'open')
  FROM (
    SELECT a.coach_id, a.kind, a.answered_at AS at FROM v_crm_answers a
    UNION ALL
    -- Outreach only: a customer opening the product's own mail is not a sign.
    SELECT cl.coach_id, 'open', p.occurred_at
    FROM v_crm_people_events p
    JOIN crm_contact_log cl ON cl.id = p.contact_log_id
  ) s
  WHERE s.coach_id IS NOT NULL
  GROUP BY s.coach_id;
$function$;

COMMENT ON FUNCTION public.get_crm_coach_signs() IS
'When each coach last asked for a demo, wrote back, toured it, or opened '
'or clicked an outreach email. Only coaches who did something have a row.';
REVOKE ALL ON FUNCTION public.get_crm_coach_signs() FROM public,
anon,
authenticated;
GRANT EXECUTE ON FUNCTION public.get_crm_coach_signs() TO service_role;

-- 6. --------------------------------------------------------------------------
CREATE TABLE public.crm_settings (
    id boolean PRIMARY KEY DEFAULT true CHECK (id),
    sign_off text NOT NULL DEFAULT '' CHECK (char_length(sign_off) <= 200),
    booking_url text NOT NULL DEFAULT '' CHECK (
        booking_url = '' OR booking_url ~ '^https://[^\s]+$'
    ),
    postal_address text NOT NULL DEFAULT '' CHECK (
        char_length(postal_address) <= 200
    ),
    updated_at timestamptz NOT NULL DEFAULT now(),
    updated_by uuid REFERENCES public.users (id) ON DELETE SET NULL
);

COMMENT ON TABLE public.crm_settings IS
'One row: the sign-off, booking link and postal address that CRM outreach '
'carries.';
ALTER TABLE public.crm_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.crm_settings FROM anon, public, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.crm_settings TO authenticated;
GRANT ALL ON public.crm_settings TO service_role;

CREATE POLICY "Admins can manage CRM settings" ON public.crm_settings
FOR ALL TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.users
        WHERE
            users.id = (SELECT auth.uid())
            AND users.role = 'admin'::public.user_role
    )
)
WITH CHECK (
    EXISTS (
        SELECT 1 FROM public.users
        WHERE
            users.id = (SELECT auth.uid())
            AND users.role = 'admin'::public.user_role
    )
);
