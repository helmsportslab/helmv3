CREATE TABLE IF NOT EXISTS "public"."account_deletion_requests" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "company" "text" NOT NULL,
    "user_id" "uuid",
    "email" "text",
    "requested_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "due_at" timestamp with time zone DEFAULT ("now"() + '30 days'::interval) NOT NULL,
    "done_at" timestamp with time zone,
    "answer" "text",
    CONSTRAINT "account_deletion_requests_company_check" CHECK (("company" = ANY (ARRAY['sentry'::"text", 'datadog'::"text", 'posthog'::"text", 'resend'::"text", 'own_logs'::"text"]))),
    CONSTRAINT "account_deletion_requests_done_forgets_person" CHECK ((("done_at" IS NULL) OR (("user_id" IS NULL) AND ("email" IS NULL))))
);

ALTER TABLE "public"."account_deletion_requests" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."admin_allowlist" (
    "user_id" "uuid" NOT NULL,
    "email" "text" NOT NULL,
    "note" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);

ALTER TABLE "public"."admin_allowlist" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."admin_analytics_events" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "event_type" "text" NOT NULL,
    "page_path" "text",
    "feature_name" "text",
    "metadata" "jsonb" DEFAULT '{}'::"jsonb",
    "session_id" "text",
    "duration_ms" integer,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "admin_analytics_events_event_type_check" CHECK (("event_type" = ANY (ARRAY['page_view'::"text", 'feature_use'::"text", 'session_start'::"text", 'session_end'::"text"])))
);

ALTER TABLE "public"."admin_analytics_events" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."admin_error_resolutions" (
    "fingerprint" "text" NOT NULL,
    "resolved_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "resolved_by" "uuid",
    "resolution_source" "text" DEFAULT 'manual'::"text" NOT NULL,
    "pr_number" integer,
    "pr_url" "text",
    "fixed_in_sha" "text",
    "last_seen_at_resolution" timestamp with time zone,
    "note" "text",
    "reopened_at" timestamp with time zone,
    "reopened_count" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "admin_error_resolutions_fixed_in_sha_check" CHECK ((("fixed_in_sha" IS NULL) OR ("fixed_in_sha" ~ '^[0-9a-f]{7,40}$'::"text"))),
    CONSTRAINT "admin_error_resolutions_pr_number_check" CHECK ((("pr_number" IS NULL) OR ("pr_number" > 0))),
    CONSTRAINT "admin_error_resolutions_reopened_count_check" CHECK (("reopened_count" >= 0)),
    CONSTRAINT "admin_error_resolutions_resolution_source_check" CHECK (("resolution_source" = ANY (ARRAY['auto'::"text", 'manual'::"text"])))
);

ALTER TABLE "public"."admin_error_resolutions" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."admin_events" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "event_type" "text" NOT NULL,
    "severity" "public"."admin_event_severity" DEFAULT 'info'::"public"."admin_event_severity" NOT NULL,
    "title" "text" NOT NULL,
    "message" "text",
    "metadata" "jsonb" DEFAULT '{}'::"jsonb",
    "user_id" "uuid",
    "user_email" "text",
    "url" "text",
    "stack_trace" "text",
    "browser_info" "jsonb",
    "resolved" boolean DEFAULT false,
    "resolved_at" timestamp with time zone,
    "resolved_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "sport" "text",
    "team_id" "uuid",
    "fingerprint" "text",
    "source" "text",
    "feature" "text",
    -- Clubhouse Bridge columns: held migration 20261124090000, WRITTEN — HOLD —
    -- NOT APPLIED in production (pg_dump of a scratch Postgres 16, 2026-11-25).
    "ch_code" "text",
    "bridge_id" integer,
    "page_id" "text",
    "action_id" "text",
    "control_id" "text",
    "release" "text",
    "platform" "text",
    "session_id" "text",
    "server_code" "text"
);

ALTER TABLE "public"."admin_events" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."api_call_logs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "route" "text" NOT NULL,
    "method" "text" DEFAULT 'POST'::"text",
    "request_count" integer DEFAULT 0,
    "error_count" integer DEFAULT 0,
    "avg_duration_ms" integer DEFAULT 0,
    "p50_ms" integer DEFAULT 0,
    "p95_ms" integer DEFAULT 0,
    "p99_ms" integer DEFAULT 0,
    "recorded_at" timestamp with time zone DEFAULT "now"()
);

ALTER TABLE "public"."api_call_logs" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."audit_log" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid",
    "action" "text" NOT NULL,
    "table_name" "text",
    "record_id" "uuid",
    "old_data" "jsonb",
    "new_data" "jsonb",
    "ip_address" "text",
    "user_agent" "text",
    "created_at" timestamp with time zone DEFAULT "now"()
);

ALTER TABLE "public"."audit_log" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."auth_metrics_hourly" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "hour" timestamp with time zone NOT NULL,
    "successful_logins" integer DEFAULT 0,
    "failed_logins" integer DEFAULT 0,
    "active_sessions" integer DEFAULT 0,
    "new_sessions" integer DEFAULT 0,
    "created_at" timestamp with time zone DEFAULT "now"()
);

ALTER TABLE "public"."auth_metrics_hourly" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."auth_rate_limits" (
    "key" "text" NOT NULL,
    "count" integer DEFAULT 0 NOT NULL,
    "window_start" timestamp with time zone DEFAULT "now"() NOT NULL,
    "blocked_until" timestamp with time zone,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);

ALTER TABLE "public"."auth_rate_limits" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."background_job_logs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "job_type" "text" NOT NULL,
    "job_id" "text",
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "duration_ms" integer,
    "error_message" "text",
    "retry_count" integer DEFAULT 0,
    "metadata" "jsonb",
    "started_at" timestamp with time zone DEFAULT "now"(),
    "completed_at" timestamp with time zone
);

ALTER TABLE "public"."background_job_logs" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."billing_customers" (
    "organization_id" "uuid" NOT NULL,
    "stripe_customer_id" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);

ALTER TABLE "public"."billing_customers" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."billing_invoices" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "stripe_invoice_id" "text" NOT NULL,
    "stripe_customer_id" "text" NOT NULL,
    "organization_id" "uuid",
    "customer_email" "text",
    "status" "text" NOT NULL,
    "currency" "text" DEFAULT 'usd'::"text" NOT NULL,
    "total" bigint DEFAULT 0 NOT NULL,
    "amount_paid" bigint DEFAULT 0 NOT NULL,
    "tax" bigint,
    "hosted_invoice_url" "text",
    "invoice_pdf" "text",
    "memo" "text",
    "created_by" "uuid",
    "finalized_at" timestamp with time zone,
    "paid_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);

ALTER TABLE "public"."billing_invoices" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."crm_automations" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "description" "text",
    "trigger_event" "text" NOT NULL,
    "conditions" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "actions" "jsonb" NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "priority" smallint DEFAULT 100 NOT NULL,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "crm_automations_name_check" CHECK ((("length"("name") >= 1) AND ("length"("name") <= 120))),
    CONSTRAINT "crm_automations_trigger_event_check" CHECK (("trigger_event" = ANY (ARRAY['email.opened'::"text", 'email.clicked'::"text", 'email.bounced'::"text", 'email.complained'::"text", 'email.unsubscribed'::"text", 'email.replied'::"text", 'status_change.engaged'::"text", 'status_change.contacted'::"text", 'no_contact_30d'::"text"])))
);

ALTER TABLE "public"."crm_automations" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."crm_coach_page_checks" (
    "coach_id" "uuid" NOT NULL,
    "listed" boolean NOT NULL,
    "page_url" "text" NOT NULL,
    "checked_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "last_listed_at" timestamp with time zone,
    CONSTRAINT "crm_coach_page_checks_page_url_check" CHECK (("page_url" ~ '^https://'::"text"))
);

ALTER TABLE "public"."crm_coach_page_checks" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."crm_coach_proposals" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "dedupe_key" "text" NOT NULL,
    "school_key" "text" NOT NULL,
    "school" "text" NOT NULL,
    "kind" "text" NOT NULL,
    "coach_id" "uuid",
    "old_value" "text",
    "new_value" "text",
    "person" "jsonb",
    "page_url" "text" NOT NULL,
    "seen_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "status" "text" DEFAULT 'open'::"text" NOT NULL,
    "decided_at" timestamp with time zone,
    "decided_by" "uuid",
    CONSTRAINT "crm_coach_proposals_check" CHECK ((("kind" = 'new_coach'::"text") = ("coach_id" IS NULL))),
    CONSTRAINT "crm_coach_proposals_check1" CHECK ((("kind" <> 'new_coach'::"text") OR (("person" ->> 'name'::"text") IS NOT NULL))),
    CONSTRAINT "crm_coach_proposals_check2" CHECK ((("kind" = ANY (ARRAY['not_listed'::"text", 'new_coach'::"text"])) OR ("new_value" IS NOT NULL))),
    CONSTRAINT "crm_coach_proposals_check3" CHECK (("length"("new_value") <=
CASE "kind"
    WHEN 'title'::"text" THEN 200
    WHEN 'email'::"text" THEN 254
    ELSE 40
END)),
    CONSTRAINT "crm_coach_proposals_kind_check" CHECK (("kind" = ANY (ARRAY['phone'::"text", 'cell'::"text", 'email'::"text", 'title'::"text", 'program'::"text", 'not_listed'::"text", 'new_coach'::"text"]))),
    CONSTRAINT "crm_coach_proposals_page_url_check" CHECK (("page_url" ~ '^https://'::"text")),
    CONSTRAINT "crm_coach_proposals_page_url_check1" CHECK (("length"("page_url") <= 2000)),
    CONSTRAINT "crm_coach_proposals_person_check" CHECK (("length"(("person" ->> 'name'::"text")) <= 60)),
    CONSTRAINT "crm_coach_proposals_person_check1" CHECK (("length"(("person" ->> 'title'::"text")) <= 200)),
    CONSTRAINT "crm_coach_proposals_person_check2" CHECK (("length"(("person" ->> 'email'::"text")) <= 254)),
    CONSTRAINT "crm_coach_proposals_person_check3" CHECK (("length"(("person" ->> 'phone'::"text")) <= 40)),
    CONSTRAINT "crm_coach_proposals_person_check4" CHECK (("length"(("person" ->> 'cell'::"text")) <= 40)),
    CONSTRAINT "crm_coach_proposals_status_check" CHECK (("status" = ANY (ARRAY['open'::"text", 'approved'::"text", 'skipped'::"text"])))
);

ALTER TABLE "public"."crm_coach_proposals" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."crm_coaches" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "title" "text",
    "email" "text",
    "phone" "text",
    "school" "text" NOT NULL,
    "conference" "text",
    "division" "public"."ncaa_division" NOT NULL,
    "program" "public"."program_type" DEFAULT 'both'::"public"."program_type" NOT NULL,
    "priority" integer DEFAULT 0,
    "highlight_color" "text",
    "is_starred" boolean DEFAULT false,
    "notes" "text",
    "internal_comments" "text",
    "tags" "text"[],
    "team_size" integer,
    "current_software" "text",
    "budget_range" "text",
    "decision_timeline" "text",
    "pain_points" "text"[],
    "best_contact_method" "text",
    "best_contact_time" "text",
    "timezone" "text",
    "last_contacted_at" timestamp with time zone,
    "next_follow_up_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "created_by" "uuid",
    "status" "public"."coach_status" DEFAULT 'new_lead'::"public"."coach_status" NOT NULL,
    "source" "text",
    "is_archived" boolean DEFAULT false,
    "archived_at" timestamp with time zone,
    "archived_by" "uuid",
    "athletics_url" "text",
    "last_email_event_type" "text",
    "last_email_event_at" timestamp with time zone,
    "email_status" "public"."email_status" DEFAULT 'valid'::"public"."email_status" NOT NULL,
    "role_level" "text",
    "is_primary_contact" boolean DEFAULT false NOT NULL,
    "assigned_to" "text",
    "cell_phone" "text"
);

ALTER TABLE "public"."crm_coaches" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."crm_contact_log" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "coach_id" "uuid" NOT NULL,
    "contact_type" "public"."contact_type" NOT NULL,
    "contact_date" timestamp with time zone DEFAULT "now"() NOT NULL,
    "subject" "text",
    "notes" "text",
    "next_action" "text",
    "next_action_date" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "created_by" "uuid",
    "resend_message_id" "text",
    "metadata" "jsonb"
);

ALTER TABLE "public"."crm_contact_log" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."crm_replies" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "coach_id" "uuid",
    "contact_log_id" "uuid",
    "thread_id" "text",
    "message_id" "text" NOT NULL,
    "in_reply_to" "text",
    "from_address" "text" NOT NULL,
    "to_addresses" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "subject" "text",
    "body_text" "text",
    "body_html" "text",
    "received_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "raw_payload" "jsonb",
    "is_read" boolean DEFAULT false NOT NULL
);

ALTER TABLE "public"."crm_replies" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."email_events" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "contact_log_id" "uuid",
    "resend_message_id" "text" NOT NULL,
    "event_type" "text" NOT NULL,
    "recipient_email" "text",
    "occurred_at" timestamp with time zone NOT NULL,
    "raw_payload" "jsonb",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "coach_id" "uuid"
);

ALTER TABLE "public"."email_events" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."crm_email_suppressions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "email" "extensions"."citext" NOT NULL,
    "reason" "text" NOT NULL,
    "source" "text" NOT NULL,
    "metadata" "jsonb" DEFAULT '{}'::"jsonb",
    "suppressed_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "suppressed_by" "uuid",
    CONSTRAINT "crm_email_suppressions_reason_check" CHECK (("reason" = ANY (ARRAY['unsubscribed'::"text", 'hard_bounce'::"text", 'complained'::"text", 'manual'::"text", 'invalid'::"text"]))),
    CONSTRAINT "crm_email_suppressions_source_check" CHECK (("source" = ANY (ARRAY['resend_webhook'::"text", 'admin'::"text", 'import'::"text", 'system'::"text"])))
);

ALTER TABLE "public"."crm_email_suppressions" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."crm_email_templates" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "subject" "text" NOT NULL,
    "body" "text" NOT NULL,
    "category" "text" DEFAULT 'general'::"text" NOT NULL,
    "merge_tags" "text"[] DEFAULT '{}'::"text"[],
    "is_default" boolean DEFAULT false,
    "usage_count" integer DEFAULT 0,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "format" "text" DEFAULT 'plain'::"text" NOT NULL,
    "last_used_at" timestamp with time zone,
    "archived_at" timestamp with time zone,
    CONSTRAINT "crm_email_templates_archived_not_default" CHECK ((("archived_at" IS NULL) OR ("is_default" IS NOT TRUE))),
    CONSTRAINT "crm_email_templates_category_check" CHECK (("category" = ANY (ARRAY['intro'::"text", 'follow_up'::"text", 'demo_invite'::"text", 'proposal'::"text", 'check_in'::"text", 'general'::"text", 'cold_outreach'::"text", 'active_conversation'::"text", 're_engage'::"text", 'close'::"text", 'post_close'::"text"]))),
    CONSTRAINT "crm_email_templates_format_check" CHECK (("format" = ANY (ARRAY['plain'::"text", 'html'::"text", 'text'::"text"])))
);

ALTER TABLE "public"."crm_email_templates" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."crm_booking_opens" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "coach_id" "uuid",
    "source" "text" DEFAULT ''::"text" NOT NULL,
    "traffic_quality" "text" DEFAULT 'unknown'::"text" NOT NULL,
    "opened_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "crm_booking_opens_source_check" CHECK (("char_length"("source") <= 40)),
    CONSTRAINT "crm_booking_opens_traffic_quality_check" CHECK (("traffic_quality" = ANY (ARRAY['automated'::"text", 'likely_human'::"text", 'unknown'::"text"])))
);

ALTER TABLE "public"."crm_booking_opens" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."crm_demo_opens" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "coach_id" "uuid" NOT NULL,
    "source" "text" DEFAULT ''::"text" NOT NULL,
    "traffic_quality" "text" DEFAULT 'unknown'::"text" NOT NULL,
    "opened_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "crm_demo_opens_source_check" CHECK (("char_length"("source") <= 40)),
    CONSTRAINT "crm_demo_opens_traffic_quality_check" CHECK (("traffic_quality" = ANY (ARRAY['automated'::"text", 'likely_human'::"text", 'unknown'::"text"])))
);

ALTER TABLE "public"."crm_demo_opens" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."crm_events" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "title" "text" NOT NULL,
    "description" "text",
    "event_type" "public"."crm_event_type" DEFAULT 'follow_up'::"public"."crm_event_type" NOT NULL,
    "start_time" timestamp with time zone NOT NULL,
    "end_time" timestamp with time zone NOT NULL,
    "all_day" boolean DEFAULT false,
    "location" "text",
    "meeting_url" "text",
    "coach_id" "uuid",
    "status" "text" DEFAULT 'scheduled'::"text",
    "completed_at" timestamp with time zone,
    "notes" "text",
    "outcome" "text",
    "google_event_id" "text",
    "google_calendar_id" "text",
    "google_sync_status" "text" DEFAULT 'pending'::"text",
    "google_last_synced_at" timestamp with time zone,
    "is_recurring" boolean DEFAULT false,
    "recurrence_rule" "text",
    "parent_event_id" "uuid",
    "reminder_sent" boolean DEFAULT false,
    "reminder_time" integer DEFAULT 30,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "created_by" "uuid",
    "source" "text" DEFAULT 'crm'::"text" NOT NULL,
    "booked_at" timestamp with time zone,
    CONSTRAINT "crm_events_source_check" CHECK (("source" = ANY (ARRAY['crm'::"text", 'google'::"text"])))
);

ALTER TABLE "public"."crm_events" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."crm_google_calendar_tokens" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "access_token" "text" NOT NULL,
    "refresh_token" "text",
    "token_type" "text" DEFAULT 'Bearer'::"text",
    "expires_at" timestamp with time zone NOT NULL,
    "scope" "text",
    "calendar_id" "text" DEFAULT 'primary'::"text",
    "calendar_name" "text",
    "is_active" boolean DEFAULT true,
    "last_sync_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "bookings_read_at" timestamp with time zone
);

ALTER TABLE "public"."crm_google_calendar_tokens" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."crm_notes" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "coach_id" "uuid" NOT NULL,
    "author_id" "uuid",
    "body" "text" NOT NULL,
    "kind" "text" DEFAULT 'note'::"text" NOT NULL,
    "is_pinned" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "crm_notes_body_check" CHECK (("length"("body") <= 8000)),
    CONSTRAINT "crm_notes_kind_check" CHECK (("kind" = ANY (ARRAY['note'::"text", 'call_log'::"text", 'meeting_summary'::"text", 'internal'::"text"])))
);

ALTER TABLE "public"."crm_notes" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."crm_competitors" (
    "id" "text" NOT NULL,
    "name" "text" NOT NULL,
    "short_name" "text" NOT NULL,
    "company" "text",
    "kind" "text" NOT NULL,
    "closeness" bigint DEFAULT 0 NOT NULL,
    "price_line" "text",
    "profile" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "source" "text" DEFAULT 'research'::"text" NOT NULL,
    "in_latest" boolean DEFAULT true NOT NULL,
    "first_seen_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "last_seen_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "crm_competitors_closeness_check" CHECK ((("closeness" >= 0) AND ("closeness" <= 5))),
    CONSTRAINT "crm_competitors_kind_check" CHECK (("kind" = ANY (ARRAY['app'::"text", 'office'::"text", 'gear'::"text", 'board'::"text"]))),
    CONSTRAINT "crm_competitors_source_check" CHECK (("source" = ANY (ARRAY['research'::"text", 'you'::"text"])))
);

ALTER TABLE "public"."crm_competitors" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."crm_school_evidence" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "natural_key" "text" NOT NULL,
    "competitor_id" "text" NOT NULL,
    "school_name" "text" NOT NULL,
    "division" "text",
    "program" "text" NOT NULL,
    "summary" "text" NOT NULL,
    "evidence_type" "text",
    "evidence_on" "date",
    "evidence_exact" "text",
    "evidence_date_text" "text",
    "status" "text" NOT NULL,
    "confidence" "text" NOT NULL,
    "source_url" "text" NOT NULL,
    "page_opened" boolean NOT NULL,
    "in_latest" boolean DEFAULT true NOT NULL,
    "first_seen_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "last_seen_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "crm_school_evidence_confidence_check" CHECK (("confidence" = ANY (ARRAY['high'::"text", 'medium'::"text", 'low'::"text"]))),
    CONSTRAINT "crm_school_evidence_evidence_exact_check" CHECK (("evidence_exact" = ANY (ARRAY['day'::"text", 'month'::"text", 'year'::"text"]))),
    CONSTRAINT "crm_school_evidence_status_check" CHECK (("status" = ANY (ARRAY['current'::"text", 'unclear'::"text", 'past'::"text"])))
);

ALTER TABLE "public"."crm_school_evidence" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."crm_school_answers" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "school_key" "text" NOT NULL,
    "school_name" "text" NOT NULL,
    "competitor_id" "text" NOT NULL,
    "answer" "text" NOT NULL,
    "program" "text",
    "said" "text",
    "came_from" "text" NOT NULL,
    "coach_id" "uuid",
    "answered_by" "uuid",
    "answered_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "crm_school_answers_answer_check" CHECK (("answer" = ANY (ARRAY['uses'::"text", 'stopped'::"text", 'never'::"text"]))),
    CONSTRAINT "crm_school_answers_came_from_check" CHECK (("came_from" = ANY (ARRAY['coach'::"text", 'check'::"text", 'deal'::"text"]))),
    CONSTRAINT "crm_school_answers_program_check" CHECK (("program" = ANY (ARRAY['mens'::"text", 'womens'::"text", 'both'::"text"]))),
    CONSTRAINT "crm_school_answers_said_check" CHECK (("char_length"("said") <= 2000)),
    CONSTRAINT "crm_school_answers_school_key_check" CHECK (("school_key" = "public"."crm_school_key"("school_name")))
);

ALTER TABLE "public"."crm_school_answers" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."crm_school_names" (
    "found_key" "text" NOT NULL,
    "found_name" "text" NOT NULL,
    "school_name" "text",
    "decided_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "crm_school_names_found_key_check" CHECK (("found_key" = "public"."crm_school_key"("found_name")))
);

ALTER TABLE "public"."crm_school_names" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."crm_school_pages" (
    "school_key" "text" NOT NULL,
    "site" "text",
    "site_from" "text",
    "page_url" "text",
    "result" "text",
    "tried_at" timestamp with time zone,
    "read_at" timestamp with time zone,
    "due_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "crm_school_pages_page_url_check" CHECK (("page_url" ~ '^https://'::"text")),
    CONSTRAINT "crm_school_pages_result_check" CHECK (("result" = ANY (ARRAY['read'::"text", 'no_coaches'::"text", 'no_site'::"text", 'not_confirmed'::"text", 'robots'::"text", 'refused'::"text", 'missing'::"text", 'unreachable'::"text", 'no_time'::"text"]))),
    CONSTRAINT "crm_school_pages_site_from_check" CHECK (("site_from" = ANY (ARRAY['ncaa'::"text", 'homepage'::"text", 'saved'::"text", 'person'::"text"])))
);

ALTER TABLE "public"."crm_school_pages" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."crm_segments" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "description" "text",
    "definition" "jsonb" NOT NULL,
    "created_by" "uuid",
    "is_shared" boolean DEFAULT true NOT NULL,
    "pin_order" smallint,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "crm_segments_description_check" CHECK ((("description" IS NULL) OR ("length"("description") <= 500))),
    CONSTRAINT "crm_segments_name_check" CHECK ((("length"("name") >= 1) AND ("length"("name") <= 80)))
);

ALTER TABLE "public"."crm_segments" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."crm_sequence_enrollments" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "sequence_id" "uuid" NOT NULL,
    "coach_id" "uuid" NOT NULL,
    "status" "text" DEFAULT 'active'::"text" NOT NULL,
    "current_step" smallint DEFAULT 0 NOT NULL,
    "next_send_at" timestamp with time zone,
    "enrolled_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "completed_at" timestamp with time zone,
    "stopped_at" timestamp with time zone,
    "stop_reason" "text",
    "enrolled_by" "uuid",
    "metadata" "jsonb" DEFAULT '{}'::"jsonb",
    CONSTRAINT "crm_sequence_enrollments_status_check" CHECK (("status" = ANY (ARRAY['active'::"text", 'paused'::"text", 'completed'::"text", 'stopped'::"text"]))),
    CONSTRAINT "crm_sequence_enrollments_stop_reason_check" CHECK ((("stop_reason" IS NULL) OR ("stop_reason" = ANY (ARRAY['replied'::"text", 'unsubscribed'::"text", 'bounced'::"text", 'manual'::"text", 'sequence_completed'::"text"]))))
);

ALTER TABLE "public"."crm_sequence_enrollments" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."crm_sequence_steps" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "sequence_id" "uuid" NOT NULL,
    "step_order" smallint NOT NULL,
    "delay_hours" integer DEFAULT 0 NOT NULL,
    "template_id" "uuid",
    "subject_override" "text",
    "body_override" "text",
    "condition" "jsonb" DEFAULT '{}'::"jsonb",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "crm_sequence_steps_delay_hours_check" CHECK (("delay_hours" >= 0)),
    CONSTRAINT "crm_sequence_steps_step_order_check" CHECK (("step_order" > 0))
);

ALTER TABLE "public"."crm_sequence_steps" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."crm_sequences" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "description" "text",
    "trigger_kind" "text" DEFAULT 'manual'::"text" NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "crm_sequences_name_check" CHECK ((("length"("name") >= 1) AND ("length"("name") <= 120))),
    CONSTRAINT "crm_sequences_trigger_kind_check" CHECK (("trigger_kind" = ANY (ARRAY['manual'::"text", 'status_change'::"text", 'segment_match'::"text"])))
);

ALTER TABLE "public"."crm_sequences" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."crm_settings" (
    "id" boolean DEFAULT true NOT NULL,
    "sign_off" "text" DEFAULT ''::"text" NOT NULL,
    "booking_url" "text" DEFAULT ''::"text" NOT NULL,
    "postal_address" "text" DEFAULT ''::"text" NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_by" "uuid",
    "older_mail_read_to" timestamp with time zone,
    "older_mail_tries" bigint DEFAULT 0 NOT NULL,
    "daily_goal" bigint DEFAULT 20 NOT NULL,
    CONSTRAINT "crm_settings_booking_url_check" CHECK ((("booking_url" = ''::"text") OR ("booking_url" ~ '^https://[^\s]+$'::"text"))),
    CONSTRAINT "crm_settings_daily_goal_check" CHECK ((("daily_goal" >= 0) AND ("daily_goal" <= 50))),
    CONSTRAINT "crm_settings_id_check" CHECK ("id"),
    CONSTRAINT "crm_settings_postal_address_check" CHECK (("char_length"("postal_address") <= 200)),
    CONSTRAINT "crm_settings_sign_off_check" CHECK (("char_length"("sign_off") <= 200))
);

ALTER TABLE "public"."crm_settings" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."crm_stage_transitions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "coach_id" "uuid" NOT NULL,
    "from_status" "text",
    "to_status" "text" NOT NULL,
    "changed_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "changed_by" "uuid",
    "source" "text" DEFAULT 'app'::"text" NOT NULL
);

ALTER TABLE "public"."crm_stage_transitions" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."crm_tasks" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "coach_id" "uuid" NOT NULL,
    "assignee_id" "uuid",
    "created_by" "uuid",
    "title" "text" NOT NULL,
    "description" "text",
    "due_at" timestamp with time zone,
    "completed_at" timestamp with time zone,
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "priority" "text" DEFAULT 'normal'::"text" NOT NULL,
    "kind" "text" DEFAULT 'general'::"text",
    "source" "text" DEFAULT 'manual'::"text",
    "reminder_at" timestamp with time zone,
    "reminder_sent" boolean DEFAULT false NOT NULL,
    "metadata" "jsonb" DEFAULT '{}'::"jsonb",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "crm_tasks_description_check" CHECK ((("description" IS NULL) OR ("length"("description") <= 2000))),
    CONSTRAINT "crm_tasks_kind_check" CHECK (("kind" = ANY (ARRAY['general'::"text", 'follow_up'::"text", 'call'::"text", 'demo'::"text", 'email'::"text", 'research'::"text"]))),
    CONSTRAINT "crm_tasks_priority_check" CHECK (("priority" = ANY (ARRAY['low'::"text", 'normal'::"text", 'high'::"text", 'urgent'::"text"]))),
    CONSTRAINT "crm_tasks_source_check" CHECK (("source" = ANY (ARRAY['manual'::"text", 'automation'::"text", 'sequence'::"text", 'ai_suggestion'::"text"]))),
    CONSTRAINT "crm_tasks_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'in_progress'::"text", 'completed'::"text", 'canceled'::"text"]))),
    CONSTRAINT "crm_tasks_title_check" CHECK (("length"("title") <= 200))
);

ALTER TABLE "public"."crm_tasks" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."crm_unmatched_inbound" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "message_id" "text" NOT NULL,
    "thread_id" "text",
    "from_address" "text" NOT NULL,
    "to_addresses" "text"[],
    "subject" "text",
    "body_text" "text",
    "body_html" "text",
    "received_at" timestamp with time zone NOT NULL,
    "raw_payload" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "promoted_coach_id" "uuid",
    "reviewed" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);

ALTER TABLE "public"."crm_unmatched_inbound" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."demo_requests" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "email" "text" NOT NULL,
    "name" "text",
    "organization" "text",
    "phone" "text",
    "interest_type" "text",
    "message" "text",
    "status" "text" DEFAULT 'pending'::"text",
    "notes" "text",
    "contacted_by" "text",
    "contacted_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "source" "text",
    "referer" "text",
    "ip" "text",
    "user_agent" "text",
    "country" "text",
    "city" "text",
    "crm_coach_id" "uuid",
    CONSTRAINT "demo_requests_interest_type_check" CHECK (("interest_type" = ANY (ARRAY['baseball_coach'::"text", 'baseball_player'::"text", 'golf_coach'::"text", 'golf_player'::"text", 'organization'::"text", 'other'::"text"]))),
    CONSTRAINT "demo_requests_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'contacted'::"text", 'scheduled'::"text", 'completed'::"text", 'declined'::"text"])))
);

ALTER TABLE "public"."demo_requests" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."device_tokens" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "token" "text" NOT NULL,
    "platform" "text" NOT NULL,
    "device_name" "text",
    "active" boolean DEFAULT true,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "last_push_at" timestamp with time zone,
    "failed_count" integer DEFAULT 0,
    CONSTRAINT "device_tokens_platform_check" CHECK (("platform" = ANY (ARRAY['ios'::"text", 'android'::"text", 'web'::"text"])))
);

ALTER TABLE "public"."device_tokens" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."email_clicks" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "email_event_id" "uuid" NOT NULL,
    "resend_message_id" "text" NOT NULL,
    "recipient_email" "text" NOT NULL,
    "clicked_url" "text",
    "user_agent" "text",
    "ip_address" "text",
    "occurred_at" timestamp with time zone NOT NULL,
    "inserted_at" timestamp with time zone DEFAULT "now"() NOT NULL
);

ALTER TABLE "public"."email_clicks" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."emails" (
    "resend_message_id" "text" NOT NULL,
    "from_address" "text",
    "to_addresses" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "subject" "text",
    "tags" "jsonb",
    "contact_log_id" "uuid",
    "source" "text" DEFAULT 'unknown'::"text" NOT NULL,
    "sent_at" timestamp with time zone,
    "delivered_at" timestamp with time zone,
    "delivery_delayed_at" timestamp with time zone,
    "opened_at" timestamp with time zone,
    "clicked_at" timestamp with time zone,
    "bounced_at" timestamp with time zone,
    "complained_at" timestamp with time zone,
    "last_event_type" "text",
    "last_event_at" timestamp with time zone,
    "open_count" integer DEFAULT 0 NOT NULL,
    "click_count" integer DEFAULT 0 NOT NULL,
    "first_seen_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);

ALTER TABLE "public"."emails" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."error_logs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "message" "text" NOT NULL,
    "severity" "text" DEFAULT 'error'::"text",
    "stack" "text",
    "context" "jsonb",
    "user_agent" "text",
    "ip" "text",
    "url" "text",
    "user_id" "uuid",
    "timestamp" timestamp with time zone DEFAULT "now"(),
    "created_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "error_logs_severity_check" CHECK (("severity" = ANY (ARRAY['debug'::"text", 'info'::"text", 'warning'::"text", 'error'::"text", 'critical'::"text"])))
);

ALTER TABLE "public"."error_logs" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."error_rate_hourly" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "hour" timestamp with time zone NOT NULL,
    "total_errors" integer DEFAULT 0,
    "critical_errors" integer DEFAULT 0,
    "user_facing_errors" integer DEFAULT 0,
    "internal_errors" integer DEFAULT 0,
    "affected_users" integer DEFAULT 0,
    "created_at" timestamp with time zone DEFAULT "now"()
);

ALTER TABLE "public"."error_rate_hourly" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."login_attempts" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "email" "text" NOT NULL,
    "failed_attempts" integer DEFAULT 0,
    "last_attempt" timestamp with time zone DEFAULT "now"(),
    "last_ip" "text",
    "last_user_agent" "text",
    "locked_until" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"()
);

ALTER TABLE "public"."login_attempts" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."notifications" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "type" "public"."notification_type" NOT NULL,
    "title" "text" NOT NULL,
    "body" "text",
    "data" "jsonb" DEFAULT '{}'::"jsonb",
    "read" boolean DEFAULT false,
    "read_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "action_url" "text"
);

ALTER TABLE "public"."notifications" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."organizations" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "name" "text" NOT NULL,
    "type" "public"."organization_type" NOT NULL,
    "division" "text",
    "conference" "text",
    "location_city" "text",
    "location_state" "text",
    "logo_url" "text",
    "banner_url" "text",
    "website_url" "text",
    "description" "text",
    "primary_color" "text" DEFAULT '#16A34A'::"text",
    "secondary_color" "text" DEFAULT '#FFFFFF'::"text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "created_by" "uuid"
);

ALTER TABLE "public"."organizations" OWNER TO "postgres";

COMMENT ON COLUMN "public"."organizations"."created_by" IS 'The account that created the organization from the client (stamp_organization_creator); null for rows the server created. Lets a coach attach to, or roll back, only a program they are creating (S1, 2026-10-16).';

CREATE TABLE IF NOT EXISTS "public"."push_subscriptions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "endpoint" "text" NOT NULL,
    "expiration_time" timestamp with time zone,
    "keys" "jsonb" NOT NULL,
    "user_agent" "text",
    "device_name" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "last_push_at" timestamp with time zone,
    "failed_count" integer DEFAULT 0 NOT NULL
);

ALTER TABLE "public"."push_subscriptions" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."users" (
    "id" "uuid" NOT NULL,
    "email" "text" NOT NULL,
    "role" "public"."user_role" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "notification_preferences" "jsonb" DEFAULT '{"push_events": true, "push_enabled": true, "push_messages": true, "email_messages": true, "digest_frequency": "daily", "email_announcements": true, "email_profile_views": false, "email_event_reminders": true, "email_pipeline_updates": true}'::"jsonb",
    "last_seen" timestamp with time zone
);

ALTER TABLE "public"."users" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "helm_private"."golf_demo_editors" (
    "user_id" "uuid" NOT NULL,
    "note" "text" NOT NULL,
    "added_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "golf_demo_editors_pkey" PRIMARY KEY ("user_id")
);

ALTER TABLE "helm_private"."golf_demo_editors" OWNER TO "postgres";

-- Clubhouse Bridge signals: held migration 20261124090000
-- (clubhouse_bridge_signals.sql), WRITTEN — HOLD — NOT APPLIED in production.
-- Generated 2026-11-25 by pg_dump of the file applied to a scratch Postgres 16
-- with stub tables (PR #2611, branch bridge/pr1-spine).

CREATE TABLE IF NOT EXISTS "public"."bridge_notes" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "kind" "text" NOT NULL,
    "code" "text",
    "bridge_id" integer,
    "page_id" "text",
    "body" "text" DEFAULT ''::"text" NOT NULL,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "resolved_at" timestamp with time zone,
    CONSTRAINT "bridge_notes_body_check" CHECK (("char_length"("body") <= 4000)),
    CONSTRAINT "bridge_notes_kind_check" CHECK (("kind" = ANY (ARRAY['expected'::"text", 'watch'::"text", 'pack'::"text", 'note'::"text"])))
);

ALTER TABLE "public"."bridge_notes" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."clubhouse_drift" (
    "kind" "text" NOT NULL,
    "code" "text" NOT NULL,
    "release" "text" NOT NULL,
    "drift_count" bigint DEFAULT 0 NOT NULL,
    "first_seen" timestamp with time zone NOT NULL,
    "last_seen" timestamp with time zone NOT NULL,
    CONSTRAINT "clubhouse_drift_drift_count_check" CHECK (("drift_count" >= 0)),
    CONSTRAINT "clubhouse_drift_kind_check" CHECK (("kind" = ANY (ARRAY['unknown-code'::"text", 'deprecated-fired'::"text", 'reserved-fired'::"text", 'wrong-page'::"text", 'wrong-outcome'::"text", 'silent-action'::"text"])))
);

ALTER TABLE "public"."clubhouse_drift" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."clubhouse_session_events" (
    "session_id" "text" NOT NULL,
    "seq" integer NOT NULL,
    "sent_at" timestamp with time zone NOT NULL,
    "kind" "text" NOT NULL,
    "outcome" "text",
    "code" "text",
    "bridge_id" integer,
    "page_id" "text",
    "act" "text",
    "action_id" "text",
    "control_id" "text",
    "duration_ms" integer,
    "server_code" "text",
    "message" "text",
    "trail" "text"[],
    "drift" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "received_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "clubhouse_session_events_message_check" CHECK ((("message" IS NULL) OR ("char_length"("message") <= 2000))),
    CONSTRAINT "clubhouse_session_events_seq_check" CHECK (("seq" >= 0))
);

ALTER TABLE "public"."clubhouse_session_events" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."clubhouse_sessions" (
    "session_id" "text" NOT NULL,
    "user_id" "uuid",
    "role" "text" NOT NULL,
    "team_id" "uuid",
    "platform" "text" NOT NULL,
    "release" "text" NOT NULL,
    "started_at" timestamp with time zone NOT NULL,
    "last_at" timestamp with time zone NOT NULL,
    "ended_at" timestamp with time zone,
    "pages" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "signal_count" integer DEFAULT 0 NOT NULL,
    "failure_count" integer DEFAULT 0 NOT NULL,
    "replay_id" "text",
    CONSTRAINT "clubhouse_sessions_platform_check" CHECK (("platform" = ANY (ARRAY['ios-app'::"text", 'ios-safari'::"text", 'desktop'::"text", 'other'::"text"]))),
    CONSTRAINT "clubhouse_sessions_replay_id_check" CHECK ((("replay_id" IS NULL) OR ("replay_id" ~ '^[0-9a-f]{32}$'::"text"))),
    CONSTRAINT "clubhouse_sessions_role_check" CHECK (("role" = ANY (ARRAY['coach'::"text", 'player'::"text", 'signed-out'::"text"]))),
    CONSTRAINT "clubhouse_sessions_session_id_check" CHECK (("session_id" ~ '^[A-Za-z0-9_-]{8,64}$'::"text"))
);

ALTER TABLE "public"."clubhouse_sessions" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."clubhouse_signal_hourly" (
    "bucket_hour" timestamp with time zone NOT NULL,
    "code" "text" NOT NULL,
    "kind" "text" NOT NULL,
    "outcome" "text" DEFAULT ''::"text" NOT NULL,
    "act" "text" DEFAULT ''::"text" NOT NULL,
    "role" "text" NOT NULL,
    "platform" "text" NOT NULL,
    "release" "text" NOT NULL,
    "bridge_id" integer,
    "page_id" "text" DEFAULT ''::"text" NOT NULL,
    "signal_count" bigint DEFAULT 0 NOT NULL,
    "user_ids" "uuid"[] DEFAULT '{}'::"uuid"[] NOT NULL,
    "duration_buckets" integer[] DEFAULT '{}'::integer[] NOT NULL,
    "p50_ms" integer,
    "p95_ms" integer,
    "p99_ms" integer,
    "first_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "last_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "route" "text" DEFAULT ''::"text" NOT NULL,
    CONSTRAINT "clubhouse_signal_hourly_kind_check" CHECK (("kind" = ANY (ARRAY['state'::"text", 'toast'::"text", 'action'::"text", 'crash'::"text", 'view'::"text", 'vital'::"text", 'frustration'::"text", 'tap'::"text"]))),
    CONSTRAINT "clubhouse_signal_hourly_platform_check" CHECK (("platform" = ANY (ARRAY['ios-app'::"text", 'ios-safari'::"text", 'desktop'::"text", 'other'::"text"]))),
    CONSTRAINT "clubhouse_signal_hourly_role_check" CHECK (("role" = ANY (ARRAY['coach'::"text", 'player'::"text", 'signed-out'::"text"]))),
    CONSTRAINT "clubhouse_signal_hourly_signal_count_check" CHECK (("signal_count" >= 0))
);

ALTER TABLE "public"."clubhouse_signal_hourly" OWNER TO "postgres";
