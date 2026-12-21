-- Rollback for 20261221230300_golf_demo_sessions_rescan.sql: puts back the
-- verdict and reason each re-marked visit had, both kept in quality_reason.

SET LOCAL lock_timeout = '3s';

UPDATE public.golf_demo_sessions
   SET traffic_quality = NULLIF(substring(quality_reason from '^rescan_20261221: [a-z0-9_]+ \(was ([a-z_]+): '), 'none'),
       quality_reason = NULLIF(substring(quality_reason from '^rescan_20261221: [a-z0-9_]+ \(was [a-z_]+: (.*)\)$'), '')
 WHERE quality_reason LIKE 'rescan\_20261221: %';
