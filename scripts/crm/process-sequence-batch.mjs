/**
 * HUMAN-TRIGGERED batch sender for the "Coach First Touch (Cold Outreach)" sequence.
 *
 * Sends the next N FRESH leads — and ONLY when you run it. No cron, no loop.
 *
 * Rules (set by the operator):
 *   - FRESH LEADS ONLY: a coach is eligible only while status='new_lead'. The moment
 *     they're emailed they flip to 'contacted' and leave the cold pool. Already
 *     contacted/engaged/proposal/won/lost coaches are stopped, never cold-emailed.
 *   - ONE EMAIL PER COACH PER WEEK (max): a 7-day frequency cap (built from real
 *     email_events) skips anyone emailed in the last 7 days.
 *   - ONE TOUCH: the enrollment is marked 'completed' on the first send. We do not
 *     auto-follow-up — we move on to fresh leads. (The sequence's later steps are
 *     intentionally not used by this sender.)
 *   - Ranked by customer-fit (see coach-priority.mjs), not alphabetically. Fresh
 *     leads have no prior-engagement signal, so this orders the never-contacted tail.
 *
 * On each send: logs to crm_contact_log (resend_message_id ties events back),
 * sets crm_coaches.status='contacted' + last_contacted_at, completes the enrollment.
 * Re-running can never double-send: sent coaches are 'contacted' + 'completed' + capped.
 *
 * Usage: node scripts/crm/process-sequence-batch.mjs [N=40] [--apply]
 *   N = how many emails to actually SEND this run (skips/stops don't count toward N).
 *   --apply = send for real. Without it this is a DRY RUN: it reads the CRM,
 *   ranks the due leads and prints who would be emailed, and sends and writes
 *   nothing (no Resend call, no enrollment stops, no CRM updates).
 */
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import { tsImport } from 'tsx/esm/api';
import { scoreCoach, tierOf, byPriority } from './coach-priority.mjs';
import { cliGuard } from '../lib/cli-guard.mjs';

const cli = cliGuard({
  name: 'scripts/crm/process-sequence-batch.mjs',
  summary:
    'Human-triggered batch sender for the "Coach First Touch (Cold Outreach)" sequence: emails the next N fresh leads through Resend, at most one email per coach per week, and updates the production CRM.',
  usage: '[N]',
  options: [['N', 'How many emails to send this run (default 40); skips and stops do not count']],
  secrets: 'RESEND_API_KEY, CRM_UNSUB_SECRET, SUPABASE_SERVICE_ROLE_KEY, NEXT_PUBLIC_SUPABASE_URL (.env.local)',
});

const env = {};
for (const file of ['../../.env.local', '../../.env']) {
  try {
    for (const line of readFileSync(new URL(file, import.meta.url), 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
      if (m && !(m[1] in env)) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  } catch { /* missing */ }
}
const apiKey = env.RESEND_API_KEY;
if (cli.apply && !apiKey) { console.error('Missing RESEND_API_KEY'); process.exit(1); }
const supa = createClient(env.NEXT_PUBLIC_SUPABASE_URL || env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { autoRefreshToken: false, persistSession: false } });

const SEQUENCE_NAME = 'Coach First Touch (Cold Outreach)';
const FROM = env.HELM_FROM_EMAIL ?? 'Helm Sports Labs <admin@helmsportslabs.com>';
const REPLY_TO = env.HELM_REPLY_TO ?? 'admin@helmsportslabs.com';
const N = Math.max(1, parseInt(cli.positional[0] || '40', 10) || 40);
const nowIso = () => new Date().toISOString();

// One-click unsubscribe (RFC 8058) — the #1 free Gmail-Primary signal. Invisible header
// (Gmail renders its own native button), so no salesy opt-out line in the body. The token
// must match src/lib/crm/unsubscribe-token.ts (same CRM_UNSUB_SECRET) or the links this
// run emails will not verify.
const APP_URL = (env.NEXT_PUBLIC_APP_URL || 'https://helmsportslabs.com').replace(/\/+$/, '');
// FAIL CLOSED: this used to fall back to the literal 'helm-sports-unsub-v1', which is in
// source — anyone reading the repo could forge a suppression for a coach id they knew.
// Signing with a source-visible key is worse than not sending, so refuse to run instead.
const UNSUB_SECRET = env.CRM_UNSUB_SECRET || process.env.CRM_UNSUB_SECRET;
if (!UNSUB_SECRET) {
  console.error('Missing CRM_UNSUB_SECRET — refusing to sign unsubscribe tokens with a hardcoded key.');
  console.error('Set it in .env.local (or the environment) to the SAME value as Vercel, or the emailed links will not verify.');
  process.exit(1);
}
const UNSUB_MAILTO = env.HELM_UNSUB_EMAIL ?? 'admin@helmsportslabs.com';
const unsubUrl = (id) => `${APP_URL}/api/crm/unsubscribe?c=${id}&t=${createHmac('sha256', UNSUB_SECRET).update(String(id)).digest('hex').slice(0, 16)}`;
const tagVal = (v) => (String(v ?? '').replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 60) || 'na'); // Resend tags: [A-Za-z0-9_-] only

const { data: seq } = await supa.from('crm_sequences').select('id, is_active').eq('name', SEQUENCE_NAME).maybeSingle();
if (!seq) { console.error(`Sequence "${SEQUENCE_NAME}" not found — run setup-coach-sequence.mjs first.`); process.exit(1); }
if (!seq.is_active) { console.error('Sequence is paused (is_active=false) — not sending.'); process.exit(0); }

const { data: steps, error: stepsErr } = await supa.from('crm_sequence_steps')
  .select('id, step_order, delay_hours, template_id, subject_override, body_override')
  .eq('sequence_id', seq.id).order('step_order', { ascending: true });
if (stepsErr) { console.error('Could not read the sequence steps:', stepsErr.message); process.exit(1); }
const stepByOrder = new Map((steps ?? []).map(s => [s.step_order, s]));

// templates + suppressions up front
const tplIds = [...new Set((steps ?? []).map(s => s.template_id).filter(Boolean))];
const { data: tpls, error: tplsErr } = tplIds.length
  ? await supa.from('crm_email_templates').select('id, subject, body, format').in('id', tplIds)
  : { data: [], error: null };
// Without its template, a step would go out as an empty email.
if (tplsErr || tpls.length < tplIds.length) { console.error('Could not read every template:', tplsErr?.message ?? `${tpls.length} of ${tplIds.length}`); process.exit(1); }
const tplById = new Map((tpls ?? []).map(t => [t.id, t]));
const { data: supp, error: suppErr } = await supa.from('crm_email_suppressions').select('email');
// One read returns at most 1,000 rows. A failed or cut-off list is not an empty one: send to nobody.
if (suppErr || !supp || supp.length >= 1000) { console.error('Could not read the whole do-not-email list:', suppErr?.message ?? `${supp?.length} rows`); process.exit(1); }
const suppressed = new Set(supp.map(s => (s.email || '').toLowerCase().trim()));
// The same email the app would send (src/lib/crm/compose-email.ts), with the postal address from CRM Settings.
const { composeEmail } = await tsImport('../../src/lib/crm/compose-email.ts', import.meta.url);
const { lacksCompetitor, withCompetitor } = await tsImport('../../src/lib/crm/competitor-tag.ts', import.meta.url);
const { data: sender, error: senderErr } = await supa.from('crm_settings').select('postal_address').maybeSingle();
if (senderErr) { console.error('Could not read your sender details:', senderErr.message); process.exit(1); }

// 7-DAY FREQUENCY CAP — at most one email per coach per week. Built from real send
// events so it holds regardless of which tool/session did the prior send.
const sevenDaysAgo = new Date(Date.now() - 7 * 86400_000).toISOString();
const recentlyEmailed = new Set();
for (let from = 0; ; from += 1000) {
  const { data: page, error } = await supa.from('email_events')
    .select('recipient_email, occurred_at')
    .in('event_type', ['email.sent', 'email.delivered'])
    .gte('occurred_at', sevenDaysAgo)
    .order('occurred_at', { ascending: true }).range(from, from + 999);
  if (error) { console.error('Could not read who was emailed this week:', error.message); process.exit(1); }
  for (const r of page ?? []) if (r.recipient_email) recentlyEmailed.add(r.recipient_email.toLowerCase().trim());
  if (!page || page.length < 1000) break;
}

// All active enrollments, then rank by send-priority (NOT alphabetical):
// warmest/most customer-like first — see coach-priority.mjs. Sending warm coaches
// first also lifts sender reputation for the colder tail.
// Paginate: PostgREST caps a response at 1000 rows, so a plain .select() would
// rank within only the first 1000 active and could skip the warmest coaches.
const active = [];
for (let from = 0; ; from += 1000) {
  const { data: page } = await supa.from('crm_sequence_enrollments')
    .select('id, coach_id, current_step, next_send_at, enrolled_at')
    .eq('sequence_id', seq.id).eq('status', 'active')
    .order('id', { ascending: true }).range(from, from + 999);
  active.push(...(page ?? []));
  if (!page || page.length < 1000) break;
}
const nowMs = Date.now();
const dueEnr = (active ?? []).filter(e => !e.next_send_at || new Date(e.next_send_at).getTime() <= nowMs);
if (!dueEnr.length) { console.log('Nothing due to send. All caught up.'); process.exit(0); }

// bulk-load the coaches for the due enrollments (one query, no per-row fetch)
const dueIds = [...new Set(dueEnr.map(e => e.coach_id))];
const coachById = new Map();
for (let i = 0; i < dueIds.length; i += 300) {
  const { data: rows } = await supa.from('crm_coaches')
    .select('id, name, email, school, title, conference, division, program, team_size, current_software, status, email_status, is_archived, last_email_event_type, last_contacted_at')
    .in('id', dueIds.slice(i, i + 300));
  for (const r of rows ?? []) coachById.set(r.id, r);
}

// score + rank
const ranked = dueEnr.map(en => {
  const c = coachById.get(en.coach_id) ?? null;
  const { score, reasons } = c ? scoreCoach(c) : { score: -1, reasons: ['coach missing'] };
  return { en, c, score, reasons, conference: c?.conference || '', enrolledAt: en.enrolled_at };
}).sort(byPriority);

let sent = 0, stopped = 0, completed = 0, freqSkipped = 0, unnamed = 0; const failures = []; const sentTiers = {};
console.log(`${cli.apply ? '' : '[dry-run] '}Sequence "${SEQUENCE_NAME}" — ${dueEnr.length} due, ${cli.apply ? 'sending' : 'would send'} up to ${N} FRESH leads (≤1/coach/week)...\n`);

for (const item of ranked) {
  if (sent >= N) break;
  const { en, c, score, reasons } = item;

  // ELIGIBILITY — cold outreach touches FRESH leads only. A coach leaves the cold
  // funnel the moment they're contacted/won/lost/etc. stop_reason must be a DB-allowed
  // value (replied|unsubscribed|bounced|manual|sequence_completed); keep a human label
  // for the console. Suppression list is the source of truth for unsubscribes.
  let stopReason = null, stopLabel = null;
  const st = (c?.status || '').toLowerCase();
  if (!c) { stopReason = 'manual'; stopLabel = 'coach missing'; }
  else if (c.is_archived) { stopReason = 'manual'; stopLabel = 'archived'; }
  else if (['won', 'lost'].includes(st)) { stopReason = 'manual'; stopLabel = 'sold/closed'; }
  else if (st && st !== 'new_lead') { stopReason = 'manual'; stopLabel = `already in pipeline (${st})`; }
  else if (['bounced', 'complained'].includes((c.email_status || '').toLowerCase())) { stopReason = 'bounced'; stopLabel = 'bounced/complained'; }
  else if (suppressed.has((c.email || '').toLowerCase().trim())) { stopReason = 'unsubscribed'; stopLabel = 'suppressed'; }
  if (stopReason) {
    if (cli.apply) await supa.from('crm_sequence_enrollments').update({ status: 'stopped', stopped_at: nowIso(), stop_reason: stopReason }).eq('id', en.id);
    stopped++; console.log(`  ⏹ ${c?.name ?? en.coach_id} — stopped (${stopLabel})`);
    continue;
  }

  // 7-DAY FREQUENCY CAP — never re-touch a coach within a week. Two independent
  // signals so a lagging/ missing Resend webhook can't let a retouch slip through:
  //   (a) crm_coaches.last_contacted_at (stamped synchronously on every send), and
  //   (b) a real send event in email_events in the last 7 days.
  // Skip (leave active for a later week); don't send, don't count toward N.
  const lastC = c.last_contacted_at ? new Date(c.last_contacted_at).getTime() : 0;
  const within7d = lastC > 0 && (nowMs - lastC) < 7 * 86400_000;
  if (within7d || recentlyEmailed.has((c.email || '').toLowerCase().trim())) { freqSkipped++; continue; }

  const step = stepByOrder.get(en.current_step + 1);
  if (!step) {
    if (cli.apply) await supa.from('crm_sequence_enrollments').update({ status: 'completed', completed_at: nowIso() }).eq('id', en.id);
    completed++; continue;
  }
  const tpl = step.template_id ? tplById.get(step.template_id) : null;
  const words = { subject: step.subject_override || tpl?.subject || '', body: step.body_override || tpl?.body || '', format: tpl?.format || 'text' };
  // Read only when the words name the app they use. When it can't be read, nothing more goes out.
  const [filled] = await withCompetitor(supa, words, [c]);
  if (lacksCompetitor(words, filled)) { unnamed++; continue; }
  const email = composeEmail(
    words,
    filled,
    { unsubscribeUrl: unsubUrl(c.id), postalAddress: sender?.postal_address },
  );
  const { subject } = email;

  if (!cli.apply) {
    sent++;
    const tier = tierOf(score);
    sentTiers[tier] = (sentTiers[tier] || 0) + 1;
    console.log(`  [dry-run] [${tier} ${score}] ${c.name} <${c.email}> — ${c.school} — "${subject}"`);
    continue;
  }

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        // provider-side exactly-once: survives a crash between POST-success and the DB write
        'Idempotency-Key': `cft-${c.id}-s${step.step_order}`,
      },
      body: JSON.stringify({
        from: FROM,
        to: [c.email],
        reply_to: REPLY_TO,
        subject,
        text: email.text,
        ...(email.html !== null && { html: email.html }),
        // RFC 8058 one-click unsubscribe — Gmail/Yahoo Primary-placement signal
        headers: {
          'List-Unsubscribe': `<${unsubUrl(c.id)}>, <mailto:${UNSUB_MAILTO}?subject=unsubscribe>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        },
        // per-cohort bounce/complaint segmentation so a toxic slice can be pulled early
        tags: [
          { name: 'campaign', value: 'coach_first_touch' },
          { name: 'division', value: tagVal(c.division) },
        ],
      }),
    });
    const data = await res.json();
    if (!res.ok) { failures.push({ c, err: JSON.stringify(data) }); console.log(`  ✗ ${c.name} <${c.email}> — ${res.status}`); continue; }

    const ts = nowIso();
    const { error: logErr } = await supa.from('crm_contact_log').insert({
      coach_id: c.id, contact_type: 'email', subject,
      // structured linkage lives in crm_sequence_enrollments; resend_message_id ties Resend events back here
      notes: `Sequence "${SEQUENCE_NAME}" step ${step.step_order} (Coach First Touch)`,
      resend_message_id: data.id, created_by: null,
      ...(step.template_id && { metadata: { template_id: step.template_id } }),
    });
    if (logErr) console.log(`  ! ${c.name} got the email, but it is not in their history: ${logErr.message}`);
    // mark contacted — moves the coach OUT of the fresh-lead pool (the "sent" bucket)
    await supa.from('crm_coaches').update({ status: 'contacted', last_contacted_at: ts, updated_at: ts }).eq('id', c.id);
    // ONE TOUCH: complete the enrollment on first send; no auto-follow-up.
    await supa.from('crm_sequence_enrollments').update({
      current_step: step.step_order, status: 'completed', completed_at: ts, next_send_at: null, stop_reason: 'sequence_completed',
    }).eq('id', en.id);
    recentlyEmailed.add((c.email || '').toLowerCase().trim()); // guard against a same-run duplicate enrollment

    sent++;
    const tier = tierOf(score);
    sentTiers[tier] = (sentTiers[tier] || 0) + 1;
    console.log(`  ✓ [${tier} ${score}] ${c.name} <${c.email}> — ${c.school}  · ${reasons.join(', ')}`);
  } catch (e) {
    failures.push({ c, err: String(e) });
    console.log(`  ✗ ${c?.name} <${c?.email}> — ${e}`);
  }
  await new Promise(r => setTimeout(r, 600));
}

// how many active remain due after this run
const { count: remaining } = await supa.from('crm_sequence_enrollments')
  .select('id', { count: 'exact', head: true }).eq('sequence_id', seq.id).eq('status', 'active');
if (!cli.apply) console.log('\n[dry-run] nothing was sent and nothing was written (stops and completions above are what --apply would record). Re-run with --apply to send.');
console.log(`\nDone: ${sent} ${cli.apply ? 'sent' : 'would send'}, ${stopped} stopped, ${freqSkipped} skipped (emailed <7d ago), ${unnamed} skipped (the email names their app and none is confirmed), ${completed} auto-completed, ${failures.length} failed.`);
if (sent) console.log(`Tiers sent: ${Object.entries(sentTiers).sort().map(([t, n]) => `${t}=${n}`).join(', ')}`);
console.log(`Active enrollments still in the sequence: ${remaining ?? '?'}.`);
if (failures.length) console.log('Failures left active — they will retry on the next run.');
