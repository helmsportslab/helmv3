-- The CRM can say who looked at the booking page, who booked, and who met us.
--
-- Why. On 2026-12-22 no meeting and no press of the booking link had ever been
-- recorded, so nobody could say which outreach leads to a meeting.
--
-- What.
-- 1. crm_booking_opens: one row each time the booking page is opened through
--    our own link, with the coach when the link was theirs. Admins read it;
--    only the server writes it.
-- 2. crm_events.source and booked_at tell a time booked on Google from one
--    scheduled in the CRM. A Google event can be in the CRM once.
-- 3. crm_google_calendar_tokens.bookings_read_at: how far the job that reads
--    the calendar has got.
-- 4. v_crm_answers also has 'times' (opened the booking page) and 'booked'.
--    The three kinds it had are unchanged.
-- 5. get_crm_coach_signs also returns times_at, booked_at and meeting_at, and
--    get_crm_email_results also returns booked. New columns come last, and
--    the app from before this reads both by name.
-- 6. get_crm_meeting_path: how many coaches got to each step on the way to a
--    meeting, and who.
-- 7. get_crm_events_in_range also returns source.
--
-- 4 to 6 are for the server only: they read demo visits, which signed-in users
-- can't.
--
-- ROLLBACK: the file of the same name, suffix .rollback.sql, in rollbacks/.
-- VERIFY: select 1 from pg_class
-- VERIFY:   where oid = 'public.crm_booking_opens'::regclass and relrowsecurity
-- VERIFY:   and not has_table_privilege('anon', oid, 'select')
-- VERIFY:   and not has_table_privilege('authenticated', oid, 'insert')
-- VERIFY:   and has_table_privilege('service_role', oid, 'insert')
-- VERIFY:   and exists (select 1 from pg_policies where tablename =
-- VERIFY:   'crm_booking_opens' and policyname =
-- VERIFY:   'Admins can view booking page opens')
-- VERIFY:   and exists (select 1 from pg_constraint where conname =
-- VERIFY:   'crm_events_google_event_id_key')
-- VERIFY:   and (select count(*) from information_schema.columns where
-- VERIFY:   table_schema = 'public' and (table_name, column_name) in
-- VERIFY:   (('crm_events', 'source'), ('crm_events', 'booked_at'),
-- VERIFY:   ('crm_google_calendar_tokens', 'bookings_read_at'))) = 3
-- VERIFY:   and pg_get_viewdef('public.v_crm_answers'::regclass) like
-- VERIFY:   '%crm_booking_opens%'
-- VERIFY:   and not has_table_privilege('authenticated',
-- VERIFY:   'public.v_crm_answers', 'select')
-- VERIFY:   and not has_function_privilege('authenticated',
-- VERIFY:   'public.get_crm_coach_signs()', 'execute')
-- VERIFY:   and not has_function_privilege('authenticated',
-- VERIFY:   'public.get_crm_email_results(timestamptz)', 'execute')
-- VERIFY:   and not has_function_privilege('authenticated',
-- VERIFY:   'public.get_crm_meeting_path(timestamptz)', 'execute')
-- VERIFY:   and has_function_privilege('service_role',
-- VERIFY:   'public.get_crm_meeting_path(timestamptz)', 'execute')
-- VERIFY:   and has_function_privilege('service_role',
-- VERIFY:   'public.get_crm_coach_signs()', 'execute')
-- VERIFY:   and has_function_privilege('service_role',
-- VERIFY:   'public.get_crm_email_results(timestamptz)', 'execute')
-- VERIFY:   and has_function_privilege('authenticated',
-- VERIFY:   'public.get_crm_events_in_range(timestamptz, timestamptz)',
-- VERIFY:   'execute')
-- VERIFY:   and not has_function_privilege('anon',
-- VERIFY:   'public.get_crm_events_in_range(timestamptz, timestamptz)',
-- VERIFY:   'execute')

SET LOCAL lock_timeout = '5s';

-- 1. --------------------------------------------------------------------------
CREATE TABLE public.crm_booking_opens (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    coach_id uuid REFERENCES public.crm_coaches (id) ON DELETE CASCADE,
    source text NOT NULL DEFAULT '' CHECK (char_length(source) <= 40),
    traffic_quality text NOT NULL DEFAULT 'unknown' CHECK (
        traffic_quality IN ('automated', 'likely_human', 'unknown')
    ),
    opened_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.crm_booking_opens IS
'The booking page was opened through our own link. coach_id when the link was '
'theirs; automated when a mail scanner opened it.';
CREATE INDEX idx_crm_booking_opens_coach_id
ON public.crm_booking_opens (coach_id);
ALTER TABLE public.crm_booking_opens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.crm_booking_opens FROM anon, public, authenticated;
GRANT SELECT ON public.crm_booking_opens TO authenticated;
GRANT ALL ON public.crm_booking_opens TO service_role;

CREATE POLICY "Admins can view booking page opens" ON public.crm_booking_opens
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
ALTER TABLE public.crm_events
ADD COLUMN source text NOT NULL DEFAULT 'crm'
CHECK (source IN ('crm', 'google')),
ADD COLUMN booked_at timestamptz;

COMMENT ON COLUMN public.crm_events.source IS
'google when it was read from the calendar, crm when it was scheduled here.';
COMMENT ON COLUMN public.crm_events.booked_at IS
'When it was put on the Google calendar. Null for one scheduled here.';

-- The table is empty in production, so both locks last no time, and
-- CONCURRENTLY cannot run inside the one transaction this is applied in.
-- squawk-ignore require-concurrent-index-deletion
DROP INDEX IF EXISTS public.idx_crm_events_google_event_id;
ALTER TABLE public.crm_events
-- squawk-ignore constraint-missing-not-valid, disallowed-unique-constraint
ADD CONSTRAINT crm_events_google_event_id_key UNIQUE (google_event_id);

-- 3. --------------------------------------------------------------------------
ALTER TABLE public.crm_google_calendar_tokens
ADD COLUMN bookings_read_at timestamptz;

COMMENT ON COLUMN public.crm_google_calendar_tokens.bookings_read_at IS
'Written by the job that reads bookings: it has every change up to here.';

-- 4. --------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.v_crm_answers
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
WHERE d.traffic_quality IS DISTINCT FROM 'automated'
UNION ALL
SELECT
    'times' AS kind,
    o.id,
    o.coach_id,
    o.opened_at
FROM public.crm_booking_opens AS o
WHERE o.coach_id IS NOT null AND o.traffic_quality <> 'automated'
UNION ALL
SELECT
    'booked' AS kind,
    e.id,
    e.coach_id,
    coalesce(e.booked_at, e.created_at) AS answered_at
FROM public.crm_events AS e
WHERE
    e.coach_id IS NOT null
    AND e.event_type IN ('demo', 'meeting')
    AND e.status IS DISTINCT FROM 'cancelled';

COMMENT ON VIEW public.v_crm_answers IS
'What people did in answer to outreach: asked for a demo, wrote back, toured '
'it, opened the booking page or have a meeting. Automatic replies and '
'automated visits are left out; a visit nobody could classify counts.';

-- 5. --------------------------------------------------------------------------
-- As in 20261222230000, with times_at, booked_at and meeting_at added.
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

-- As in 20261222230000, with booked added.
DROP FUNCTION public.get_crm_email_results(timestamptz);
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
    last_sent_at timestamptz,
    booked integer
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
    max(m.sent_at),
    count(*) FILTER (WHERE EXISTS (SELECT 1 FROM answers a WHERE a.mail_id = m.id AND a.kind = 'booked'))::integer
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

-- 6. --------------------------------------------------------------------------
CREATE FUNCTION public.get_crm_meeting_path(p_since timestamptz DEFAULT null)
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

COMMENT ON FUNCTION public.get_crm_meeting_path(timestamptz) IS
'Which coaches got to each step on the way to a meeting since then, each '
'counted once per step. A step nobody got to has no row.';
REVOKE ALL ON FUNCTION public.get_crm_meeting_path(timestamptz) FROM public,
anon,
authenticated;
GRANT EXECUTE ON FUNCTION public.get_crm_meeting_path(
    timestamptz
) TO service_role;

-- 7. --------------------------------------------------------------------------
-- As in 20260704110000, with source added.
DROP FUNCTION public.get_crm_events_in_range(timestamptz, timestamptz);
CREATE FUNCTION public.get_crm_events_in_range(
    p_start timestamptz, p_end timestamptz
)
RETURNS TABLE (
    id uuid,
    title text,
    description text,
    event_type public.crm_event_type,
    start_time timestamptz,
    end_time timestamptz,
    all_day boolean,
    location text,
    meeting_url text,
    coach_id uuid,
    coach_name text,
    coach_school text,
    status text,
    google_event_id text,
    source text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM users WHERE users.id = auth.uid() AND users.role = 'admin'
  ) THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY SELECT
    e.id, e.title, e.description, e.event_type,
    e.start_time, e.end_time, e.all_day, e.location, e.meeting_url,
    e.coach_id, c.name as coach_name, c.school as coach_school,
    e.status, e.google_event_id, e.source
  FROM crm_events e
  LEFT JOIN crm_coaches c ON c.id = e.coach_id
  WHERE e.start_time >= p_start AND e.start_time < p_end
  ORDER BY e.start_time;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_crm_events_in_range(
    timestamptz, timestamptz
) FROM public,
anon;
GRANT EXECUTE ON FUNCTION public.get_crm_events_in_range(
    timestamptz, timestamptz
) TO authenticated,
service_role;
