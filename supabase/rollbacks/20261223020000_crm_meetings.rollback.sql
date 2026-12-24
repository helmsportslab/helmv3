-- Undoes 20261223020000_crm_meetings.sql. Deploy the app from before it first:
-- the CRM after it reads these columns and the job writes them.
--
-- Delete its row from supabase_migrations.schema_migrations as well, or it
-- can't be applied again.
--
-- What it costs. Who opened the booking page is lost. Meetings that were read
-- from the calendar stay on it as ordinary CRM events, and stop following
-- Google.
--
-- VERIFY: select 1 where to_regclass('public.crm_booking_opens') is null
-- VERIFY:   and to_regprocedure('public.get_crm_meeting_path(timestamptz)')
-- VERIFY:   is null and not exists (select 1 from information_schema.columns
-- VERIFY:   where table_schema = 'public' and (table_name, column_name) in
-- VERIFY:   (('crm_events', 'source'), ('crm_events', 'booked_at'),
-- VERIFY:   ('crm_google_calendar_tokens', 'bookings_read_at')))
SET LOCAL lock_timeout = '5s';

DROP FUNCTION public.get_crm_meeting_path(timestamptz);
DROP FUNCTION public.get_crm_coach_signs();
DROP FUNCTION public.get_crm_email_results(timestamptz);
DROP FUNCTION public.get_crm_events_in_range(timestamptz, timestamptz);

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
WHERE d.traffic_quality IS DISTINCT FROM 'automated';

COMMENT ON VIEW public.v_crm_answers IS
'What people did in answer to outreach: asked for a demo, wrote back, or '
'toured it. Automatic replies and automated visits are left out; a visit '
'nobody could classify counts.';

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
    google_event_id text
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
    e.status, e.google_event_id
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

DROP TABLE public.crm_booking_opens;

ALTER TABLE public.crm_events
DROP CONSTRAINT crm_events_google_event_id_key,
DROP COLUMN source,
DROP COLUMN booked_at;
CREATE INDEX idx_crm_events_google_event_id
ON public.crm_events (google_event_id) WHERE google_event_id IS NOT null;

ALTER TABLE public.crm_google_calendar_tokens DROP COLUMN bookings_read_at;
