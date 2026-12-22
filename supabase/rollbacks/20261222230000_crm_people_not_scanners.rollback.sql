-- Rollback for 20261222230000_crm_people_not_scanners.sql: mail scanners count
-- as opens and clicks again, and the sender's saved details are deleted.
-- Roll the app back first: the CRM reads crm_settings before it sends.

SET LOCAL lock_timeout = '3s';

DROP FUNCTION IF EXISTS public.get_crm_coach_signs();
DROP FUNCTION IF EXISTS public.get_crm_email_results(timestamptz);
DROP VIEW IF EXISTS public.v_crm_answers;

CREATE OR REPLACE VIEW "public"."v_crm_coach_activity" WITH ("security_invoker"='true') AS
 SELECT "l"."coach_id",
    'outbound_email'::"text" AS "signal",
    ("l"."contact_type")::"text" AS "detail",
    "l"."created_at" AS "occurred_at",
    1 AS "weight",
    "l"."subject" AS "context"
   FROM "public"."crm_contact_log" "l"
  WHERE ("l"."coach_id" IS NOT NULL)
UNION ALL
 SELECT COALESCE("cl"."coach_id", "c"."id") AS "coach_id",
    ('email_'::"text" || "replace"("ev"."event_type", 'email.'::"text", ''::"text")) AS "signal",
    "ev"."event_type" AS "detail",
    "ev"."occurred_at",
        CASE "ev"."event_type"
            WHEN 'email.clicked'::"text" THEN 2
            WHEN 'email.opened'::"text" THEN 2
            WHEN 'email.bounced'::"text" THEN 0
            ELSE 1
        END AS "weight",
    "ev"."recipient_email" AS "context"
   FROM (("public"."email_events" "ev"
     LEFT JOIN "public"."crm_contact_log" "cl" ON (("cl"."id" = "ev"."contact_log_id")))
     LEFT JOIN "public"."crm_coaches" "c" ON (("lower"("c"."email") = "lower"("ev"."recipient_email"))))
  WHERE (COALESCE("cl"."coach_id", "c"."id") IS NOT NULL)
UNION ALL
 SELECT COALESCE("s"."crm_coach_id", "c"."id") AS "coach_id",
    'demo_entered'::"text" AS "signal",
    'demo_session'::"text" AS "detail",
    "s"."entered_at" AS "occurred_at",
    10 AS "weight",
    "s"."school" AS "context"
   FROM ("public"."golf_demo_sessions" "s"
     LEFT JOIN "public"."crm_coaches" "c" ON (("lower"("c"."email") = "lower"("s"."email"))))
  WHERE ((COALESCE("s"."crm_coach_id", "c"."id") IS NOT NULL) AND ("s"."traffic_quality" IS DISTINCT FROM 'automated'::"text"))
UNION ALL
 SELECT "r"."coach_id",
    'reply_received'::"text" AS "signal",
    'inbound_reply'::"text" AS "detail",
    "r"."received_at" AS "occurred_at",
    20 AS "weight",
    "r"."subject" AS "context"
   FROM "public"."crm_replies" "r"
  WHERE ("r"."coach_id" IS NOT NULL)
UNION ALL
 SELECT "t"."coach_id",
    'stage_change'::"text" AS "signal",
    "t"."to_status" AS "detail",
    "t"."changed_at" AS "occurred_at",
    3 AS "weight",
    "t"."from_status" AS "context"
   FROM "public"."crm_stage_transitions" "t"
  WHERE ("t"."coach_id" IS NOT NULL)
UNION ALL
 SELECT "n"."coach_id",
    'note'::"text" AS "signal",
    COALESCE("n"."kind", 'note'::"text") AS "detail",
    "n"."created_at" AS "occurred_at",
    1 AS "weight",
    "left"("n"."body", 120) AS "context"
   FROM "public"."crm_notes" "n"
  WHERE ("n"."coach_id" IS NOT NULL);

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

DROP VIEW IF EXISTS public.v_crm_people_events;

-- Last, because it also locks public.users, which every sign-in reads.
DROP TABLE IF EXISTS public.crm_settings;
