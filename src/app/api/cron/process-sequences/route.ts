/**
 * Cron handler that processes due email-sequence enrollments.
 *
 * Schedule: NOT registered in vercel.json by design — automated sequence sends
 *           are kept OFF so outreach stays human-triggered (the operator runs
 *           `scripts/crm/process-sequence-batch.mjs` to send the next batch). The
 *           route is fully wired (deliverability headers, suppression gating,
 *           daily cap) so enabling automation is a one-line vercel.json add of a
 *           crons entry for this path. Gated by SEQUENCE_DAILY_CAP (default 50).
 * Auth: requires `Authorization: Bearer ${CRON_SECRET}`. Vercel Cron sends
 *       this header automatically; do not trust `x-vercel-cron` alone since
 *       it is not stripped from inbound external traffic.
 *
 * Per-tick algorithm (see Phase 2 plan):
 *   1. Fetch enrollments where status='active' AND next_send_at <= now()
 *      (limit 100).
 *   2. For each enrollment, in parallel via Promise.allSettled (what they get,
 *      or why they stop, is decided in src/lib/crm/sequence-step.ts):
 *      a. Stop conditions:
 *           - coach in crm_email_suppressions          → stop, 'unsubscribed'
 *           - coach.email_status in ('bounced','complained','unsubscribed')
 *                                                       → stop, 'bounced'
 *      b. Look up the step at current_step (1-indexed: step_order = current_step + 1).
 *           - No more steps → mark completed, stop_reason='sequence_completed'.
 *      c. Otherwise: build the email (template + per-step overrides) with
 *         composeEmail, as every CRM sender does, and send it via Resend.
 *         Insert a contact_log row,
 *         bump current_step, set next_send_at to now()+next_step.delay_hours
 *         OR null when no next step (and mark completed).
 */
import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { logServerError } from '@/lib/server-error-logger';
import { requireCronAuth } from '@/lib/cron/auth';
import { composeEmail } from '@/lib/crm/compose-email';
import { claimEnrollment, ENROLLMENT_COLUMNS, finishSequence, moveOn, nextEmail, sequenceLog, stopInSequence, type Enrollment } from '@/lib/crm/sequence-step';
import { readCrmSettings } from '@/lib/crm/settings';
import { buildUnsubUrl } from '@/lib/crm/unsubscribe-token';
import { buildOutreachExtras } from '@/lib/crm/outreach-headers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const TICK_BATCH_SIZE = 100;

// ============================================================================
// HTTP entry
// ============================================================================
export async function GET(request: Request) {
  const unauthorized = requireCronAuth(request);
  if (unauthorized) return unauthorized;

  try {
    const result = await tick();
    return NextResponse.json({
      ok: true,
      processed_at: new Date().toISOString(),
      ...result,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await logServerError(
      `[cron.process-sequences] unexpected error: ${message}`,
      { action: 'cron.process_sequences', source: 'cron' },
      'error',
    );
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

// ============================================================================
// One tick — fetch due enrollments and process each.
// ============================================================================
async function tick(): Promise<{
  candidates: number;
  sent: number;
  stopped: number;
  completed: number;
  failed: number;
  skipped: number;
  capped?: boolean;
}> {
  const supabase = createAdminClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const client = supabase as any;

  const nowIso = new Date().toISOString();

  // Daily send cap — the "safe" throttle. Count today's sequence sends and stop
  // once we hit SEQUENCE_DAILY_CAP, regardless of how many enrollments are due.
  // Protects domain reputation / inbox placement even if many enrollments share
  // the same next_send_at.
  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);
  const { count: sentTodayRaw, error: sentTodayError } = await client
    .from('crm_contact_log')
    .select('id', { count: 'exact', head: true })
    .gte('created_at', startOfDay.toISOString())
    .not('metadata->>sequence_id', 'is', null);
  // Taken as none, a failed count would lift the day's limit.
  if (sentTodayError) throw new Error(`Today's sequence emails could not be counted: ${sentTodayError.message}`);
  const dailyCap = parseInt(process.env.SEQUENCE_DAILY_CAP ?? '50', 10);
  const remainingToday = Math.max(0, dailyCap - (sentTodayRaw ?? 0));
  if (remainingToday === 0) {
    return { candidates: 0, sent: 0, stopped: 0, completed: 0, failed: 0, skipped: 0, capped: true };
  }
  // Per-tick cap smooths sends within a day so a batch sharing next_send_at
  // trickles out (a few per cron run) instead of firing all at once.
  const perTickCap = parseInt(process.env.SEQUENCE_PER_TICK_CAP ?? '10', 10);
  const perTickLimit = Math.min(TICK_BATCH_SIZE, remainingToday, perTickCap);

  // 1. Pull due enrollments (capped to the day's remaining allowance).
  const { data: due, error: dueErr } = await client
    .from('crm_sequence_enrollments')
    .select(ENROLLMENT_COLUMNS)
    .eq('status', 'active')
    .not('next_send_at', 'is', null)
    .lte('next_send_at', nowIso)
    .order('next_send_at', { ascending: true })
    .limit(perTickLimit);

  if (dueErr) {
    throw new Error(`Failed to fetch due enrollments: ${dueErr.message}`);
  }

  const enrollments = (due ?? []) as Enrollment[];
  if (enrollments.length === 0) {
    return { candidates: 0, sent: 0, stopped: 0, completed: 0, failed: 0, skipped: 0 };
  }

  // Read once, before anything is claimed: without it no email can carry its address.
  const { postalAddress } = await readCrmSettings(supabase);

  let sent = 0;
  let stopped = 0;
  let completed = 0;
  let failed = 0;
  let skipped = 0;

  // 2. Process each enrollment in parallel; one failure shouldn't block the
  // batch.
  const settled = await Promise.allSettled(
    enrollments.map((e) => processEnrollment(client, e, nowIso, postalAddress)),
  );

  let rejected = 0;
  const rejectionSamples: string[] = [];
  for (const r of settled) {
    if (r.status !== 'fulfilled') {
      failed += 1;
      rejected += 1;
      if (rejectionSamples.length < 3) {
        rejectionSamples.push(r.reason instanceof Error ? r.reason.message : String(r.reason));
      }
      continue;
    }
    if (r.value.outcome === 'sent') sent += 1;
    else if (r.value.outcome === 'stopped') stopped += 1;
    else if (r.value.outcome === 'completed') completed += 1;
    else if (r.value.outcome === 'failed') failed += 1;
    else if (r.value.outcome === 'skipped') skipped += 1;
  }

  // Single roll-up (not one log per rejection) so a bad batch doesn't flood
  // the admin feed — the per-enrollment try/catch inside processEnrollment
  // already covers expected failure modes; a rejection here means something
  // escaped that (e.g. a thrown DB error), so it's still worth surfacing.
  if (rejected > 0) {
    await logServerError(
      `[cron.process-sequences] ${rejected} enrollment(s) rejected out of ${enrollments.length}`,
      {
        action: 'cron.process_sequences.batch',
        source: 'cron',
        metadata: { rejected, total: enrollments.length, samples: rejectionSamples },
      },
      'warning',
    );
  }

  return { candidates: enrollments.length, sent, stopped, completed, failed, skipped };
}

type ProcessOutcome = 'sent' | 'stopped' | 'completed' | 'failed' | 'skipped';

async function processEnrollment(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  client: any,
  enrollment: Enrollment,
  nowIso: string,
  postalAddress: string,
): Promise<{ outcome: ProcessOutcome }> {
  // ── Guard: skip if the PARENT sequence is paused (is_active = false).
  // Enrollments are fetched purely by their own status='active' +
  // next_send_at — without this check, pausing a whole sequence via
  // updateSequence({is_active:false}) had no effect on the cron: every
  // individual enrollment kept firing on schedule regardless.
  // This read runs BEFORE the claim below so a paused sequence causes no
  // writes at all. Claiming first would lease next_send_at forward on every
  // tick for enrollments that are never going to send. ──
  const { data: seqRow, error: seqErr } = await client
    .from('crm_sequences')
    .select('is_active')
    .eq('id', enrollment.sequence_id)
    .maybeSingle();
  if (seqErr) {
    throw new Error(`Failed to load parent sequence: ${seqErr.message}`);
  }
  if (seqRow && (seqRow as { is_active: boolean }).is_active === false) {
    return { outcome: 'skipped' };
  }

  // ── Claim it before anything that sends, so an overlapping run can't send it too.
  if (!(await claimEnrollment(client, enrollment, nowIso))) return { outcome: 'skipped' };

  const next = await nextEmail(client, enrollment);
  if (next.kind === 'stop') {
    await stopInSequence(client, enrollment.id, next.reason);
    return { outcome: 'stopped' };
  }
  if (next.kind === 'finished') {
    await finishSequence(client, enrollment.id);
    return { outcome: 'completed' };
  }
  const { coach, step, words } = next;
  if (next.sent) {
    await moveOn(client, enrollment.id, next);
    return { outcome: 'skipped' };
  }

  const email = composeEmail(words, coach, {
    unsubscribeUrl: buildUnsubUrl(coach.id),
    postalAddress,
  });

  // ── Send via Resend ──
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    await logServerError(
      'process-sequences cron is missing RESEND_API_KEY',
      { action: 'cron.process_sequences.missing_api_key', source: 'cron' },
      'critical',
    );
    return { outcome: 'failed' };
  }

  // Deliverability parity with scripts/crm/process-sequence-batch.mjs (closes G2 on
  // this cron): reply_to + RFC 8058 one-click List-Unsubscribe headers (the #1
  // free Gmail/Yahoo Primary-placement signal) + sanitized per-cohort tags.
  const extras = buildOutreachExtras({
    coachId: coach.id,
    format: words.format,
    campaign: 'crm_sequence',
    division: coach.division,
  });

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
      // Provider-side exactly-once: survives a crash between POST-success and the
      // DB write so a re-tick can't double-send the same step to the same coach.
      'Idempotency-Key': `seq-${coach.id}-s${step.step_order}`,
    },
    body: JSON.stringify({
      from:
        process.env.HELM_FROM_EMAIL ??
        'Helm Sports Labs <admin@helmsportslabs.com>',
      to: [coach.email],
      reply_to: extras.reply_to,
      subject: email.subject,
      text: email.text,
      ...(email.html !== null && { html: email.html }),
      headers: extras.headers,
      tags: extras.tags,
    }),
  });

  if (!res.ok) {
    const text = (await res.text().catch(() => '')).slice(0, 500);
    await logServerError(
      `[cron.process-sequences] Resend send failed (${res.status}): ${text}`,
      {
        action: 'cron.process_sequences.send_failed',
        source: 'cron',
        extra: {
          enrollment_id: enrollment.id,
          coach_id: coach.id,
          step_id: step.id,
        },
      },
      'warning',
    );
    return { outcome: 'failed' };
  }

  const json = (await res.json()) as { id?: string };
  const resendMessageId = json.id ?? null;

  // ── Log contact ──
  const log = sequenceLog(enrollment, step, email.subject);
  const { error: logErr } = await client.from('crm_contact_log').insert({
    coach_id: coach.id,
    contact_type: 'email',
    subject: email.subject,
    notes: log.notes,
    resend_message_id: resendMessageId,
    metadata: { template_id: step.template_id, ...log.metadata },
  });
  if (logErr) {
    // The email is out, so the sequence goes on. Stopping here would send it again.
    await logServerError(`[cron.process-sequences] sent email is not in the contact log: ${logErr.message}`, {
      action: 'cron.process_sequences.unlogged',
      source: 'cron',
      extra: { enrollment_id: enrollment.id, coach_id: coach.id, step_id: step.id },
    });
  }

  await moveOn(client, enrollment.id, next);
  return { outcome: 'sent' };
}
