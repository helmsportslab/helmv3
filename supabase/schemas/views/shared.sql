CREATE MATERIALIZED VIEW "public"."crm_coach_engagement" AS
 WITH "windowed" AS (
         SELECT "cl"."coach_id",
            "ee"."event_type",
            "ee"."occurred_at",
            "exp"(((- EXTRACT(epoch FROM ("now"() - "ee"."occurred_at"))) / ((14)::numeric * 86400.0))) AS "decay"
           FROM ("public"."email_events" "ee"
             JOIN "public"."crm_contact_log" "cl" ON (("cl"."id" = "ee"."contact_log_id")))
          WHERE ("ee"."occurred_at" > ("now"() - '90 days'::interval))
        ), "agg" AS (
         SELECT "windowed"."coach_id",
            COALESCE("sum"("windowed"."decay") FILTER (WHERE ("windowed"."event_type" = 'email.opened'::"text")), (0)::numeric) AS "open_score",
            "count"(*) FILTER (WHERE ("windowed"."event_type" = 'email.opened'::"text")) AS "opens_90d",
            "count"(*) FILTER (WHERE ("windowed"."event_type" = 'email.clicked'::"text")) AS "clicks_90d",
            "max"("windowed"."occurred_at") AS "last_event_at"
           FROM "windowed"
          GROUP BY "windowed"."coach_id"
        ), "replies" AS (
         SELECT "crm_replies"."coach_id",
            "count"(*) AS "replied_90d",
            "max"("crm_replies"."received_at") AS "last_reply_at"
           FROM "public"."crm_replies"
          WHERE (("crm_replies"."coach_id" IS NOT NULL) AND ("crm_replies"."received_at" > ("now"() - '90 days'::interval)))
          GROUP BY "crm_replies"."coach_id"
        )
 SELECT "c"."id" AS "coach_id",
    COALESCE("a"."opens_90d", (0)::bigint) AS "opens_90d",
    COALESCE("a"."clicks_90d", (0)::bigint) AS "clicks_90d",
    COALESCE("r"."replied_90d", (0)::bigint) AS "replied_90d",
    GREATEST("a"."last_event_at", "r"."last_reply_at") AS "last_event_at",
    (LEAST((100)::numeric, GREATEST((0)::numeric, ("round"((COALESCE("a"."open_score", (0)::numeric) * (10)::numeric)) + (
        CASE
            WHEN (COALESCE("r"."replied_90d", (0)::bigint) > 0) THEN 50
            ELSE 0
        END)::numeric))))::integer AS "score",
        CASE
            WHEN (COALESCE("r"."replied_90d", (0)::bigint) > 0) THEN 'hot'::"text"
            WHEN (COALESCE("a"."open_score", (0)::numeric) > (1)::numeric) THEN 'warm'::"text"
            ELSE 'cold'::"text"
        END AS "temperature"
   FROM (("public"."crm_coaches" "c"
     LEFT JOIN "agg" "a" ON (("a"."coach_id" = "c"."id")))
     LEFT JOIN "replies" "r" ON (("r"."coach_id" = "c"."id")))
  WHERE ("c"."is_archived" = false)
  WITH NO DATA;

ALTER MATERIALIZED VIEW "public"."crm_coach_engagement" OWNER TO "postgres";

CREATE OR REPLACE VIEW "public"."crm_email_events" WITH ("security_invoker"='true') AS
 SELECT "id",
    "contact_log_id",
    "resend_message_id",
    "event_type",
    "recipient_email",
    "occurred_at",
    "raw_payload",
    "created_at"
   FROM "public"."email_events";

ALTER VIEW "public"."crm_email_events" OWNER TO "postgres";

CREATE OR REPLACE VIEW "public"."organizations_public_profile" WITH ("security_invoker"='false') AS
 SELECT "id",
    "name",
    "type",
    "logo_url",
    "description",
    "division",
    "conference",
    "website_url",
    "location_city",
    "location_state"
   FROM "public"."organizations";

ALTER VIEW "public"."organizations_public_profile" OWNER TO "postgres";

COMMENT ON VIEW "public"."organizations_public_profile" IS 'Anon-readable public org identity for the public team/program profile pages (id, name, type, logo_url, description, division, conference, website_url, location_city, location_state). No PII. Base table public.organizations stays authenticated-only via RLS; anon reads go through this view only.';

CREATE OR REPLACE VIEW "public"."v_crm_people_events" WITH ("security_invoker"='true') AS
 SELECT "id",
    "contact_log_id",
    "resend_message_id",
    "event_type",
    "recipient_email",
    "occurred_at"
   FROM "public"."email_events" "ev"
  WHERE (("event_type" = ANY (ARRAY['email.opened'::"text", 'email.clicked'::"text"])) AND ("occurred_at" >= (( SELECT "min"("d"."occurred_at") AS "min"
           FROM "public"."email_events" "d"
          WHERE (("d"."resend_message_id" = "ev"."resend_message_id") AND ("d"."event_type" = 'email.delivered'::"text"))) + '00:02:00'::interval)));

ALTER VIEW "public"."v_crm_people_events" OWNER TO "postgres";

COMMENT ON VIEW "public"."v_crm_people_events" IS 'Email opens and clicks by a person: at least two minutes after delivery. Earlier ones are mail scanners.';

CREATE OR REPLACE VIEW "public"."v_crm_answers" WITH ("security_invoker"='true') AS
 SELECT 'request'::"text" AS "kind",
    "q"."id",
    COALESCE("q"."crm_coach_id", "c"."id") AS "coach_id",
    "q"."created_at" AS "answered_at"
   FROM ("public"."demo_requests" "q"
     LEFT JOIN "public"."crm_coaches" "c" ON (("lower"("c"."email") = "lower"("q"."email"))))
UNION ALL
 SELECT 'reply'::"text" AS "kind",
    "r"."id",
    "r"."coach_id",
    "r"."received_at" AS "answered_at"
   FROM "public"."crm_replies" "r"
  WHERE (COALESCE("r"."subject", ''::"text") !~* '^\s*(automatic (reply|response)|auto[- ]?reply|autoreply|accepted:|declined:|tentative:|undeliverable)|\yout of (the )?office\y'::"text")
UNION ALL
 SELECT 'visit'::"text" AS "kind",
    "d"."id",
    COALESCE("d"."crm_coach_id", "c"."id") AS "coach_id",
    "d"."entered_at" AS "answered_at"
   FROM ("public"."golf_demo_sessions" "d"
     LEFT JOIN "public"."crm_coaches" "c" ON (("lower"("c"."email") = "lower"("d"."email"))))
  WHERE ("d"."traffic_quality" IS DISTINCT FROM 'automated'::"text")
UNION ALL
 SELECT 'times'::"text" AS "kind",
    "o"."id",
    "o"."coach_id",
    "o"."opened_at" AS "answered_at"
   FROM "public"."crm_booking_opens" "o"
  WHERE (("o"."coach_id" IS NOT NULL) AND ("o"."traffic_quality" <> 'automated'::"text"))
UNION ALL
 SELECT 'booked'::"text" AS "kind",
    "e"."id",
    "e"."coach_id",
    COALESCE("e"."booked_at", "e"."created_at") AS "answered_at"
   FROM "public"."crm_events" "e"
  WHERE (("e"."coach_id" IS NOT NULL) AND ("e"."event_type" = ANY (ARRAY['demo'::"public"."crm_event_type", 'meeting'::"public"."crm_event_type"])) AND ("e"."status" IS DISTINCT FROM 'cancelled'::"text"));

ALTER VIEW "public"."v_crm_answers" OWNER TO "postgres";

COMMENT ON VIEW "public"."v_crm_answers" IS 'What people did in answer to outreach: asked for a demo, wrote back, toured it, opened the booking page or have a meeting. Automatic replies and automated visits are left out; a visit nobody could classify counts.';

CREATE OR REPLACE VIEW "public"."v_crm_school_uses" WITH ("security_invoker"='true') AS
 WITH "proofs" AS (
         SELECT "e"."competitor_id",
            "e"."program",
            "e"."status",
            "e"."confidence",
            "e"."page_opened",
            "e"."evidence_on",
            COALESCE("e"."evidence_on", ("substring"("e"."evidence_date_text", 'live (\d{4}-\d\d-\d\d)'::"text"))::"date") AS "seen_on",
            COALESCE("e"."evidence_exact", 'live'::"text") AS "exact",
            "e"."in_latest",
            "e"."first_seen_at",
            COALESCE("n"."school_name", "e"."school_name") AS "school",
            "public"."crm_school_key"(COALESCE("n"."school_name", "e"."school_name")) AS "school_key"
           FROM ("public"."crm_school_evidence" "e"
             LEFT JOIN "public"."crm_school_names" "n" ON (("public"."crm_school_key"("e"."school_name") = "n"."found_key")))
          WHERE (("n"."found_key" IS NULL) OR ("n"."school_name" IS NOT NULL))
        ), "rated" AS (
         SELECT "proofs"."competitor_id",
            "proofs"."program",
            "proofs"."status",
            "proofs"."confidence",
            "proofs"."page_opened",
            "proofs"."evidence_on",
            "proofs"."seen_on",
            "proofs"."exact",
            "proofs"."in_latest",
            "proofs"."first_seen_at",
            "proofs"."school",
            "proofs"."school_key",
            "max"("proofs"."evidence_on") FILTER (WHERE ("proofs"."status" = 'past'::"text")) OVER (PARTITION BY "proofs"."school_key", "proofs"."competitor_id") AS "ended_on",
            "max"("proofs"."evidence_on") FILTER (WHERE ("proofs"."status" = 'past'::"text")) OVER (PARTITION BY "proofs"."school_key", "proofs"."competitor_id", "proofs"."program") AS "team_ended_on",
            (("proofs"."status" = 'current'::"text") AND ("proofs"."confidence" = 'high'::"text") AND "proofs"."page_opened" AND "proofs"."in_latest" AND (("proofs"."evidence_on" IS NULL) OR ("proofs"."evidence_on" >= "date_trunc"('month'::"text", (CURRENT_DATE - '1 year 6 mons'::interval))))) AS "sure"
           FROM "proofs"
        ), "found" AS (
         SELECT "p"."school_key",
            "p"."competitor_id",
            "min"("p"."school") AS "school",
            ("count"(*))::integer AS "proofs",
            "max"("p"."seen_on") AS "newest_on",
            ("array_agg"("p"."exact" ORDER BY "p"."seen_on" DESC NULLS LAST, "p"."exact"))[1] AS "newest_exact",
            "array_agg"(DISTINCT "p"."program") AS "programs",
            "array_agg"(DISTINCT "p"."program") FILTER (WHERE ("p"."sure" AND (NOT COALESCE(("p"."evidence_on" < "p"."team_ended_on"), false)))) AS "sure_programs",
            "max"("p"."first_seen_at") AS "newest_found_at",
            "bool_or"("p"."in_latest") AS "in_latest",
                CASE
                    WHEN "bool_and"(("p"."status" = 'past'::"text")) THEN 'past'::"text"
                    WHEN "bool_and"(COALESCE(("p"."evidence_on" < "p"."ended_on"), false)) FILTER (WHERE ("p"."status" <> 'past'::"text")) THEN 'past'::"text"
                    WHEN "bool_or"("p"."sure") THEN 'confirmed'::"text"
                    WHEN "bool_or"(("p"."confidence" = ANY (ARRAY['high'::"text", 'medium'::"text"]))) FILTER (WHERE ("p"."status" <> 'past'::"text")) THEN 'likely'::"text"
                    ELSE 'unsure'::"text"
                END AS "found_word"
           FROM "rated" "p"
          GROUP BY "p"."school_key", "p"."competitor_id"
        )
 SELECT COALESCE("f"."school_key", "a"."school_key") AS "school_key",
    COALESCE("f"."competitor_id", "a"."competitor_id") AS "competitor_id",
    COALESCE("f"."school", "a"."school_name") AS "school",
        CASE "a"."answer"
            WHEN 'uses'::"text" THEN 'confirmed'::"text"
            WHEN 'stopped'::"text" THEN 'past'::"text"
            WHEN 'never'::"text" THEN 'no'::"text"
            ELSE "f"."found_word"
        END AS "word",
    "f"."found_word",
    "a"."answer",
    "a"."answered_at",
    COALESCE("f"."proofs", 0) AS "proofs",
    "f"."newest_on",
    "f"."newest_exact",
    COALESCE("f"."programs", '{}'::"text"[]) AS "programs",
    "a"."program" AS "answer_program",
    "f"."newest_found_at",
    COALESCE("f"."in_latest", true) AS "in_latest",
    COALESCE("f"."sure_programs", '{}'::"text"[]) AS "sure_programs"
   FROM ("found" "f"
     FULL JOIN "public"."crm_school_answers" "a" ON ((("f"."school_key" = "a"."school_key") AND ("f"."competitor_id" = "a"."competitor_id"))));


ALTER VIEW "public"."v_crm_school_uses" OWNER TO "postgres";

COMMENT ON VIEW "public"."v_crm_school_uses" IS 'One row per school and product, and the only place that decides the word. found_word is what research alone says.';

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
  WHERE ((COALESCE("cl"."coach_id", "c"."id") IS NOT NULL) AND (("ev"."event_type" <> ALL (ARRAY['email.opened'::"text", 'email.clicked'::"text"])) OR ("ev"."id" IN ( SELECT "p"."id"
           FROM "public"."v_crm_people_events" "p"))))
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

ALTER VIEW "public"."v_crm_coach_activity" OWNER TO "postgres";

CREATE OR REPLACE VIEW "public"."v_crm_coach_signal_summary" WITH ("security_invoker"='true') AS
 SELECT "c"."id" AS "coach_id",
    "c"."name",
    "c"."school",
    "c"."email",
    ("c"."status")::"text" AS "stage",
    ("c"."email_status")::"text" AS "email_status",
    "count"(*) FILTER (WHERE ("a"."signal" = 'outbound_email'::"text")) AS "touches",
    "count"(*) FILTER (WHERE ("a"."signal" = 'email_delivered'::"text")) AS "delivered",
    "count"(*) FILTER (WHERE ("a"."signal" = 'email_opened'::"text")) AS "opens",
    "count"(*) FILTER (WHERE ("a"."signal" = 'demo_entered'::"text")) AS "demo_visits",
    "count"(*) FILTER (WHERE ("a"."signal" = 'reply_received'::"text")) AS "replies",
    "count"(*) FILTER (WHERE ("a"."signal" = 'email_bounced'::"text")) AS "bounces",
    "max"("a"."occurred_at") FILTER (WHERE ("a"."signal" = ANY (ARRAY['demo_entered'::"text", 'reply_received'::"text", 'email_opened'::"text"]))) AS "last_intent_at",
    "max"("a"."occurred_at") AS "last_any_signal_at",
    COALESCE("sum"("a"."weight") FILTER (WHERE ("a"."signal" = ANY (ARRAY['demo_entered'::"text", 'reply_received'::"text", 'email_opened'::"text"]))), (0)::bigint) AS "intent_score"
   FROM ("public"."crm_coaches" "c"
     LEFT JOIN "public"."v_crm_coach_activity" "a" ON (("a"."coach_id" = "c"."id")))
  GROUP BY "c"."id", "c"."name", "c"."school", "c"."email", "c"."status", "c"."email_status";

ALTER VIEW "public"."v_crm_coach_signal_summary" OWNER TO "postgres";

CREATE OR REPLACE VIEW "public"."v_crm_coaches_by_school" WITH ("security_invoker"='true') AS
 SELECT "division",
    "school",
    "conference",
    "program",
    "role_level",
    "is_primary_contact",
    "name",
    "title",
    "email",
    "phone",
    "status",
    "email_status",
    "is_starred",
    "priority",
    "count"(*) OVER (PARTITION BY "school", "division") AS "coaches_at_school",
    "id"
   FROM "public"."crm_coaches"
  WHERE ("is_archived" IS NOT TRUE)
  ORDER BY "division", "school", "program", "is_primary_contact" DESC,
        CASE "role_level"
            WHEN 'head_coach'::"text" THEN 0
            WHEN 'director'::"text" THEN 1
            WHEN 'associate_head_coach'::"text" THEN 2
            WHEN 'unknown'::"text" THEN 3
            WHEN 'other'::"text" THEN 4
            WHEN 'volunteer'::"text" THEN 5
            WHEN 'assistant_coach'::"text" THEN 6
            ELSE 7
        END, "name";

ALTER VIEW "public"."v_crm_coaches_by_school" OWNER TO "postgres";
