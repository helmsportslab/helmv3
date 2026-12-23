/**
 * Log-retention cron — GET /api/cron/log-retention
 *
 * Ships in the SAME wave as the new background_job_logs write volume (W11
 * risk #8 rule: retention lands alongside the write path it's bounding, not
 * after the table has already grown unbounded).
 *
 * Retention policy — the WHOLE policy lives here, in one place, as of the
 * 2026-09-06 cron consolidation (see the pg_cron migration below):
 *   - admin_events / error_logs: info/warning rows older than 90d via THIS
 *     route, error/critical rows older than 13mo via THIS route (13mo is the
 *     forensic window — long enough to span a fiscal-year-over-year
 *     comparison).
 *   - admin_analytics_events: ALL rows older than 180d via THIS route (added
 *     2026-09-06 — previously only pg_cron purged this table; see below).
 *   - background_job_logs: all rows older than 90d via THIS route (cron
 *     outcomes are operational, not forensic).
 *   - pg_cron (`purge-admin-event-telemetry`, `10 4 * * *`, production-only,
 *     see `supabase/migrations/20260906120000_narrow_admin_event_purge_pg_cron.sql`,
 *     applied in production — ledger-verified 2026-09-22, see HELD.md)
 *     is a REDUNDANT FLOOR, info/warning `admin_events` only, 180d — a
 *     backstop for if this route stops running, not a second policy. It no
 *     longer touches `admin_analytics_events`, which this route now owns
 *     exclusively, and it never touches error/critical `admin_events` (this
 *     route's 13mo window for those is intentionally longer than the floor).
 *
 * Bounded-batch delete: each purge selects up to BATCH rows (oldest first),
 * deletes them, and repeats up to MAX_BATCHES times per call — so a 90k-row
 * backlog never issues one long-locking DELETE against a shared prod table.
 * A backlog larger than BATCH * MAX_BATCHES per policy drains over
 * subsequent nightly runs rather than blowing the function's maxDuration.
 *
 * It also finishes clearing deleted accounts out of our own logs, counts what
 * outside companies still have to delete (`account_deletion_requests`) and warns
 * a week before anything is due.
 *
 * Auth: Vercel Cron sends `Authorization: Bearer ${CRON_SECRET}`.
 * Schedule: `30 7 * * *` (see vercel.json) — 30 minutes after integrity-check.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { recordJobRun } from '@/lib/admin/job-log';
import { SELFHEAL_CLOSE_JOB_TYPE } from '@/lib/admin/selfheal-registry';
import { archiveKnownResolvedIncidents } from '@/lib/admin/incident-resolver';
import { autoResolveFixedIncidents, type AutoResolveResult } from '@/lib/admin/auto-resolve';
import type { Database } from '@/lib/types/database';
import { requireCronAuth } from '@/lib/cron/auth';
import { logServerError, logServerException } from '@/lib/server-error-logger';

export const runtime = 'nodejs';
export const maxDuration = 300;
export const dynamic = 'force-dynamic';

/**
 * BATCH must not exceed PostgREST's per-request row cap (1,000). At the old
 * 5,000 the cap silently truncated every page to 1,000, which is < BATCH, so
 * `purgeBatch` read that as "short page = backlog drained" and returned after
 * one pass — capping the purge at 1,000 rows/run instead of the intended
 * 100k. MAX_BATCHES is raised to keep that documented 100k/run ceiling.
 */
const BATCH = 1000;
const MAX_BATCHES = 100;
/**
 * Ceiling on ids per `.in('id', [...])` delete. PostgREST filters live in the
 * query string (~39 bytes per uuid) and Supabase's edge rejects an over-long
 * URI before Postgres sees it — measured on this project 2026-07-31, 584 ids
 * (~22.8 KB) is the last size that works and 585 returns a bare
 * `400 Bad Request`. A full 1,000-id page would be ~39 KB, so every delete
 * MUST be chunked. This is the same defect that had been failing Rule C of
 * auto-resolve nightly (see ID_CHUNK_SIZE in src/lib/admin/auto-resolve.ts);
 * here it was merely unfired, because so few rows were ever purge-eligible
 * in one night.
 */
const DELETE_CHUNK_SIZE = 200;

type AdminClient = ReturnType<typeof createAdminClient>;
type AdminEventSeverity = Database['public']['Enums']['admin_event_severity'];

/**
 * Bounded-batch delete: repeatedly selects up to BATCH victim ids (via
 * `fetchPage`, which the caller re-issues each iteration — already-deleted
 * rows naturally fall out of the next page) and deletes them (via
 * `deletePage`), until a short page signals the backlog is drained or
 * MAX_BATCHES is hit for this run.
 */
async function purgeBatch(
  fetchPage: () => PromiseLike<{ data: Array<{ id: string }> | null; error: { message: string } | null }>,
  deletePage: (ids: string[]) => PromiseLike<{ error: { message: string } | null }>,
): Promise<number> {
  let deleted = 0;
  for (let i = 0; i < MAX_BATCHES; i++) {
    const { data, error } = await fetchPage();
    if (error) throw new Error(error.message);
    const ids = (data ?? []).map((row) => row.id);
    if (ids.length === 0) return deleted;
    // Chunked: a whole page of ids in one `.in()` overflows the request URI
    // and fails with `400 Bad Request`. See DELETE_CHUNK_SIZE.
    for (let j = 0; j < ids.length; j += DELETE_CHUNK_SIZE) {
      const { error: deleteError } = await deletePage(ids.slice(j, j + DELETE_CHUNK_SIZE));
      if (deleteError) throw new Error(deleteError.message);
    }
    deleted += ids.length;
    if (ids.length < BATCH) return deleted;
  }
  return deleted;
}

/**
 * One severity at a time (#2966). `severity IN (info, warning)` ordered by `created_at` can't use
 * `idx_admin_events_severity_created` in order, so Postgres walked `idx_admin_events_created` from the oldest row and
 * threw away every error row on the way: 10.5 s and 84,725 rows removed by filter for a page of 14 (EXPLAIN ANALYZE,
 * production, 2026-12-12). With one severity the same read is an index range: 62 ms.
 */
async function purgeAdminEvents(admin: AdminClient, severities: AdminEventSeverity[], before: string): Promise<number> {
  let deleted = 0;
  for (const severity of severities) {
    deleted += await purgeBatch(
      () =>
        admin
          .from('admin_events')
          .select('id')
          .eq('severity', severity)
          .lt('created_at', before)
          .order('created_at', { ascending: true })
          .limit(BATCH),
      (ids) => admin.from('admin_events').delete().in('id', ids),
    );
  }
  return deleted;
}

/**
 * error_logs ages out on `created_at`, not `timestamp`. Only `created_at` is
 * indexed (`idx_error_logs_created`, `idx_error_logs_created_severity`); the
 * old `"timestamp"` filter and sort scanned the whole table (97k rows, 219 MB
 * on 2026-10-23) on every page, 2.5 s each with a severity filter (Sentry
 * JAVASCRIPT-NEXTJS-16Y, queryid -2342059117947792593) and 0.9 s without.
 * The two columns agree on age: on 2026-10-23 neither held a NULL and the
 * same rows were older than 90 days by either (20 of 97k differ by more than
 * an hour). Both are nullable with DEFAULT now(); no writer sets
 * `created_at`, so it always takes the default. A NULL row would never age
 * out on either column. `created_at` is also the honest age: when the row
 * was stored, not the time a client reported.
 */
const ERROR_LOGS_AGE_COLUMN = 'created_at';

function purgeErrorLogsBySeverity(admin: AdminClient, severities: string[], before: string): Promise<number> {
  return purgeBatch(
    () =>
      admin
        .from('error_logs')
        .select('id')
        .in('severity', severities)
        .lt(ERROR_LOGS_AGE_COLUMN, before)
        .order(ERROR_LOGS_AGE_COLUMN, { ascending: true })
        .limit(BATCH),
    (ids) => admin.from('error_logs').delete().in('id', ids),
  );
}

function purgeErrorLogsBefore(admin: AdminClient, before: string): Promise<number> {
  return purgeBatch(
    () =>
      admin
        .from('error_logs')
        .select('id')
        .lt(ERROR_LOGS_AGE_COLUMN, before)
        .order(ERROR_LOGS_AGE_COLUMN, { ascending: true })
        .limit(BATCH),
    (ids) => admin.from('error_logs').delete().in('id', ids),
  );
}

/**
 * Purges `admin_analytics_events` older than `before`. Added 2026-09-06
 * (cron consolidation): this table used to be purged ONLY by the pg_cron job
 * `purge-admin-event-telemetry`, which had no batching, no counter surfaced
 * to `background_job_logs`, and ran on a schedule outside application code's
 * visibility. The pg_cron job is narrowed (see the sibling migration) to
 * stop touching this table so there is exactly one owner of its retention.
 * No severity column on this table — every row purges on age alone.
 */
function purgeAdminAnalyticsEventsBefore(admin: AdminClient, before: string): Promise<number> {
  return purgeBatch(
    () =>
      admin
        .from('admin_analytics_events')
        .select('id')
        .lt('created_at', before)
        .order('created_at', { ascending: true })
        .limit(BATCH),
    (ids) => admin.from('admin_analytics_events').delete().in('id', ids),
  );
}

function purgeJobLogsBefore(admin: AdminClient, before: string): Promise<number> {
  return purgeBatch(
    () =>
      admin
        .from('background_job_logs')
        .select('id')
        .lt('started_at', before)
        .order('started_at', { ascending: true })
        .limit(BATCH),
    (ids) => admin.from('background_job_logs').delete().in('id', ids),
  );
}

/**
 * Fail-soft wrapper — an auto-resolve bug/outage must never fail the retention
 * cron's own purge work. Failure is logged, not thrown.
 *
 * WHY THE INNER `recordJobRun`. Auto-resolution IS the self-healing loop's
 * CLOSE stage, and it used to have no heartbeat of its own: `SELFHEAL_STAGES`
 * read `log-retention`'s. But this function exists precisely to let
 * auto-resolve fail while retention carries on, so the route still returned
 * 200 and recorded `log-retention` = 'completed' — and the Self-Heal circuit
 * read a closed loop off a heartbeat belonging to different work. Retention
 * succeeding is not evidence about Close.
 *
 * `recordJobRun` writes 'failed' and RETHROWS, so the catch stays OUTSIDE it:
 * the throw is what marks the close run failed, and catching here is what
 * keeps retention independent. Catching inside would write 'completed' and
 * rebuild the same false-green one layer down.
 *
 * No new Vercel schedule — the same nightly invocation now reports two facts
 * instead of one.
 */
async function runAutoResolve(): Promise<AutoResolveResult | { error: string }> {
  try {
    return await recordJobRun(SELFHEAL_CLOSE_JOB_TYPE, () => autoResolveFixedIncidents());
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[log-retention] autoResolveFixedIncidents failed', message);
    // recordJobRun already emits the Sentry Cron Monitor check-in (status
    // 'error') before rethrowing, but that's a monitor alert, not a
    // captured exception — this is the one place the actual error object
    // (message + stack) reaches Sentry/Bridge for this job, since the
    // rethrow is deliberately swallowed here so Close stays independent of
    // Retention (see this function's header comment).
    void logServerException(err, {
      action: 'selfheal.close.autoResolveFixedIncidents',
      featureArea: 'admin',
      source: 'cron',
    }, 'warning');
    return { error: message };
  }
}

/** Start no more clearing after this long; the rest waits for the next night. */
const OWN_LOGS_BUDGET_MS = 120_000;

interface OwnLogsResult {
  ownLogsCleared: number;
  ownLogsFailed: number;
}

/**
 * Deleting an account clears only the log rows tied to it, because finding the
 * rows that hold the email in their details reads both log tables (13 s on
 * production, 2026-12-23). That part is done here, one deleted account at a
 * time. A failure is logged, leaves its request waiting, and never stops the
 * retention work.
 */
async function clearDeletedAccountsFromLogs(admin: AdminClient): Promise<OwnLogsResult> {
  const result: OwnLogsResult = { ownLogsCleared: 0, ownLogsFailed: 0 };
  const failed = (err: unknown) => {
    result.ownLogsFailed++;
    void logServerException(err, {
      action: 'log-retention.clearDeletedAccountsFromLogs',
      featureArea: 'admin',
      source: 'cron',
    }, 'warning');
  };
  const stopAt = Date.now() + OWN_LOGS_BUDGET_MS;
  try {
    const { data, error } = await admin
      .from('account_deletion_requests')
      .select('id')
      .eq('company', 'own_logs')
      .is('done_at', null)
      .order('requested_at', { ascending: true })
      .limit(50);
    if (error) throw new Error(`own log requests not read: ${error.message}`);
    for (const request of data) {
      if (Date.now() >= stopAt) break;
      const { error: clearError } = await admin.rpc('clear_deleted_person_from_logs', { p_request: request.id });
      if (clearError) failed(new Error(`own logs not cleared: ${clearError.message}`));
      else result.ownLogsCleared++;
    }
  } catch (err) {
    failed(err);
  }
  return result;
}

/** Warn this long before a deletion request is due. */
const DELETION_WARNING_MS = 7 * 86400_000;

interface DeletionRequestCounts {
  deletionRequestsWaiting: number;
  deletionRequestsDueSoon: number;
  deletionRequestsOverdue: number;
  deletionRequestsUnread: boolean;
}

async function countDeletionRequests(admin: AdminClient, dueBefore?: string): Promise<number> {
  const waiting = admin
    .from('account_deletion_requests')
    .select('id', { count: 'exact', head: true })
    .is('done_at', null);
  const { count, error } = await (dueBefore ? waiting.lt('due_at', dueBefore) : waiting);
  if (error || count === null) throw new Error(`deletion requests not read: ${error?.message ?? 'no count'}`);
  return count;
}

/**
 * Sentry, Datadog, PostHog and Resend each hold something about a person whose
 * account is gone, and the privacy policy promises it is deleted in 30 days.
 * A person sends those requests; this only makes sure none is forgotten. Our own
 * logs count too, if clearing them has failed for weeks. The
 * warning carries counts, never the email. A failed read is reported as unread,
 * not as zero, and never stops the retention work.
 */
async function checkDeletionRequests(admin: AdminClient): Promise<DeletionRequestCounts> {
  try {
    const now = Date.now();
    const waiting = await countDeletionRequests(admin);
    const overdue = await countDeletionRequests(admin, new Date(now).toISOString());
    const dueInAWeek = await countDeletionRequests(admin, new Date(now + DELETION_WARNING_MS).toISOString());
    if (dueInAWeek > 0) {
      await logServerError(
        `Deletion requests for deleted accounts: ${overdue} overdue, ${dueInAWeek - overdue} due within a week`,
        { action: 'log-retention.checkDeletionRequests', featureArea: 'admin', source: 'cron' },
        overdue > 0 ? 'error' : 'warning',
      );
    }
    return {
      deletionRequestsWaiting: waiting,
      deletionRequestsDueSoon: dueInAWeek - overdue,
      deletionRequestsOverdue: overdue,
      deletionRequestsUnread: false,
    };
  } catch (err) {
    void logServerException(err, {
      action: 'log-retention.checkDeletionRequests',
      featureArea: 'admin',
      source: 'cron',
    }, 'warning');
    return {
      deletionRequestsWaiting: 0,
      deletionRequestsDueSoon: 0,
      deletionRequestsOverdue: 0,
      deletionRequestsUnread: true,
    };
  }
}

export async function GET(req: NextRequest) {
  // Constant-time secret comparison. The inline `!==` this replaces
  // short-circuits at the first differing byte, so response latency leaks a
  // prefix-match oracle against CRON_SECRET. `cronSecretMatches` compares
  // buffer lengths first (timingSafeEqual THROWS on a length mismatch) and
  // still fails closed when the secret is unset.
  const unauthorized = requireCronAuth(req);
  if (unauthorized) return unauthorized;

  return recordJobRun('log-retention', async () => {
    const admin = createAdminClient();
    const ago90d = new Date(Date.now() - 90 * 86400_000).toISOString();
    const ago13mo = new Date(Date.now() - 396 * 86400_000).toISOString();

    const hygiene = await archiveKnownResolvedIncidents();
    const autoResolve = await runAutoResolve();

    const ago180d = new Date(Date.now() - 180 * 86400_000).toISOString();

    let deleted = 0;
    deleted += await purgeAdminEvents(admin, ['info', 'warning'], ago90d);
    deleted += await purgeAdminEvents(admin, ['error', 'critical'], ago13mo);
    deleted += await purgeErrorLogsBySeverity(admin, ['info', 'warning'], ago90d);
    deleted += await purgeErrorLogsBefore(admin, ago13mo);
    deleted += await purgeJobLogsBefore(admin, ago90d);
    // Own counter surfaced separately (not folded into `deleted`) so the
    // 2026-09-06 policy change — this route now owns admin_analytics_events
    // retention, not just pg_cron — is visible in the job result rather than
    // hidden inside one combined number.
    const deletedAnalyticsEvents = await purgeAdminAnalyticsEventsBefore(admin, ago180d);

    // Before the count, so a request finished tonight isn't counted as waiting.
    const ownLogs = await clearDeletedAccountsFromLogs(admin);
    const deletionRequests = await checkDeletionRequests(admin);

    // Flatten the resolution-lifecycle outcome into TOP-LEVEL SCALARS.
    //
    // `recordJobRun`'s `extractOutcomeMetadata` (src/lib/admin/job-log.ts)
    // keeps only top-level string/number/boolean fields and silently drops
    // objects and arrays — so `releaseAutoResolve` below (kept for anyone
    // reading the raw HTTP response) never reaches background_job_logs.metadata,
    // and the cron board would show `completed` regardless of whether the
    // ledger/regression writes actually succeeded. That is the exact shape of
    // invisibility INC-2026-08-27 was about: a discarded reason, not a missing
    // count. See memory/features/admin-platform.md.
    const autoResolveFailed = 'error' in autoResolve;
    const ledger = autoResolveFailed
      ? { recorded: 0, skippedManual: 0, failed: 0, capped: 0, firstError: autoResolve.error }
      : autoResolve.ledger;
    const regressions = autoResolveFailed
      ? { marked: 0, failed: 0, capped: 0, firstError: null }
      : autoResolve.regressions;
    const regressionSkippedReason = autoResolveFailed ? undefined : autoResolve.regressionSkippedReason;

    // DELIBERATELY still 200/`ok: true`, even when ledger or regression writes
    // failed. This route's contract (see purgeBatch above and the sibling
    // event-reminders cron) is that a retryable per-fingerprint failure is not
    // a reason to fail the whole run — recordAutoResolutions/markRegressions
    // already isolate one RPC failure from the rest of the batch, and this
    // pass's misses are simply re-decided next night from fresh occurrence
    // data. `degraded` carries the honest signal instead of the status code.
    //
    // `regressionSkippedReason` counts too: unlike `releaseSkippedReason`
    // (Rule A benignly not firing until a deploy is 24h old),
    // `regressionSkippedReason`'s one assignment site in auto-resolve.ts is a
    // FAILED resolutions read — regression detection never ran, so "nothing
    // regressed" was never established. Reporting that pass as `degraded:
    // false` is exactly the unknown→healthy collapse the OS contract bans;
    // see memory/features/admin-platform.md "A source that could not be read
    // is never reported as zero problems."
    const degraded =
      autoResolveFailed || ledger.failed > 0 || regressions.failed > 0 || regressionSkippedReason !== undefined ||
      deletionRequests.deletionRequestsUnread || ownLogs.ownLogsFailed > 0;

    return NextResponse.json({
      ok: true,
      degraded,
      deleted,
      deletedAnalyticsEvents,
      ...ownLogs,
      ...deletionRequests,
      autoResolved: hygiene.archived,
      buckets: hygiene.buckets,
      releaseAutoResolve: autoResolve,
      ledgerRecorded: ledger.recorded,
      ledgerSkippedManual: ledger.skippedManual,
      ledgerFailed: ledger.failed,
      ledgerCapped: ledger.capped,
      ...(ledger.firstError ? { ledgerFirstError: ledger.firstError } : {}),
      regressionsMarked: regressions.marked,
      regressionsFailed: regressions.failed,
      regressionsCapped: regressions.capped,
      ...(regressions.firstError ? { regressionsFirstError: regressions.firstError } : {}),
      ...(regressionSkippedReason ? { regressionSkippedReason } : {}),
    });
  });
}
