/**
 * Daily demo login restore and demo team refresh — GET /api/cron/golf-demo-refresh.
 *
 * Login restore. The shared demo login is the same for every visitor, so one visitor who
 * changes its password or email (Settings, or the browser console) would lock
 * the demo for everyone. Every run puts both back to the configured values
 * (DEMO_COACH_EMAIL / DEMO_COACH_PASSWORD).
 *
 * It first signs in with the configured values. When that works nothing was changed and nothing is written: a restore
 * that rewrites the same password still runs Supabase's password rule, and a configured password older than the rule
 * (lower, upper, digit and symbol) failed every night (2026-12-10 and 2026-12-11) although the login was intact. Only a
 * login that no longer signs in is rewritten, and a configured password the rule refuses is then reported by name, with
 * the email still restored on its own.
 *
 * Team refresh, after the restore. Regenerates the demo team (DEMO_TEAM_ID, nothing else) for today in the team's zone and
 * writes the difference (`src/lib/golf/demo/refresh.ts`), so the demo looks alive on any day. A row the generator did not
 * write is never touched. The switch is the first run: while the generator's ledger is empty (nobody has run
 * `npm run golf:demo:refresh -- --apply` against this database yet) the run reads the ledger, writes nothing and answers ok
 * with `skipped`. A refresh that throws, or a team that fails the coverage check afterwards, is logged and answers 500 so
 * the jobs board shows it; the login restore has already happened by then.
 *
 * Auth: Vercel Cron sends `Authorization: Bearer ${CRON_SECRET}`.
 * Schedule: `35 9 * * *` (vercel.json).
 */
import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createAdminClient } from '@/lib/supabase/admin';
import { recordJobRun } from '@/lib/admin/job-log';
import { requireCronAuth } from '@/lib/cron/auth';
import { logServerError, logServerEvent } from '@/lib/server-error-logger';
import { describeError } from '@/lib/utils/describe-error';
import { getDemoCoachCredentials } from '@/lib/demo/config.server';
import { demoTeamHasBeenWritten, refreshDemoTeam } from '@/lib/golf/demo/refresh';
import { tryGetPublishableKey } from '@/lib/supabase/keys.mjs';

export const runtime = 'nodejs';
export const maxDuration = 300;
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const unauthorized = requireCronAuth(req);
  if (unauthorized) return unauthorized;

  return recordJobRun('golf-demo-refresh', async () => {
    await restoreDemoLogin();
    return refreshTeam();
  });
}

async function refreshTeam(): Promise<NextResponse> {
  try {
    const client = createAdminClient();
    if (!(await demoTeamHasBeenWritten(client))) return NextResponse.json({ ok: true, skipped: 'waiting for the first run' });

    const lines: string[] = [];
    const report = await refreshDemoTeam(client, {
      apply: true,
      demoCoachEmail: process.env.DEMO_COACH_EMAIL ?? null,
      log: (line) => lines.push(line),
    });
    const tables = report.result?.tables ?? [];
    const summary = {
      today: report.today,
      upserted: tables.reduce((n, t) => n + t.upserted, 0),
      removed: tables.reduce((n, t) => n + t.removed, 0),
      skipped_not_generated: tables.reduce((n, t) => n + t.skipped.length, 0),
      rounds_finished: report.result?.roundsFinished ?? 0,
      check_errors: report.written?.errors ?? 0,
      check_warnings: report.written?.warnings ?? 0,
    };
    const failing = (report.written?.checks ?? []).filter((c) => !c.ok).map((c) => `${c.id}: ${c.detail}`);
    const context = { action: 'cron.golf-demo-refresh', source: 'cron' as const, metadata: { ...summary, log: lines.slice(0, 40), failing: failing.slice(0, 20) } };

    if (summary.check_errors > 0) {
      const error = `The demo team fails ${summary.check_errors} coverage checks after the refresh: ${failing.slice(0, 5).join('; ')}`;
      await logServerError(`[golf-demo-refresh] ${error}`, context);
      return NextResponse.json({ ok: false, error, ...summary }, { status: 500 });
    }
    await logServerEvent(`Demo team refreshed for ${report.today}`, { ...context, skipSentry: true }, 'info');
    return NextResponse.json({ ok: true, ...summary });
  } catch (err) {
    const error = `Demo team refresh failed: ${describeError(err)}`;
    await logServerError(`[golf-demo-refresh] ${error}`, { action: 'cron.golf-demo-refresh' });
    return NextResponse.json({ ok: false, error }, { status: 500 });
  }
}

async function restoreDemoLogin(): Promise<void> {
  const creds = getDemoCoachCredentials();
  if (!creds) return;
  try {
    if (await signsIn(creds)) return;
    const admin = createAdminClient();
    const { data: row, error } = await admin.from('users').select('id').eq('email', creds.email.toLowerCase()).maybeSingle();
    if (error || !row) {
      // Not found means the demo login's email was changed (a visitor confirmed a new address): say so, someone must
      // put it back by hand, because the demo is locked for everyone until then.
      await logServerError(
        error ? `[golf-demo-refresh] demo login lookup failed: ${describeError(error)}` : '[golf-demo-refresh] demo login not found by its configured email; its email may have been changed',
        { action: 'cron.golf-demo-refresh' },
      );
      return;
    }
    const { error: updateError } = await admin.auth.admin.updateUserById(row.id, { email: creds.email, password: creds.password });
    if (!updateError) return;
    if (isWeakPassword(updateError)) {
      // The configured password itself is refused, so no run can restore it: put the email back on its own and name the
      // setting to change.
      await admin.auth.admin.updateUserById(row.id, { email: creds.email });
      await logServerError(
        '[golf-demo-refresh] the demo login no longer signs in, and DEMO_COACH_PASSWORD fails the Supabase password rule (it needs a lowercase letter, an uppercase letter, a digit and a symbol), so it cannot be restored. Set a password that meets the rule in DEMO_COACH_PASSWORD.',
        { action: 'cron.golf-demo-refresh' },
      );
      return;
    }
    await logServerError(`[golf-demo-refresh] demo login restore failed: ${describeError(updateError)}`, { action: 'cron.golf-demo-refresh' });
  } catch (err) {
    await logServerError(`[golf-demo-refresh] demo login restore threw: ${describeError(err)}`, { action: 'cron.golf-demo-refresh' });
  }
}

/**
 * True when the configured email and password still sign in, which means neither was changed. The session it opens is
 * this one request's: nothing stores it, and it is signed out at once (scope local, so visitors in the demo keep theirs).
 * False on any failure, which sends the run on to the restore.
 */
async function signsIn(creds: { email: string; password: string }): Promise<boolean> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const { key } = tryGetPublishableKey();
  if (!url || !key) return false;
  try {
    const client = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
    const { data, error } = await client.auth.signInWithPassword(creds);
    if (error || !data.session) return false;
    await client.auth.signOut({ scope: 'local' }).catch(() => undefined);
    return true;
  } catch {
    return false;
  }
}

/** Supabase Auth's refusal of a password that fails the project's password rule. */
function isWeakPassword(error: { code?: string; message?: string }): boolean {
  return error.code === 'weak_password' || /password should (contain|be)/i.test(error.message ?? '');
}
