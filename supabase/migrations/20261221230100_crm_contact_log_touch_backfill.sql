-- DECLARATIVE: exempt data backfill only, no object created or altered
-- Backfill for 20261221230000_crm_contact_log_touches_coach.sql.
--
-- What. Applies the new trigger's rule to contacts that were already logged:
-- last_contacted_at moves forward to the newest logged contact, and an
-- unarchived coach still at new_lead with a logged contact becomes contacted,
-- with a follow-up three days after that contact when none is set. Counted on
-- production 2026-12-21: 88 dates and 12 stages. Only 25 of the dates move by a
-- day or more; the other 63 were stamped seconds before their log row.
-- Idempotent: a second run matches no row.
--
-- The stage history is dated to the coach's first contact with source
-- 'backfill', so this does not appear as a burst of stage advances this week
-- (get_crm_weekly_kpis counts source = 'app').
--
-- Pre-check (record the numbers):
--   select count(*) filter (where c.last_contacted_at is null
--                              or c.last_contacted_at < t.at) as dates,
--          count(*) filter (where c.status = 'new_lead'
--                             and c.is_archived is not true) as stages
--     from public.crm_coaches c
--     join (select coach_id, max(contact_date) as at
--           from public.crm_contact_log
--            where contact_type <> 'note' and contact_date <= now()
--            group by coach_id) t on t.coach_id = c.id;
--
-- ROLLBACK: the file of the same name, suffix .rollback.sql, in rollbacks/.
-- VERIFY: select 1 where not exists (select 1 from public.crm_coaches c
-- VERIFY:   join public.crm_contact_log l on l.coach_id = c.id
-- VERIFY:  where l.contact_type <> 'note' and l.contact_date <= now()
-- VERIFY:    and (c.last_contacted_at is null
-- VERIFY:         or c.last_contacted_at < l.contact_date
-- VERIFY:         or (c.status = 'new_lead' and c.is_archived is not true)));

SET LOCAL lock_timeout = '3s';

UPDATE public.crm_coaches c
SET last_contacted_at = t.at
FROM (
    SELECT coach_id, max(contact_date) AS at
    FROM public.crm_contact_log
    WHERE contact_type <> 'note' AND contact_date <= now()
    GROUP BY coach_id
) t
WHERE
    t.coach_id = c.id
    AND (c.last_contacted_at IS NULL OR c.last_contacted_at < t.at);

UPDATE public.crm_coaches c
SET
    status = 'contacted',
    next_follow_up_at = coalesce(c.next_follow_up_at, t.at + interval '3 days')
FROM (
    SELECT coach_id, max(contact_date) AS at
    FROM public.crm_contact_log
    WHERE contact_type <> 'note' AND contact_date <= now()
    GROUP BY coach_id
) t
WHERE
    t.coach_id = c.id
    AND c.status = 'new_lead'
    AND c.is_archived IS NOT TRUE;

-- changed_at defaults to now(), the start of this transaction, so this matches
-- only the rows the statement above just wrote.
UPDATE public.crm_stage_transitions s
SET source = 'backfill', changed_at = f.first_at
FROM (
    SELECT coach_id, min(contact_date) AS first_at
    FROM public.crm_contact_log
    WHERE contact_type <> 'note' AND contact_date <= now()
    GROUP BY coach_id
) f
WHERE
    f.coach_id = s.coach_id
    AND s.source = 'app'
    AND s.from_status = 'new_lead'
    AND s.to_status = 'contacted'
    AND s.changed_at = now();
