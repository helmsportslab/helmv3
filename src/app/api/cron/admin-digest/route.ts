import { NextResponse, type NextRequest } from 'next/server';
import { requireCronAuth } from '@/lib/cron/auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { logServerError } from '@/lib/server-error-logger';
import { recordJobRun } from '@/lib/admin/job-log';
import type { WaitingKind } from '@/lib/crm/activity-model';
import { loadWaiting } from '@/lib/crm/load-activity';
import { describeError } from '@/lib/utils/describe-error';
import { fetchSentryIssues } from '@/lib/admin/sentry-api';
import { fetchTriageQueue, groupAppErrorEvents, type AppTriageEventRow } from '@/lib/admin/data/triage';
import { buildDigestEmail, type DigestData } from '@/lib/admin/digest/build-digest';
import { sendOpsDigest } from '@/lib/admin/digest/transport';
import { digestRunOutcome } from '@/lib/admin/digest/outcome';
import { CRON_REGISTRY, classifyCronStatus } from '@/lib/admin/cron-registry';
import { fetchDeployFreshness } from '@/lib/admin/deploy-freshness';
import { loadBridgeGraph } from '@/lib/admin/clubhouse/graph-server';
import { readLiveSnapshot } from '@/lib/admin/clubhouse/live';
import { clubhouseDigest, type ClubhouseDigest } from '@/lib/admin/clubhouse/pulse';

export const runtime = 'nodejs';
export const maxDuration = 120;
export const dynamic = 'force-dynamic';

/**
 * "What shipped yesterday" for Cup of Helm.
 *
 * FAIL-SOFT, and the distinction matters: this returns `undefined` when we
 * could not ask GitHub (no token, network error, non-200) and `[]` only when
 * GitHub answered and nothing had merged. The email renders those two states
 * with different words — "unknown" vs "nothing merged" — because telling the
 * owner nothing shipped when we simply failed to look is the same class of lie
 * as a zeroed dashboard on a failed query.
 *
 * Unauthenticated GitHub search is rate-limited to ~10 req/min per IP, which is
 * fine for one daily call, so a missing token degrades rather than breaks.
 */
async function fetchShippedYesterday(): Promise<Array<{ title: string; number: number }> | undefined> {
  const since = new Date(Date.now() - 86400_000).toISOString().slice(0, 10);
  const url =
    `https://api.github.com/search/issues?q=repo:njrini99-code/helmv3+is:pr+is:merged+merged:%3E=${since}` +
    `&sort=updated&order=desc&per_page=20`;
  try {
    const res = await fetch(url, {
      headers: {
        Accept: 'application/vnd.github+json',
        ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}),
      },
      // Never let a slow GitHub hold the whole cron open.
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return undefined;
    const json = (await res.json()) as { items?: Array<{ title?: unknown; number?: unknown }> };
    if (!Array.isArray(json.items)) return undefined;
    return json.items
      .filter((i) => typeof i.title === 'string' && typeof i.number === 'number')
      .map((i) => ({ title: i.title as string, number: i.number as number }));
  } catch {
    return undefined;
  }
}

/**
 * The Clubhouse section (Bridge plan §10), from the same snapshot Pulse reads, so the email and the screen agree.
 * Fail-soft: a read that throws leaves the section undefined, which the email says as "could not check".
 */
async function readClubhouseDigest(now: number): Promise<ClubhouseDigest | undefined> {
  try {
    const graph = loadBridgeGraph();
    if (!graph) return undefined;
    const s = await readLiveSnapshot(graph, now);
    return clubhouseDigest({ state: s.state, graph, dayRows: s.dayRows, alerts: s.alerts, pipe: s.pipe, release: s.release, driftCount: s.drift.length, notes: s.notes });
  } catch (error) {
    void logServerError('[admin-digest] Clubhouse section failed', { action: 'admin-digest.clubhouse', metadata: { error: error instanceof Error ? error.message : String(error) } });
    return undefined;
  }
}

export async function GET(req: NextRequest) {
  // Shared, constant-time CRON_SECRET check (src/lib/cron/auth.ts). Replaces an
  // inline `!==`, which short-circuits on the first differing byte and so leaks
  // a prefix-match timing oracle. Fail-closed behaviour on an unset secret is
  // unchanged; the 401 body is now JSON `{"error":"Unauthorized"}`.
  const unauthorized = requireCronAuth(req);
  if (unauthorized) return unauthorized;

  return recordJobRun('admin-digest', async () => {
    const admin = createAdminClient();
    const ago24h = new Date(Date.now() - 86400_000).toISOString();
    const now = new Date();
    const in24h = new Date(Date.now() + 86400_000).toISOString();

    const [
      errors24h,
      signups,
      golf,
      baseball,
      lifts,
      integrityFails,
      jobRows,
      regressed,
      triage,
      demoNew,
      crmWaiting,
      tasksDue,
    ] = await Promise.all([
        admin
          .from('admin_events')
          .select(
            'id, title, message, severity, sport, fingerprint, user_id, user_email, url, created_at, source, feature, stack_trace, metadata',
          )
          .eq('event_type', 'error')
          .eq('resolved', false)
          .gte('created_at', ago24h)
          .neq('severity', 'info')
          .order('created_at', { ascending: false })
          .limit(500),
        admin.from('users').select('email, role').gte('created_at', ago24h).limit(50),
        admin.from('golf_rounds').select('id', { count: 'exact', head: true }).gte('created_at', ago24h),
        admin.from('baseball_games').select('id', { count: 'exact', head: true }).gte('created_at', ago24h),
        admin.from('helm_lifting_sessions').select('id', { count: 'exact', head: true }).gte('created_at', ago24h),
        admin.from('admin_events').select('title')
          .eq('source', 'integrity').eq('severity', 'error').gte('created_at', ago24h).limit(10),
        admin.from('background_job_logs').select('job_type, status, started_at')
          .order('started_at', { ascending: false }).limit(300),
        fetchSentryIssues({ query: 'is:regressed', limit: 25 }),
        fetchTriageQueue(),
        admin.from('demo_requests').select('id', { count: 'exact', head: true }).gte('created_at', ago24h),
        // The people the CRM's Inbox lists, by its own rule, so this email and
        // that screen agree. Null when it could not be read.
        loadWaiting(admin).catch(async (error: unknown) => {
          await logServerError(`admin-digest could not read who is waiting: ${describeError(error)}`, { action: 'cron.admin-digest', source: 'cron' });
          return null;
        }),
        // CRM follow-ups due inside the next 24h, plus anything already past
        // due. Undated tasks are excluded: without a due date there is nothing
        // to say it belongs in *this* morning's briefing.
        admin
          .from('crm_tasks')
          .select('title, due_at')
          .in('status', ['pending', 'in_progress'])
          .not('due_at', 'is', null)
          .lte('due_at', in24h)
          .order('due_at', { ascending: true })
          .limit(5),
      ]);

    // Outside the Promise.all above so a GitHub hiccup cannot reject the batch.
    const shippedYesterday = await fetchShippedYesterday();

    // How far production is from `main`. Kept outside the batch for the same
    // reason as the GitHub read above, and fail-soft to an `unknown` state.
    const deploy = await fetchDeployFreshness(now);

    const latestByJob = new Map<string, { started_at: string; status: string }>();
    for (const row of (jobRows.data ?? []) as Array<{ job_type: string; status: string; started_at: string }>) {
      if (!latestByJob.has(row.job_type)) latestByJob.set(row.job_type, row);
    }
    const waitingFor = (kind: WaitingKind) => (crmWaiting ?? []).filter((w) => w.kind === kind);
    const demoWaiting = waitingFor('request');
    const repliesWaiting = waitingFor('reply');

    /**
     * Inbound coach mail. `null` on a failed read, never `{unanswered: 0}` — a
     * zero here would tell the owner no coach is waiting, which is a claim we
     * cannot make when the query itself failed.
     */
    const coachMail: DigestData['coachMail'] = crmWaiting === null
      ? null
      : {
          unanswered: repliesWaiting.length,
          recent: repliesWaiting.slice(0, 5).map((r) => ({
            from: r.name ?? r.email,
            subject: r.subject ?? '(no subject)',
            ageHours: Math.max(0, (now.getTime() - Date.parse(r.at)) / 3_600_000),
          })),
        };

    // Oldest first: the longest wait is the one to open first.
    const waiting = demoWaiting.slice(-5).reverse().map((r) => ({
      name: r.name,
      organization: r.school,
      email: r.email,
      waitingDays: Math.max(0, Math.round((now.getTime() - Date.parse(r.at)) / 86400_000)),
    }));

    const openTasks = ((tasksDue.data ?? []) as Array<{ title: string | null; due_at: string | null }>).map((r) => {
      const due = r.due_at ? new Date(r.due_at) : null;
      return {
        title: r.title ?? 'Untitled task',
        dueLabel: due ? due.toISOString().slice(0, 10) : 'no date',
        overdue: due ? due.getTime() < now.getTime() : false,
      };
    });

    const reds: string[] = [
      // First, deliberately: if production is not running `main`, every error
      // below may already be fixed. That reframing has to come before the list
      // it reframes — on 2026-07-30 three of four open "production bug" issues
      // were already-repaired code sitting in an undeployed `main`.
      ...(deploy.red ? [deploy.red] : []),
      // A lead awaiting reply is the most actionable item in the whole digest —
      // it stays red until a personal answer is on record in the CRM.
      ...(crmWaiting === null ? ['Could not check who is waiting in the CRM'] : []),
      ...(demoWaiting.length > 0
        ? [`${demoWaiting.length} demo request${demoWaiting.length === 1 ? '' : 's'} awaiting reply`]
        : []),
      // A coach who wrote in and got no answer is a person waiting on a person.
      ...(coachMail && coachMail.unanswered > 0
        ? [`${coachMail.unanswered} unanswered coach repl${coachMail.unanswered === 1 ? 'y' : 'ies'} in the CRM inbox`]
        : []),
      ...(() => {
        const overdue = openTasks.filter((t) => t.overdue).length;
        return overdue > 0 ? [`${overdue} CRM follow-up${overdue === 1 ? '' : 's'} past due`] : [];
      })(),
      ...((integrityFails.data ?? []) as Array<{ title: string }>).map((r) => r.title),
      ...CRON_REGISTRY
        .filter((e) => e.jobType !== 'admin-digest')
        .map((e) => ({ e, status: classifyCronStatus(e, latestByJob.get(e.jobType) ?? null, now) }))
        .filter(({ status }) => status === 'overdue' || status === 'failed')
        .map(({ e, status }) => `cron ${status}: ${e.jobType}`),
    ];
    const appErrorGroups24h = groupAppErrorEvents((errors24h.data ?? []) as unknown as AppTriageEventRow[]);
    // The digest names what the Errors tab shows by default — actionable
    // incidents — and only counts the rest. Until 2026-09-02 every group was
    // listed, so the morning email led with three WebKit "Load failed" rows
    // (a phone's POST never leaving the device) and a handled "continuing
    // without shot drivers" warning, while saying "0 critical" underneath.
    const namedIncidents = appErrorGroups24h.filter((i) => i.actionable && i.klass !== 'degradation');
    const degradedCount = appErrorGroups24h.filter((i) => i.actionable && i.klass === 'degradation').length;
    const quietCount = appErrorGroups24h.length - namedIncidents.length - degradedCount;

    const data: DigestData = {
      generatedAt: now.toISOString(),
      errors24h: {
        total: namedIncidents.length,
        critical: namedIncidents.filter((i) => i.severity === 'critical').length,
        topIncidents: namedIncidents.slice(0, 5).map((i) => ({
          title: i.title, occurrences: i.occurrences, affectedUsers: i.affectedUsers,
        })),
        degraded: degradedCount,
        quiet: quietCount,
      },
      sentry: {
        unresolved: triage.sentry.status === 'ok' ? (triage.sentry.data?.length ?? 0) : null,
        regressed: regressed.status === 'ok' ? (regressed.data?.length ?? 0) : null,
      },
      signups24h: ((signups.data ?? []) as Array<{ email: string; role: string }>),
      demoRequests: { new24h: demoNew.count ?? 0, pendingTotal: demoWaiting.length, waiting },
      coachMail,
      openTasks,
      activity24h: {
        golfRounds: golf.count ?? 0,
        baseballGames: baseball.count ?? 0,
        liftSessions: lifts.count ?? 0,
      },
      reds,
      shippedYesterday,
      deploy: { state: deploy.state, summary: deploy.summary },
      clubhouse: await readClubhouseDigest(now.getTime()),
    };
    // R-09 is the one Clubhouse rule that needs the owner today: a silent pipe
    // makes every other all-clear untrusted. Digest only, no push (D10).
    if (data.clubhouse?.alerts.some((a) => a.rule === 'R-09')) reds.push('Clubhouse signal pipe is silent (R-09): every Clubhouse all-clear is untrusted');

    const result = await sendOpsDigest(buildDigestEmail(data));
    if (!result.sent && !result.skipped) {
      // A real send failure (not "ops transport unconfigured" — that's
      // skipped=true and expected in dev/preview).
      await logServerError(
        `admin-digest send failed: ${result.reason ?? 'unknown'}`,
        { action: 'cron.admin-digest', source: 'cron' },
        'error',
      );
    }

    // Record WHICH message went WHERE, not just that something was sent.
    //
    // `{ sent: true }` alone is unfalsifiable from the outside: when the
    // briefing appears not to arrive, the log cannot distinguish "never sent"
    // from "sent to an address you weren't reading" (2026-08-04). The answer
    // lives on this run's background_job_logs heartbeat: recordJobRun keeps
    // the response's top-level scalars, so recipients go out as one string.
    // It used to be a logServerEvent success line, which put a daily
    // event_type='error' row in the Bridge (b07625a4) for a send that worked.
    return NextResponse.json({ ok: true, ...digestRunOutcome(result), reds: reds.length });
  });
}
