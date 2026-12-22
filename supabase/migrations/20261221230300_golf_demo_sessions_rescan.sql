-- DECLARATIVE: exempt data backfill only, no object created or altered
-- Re-marks demo visits that mail filters made.
--
-- Why. The visits imported on 2026-07-20 were marked 'likely_human' for having
-- a coach's address. The address proves nothing: the invite email put it in the
-- link, and the filter that opened the link carried it along.
--
-- What. An imported visit becomes 'automated' when one of these holds:
--   tool                a command-line or headless browser
--   under_2_minutes     it came under two minutes after an email to that person
--                       (PREFETCH_LATENCY_MS, lib/crm/engagement-quality.ts)
--   many_addresses      the same browser string from five or more addresses
--                       within an hour either way
--   two_addresses       the same person from two addresses within five minutes
--   old_browser         Chrome older than 100, years out of date by then
-- A phone is left alone unless it is a tool: the filters seen here all present
-- as desktops. Counted on production 2026-12-21: of 213 imported visits 208
-- change (207 likely_human, 1 unknown), and 5 visits by 3 people stay.
--
-- A visit marked 'automated' also leaves the CRM's Inbox, the coach's history
-- and the intent ranking (20261221230200).
--
-- quality_reason keeps the old verdict and reason, so the rollback is exact.
-- Idempotent: a second run matches no row.
--
-- ROLLBACK: the file of the same name, suffix .rollback.sql, in rollbacks/.
-- VERIFY: select 1 where not exists (select 1 from public.golf_demo_sessions
-- VERIFY:   where metadata->>'backfill' = 'admin_events 2026-07-20'
-- VERIFY:     and traffic_quality is distinct from 'automated'
-- VERIFY:     and user_agent ~* '(curl|python|wget|bot|headless)');
-- VERIFY: select 1 where not exists (select 1 from public.golf_demo_sessions s
-- VERIFY:   left join public.crm_coaches c on lower(c.email) = lower(s.email)
-- VERIFY:   where s.metadata->>'backfill' = 'admin_events 2026-07-20'
-- VERIFY:     and s.traffic_quality is distinct from 'automated'
-- VERIFY:     and s.user_agent !~* '(iPhone|iPad|Android)'
-- VERIFY:     and (exists (select 1 from public.crm_contact_log l
-- VERIFY:            where l.coach_id = coalesce(s.crm_coach_id, c.id)
-- VERIFY:              and l.contact_type = 'email'
-- VERIFY:              and l.contact_date <= s.entered_at
-- VERIFY:              and l.contact_date
-- VERIFY:                > s.entered_at - interval '2 minutes')
-- VERIFY:       or (select count(distinct o.ip)
-- VERIFY:            from public.golf_demo_sessions o
-- VERIFY:            where o.user_agent = s.user_agent
-- VERIFY:              and o.entered_at
-- VERIFY:                between s.entered_at - interval '1 hour'
-- VERIFY:                and s.entered_at + interval '1 hour') >= 5));

SET LOCAL lock_timeout = '3s';

WITH imported AS (
    SELECT
        s.id, s.email, s.entered_at, s.ip, s.user_agent,
        COALESCE(s.crm_coach_id, c.id) AS coach_id
    FROM public.golf_demo_sessions s
    LEFT JOIN public.crm_coaches c ON LOWER(c.email) = LOWER(s.email)
    WHERE
        s.metadata ->> 'backfill' = 'admin_events 2026-07-20'
        AND s.traffic_quality IS DISTINCT FROM 'automated'
),

ruled AS (
    SELECT
        i.id,
        CASE
            WHEN i.user_agent ~* '(curl|python|wget|bot|headless)' THEN 'tool'
            WHEN i.user_agent ~* '(iPhone|iPad|Android)' THEN NULL
            WHEN EXISTS (
                SELECT 1 FROM public.crm_contact_log l
                WHERE
                    l.coach_id = i.coach_id AND l.contact_type = 'email'
                    AND l.contact_date <= i.entered_at
                    AND l.contact_date > i.entered_at - interval '2 minutes'
            )
            OR EXISTS (
                SELECT 1 FROM public.email_events e
                WHERE
                    LOWER(e.recipient_email) = LOWER(i.email)
                    AND e.event_type IN ('email.sent', 'email.delivered')
                    AND e.occurred_at <= i.entered_at
                    AND e.occurred_at > i.entered_at - interval '2 minutes'
            ) THEN 'under_2_minutes'
            WHEN (
                SELECT COUNT(DISTINCT o.ip) FROM public.golf_demo_sessions o
                WHERE
                    o.user_agent = i.user_agent
                    AND o.entered_at BETWEEN i.entered_at - interval '1 hour'
                    AND i.entered_at + interval '1 hour'
            ) >= 5 THEN 'many_addresses'
            WHEN EXISTS (
                SELECT 1 FROM public.golf_demo_sessions o
                WHERE
                    LOWER(o.email) = LOWER(i.email) AND o.ip <> i.ip
                    AND o.entered_at BETWEEN i.entered_at - interval '5 minutes'
                    AND i.entered_at + interval '5 minutes'
            ) THEN 'two_addresses'
            WHEN
                SUBSTRING(i.user_agent FROM 'Chrome/([0-9]{1,4})')::int < 100
                THEN 'old_browser'
        END AS rule
    FROM imported i
)

UPDATE public.golf_demo_sessions s
SET
    traffic_quality = 'automated',
    quality_reason = FORMAT(
        'rescan_20261221: %s (was %s: %s)',
        r.rule,
        COALESCE(s.traffic_quality, 'none'),
        COALESCE(s.quality_reason, '')
    )
FROM ruled r
WHERE
    r.id = s.id
    AND r.rule IS NOT NULL;
