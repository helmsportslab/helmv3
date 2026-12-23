ALTER TABLE ONLY "public"."account_deletion_requests"
    ADD CONSTRAINT "account_deletion_requests_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."admin_allowlist"
    ADD CONSTRAINT "admin_allowlist_pkey" PRIMARY KEY ("user_id");

ALTER TABLE ONLY "public"."admin_analytics_events"
    ADD CONSTRAINT "admin_analytics_events_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."admin_error_resolutions"
    ADD CONSTRAINT "admin_error_resolutions_pkey" PRIMARY KEY ("fingerprint");

ALTER TABLE ONLY "public"."admin_events"
    ADD CONSTRAINT "admin_events_pkey" PRIMARY KEY ("id");

ALTER TABLE "public"."admin_events"
    ADD CONSTRAINT "admin_events_source_check" CHECK ((("source" IS NULL) OR ("source" = ANY (ARRAY['server_action'::"text", 'route_handler'::"text", 'server_component'::"text", 'background_job'::"text", 'request_hook'::"text", 'rls_denial'::"text", 'auth'::"text", 'cron'::"text", 'integrity'::"text", 'client'::"text", 'system'::"text"])))) NOT VALID;

ALTER TABLE "public"."admin_events"
    ADD CONSTRAINT "admin_events_sport_check" CHECK ((("sport" IS NULL) OR ("sport" = ANY (ARRAY['golf'::"text", 'baseball'::"text", 'shared'::"text"])))) NOT VALID;

ALTER TABLE ONLY "public"."api_call_logs"
    ADD CONSTRAINT "api_call_logs_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."audit_log"
    ADD CONSTRAINT "audit_log_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."auth_metrics_hourly"
    ADD CONSTRAINT "auth_metrics_hourly_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."auth_rate_limits"
    ADD CONSTRAINT "auth_rate_limits_pkey" PRIMARY KEY ("key");

ALTER TABLE ONLY "public"."background_job_logs"
    ADD CONSTRAINT "background_job_logs_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."billing_customers"
    ADD CONSTRAINT "billing_customers_pkey" PRIMARY KEY ("organization_id");

ALTER TABLE ONLY "public"."billing_customers"
    ADD CONSTRAINT "billing_customers_stripe_customer_id_key" UNIQUE ("stripe_customer_id");

ALTER TABLE ONLY "public"."billing_invoices"
    ADD CONSTRAINT "billing_invoices_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."billing_invoices"
    ADD CONSTRAINT "billing_invoices_stripe_invoice_id_key" UNIQUE ("stripe_invoice_id");

ALTER TABLE ONLY "public"."crm_automations"
    ADD CONSTRAINT "crm_automations_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."crm_coach_page_checks"
    ADD CONSTRAINT "crm_coach_page_checks_pkey" PRIMARY KEY ("coach_id");

ALTER TABLE ONLY "public"."crm_coach_proposals"
    ADD CONSTRAINT "crm_coach_proposals_dedupe_key_key" UNIQUE ("dedupe_key");

ALTER TABLE ONLY "public"."crm_coach_proposals"
    ADD CONSTRAINT "crm_coach_proposals_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."crm_coaches"
    ADD CONSTRAINT "crm_coaches_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."crm_contact_log"
    ADD CONSTRAINT "crm_contact_log_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."crm_settings"
    ADD CONSTRAINT "crm_settings_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."email_events"
    ADD CONSTRAINT "crm_email_events_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."crm_email_suppressions"
    ADD CONSTRAINT "crm_email_suppressions_email_reason_key" UNIQUE ("email", "reason");

ALTER TABLE ONLY "public"."crm_email_suppressions"
    ADD CONSTRAINT "crm_email_suppressions_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."crm_email_templates"
    ADD CONSTRAINT "crm_email_templates_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."crm_booking_opens"
    ADD CONSTRAINT "crm_booking_opens_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."crm_demo_opens"
    ADD CONSTRAINT "crm_demo_opens_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."crm_events"
    ADD CONSTRAINT "crm_events_google_event_id_key" UNIQUE ("google_event_id");

ALTER TABLE ONLY "public"."crm_events"
    ADD CONSTRAINT "crm_events_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."crm_google_calendar_tokens"
    ADD CONSTRAINT "crm_google_calendar_tokens_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."crm_notes"
    ADD CONSTRAINT "crm_notes_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."crm_replies"
    ADD CONSTRAINT "crm_replies_message_id_key" UNIQUE ("message_id");

ALTER TABLE ONLY "public"."crm_replies"
    ADD CONSTRAINT "crm_replies_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."crm_competitors"
    ADD CONSTRAINT "crm_competitors_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."crm_school_answers"
    ADD CONSTRAINT "crm_school_answers_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."crm_school_answers"
    ADD CONSTRAINT "crm_school_answers_school_key_competitor_id_key" UNIQUE ("school_key", "competitor_id");

ALTER TABLE ONLY "public"."crm_school_evidence"
    ADD CONSTRAINT "crm_school_evidence_natural_key_key" UNIQUE ("natural_key");

ALTER TABLE ONLY "public"."crm_school_evidence"
    ADD CONSTRAINT "crm_school_evidence_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."crm_school_names"
    ADD CONSTRAINT "crm_school_names_pkey" PRIMARY KEY ("found_key");

ALTER TABLE ONLY "public"."crm_school_pages"
    ADD CONSTRAINT "crm_school_pages_pkey" PRIMARY KEY ("school_key");

ALTER TABLE ONLY "public"."crm_segments"
    ADD CONSTRAINT "crm_segments_created_by_name_key" UNIQUE ("created_by", "name");

ALTER TABLE ONLY "public"."crm_segments"
    ADD CONSTRAINT "crm_segments_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."crm_sequence_enrollments"
    ADD CONSTRAINT "crm_sequence_enrollments_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."crm_sequence_enrollments"
    ADD CONSTRAINT "crm_sequence_enrollments_sequence_id_coach_id_key" UNIQUE ("sequence_id", "coach_id");

ALTER TABLE ONLY "public"."crm_sequence_steps"
    ADD CONSTRAINT "crm_sequence_steps_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."crm_sequence_steps"
    ADD CONSTRAINT "crm_sequence_steps_sequence_id_step_order_key" UNIQUE ("sequence_id", "step_order");

ALTER TABLE ONLY "public"."crm_sequences"
    ADD CONSTRAINT "crm_sequences_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."crm_stage_transitions"
    ADD CONSTRAINT "crm_stage_transitions_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."crm_tasks"
    ADD CONSTRAINT "crm_tasks_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."crm_unmatched_inbound"
    ADD CONSTRAINT "crm_unmatched_inbound_message_id_key" UNIQUE ("message_id");

ALTER TABLE ONLY "public"."crm_unmatched_inbound"
    ADD CONSTRAINT "crm_unmatched_inbound_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."demo_requests"
    ADD CONSTRAINT "demo_requests_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."device_tokens"
    ADD CONSTRAINT "device_tokens_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."device_tokens"
    ADD CONSTRAINT "device_tokens_token_key" UNIQUE ("token");

ALTER TABLE ONLY "public"."email_clicks"
    ADD CONSTRAINT "email_clicks_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."email_events"
    ADD CONSTRAINT "email_events_dedup" UNIQUE ("resend_message_id", "event_type", "occurred_at");

ALTER TABLE ONLY "public"."emails"
    ADD CONSTRAINT "emails_pkey" PRIMARY KEY ("resend_message_id");

ALTER TABLE ONLY "public"."error_logs"
    ADD CONSTRAINT "error_logs_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."error_rate_hourly"
    ADD CONSTRAINT "error_rate_hourly_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."login_attempts"
    ADD CONSTRAINT "login_attempts_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."notifications"
    ADD CONSTRAINT "notifications_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."organizations"
    ADD CONSTRAINT "organizations_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."push_subscriptions"
    ADD CONSTRAINT "push_subscriptions_endpoint_key" UNIQUE ("endpoint");

ALTER TABLE ONLY "public"."push_subscriptions"
    ADD CONSTRAINT "push_subscriptions_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."crm_google_calendar_tokens"
    ADD CONSTRAINT "unique_user_calendar" UNIQUE ("user_id");

ALTER TABLE ONLY "public"."users"
    ADD CONSTRAINT "users_email_key" UNIQUE ("email");

ALTER TABLE ONLY "public"."users"
    ADD CONSTRAINT "users_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."admin_allowlist"
    ADD CONSTRAINT "admin_allowlist_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."admin_analytics_events"
    ADD CONSTRAINT "admin_analytics_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."admin_error_resolutions"
    ADD CONSTRAINT "admin_error_resolutions_resolved_by_fkey" FOREIGN KEY ("resolved_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."admin_events"
    ADD CONSTRAINT "admin_events_resolved_by_fkey" FOREIGN KEY ("resolved_by") REFERENCES "public"."users"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."admin_events"
    ADD CONSTRAINT "admin_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."audit_log"
    ADD CONSTRAINT "audit_log_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."billing_customers"
    ADD CONSTRAINT "billing_customers_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."billing_invoices"
    ADD CONSTRAINT "billing_invoices_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."crm_automations"
    ADD CONSTRAINT "crm_automations_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."crm_coach_page_checks"
    ADD CONSTRAINT "crm_coach_page_checks_coach_id_fkey" FOREIGN KEY ("coach_id") REFERENCES "public"."crm_coaches"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."crm_coach_proposals"
    ADD CONSTRAINT "crm_coach_proposals_coach_id_fkey" FOREIGN KEY ("coach_id") REFERENCES "public"."crm_coaches"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."crm_coach_proposals"
    ADD CONSTRAINT "crm_coach_proposals_decided_by_fkey" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."crm_coaches"
    ADD CONSTRAINT "crm_coaches_archived_by_fkey" FOREIGN KEY ("archived_by") REFERENCES "public"."users"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."crm_coaches"
    ADD CONSTRAINT "crm_coaches_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."crm_contact_log"
    ADD CONSTRAINT "crm_contact_log_coach_id_fkey" FOREIGN KEY ("coach_id") REFERENCES "public"."crm_coaches"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."crm_contact_log"
    ADD CONSTRAINT "crm_contact_log_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."crm_settings"
    ADD CONSTRAINT "crm_settings_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."email_events"
    ADD CONSTRAINT "crm_email_events_contact_log_id_fkey" FOREIGN KEY ("contact_log_id") REFERENCES "public"."crm_contact_log"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."crm_email_suppressions"
    ADD CONSTRAINT "crm_email_suppressions_suppressed_by_fkey" FOREIGN KEY ("suppressed_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."crm_email_templates"
    ADD CONSTRAINT "crm_email_templates_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."crm_booking_opens"
    ADD CONSTRAINT "crm_booking_opens_coach_id_fkey" FOREIGN KEY ("coach_id") REFERENCES "public"."crm_coaches"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."crm_demo_opens"
    ADD CONSTRAINT "crm_demo_opens_coach_id_fkey" FOREIGN KEY ("coach_id") REFERENCES "public"."crm_coaches"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."crm_events"
    ADD CONSTRAINT "crm_events_coach_id_fkey" FOREIGN KEY ("coach_id") REFERENCES "public"."crm_coaches"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."crm_events"
    ADD CONSTRAINT "crm_events_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."crm_events"
    ADD CONSTRAINT "crm_events_parent_event_id_fkey" FOREIGN KEY ("parent_event_id") REFERENCES "public"."crm_events"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."crm_google_calendar_tokens"
    ADD CONSTRAINT "crm_google_calendar_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."crm_notes"
    ADD CONSTRAINT "crm_notes_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."crm_notes"
    ADD CONSTRAINT "crm_notes_coach_id_fkey" FOREIGN KEY ("coach_id") REFERENCES "public"."crm_coaches"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."crm_replies"
    ADD CONSTRAINT "crm_replies_coach_id_fkey" FOREIGN KEY ("coach_id") REFERENCES "public"."crm_coaches"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."crm_replies"
    ADD CONSTRAINT "crm_replies_contact_log_id_fkey" FOREIGN KEY ("contact_log_id") REFERENCES "public"."crm_contact_log"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."crm_school_answers"
    ADD CONSTRAINT "crm_school_answers_answered_by_fkey" FOREIGN KEY ("answered_by") REFERENCES "public"."users"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."crm_school_answers"
    ADD CONSTRAINT "crm_school_answers_coach_id_fkey" FOREIGN KEY ("coach_id") REFERENCES "public"."crm_coaches"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."crm_school_answers"
    ADD CONSTRAINT "crm_school_answers_competitor_id_fkey" FOREIGN KEY ("competitor_id") REFERENCES "public"."crm_competitors"("id");

ALTER TABLE ONLY "public"."crm_school_evidence"
    ADD CONSTRAINT "crm_school_evidence_competitor_id_fkey" FOREIGN KEY ("competitor_id") REFERENCES "public"."crm_competitors"("id");

ALTER TABLE ONLY "public"."crm_segments"
    ADD CONSTRAINT "crm_segments_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."crm_sequence_enrollments"
    ADD CONSTRAINT "crm_sequence_enrollments_coach_id_fkey" FOREIGN KEY ("coach_id") REFERENCES "public"."crm_coaches"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."crm_sequence_enrollments"
    ADD CONSTRAINT "crm_sequence_enrollments_enrolled_by_fkey" FOREIGN KEY ("enrolled_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."crm_sequence_enrollments"
    ADD CONSTRAINT "crm_sequence_enrollments_sequence_id_fkey" FOREIGN KEY ("sequence_id") REFERENCES "public"."crm_sequences"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."crm_sequence_steps"
    ADD CONSTRAINT "crm_sequence_steps_sequence_id_fkey" FOREIGN KEY ("sequence_id") REFERENCES "public"."crm_sequences"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."crm_sequence_steps"
    ADD CONSTRAINT "crm_sequence_steps_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "public"."crm_email_templates"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."crm_sequences"
    ADD CONSTRAINT "crm_sequences_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."crm_stage_transitions"
    ADD CONSTRAINT "crm_stage_transitions_coach_id_fkey" FOREIGN KEY ("coach_id") REFERENCES "public"."crm_coaches"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."crm_tasks"
    ADD CONSTRAINT "crm_tasks_assignee_id_fkey" FOREIGN KEY ("assignee_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."crm_tasks"
    ADD CONSTRAINT "crm_tasks_coach_id_fkey" FOREIGN KEY ("coach_id") REFERENCES "public"."crm_coaches"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."crm_tasks"
    ADD CONSTRAINT "crm_tasks_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."crm_unmatched_inbound"
    ADD CONSTRAINT "crm_unmatched_inbound_promoted_coach_id_fkey" FOREIGN KEY ("promoted_coach_id") REFERENCES "public"."crm_coaches"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."demo_requests"
    ADD CONSTRAINT "demo_requests_crm_coach_id_fkey" FOREIGN KEY ("crm_coach_id") REFERENCES "public"."crm_coaches"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."device_tokens"
    ADD CONSTRAINT "device_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."email_clicks"
    ADD CONSTRAINT "email_clicks_email_event_id_fkey" FOREIGN KEY ("email_event_id") REFERENCES "public"."email_events"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."email_events"
    ADD CONSTRAINT "email_events_coach_id_fkey" FOREIGN KEY ("coach_id") REFERENCES "public"."crm_coaches"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."emails"
    ADD CONSTRAINT "emails_contact_log_id_fkey" FOREIGN KEY ("contact_log_id") REFERENCES "public"."crm_contact_log"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."error_logs"
    ADD CONSTRAINT "error_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."notifications"
    ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."organizations"
    ADD CONSTRAINT "organizations_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."push_subscriptions"
    ADD CONSTRAINT "push_subscriptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."users"
    ADD CONSTRAINT "users_id_fkey" FOREIGN KEY ("id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "helm_private"."golf_demo_editors"
    ADD CONSTRAINT "golf_demo_editors_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;

-- Clubhouse Bridge signals: held migration 20261124090000
-- (clubhouse_bridge_signals.sql), WRITTEN — HOLD — NOT APPLIED in production.
-- Generated 2026-11-25 by pg_dump of the file applied to a scratch Postgres 16
-- with stub tables (PR #2611, branch bridge/pr1-spine).

ALTER TABLE ONLY "public"."bridge_notes"
    ADD CONSTRAINT "bridge_notes_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."clubhouse_drift"
    ADD CONSTRAINT "clubhouse_drift_pkey" PRIMARY KEY ("kind", "code", "release");

ALTER TABLE ONLY "public"."clubhouse_session_events"
    ADD CONSTRAINT "clubhouse_session_events_pkey" PRIMARY KEY ("session_id", "seq");

ALTER TABLE ONLY "public"."clubhouse_sessions"
    ADD CONSTRAINT "clubhouse_sessions_pkey" PRIMARY KEY ("session_id");

ALTER TABLE ONLY "public"."clubhouse_signal_hourly"
    ADD CONSTRAINT "clubhouse_signal_hourly_pkey" PRIMARY KEY ("bucket_hour", "code", "kind", "outcome", "act", "page_id", "route", "role", "platform", "release");

ALTER TABLE ONLY "public"."bridge_notes"
    ADD CONSTRAINT "bridge_notes_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."clubhouse_session_events"
    ADD CONSTRAINT "clubhouse_session_events_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "public"."clubhouse_sessions"("session_id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."clubhouse_sessions"
    ADD CONSTRAINT "clubhouse_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;
