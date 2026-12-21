-- Rollback for 20261221230100_crm_contact_log_touch_backfill.sql.
--
-- Returns the coaches this backfill moved (stage history source 'backfill') to
-- new_lead when nothing has moved them since, and removes that history. The
-- last_contacted_at dates are left: they are the true date of the logged
-- contact, and the older values were not kept.

SET LOCAL lock_timeout = '3s';

UPDATE public.crm_coaches c
   SET status = 'new_lead',
       -- Only the date the backfill set; one that someone changed stays.
       next_follow_up_at = CASE WHEN c.next_follow_up_at = c.last_contacted_at + interval '3 days'
                                THEN NULL ELSE c.next_follow_up_at END
  FROM public.crm_stage_transitions s
 WHERE s.coach_id = c.id
   AND s.source = 'backfill'
   AND s.to_status = 'contacted'
   AND c.status = 'contacted'
   AND NOT EXISTS (SELECT 1 FROM public.crm_stage_transitions later
                    WHERE later.coach_id = c.id AND later.source = 'app'
                      AND later.changed_at > s.changed_at);

DELETE FROM public.crm_stage_transitions
 WHERE (source = 'backfill' AND from_status = 'new_lead' AND to_status = 'contacted')
    OR (source = 'app' AND from_status = 'contacted' AND to_status = 'new_lead' AND changed_at = now());
