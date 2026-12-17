/**
 * CoachHelm Ask digests — GET/POST /api/cron/coachhelm-ask-digest (vercel.json "50 * * * *", hourly).
 *
 * After a tournament or a qualifier finishes, each coach on the team's staff gets a short digest at the top of Ask; each line opens Ask
 * with a prefilled question. The run itself is `runAskDigest` (src/lib/coachhelm/v3/ask-digest/run.ts); this route binds what it needs:
 *   - the service-role client (no session in a cron);
 *   - the screens' loaders as its sources (src/clubhouse/data/ask-digest.ts), so a digest's figure is the screen's number;
 *   - the Message Batches client (the model only words the lines; null without ANTHROPIC_API_KEY, and every digest keeps its template);
 *   - who has allowed CoachHelm to use Anthropic: a digest is worded by the model only when its coach and every player it names
 *     said yes (5.1.2(i)); otherwise it keeps the template, which never leaves Helm;
 *   - the app's push path, as a CoachHelm notification, so the coach's own CoachHelm push setting and quiet mode apply. Push is also off
 *     per team until `golf_team_coachhelm_settings.preferences.ask_digest_push` is set to true.
 *
 * Until the held migration 20261211150000 is applied the run reads the table as not there and returns 200 having done nothing.
 *
 * Cost cap: `COACHHELM_ASK_DIGEST_DAILY_USD` (default $1.00 when unset, empty or not a number; 0 turns the wording off) a day for the model's wording, all teams together; past it a digest keeps
 * the template's words. The summary and every log line carry counts and codes only: no prompt, answer, name or figure.
 *
 * Auth: Vercel Cron sends Authorization: Bearer ${CRON_SECRET}.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { logServerError } from '@/lib/server-error-logger';
import { requireCronAuth } from '@/lib/cron/auth';
import { recordJobRun } from '@/lib/admin/job-log';
import { sendPushNotification } from '@/lib/notifications/push';
import { parseDailyCapUsd, runAskDigest } from '@/lib/coachhelm/v3/ask-digest/run';
import { anthropicDigestBatchClient } from '@/lib/coachhelm/v3/ask-digest/batch';
import { askDigestSources } from '@/clubhouse/data/ask-digest';
import { readCoachesAiConsent, readPlayersAiConsent } from '@/lib/coachhelm/ai-consent-admin';

export const runtime = 'nodejs';
export const maxDuration = 300;
export const dynamic = 'force-dynamic';

const JOB = 'coachhelm-ask-digest';


export async function GET(req: NextRequest) {
  const unauthorized = requireCronAuth(req);
  if (unauthorized) return unauthorized;
  return recordJobRun(JOB, () => handle());
}

export async function POST(req: NextRequest) {
  const unauthorized = requireCronAuth(req);
  if (unauthorized) return unauthorized;
  return recordJobRun(JOB, () => handle());
}

async function handle(): Promise<NextResponse> {
  const startedAt = Date.now();
  const sb = createAdminClient();
  const summary = await runAskDigest({
    sb,
    now: new Date(),
    sources: askDigestSources(sb),
    batch: anthropicDigestBatchClient(),
    dailyCapUsd: parseDailyCapUsd(process.env.COACHHELM_ASK_DIGEST_DAILY_USD),
    consent: {
      coaches: (ids) => readCoachesAiConsent(ids, sb),
      players: (ids) => readPlayersAiConsent(ids, sb),
    },
    push: async (userId, message) => {
      await sendPushNotification('coachhelm_insight', userId, { ...message, audience: 'coach', category: 'ask_digest' });
    },
    fault: async (step, code) => {
      await logServerError(`coachhelm-ask-digest: ${step} failed (${code ?? 'no code'})`, { action: 'cron.coachhelm-ask-digest', source: 'cron', feature: 'coachhelm_ai_engine' });
    },
  });
  return NextResponse.json({ ...summary, duration_ms: Date.now() - startedAt });
}
