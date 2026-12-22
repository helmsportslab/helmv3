-- Automated demo visits are not coach activity.
--
-- Why. golf_demo_sessions marks a visit 'automated' when a mail filter opened
-- the demo link, but v_crm_coach_activity counted every visit at weight 10. The
-- Today intent ranking (v_crm_coach_signal_summary reads this view) then listed
-- about 170 coaches as having toured the demo when three had.
--
-- What. The demo_entered arm leaves out traffic_quality = 'automated'. Visits
-- marked 'unknown', or never classified, still count. Same columns, same
-- security_invoker, nothing else changes. 20261221230300 then corrects the
-- rows themselves; either order is safe.
--
-- ROLLBACK: the file of the same name, suffix .rollback.sql, in rollbacks/.
-- VERIFY: select 1
-- VERIFY:   where pg_get_viewdef('public.v_crm_coach_activity'::regclass)
-- VERIFY:   like '%traffic_quality%';

SET LOCAL lock_timeout = '3s';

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
