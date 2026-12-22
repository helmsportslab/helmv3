import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { fromUntyped } from '@/lib/supabase/untyped';
import { logServerError } from '@/lib/server-error-logger';
import { shouldEmit } from '@/lib/admin/emit-throttle';
import { requireCronAuth } from '@/lib/cron/auth';
import { recordJobRun } from '@/lib/admin/job-log';
import {
  classifyInboundAutomation,
  extractBouncedRecipients,
  isGmailReadConfigured,
  isSenderVerified,
  listInboundMessages,
  listSentMessages,
  MAX_MESSAGES,
  readContactLogGmailId,
  resolveDateRange,
  resolveLookbackWindow,
  type DateRange,
  type InboundAutomationReason,
  type InboundGmailMessage,
  type MailPage,
  type SentGmailMessage,
  emailAnswered,
} from '@/lib/crm/gmail-read';
import { isMassEmail, isOwnContact } from '@/lib/crm/activity-model';
import { stopEmailing } from '@/lib/crm/do-not-email';
import { asksToStop } from '@/lib/crm/opt-out';
import type { Json } from '@/lib/types';
import { describeError } from '@/lib/utils/describe-error';
import {
  escapeLikePattern,
  resolveCoachIdsCaseInsensitive,
  writeInBatches,
  type CoachLookupClient,
} from '@/lib/crm/ingest-batching';
import { chunkIds } from '@/lib/supabase/chunk-ids';

// ============================================================================
// CRON: mirror inbound mail from the admin@ Gmail inbox into the CRM.
// ============================================================================
//
// Schedule: `20 * * * *` in vercel.json — hourly, offset :20. Relaxed from
// `*/30 * * * *` 2026-09-06 (cron consolidation): the default 7-day lookback
// window (DEFAULT_LOOKBACK_DAYS, resolveLookbackWindow in gmail-read.ts) and
// message_id-uniqueness dedupe make the exact polling cadence irrelevant to
// correctness, so 30-minute polling bought nothing but a schedule collision
// with `coachhelm-safety-net`, which also ran `*/30 * * * *`.
//
// Why polling instead of the Resend inbound webhook: outreach deliberately
// keeps Reply-To on the real mailbox so replies feel 1:1 (product decision,
// 2026-07-20) — which means replies never touch Resend. This cron reads the
// mailbox via the DWD service account (gmail.readonly) and files each message
// into one of two tables. Dedupe: message_id is UNIQUE on BOTH, so re-runs and
// overlapping lookbacks are free.
//
//   sender matches a crm_coaches row  -> crm_replies    (a known coach replied)
//   sender matches nothing            -> crm_unmatched_inbound (cold inbound)
//
// WHAT THIS ROUTE USED TO DO, AND WHY IT WAS CHANGED (2026-07-24). crm_replies
// had ZERO rows all-time. Three independent bugs, all fixed here:
//
//   1. `if (!coachId) continue;` DISCARDED every message from a sender not
//      already in crm_coaches. A cold prospect emailing admin@ produced no
//      row and no log — it was simply gone. That was the single biggest hole,
//      and it is why crm_unmatched_inbound now exists.
//   2. The coach lookup compared lowercased Gmail addresses against
//      `.in('email', ...)`, which is case-sensitive, so every crm_coaches row
//      stored with a capital letter was unmatchable. See resolveCoachIdsByEmail.
//   3. The lookback was hard-coded to 2 days with no way to backfill, so any
//      outage longer than 48h lost replies permanently. It is now 7 days by
//      default and accepts `?days=N`, CLAMPED to [1, 30] (see
//      resolveLookbackWindow in gmail-read.ts for why those bounds). Recover a
//      missed window by hand:
//        curl -H "Authorization: Bearer $CRON_SECRET" \
//             'https://<host>/api/cron/ingest-gmail-replies?days=30'
//      Re-running is safe at any width — message_id is UNIQUE on both tables.
//
// Plus one observability fix: the route returned a cheerful
// `{ok:true, skipped:'not-armed'}` 200 when the gmail.readonly scope was
// missing, so the cron board showed green while ingesting nothing, forever.
// See reportDegraded.
//
// FOUR MORE FIXES (2026-08-01) — the campaign it needed to see was
// structurally invisible to it, and bounces were being thrown away:
//
//   1. WIDENED BACKFILL CEILING. `?days=` was clamped to [1, 30], which
//      cannot reach the March start of the campaign from today. The ceiling
//      (MAX_LOOKBACK_DAYS in gmail-read.ts) is now 365 — the scheduled tick's
//      DEFAULT_LOOKBACK_DAYS stays 7, so this run's own schedule and cost are
//      unchanged. Recover a missed window by hand:
//        curl -H "Authorization: Bearer $CRON_SECRET" \
//             'https://<host>/api/cron/ingest-gmail-replies?days=180'
//      Each run reads at most the newest 500 messages, so a wide `?days=` never
//      reaches the oldest ones. For older mail use `?after=&before=` (ISO dates,
//      up to 31 days apart); Settings → Sync → "Import older mail" walks them
//      week by week. `full: true` in the answer means a range held more than 500.
//   2. ALL-MAIL SEARCH. The query was `in:inbox -from:me newer_than:Nd`,
//      which misses anything archived, labelled, or filtered. It no longer
//      scopes to Inbox — see listInboundMessages's query comment.
//   3. BOUNCE SUPPRESSION. `null_return_path` / `failed_recipients` messages
//      used to just increment a counter and get discarded. They now go
//      through processBounce(): extract the failed address (X-Failed-
//      Recipients, then the RFC 3464 DSN, then a scoped prose fallback),
//      write crm_email_suppressions (reason 'hard_bounce', source 'admin' —
//      mirrors src/app/api/webhooks/resend/route.ts's suppressEmail()), and
//      flip crm_coaches.email_status='bounced'.
//   4. SENT-MAIL SYNC. syncSentMail() reads `in:sent` over the same window
//      and backfills crm_contact_log (contact_type 'email') for any 1:1 send
//      made straight from the Gmail UI that never went through the app's
//      compose flow — without a contact_log row a coach's reply has nothing
//      to attribute against. Idempotent via metadata.gmail_message_id (see
//      readContactLogGmailId in gmail-read.ts) — the same key the app's own
//      compose-send path (crm-gmail-send.ts) already stamps, so a message
//      sent through the app is never double-logged here.
//
// INERT until the gmail.readonly scope is added to the DWD client in Google
// Workspace Admin (see src/lib/crm/gmail-read.ts header).
//
// Auth: Authorization: Bearer ${CRON_SECRET} (same as sibling crons).
// ============================================================================

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const JOB_TYPE = 'ingest-gmail-replies';

// --- Coach matching ----------------------------------------------------------
/**
 * Cap on pass-2 (per-sender, case-insensitive) coach lookups per run — see
 * resolveCoachIdsByEmail. Senders past the cap stay unmatched, which is safe:
 * unmatched mail is captured in crm_unmatched_inbound, not dropped.
 */
const MAX_CASE_INSENSITIVE_LOOKUPS = 100;
/** Bound PostgREST fan-out while removing avoidable serial request waterfalls. */
const DATABASE_CONCURRENCY = 10;

// --- Degraded-state alerting -------------------------------------------------
/**
 * In-process burst guard only. Deliberately SHORT: the durable once-per-UTC-day
 * rule lives in alreadyAlertedToday(), and a long window here would fight it —
 * a warm instance that alerted at 20:00 would suppress the next calendar day's
 * alert until 20:00 the following day.
 */
const DEGRADED_BURST_WINDOW_MS = 5 * 60_000;

type DegradedReason = 'gmail-env-missing' | 'not-armed';

interface CoachEmailRow {
  id: string;
  email: string | null;
}

/**
 * crm_unmatched_inbound insert shape. Hand-written because the table ships in
 * supabase/migrations/20260724000000_crm_inbound_signal_capture.sql and is NOT
 * yet in the generated Database types — remove this and the fromUntyped() call
 * below once the migration is applied and `db:types` is regenerated.
 */
interface UnmatchedInboundInsert {
  message_id: string;
  thread_id: string | null;
  from_address: string;
  to_addresses: string[];
  subject: string | null;
  body_text: string | null;
  body_html: string | null;
  received_at: string;
  raw_payload: Json;
  reviewed: boolean;
}

export async function GET(request: Request) {
  const unauthorized = requireCronAuth(request);
  if (unauthorized) return unauthorized;

  const { lookback, maxMessages, label } = resolveLookback(request);

  const importing = typeof lookback !== 'number';

  const run = async () => {
    if (!isGmailReadConfigured()) {
      return degradedResponse(
        'gmail-env-missing',
        'GMAIL_SA_CLIENT_EMAIL / GMAIL_SA_PRIVATE_KEY / GMAIL_SEND_AS are not all set; no mail was read.',
      );
    }

    try {
      let page: MailPage<InboundGmailMessage>;
      try {
        page = await listInboundMessages(lookback, maxMessages);
      } catch (err) {
        // Almost certainly the readonly scope isn't granted yet. Still a 200
        // (a non-2xx would make the cron platform retry-storm against a
        // condition only a human in Workspace Admin can clear) — but a LOUD
        // 200 now, not a silent one.
        const msg = err instanceof Error ? err.message : String(err);
        if (/40[13]/.test(msg) || /unauthorized_client|access_denied/i.test(msg)) {
          return degradedResponse(
            'not-armed',
            // Kept short on purpose: job-log.ts truncates `detail` at 300
            // chars when lifting it into background_job_logs.metadata.
            `Gmail read rejected the token — the gmail.readonly DWD scope is probably still ungranted: ${msg.slice(0, 160)}`,
          );
        }
        throw err;
      }

      const inbound = page.messages;
      const scanned = inbound.length;

      // Drop machine mail (bounces, vacation responders, no-reply blasts)
      // BEFORE anything is written. Without this the new unmatched table fills
      // with noise and stops being read, which would recreate the original
      // "nobody sees inbound signal" failure by a different route.
      const automatedByReason = new Map<InboundAutomationReason, number>();
      let automated = 0;
      let unparseableSender = 0;
      const human: InboundGmailMessage[] = [];
      const bounces: InboundGmailMessage[] = [];
      const stopRequests: InboundGmailMessage[] = [];
      for (const message of inbound) {
        const reason = classifyInboundAutomation(message);
        // A mail app's own unsubscribe button sends one with only a subject.
        const stop = Boolean(message.fromAddress) && asksToStop({ subject: message.subject, text: reason ? null : message.bodyText });
        // Anybody can write anybody's address in the From line. Unconfirmed, it waits in the Inbox for a person to decide.
        if (stop && isSenderVerified(message)) stopRequests.push(message);
        // One from that button is saved like any answer, which also keeps it from being acted on again next hour.
        if (reason && !stop) {
          automated++;
          automatedByReason.set(reason, (automatedByReason.get(reason) ?? 0) + 1);
          // Only mail that actually LOOKS like a delivery report enters the
          // bounce path. `null_return_path` alone is far too wide: RFC 3834
          // requires vacation responders to use a null envelope sender too,
          // so every ordinary out-of-office reply from a real coach would
          // land here, extract nothing, and fire the "unparseable bounce"
          // warning. That noise would then drown the signal that warning
          // exists to carry. Require a machine-readable delivery-status part
          // or an explicit failed-recipients header.
          const looksLikeDeliveryReport =
            reason === 'failed_recipients' ||
            Boolean(message.deliveryStatusText) ||
            Boolean(message.failedRecipients);
          // An old bounce says nothing about the address today.
          if (looksLikeDeliveryReport && !importing) {
            bounces.push(message);
          }
          continue;
        }
        if (!message.fromAddress) {
          // No usable From header — there is nothing to match on and
          // crm_unmatched_inbound.from_address is the row's whole point.
          // Counted rather than silently dropped so it stays visible if it
          // ever stops being the rounding error it is today.
          unparseableSender++;
          continue;
        }
        human.push(message);
      }

      const supabase = createAdminClient();
      const senders = Array.from(
        new Set([...human, ...stopRequests].map((m) => m.fromAddress).filter((a): a is string => Boolean(a))),
      );
      const coachByEmail = await resolveCoachIdsByEmail(supabase, senders);
      const byConversation = await coachesByConversation(supabase, human, coachByEmail);
      // Per message, not per sender: an assistant can answer for one coach here and for another there.
      const coachOf = (m: InboundGmailMessage) => coachByEmail.get(m.fromAddress!) ?? byConversation.get(m) ?? null;
      const otherMail = await savedAsOtherMail(supabase, human.filter((m) => coachOf(m) !== null));
      const stops = await honorStopRequests(supabase, stopRequests, coachOf);

      const replies: Array<{ message: InboundGmailMessage; fromAddress: string; coachId: string }> = [];
      const unmatched: Array<{ message: InboundGmailMessage; fromAddress: string }> = [];
      for (const message of human) {
        // fromAddress is non-null for everything in `human` (filtered
        // above), but narrow explicitly so the row types stay honest.
        const fromAddress = message.fromAddress;
        // Saved with the next run instead, which then tries the do-not-email list again.
        if (!fromAddress || stops.failed.has(message)) continue;
        // Somebody looked at it in the Inbox and dealt with it there.
        if (otherMail.get(messageKey(message)) === 'done') continue;
        const coachId = coachOf(message);
        if (coachId) replies.push({ message, fromAddress, coachId });
        // THE FIX: an unknown sender is a cold inbound prospect, not
        // garbage. It used to hit `continue` here and disappear.
        else unmatched.push({ message, fromAddress });
      }
      const matched = replies.length;

      // Bulk upserts, a batch per request instead of a request per message
      // (Sentry N+1 JAVASCRIPT-NEXTJS-TG). A failed batch is retried row by
      // row through the single-row writers, which log their own failures, so
      // the counts and the error logging are what they were.
      const [inserted, unmatchedCaptured] = await Promise.all([
        writeInBatches(replies, {
          writeMany: (batch) =>
            supabase
              .from('crm_replies')
              .upsert(
                batch.map((r) => replyRow(r.message, r.fromAddress, r.coachId)),
                { onConflict: 'message_id', ignoreDuplicates: true },
              ),
          writeOne: (r) => insertReply(supabase, r.message, r.fromAddress, r.coachId),
        }),
        writeInBatches(unmatched, {
          writeMany: (batch) =>
            fromUntyped(supabase, 'crm_unmatched_inbound').upsert(
              batch.map((r) => unmatchedRow(r.message, r.fromAddress, label)),
              { onConflict: 'message_id', ignoreDuplicates: true },
            ) as PromiseLike<{ error: { message: string } | null }>,
          writeOne: (r) => insertUnmatched(supabase, r.message, r.fromAddress, label),
        }),
      ]);

      // Not while one of them may still have to be saved: it would then be in neither place.
      if (inserted === matched) await fileOtherMail(supabase, replies.filter((r) => otherMail.get(messageKey(r.message)) === 'waiting'));

      let bounceSuppressed = 0;
      let bounceCoachesMarked = 0;
      let bounceExtractionFailed = 0;
      for (let offset = 0; offset < bounces.length; offset += DATABASE_CONCURRENCY) {
        const batch = bounces.slice(offset, offset + DATABASE_CONCURRENCY);
        const outcomes = await Promise.all(batch.map((message) => processBounce(supabase, message)));
        for (const outcome of outcomes) {
          bounceSuppressed += outcome.suppressed;
          bounceCoachesMarked += outcome.coachesMarked;
          if (outcome.recipients === 0) bounceExtractionFailed++;
        }
      }

      const sentSync = await syncSentMail(supabase, lookback, maxMessages);

      return NextResponse.json({
        ok: true,
        window: label,
        full: Math.max(page.listed, sentSync.listed) >= maxMessages,
        // Not read, or not saved. Each failure is logged where it happens.
        missed: page.skipped + (matched - inserted) + (unmatched.length - unmatchedCaptured) + stops.failed.size + sentSync.missed,
        scanned,
        automated,
        automatedByReason: Object.fromEntries(automatedByReason),
        unparseableSender,
        bounces: {
          detected: bounces.length,
          suppressed: bounceSuppressed,
          coachesMarked: bounceCoachesMarked,
          extractionFailed: bounceExtractionFailed,
        },
        // Asked us to stop, and are now on the do-not-email list.
        stopped: stops.added,
        matched,
        inserted,
        // `count` carries the unmatched-capture total because job-log.ts's
        // extractOutcomeMetadata() only lifts a fixed key whitelist
        // (skipped/matched/inserted/sent/processed/count/detail) into
        // background_job_logs.metadata. A key named `unmatched` would render
        // correctly here and then vanish from the cron board.
        count: unmatchedCaptured,
        sentSync,
        // Flat aliases: only these two extra numbers, plus everything already
        // whitelisted, survive into background_job_logs.metadata — see the
        // `count` comment above for why that matters.
        sent: sentSync.inserted,
        processed: bounceSuppressed,
        detail: `${label} (all-mail): ${scanned} scanned, ${automated} automated (${bounces.length} bounces -> ${bounceSuppressed} suppressed/${bounceCoachesMarked} coaches marked${bounceExtractionFailed ? `, ${bounceExtractionFailed} unrecoverable` : ''}), ${stops.added} asked to stop, ${matched} coach-matched (${inserted} new replies), ${unmatchedCaptured} unmatched captured. Sent sync: ${sentSync.scanned} scanned/${sentSync.matched} matched/${sentSync.inserted} logged.`,
      });
    } catch (err) {
      await logServerError(
        `ingest-gmail-replies failed: ${describeError(err)}`,
        { action: 'cron.ingest_gmail_replies', featureArea: 'crm', source: 'cron' },
      );
      return NextResponse.json({ ok: false, error: 'ingest failed' }, { status: 500 });
    }
  };

  // The cron board sees every scheduled run (enforced by
  // cron-job-log-coverage.test.ts). An import by hand stays off it: it would make
  // a schedule that has stopped look alive.
  if (importing) return run();
  const started = Date.now();
  const response = await recordJobRun(JOB_TYPE, run);
  const { ok, skipped } = (await response.clone().json()) as { ok?: boolean; skipped?: string };
  if (ok && !skipped && Date.now() - started < OLDER_MAIL_IF_WITHIN_MS) await readOlderMail(request);
  return response;
}

// --- Older mail ---------------------------------------------------------------

/** Four weeks before the first outreach email on record (29 March 2026). */
const FIRST_MAIL = Date.UTC(2026, 2, 1);
/** Both reads have to fit in maxDuration. */
const OLDER_MAIL_IF_WITHIN_MS = 45_000;
/** One message that can never be read must not hold up all the mail after it. */
const OLDER_MAIL_TRIES = 5;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Reads one more week of the mailbox's past after each scheduled run, from the start of outreach until it meets the
 * seven days the schedule reads itself. After that it re-reads a week whenever one has gone by, which picks up what an
 * outage of more than seven days left out. Mail already in the CRM is skipped. How far it has come is in crm_settings.
 * A week with something that couldn't be read or saved is tried again, and after a few tries it is reported and left.
 */
async function readOlderMail(request: Request): Promise<void> {
  try {
    const supabase = createAdminClient();
    const settings = () => fromUntyped(supabase, 'crm_settings');
    const { data, error } = (await settings().select('older_mail_read_to, older_mail_tries').maybeSingle()) as { data: { older_mail_read_to: string | null; older_mail_tries: number } | null; error: { message: string } | null };
    if (error) throw new Error(error.message);
    const after = data?.older_mail_read_to ? Date.parse(data.older_mail_read_to) : FIRST_MAIL;
    // Stops a day inside the schedule's own week, so the two never write the same email at the same moment.
    const end = Date.now() - 6 * DAY_MS;
    if (after > end - DAY_MS) return;

    const tries = data?.older_mail_tries ?? 0;
    const save = async (row: { older_mail_read_to?: string; older_mail_tries: number }) => {
      const saved = (await settings().upsert({ id: true, ...row })) as { error: { message: string } | null };
      if (saved.error) throw new Error(saved.error.message);
    };

    let before = Math.min(after + 7 * DAY_MS, end);
    let missed = 0;
    for (;;) {
      const range = new URLSearchParams({ after: new Date(after).toISOString(), before: new Date(before).toISOString() });
      const response = await GET(new Request(`http://internal/api/cron/ingest-gmail-replies?${range}`, { headers: request.headers }));
      const answer = (await response.json()) as { ok?: boolean; skipped?: string; full?: boolean; missed?: number; sentSync?: { failed: boolean } };
      // The next run tries the same week again.
      if (!answer.ok || answer.skipped || answer.sentSync?.failed) return;
      missed = answer.missed ?? 0;
      if (!answer.full || before - after <= 60 * 60 * 1000) break;
      // One read takes 500 messages at most, so a fuller week goes in halves.
      before = after + (before - after) / 2;
    }
    if (missed > 0 && tries < OLDER_MAIL_TRIES) return await save({ older_mail_tries: tries + 1 });
    if (missed > 0) {
      const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
      await logServerError(`ingest-gmail-replies: ${missed} older messages from ${day(after)} to ${day(before)} were left out after ${tries + 1} tries`, { action: 'cron.ingest_gmail_replies', featureArea: 'crm', source: 'cron' });
    }
    await save({ older_mail_read_to: new Date(before).toISOString(), older_mail_tries: 0 });
  } catch (err) {
    await logServerError(`ingest-gmail-replies: older mail was not read: ${describeError(err)}`, { action: 'cron.ingest_gmail_replies', featureArea: 'crm', source: 'cron' });
  }
}

interface Lookback { lookback: number | DateRange; maxMessages: number; label: string }

/**
 * Read `?after=&before=`, or `?days=`, off the request. The bounds live in
 * gmail-read.ts. A malformed request URL must not stop the scheduled run, so a
 * throw here falls through to the default window.
 */
function resolveLookback(request: Request): Lookback {
  let params = new URLSearchParams();
  try {
    params = new URL(request.url).searchParams;
  } catch { /* the default window */ }
  const range = resolveDateRange(params.get('after'), params.get('before'));
  if (range) {
    const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
    return { lookback: range, maxMessages: MAX_MESSAGES, label: `${day(range.after)} to ${day(range.before)}` };
  }
  const { days, maxMessages } = resolveLookbackWindow(params.get('days'));
  return { lookback: days, maxMessages, label: `${days}d window` };
}

/**
 * Map lowercased sender address -> crm_coaches.id, case-insensitively.
 *
 * WHY TWO PASSES. gmail-read.ts lowercases every address it parses, but
 * crm_coaches.email keeps whatever casing its import CSV had. The original
 * `.in('email', senders)` therefore compared lowercase needles against
 * mixed-case hay and silently missed every coach stored as, say,
 * `Christopher.Jones@LR.edu`. PostgREST's `in.` is case-sensitive and has no
 * case-insensitive variant, and building an `or=(email.ilike.a,email.ilike.b)`
 * string would splice attacker-controlled From headers straight into filter
 * syntax — the From header is the one field a stranger fully controls.
 *
 *   pass 1  one indexed `.in()` over the lowercased senders. Covers rows
 *           already stored lowercase (the overwhelming majority) in a single
 *           round trip.
 *   pass 2  only for senders pass 1 missed: one `ilike(any)` request per 50
 *           senders (resolveCoachIdsCaseInsensitive, lib/crm/ingest-batching.ts;
 *           it was one `.ilike()` request per sender — Sentry N+1
 *           JAVASCRIPT-NEXTJS-TG). Each pattern is its own double-quoted,
 *           escaped list element, so a From header cannot end the list or add
 *           a filter, and every hit is re-verified with an exact lowercase
 *           `===` compare. That last step is the real guarantee: a stray LIKE
 *           wildcard can widen the fetch but can never produce a wrong match.
 *
 * Pass 2 is capped so a burst of cold inbound cannot make one run's lookup
 * unbounded.
 */
async function resolveCoachIdsByEmail(
  supabase: ReturnType<typeof createAdminClient>,
  senders: string[],
): Promise<Map<string, string>> {
  const byEmail = new Map<string, string>();
  if (senders.length === 0) return byEmail;

  for (const batch of chunkIds(senders)) {
    const { data: exactRows, error } = await supabase
      .from('crm_coaches')
      .select('id, email')
      .in('email', batch);
    // Going on would file every coach's reply as mail from a stranger.
    if (error) throw new Error(`Coach lookup failed: ${error.message}`);
    for (const row of (exactRows ?? []) as CoachEmailRow[]) {
      if (row.email) byEmail.set(row.email.toLowerCase(), row.id);
    }
  }

  const stillMissing = senders
    .filter((sender) => !byEmail.has(sender))
    .slice(0, MAX_CASE_INSENSITIVE_LOOKUPS);
  const fuzzy = await resolveCoachIdsCaseInsensitive(supabase as unknown as CoachLookupClient, stillMissing);
  for (const [sender, coachId] of fuzzy) byEmail.set(sender, coachId);

  return byEmail;
}

/** Conversations looked up in one run. Newsletters answer nothing, so few messages need it. */
const MAX_CONVERSATIONS = 25;

/**
 * Coaches who answered from another address: their own, or an assistant's. Such an answer is in a conversation we
 * started, so it belongs to the coach whose email it answers. Only when that is one coach: a guess would put somebody's
 * words in the wrong history. Once a person's answer is filed there, their next one in that conversation is too. A
 * conversation that can't be read leaves the message with the other mail, as before.
 */
async function coachesByConversation(
  supabase: ReturnType<typeof createAdminClient>,
  messages: readonly InboundGmailMessage[],
  known: ReadonlyMap<string, string>,
): Promise<Map<InboundGmailMessage, string>> {
  const found = new Map<InboundGmailMessage, string>();
  const strangers = messages
    .filter((m) => m.inReplyTo && m.fromAddress && !known.has(m.fromAddress) && !isOwnContact({ email: m.fromAddress }) && isSenderVerified(m))
    .slice(0, MAX_CONVERSATIONS);
  if (strangers.length === 0) return found;
  const { data: filed, error } = await supabase.from('crm_replies').select('coach_id, thread_id, from_address').in('thread_id', chunkIds(strangers.map((m) => m.threadId))[0]!);
  if (error) throw new Error(`Could not check earlier answers: ${error.message}`);
  const wroteTo = await Promise.all(strangers.map((m) => emailAnswered(m.threadId, m.inReplyTo!).catch(async (err: unknown) => {
    await logServerError(`ingest-gmail-replies: a conversation could not be read: ${describeError(err)}`, { action: 'cron.ingest_gmail_replies', featureArea: 'crm', source: 'cron' }, 'warning');
    return [] as string[];
  })));
  const coaches = await resolveCoachIdsByEmail(supabase, [...new Set(wroteTo.flat())]);
  strangers.forEach((message, i) => {
    const before = filed.filter((r) => r.thread_id === message.threadId && r.from_address?.toLowerCase() === message.fromAddress).map((r) => r.coach_id);
    const ids = new Set([...wroteTo[i]!.map((address) => coaches.get(address)), ...before].filter(Boolean));
    if (ids.size === 1) found.set(message, [...ids][0]!);
  });
  return found;
}

/**
 * A coach's email may have come in as other mail first: before they were in the CRM, or from another address before its
 * conversation was looked at. `waiting` still stands in the Inbox; `done` was dealt with there. One nobody saved isn't
 * in the map.
 */
async function savedAsOtherMail(supabase: ReturnType<typeof createAdminClient>, messages: readonly InboundGmailMessage[]): Promise<Map<string, 'waiting' | 'done'>> {
  const saved = new Map<string, 'waiting' | 'done'>();
  // Message ids are much longer than ours, and a filter travels in the address.
  for (const batch of chunkIds(messages.map(messageKey), 50)) {
    const { data, error } = await supabase.from('crm_unmatched_inbound').select('message_id, reviewed').in('message_id', batch);
    if (error) throw new Error(`Could not check the other mail: ${error.message}`);
    for (const row of data) saved.set(row.message_id, row.reviewed ? 'done' : 'waiting');
  }
  return saved;
}

/** Takes answers that are now in a coach's history out of the other mail, the way filing one by hand does. */
async function fileOtherMail(supabase: ReturnType<typeof createAdminClient>, replies: ReadonlyArray<{ message: InboundGmailMessage; coachId: string }>): Promise<void> {
  for (const { message, coachId } of replies) {
    // The sender picks the message id, so it alone could name somebody else's email.
    const { error } = await supabase.from('crm_unmatched_inbound').update({ reviewed: true, promoted_coach_id: coachId }).eq('message_id', messageKey(message)).eq('from_address', message.fromAddress!);
    if (error) await logServerError(`ingest-gmail-replies: an answer stayed in the other mail too: ${error.message}`, { action: 'cron.ingest_gmail_replies', featureArea: 'crm', source: 'cron' });
  }
}

/** The crm_replies row for a coach reply (the bulk upsert and the single-row writer share it). */
function replyRow(message: InboundGmailMessage, fromAddress: string, coachId: string) {
  return {
    coach_id: coachId,
    thread_id: message.threadId,
    message_id: messageKey(message),
    in_reply_to: message.inReplyTo,
    from_address: fromAddress,
    to_addresses: message.toAddresses,
    subject: message.subject,
    body_text: message.bodyText,
    body_html: message.bodyHtml,
    received_at: message.receivedAt,
    raw_payload: { source: 'gmail_poll', gmail_id: message.gmailId },
    is_read: false,
  };
}

/** Upsert a coach reply. Returns true when a row was written. */
async function insertReply(
  supabase: ReturnType<typeof createAdminClient>,
  message: InboundGmailMessage,
  fromAddress: string,
  coachId: string,
): Promise<boolean> {
  // message_id is UNIQUE — ignore duplicates so overlapping lookbacks are free.
  const { error } = await supabase.from('crm_replies').upsert(
    replyRow(message, fromAddress, coachId),
    { onConflict: 'message_id', ignoreDuplicates: true },
  );
  if (error) {
    await logServerError(`ingest-gmail-replies reply upsert failed: ${error.message}`, {
      action: 'cron.ingest_gmail_replies',
      featureArea: 'crm',
      source: 'cron',
      extra: { gmailId: message.gmailId },
    });
    return false;
  }
  return true;
}

/**
 * Capture inbound mail whose sender matches no coach. Returns true when a row
 * was written.
 *
 * A failure here is logged rather than swallowed: this path exists because
 * inbound signal was disappearing silently, so it must never fail silently.
 */
async function insertUnmatched(
  supabase: ReturnType<typeof createAdminClient>,
  message: InboundGmailMessage,
  fromAddress: string,
  window: string,
): Promise<boolean> {
  const row = unmatchedRow(message, fromAddress, window);

  // fromUntyped is the repo's centralized escape hatch for tables not yet in
  // the generated Database types (src/lib/supabase/untyped.ts); its `string`
  // fallback arm accepts this table without editing that file. Consider adding
  // 'crm_unmatched_inbound' to the UntypedTable union until `db:types` is
  // regenerated post-apply.
  const { error } = (await fromUntyped(supabase, 'crm_unmatched_inbound').upsert(row, {
    onConflict: 'message_id',
    ignoreDuplicates: true,
  })) as { error: { message: string } | null };

  if (error) {
    await logServerError(`ingest-gmail-replies unmatched capture failed: ${error.message}`, {
      action: 'cron.ingest_gmail_replies',
      featureArea: 'crm',
      source: 'cron',
      extra: { gmailId: message.gmailId, fromAddress },
    });
    return false;
  }
  return true;
}

/** The crm_unmatched_inbound row for a message from an unknown sender (the bulk upsert and the single-row writer share it). */
function unmatchedRow(message: InboundGmailMessage, fromAddress: string, window: string): UnmatchedInboundInsert {
  return {
    message_id: messageKey(message),
    thread_id: message.threadId,
    // Stored with the sender's ORIGINAL casing on purpose (the migration's
    // COMMENT says so): the case-sensitivity bug above is far easier to
    // recognise in a review queue when the raw casing survives.
    from_address: message.fromAddressRaw ?? fromAddress,
    to_addresses: message.toAddresses,
    subject: message.subject,
    body_text: message.bodyText,
    body_html: message.bodyHtml,
    received_at: message.receivedAt,
    raw_payload: {
      source: 'gmail_poll',
      gmail_id: message.gmailId,
      normalized_from: fromAddress,
      window,
      gmail_message: message.rawPayload,
    },
    reviewed: false,
  };
}

/**
 * Dedupe key. Prefer the RFC Message-ID (stable across mailboxes and across a
 * re-ingest); fall back to the Gmail id, which is at least stable within this
 * mailbox. Both tables enforce UNIQUE on it.
 */
function messageKey(message: InboundGmailMessage): string {
  return message.messageIdHeader ?? `gmail:${message.gmailId}`;
}

// --- "Reply STOP" ------------------------------------------------------------

/**
 * Puts everyone who asked us to stop on the do-not-email list. A message that is already saved was acted on when it
 * came in, and an admin may have allowed them again since. Runs before the messages are saved, for the same reason.
 */
async function honorStopRequests(
  supabase: ReturnType<typeof createAdminClient>,
  messages: InboundGmailMessage[],
  coachOf: (message: InboundGmailMessage) => string | null,
): Promise<{ added: number; failed: ReadonlySet<InboundGmailMessage> }> {
  const saved = new Set<string>();
  for (const batch of chunkIds(messages.map(messageKey))) {
    const found = await Promise.all((['crm_replies', 'crm_unmatched_inbound'] as const).map((table) => supabase.from(table).select('message_id').in('message_id', batch)));
    for (const { data, error } of found) {
      if (error) throw new Error(`Could not check which messages are saved: ${error.message}`);
      for (const row of data ?? []) saved.add(row.message_id);
    }
  }
  let added = 0;
  const failed = new Set<InboundGmailMessage>();
  for (const message of messages) {
    if (saved.has(messageKey(message))) continue;
    const email = message.fromAddress!;
    const outcome = await stopEmailing(supabase, { email, coachId: coachOf(message), via: 'reply' });
    if (outcome === 'added') added++;
    if (outcome === 'failed') failed.add(message);
  }
  return { added, failed };
}

// --- Bounce processing --------------------------------------------------------

interface BounceOutcome { recipients: number; suppressed: number; coachesMarked: number; }

/** Servers give up within a few days, so a report that comes later is about something else. */
const BOUNCE_WITHIN_MS = 14 * 24 * 60 * 60 * 1000;
/** One report names one address, or the few it was sent to together. */
const MOST_BOUNCED = 20;

/**
 * Handle one bounce/DSN message: extract the failed address(es), suppress
 * each, flip the matching coach's email_status. Never throws — every write is
 * best-effort/logged, matching insertReply/insertUnmatched's style.
 *
 * Anybody can send something that looks like a bounce, so it counts only for a
 * coach we emailed lately. One that comes before its email is logged is read
 * again by the next runs.
 */
async function processBounce(
  supabase: ReturnType<typeof createAdminClient>,
  message: InboundGmailMessage,
): Promise<BounceOutcome> {
  const recipients = extractBouncedRecipients(message);
  if (recipients.length === 0) {
    await logServerError(
      `ingest-gmail-replies: bounce with no extractable recipient (gmail ${message.gmailId})`,
      { action: 'cron.ingest_gmail_replies', featureArea: 'crm', source: 'cron', extra: { gmailId: message.gmailId } },
      'warning',
    );
    return { recipients: 0, suppressed: 0, coachesMarked: 0 };
  }
  let suppressed = 0;
  let coachesMarked = 0;
  for (const address of recipients.slice(0, MOST_BOUNCED)) {
    const coachId = await coachEmailedLately(supabase, address);
    if (!coachId) continue;
    if (await suppressBouncedEmail(supabase, address)) suppressed++;
    if (await markCoachBounced(supabase, coachId, address)) coachesMarked++;
  }
  return { recipients: recipients.length, suppressed, coachesMarked };
}

/**
 * Idempotently add a bounced address to crm_email_suppressions. Returns true
 * only when a row was actually inserted -- the caller counts those.
 *
 * NOTE: src/app/api/webhooks/resend/route.ts's suppressEmail() still uses the
 * check-then-insert shape this one moved away from, and carries the same benign
 * race (the UNIQUE constraint prevents the duplicate; the loser surfaces as a
 * logged error). Worth converting for the same reason, but it is a separate
 * path with its own callers and was not touched here.
 * (was: mirrors resend/route.ts's suppressEmail() -- check-then-insert;
 * the table's real UNIQUE(email, reason) constraint is the backstop). reason
 * 'hard_bounce' / source 'admin' are both confirmed live values against
 * crm_email_suppressions_reason_check / _source_check — 'admin' is already
 * used by existing rows in this exact table.
 */
async function suppressBouncedEmail(
  supabase: ReturnType<typeof createAdminClient>,
  email: string,
): Promise<boolean> {
  const normalized = email.toLowerCase().trim();
  if (!normalized) return false;
  try {
    // Let the UNIQUE (email, reason) constraint BE the check, rather than
    // SELECTing first and then inserting.
    //
    // The read-then-write version was correct in outcome but wrong in its
    // failure mode. Two bounces for the same address -- concurrent cron ticks,
    // or two messages in one tick -- could both see no existing row and both
    // insert. The constraint stopped the duplicate, so the data was never
    // wrong; the loser got 23505, which the catch below swallowed and reported
    // as "bounce suppression failed". A benign race therefore produced a
    // spurious error, in a queue where most entries are already not errors.
    //
    // ignoreDuplicates makes the second write a no-op instead. There is no
    // check-then-write window left, because there is no check.
    // `.select()` is load-bearing, not decorative. The caller COUNTS the true
    // returns as `suppressed` in the cron's reported result, so this has to
    // keep meaning "newly suppressed" rather than "processed". With
    // ignoreDuplicates a conflicting row is skipped and therefore not
    // returned, so a non-empty result is exactly an insert that happened.
    const { data, error } = await supabase
      .from('crm_email_suppressions')
      .upsert(
        { email: normalized, reason: 'hard_bounce', source: 'admin' },
        { onConflict: 'email,reason', ignoreDuplicates: true },
      )
      .select('id');
    if (error) throw error;
    return (data?.length ?? 0) > 0;
  } catch (err) {
    await logServerError(`ingest-gmail-replies bounce suppression failed for ${normalized}: ${describeError(err)}`, {
      action: 'cron.ingest_gmail_replies', featureArea: 'crm', source: 'cron', extra: { email: normalized },
    });
    return false;
  }
}

/**
 * The coach with this address, if we emailed them lately. The address is
 * matched case-insensitively (crm_coaches.email is plain text, not citext), so
 * this needs ilike plus an exact compare, like pass 2 of resolveCoachIdsByEmail.
 */
async function coachEmailedLately(supabase: ReturnType<typeof createAdminClient>, email: string): Promise<string | null> {
  const normalized = email.toLowerCase().trim();
  if (!normalized) return null;
  try {
    const { data: rows, error } = await supabase.from('crm_coaches').select('id, email').ilike('email', escapeLikePattern(normalized)).limit(5);
    if (error) throw error;
    const coach = ((rows ?? []) as CoachEmailRow[]).find((r) => r.email?.toLowerCase() === normalized);
    if (!coach) return null;
    const { data: sent, error: sentError } = await supabase
      .from('crm_contact_log')
      .select('id')
      .eq('coach_id', coach.id)
      .eq('contact_type', 'email')
      .gte('contact_date', new Date(Date.now() - BOUNCE_WITHIN_MS).toISOString())
      .limit(1);
    if (sentError) throw sentError;
    return sent.length > 0 ? coach.id : null;
  } catch (err) {
    await logServerError(`ingest-gmail-replies could not check who a bounce is about: ${describeError(err)}`, {
      action: 'cron.ingest_gmail_replies', featureArea: 'crm', source: 'cron',
    });
    return null;
  }
}

/** Flip crm_coaches.email_status='bounced' for a coach whose address bounced. */
async function markCoachBounced(
  supabase: ReturnType<typeof createAdminClient>,
  coachId: string,
  email: string,
): Promise<boolean> {
  try {
    const { error } = await supabase
      .from('crm_coaches')
      .update({ email_status: 'bounced', updated_at: new Date().toISOString() })
      .eq('id', coachId);
    if (error) throw error;
    return true;
  } catch (err) {
    await logServerError(`ingest-gmail-replies bounce email_status update failed for ${email}: ${describeError(err)}`, {
      action: 'cron.ingest_gmail_replies', featureArea: 'crm', source: 'cron', extra: { email },
    });
    return false;
  }
}

// --- Sent-mail sync (attribution) --------------------------------------------

/**
 * Backfill crm_contact_log from the mailbox's own Sent folder so a coach
 * reply has a send record to attribute against (item 4). Does NOT recover the
 * April BCC blasts — Gmail never exposes Bcc recipients on the sender's own
 * Sent copy (the To header on those is literally "undisclosed-recipients:;"),
 * which is the documented, structural reason those never matched. This closes
 * the gap for any 1:1 send made straight from the Gmail UI going forward.
 *
 * Idempotent: dedupes on metadata.gmail_message_id via readContactLogGmailId
 * — the SAME key crm-gmail-send.ts's recordGmailTouch() already stamps on
 * every app-sent email, so a message sent through the app is never
 * double-logged here, and re-running this cron is a no-op for rows it
 * already wrote.
 */
async function syncSentMail(
  supabase: ReturnType<typeof createAdminClient>,
  lookback: number | DateRange,
  maxMessages: number,
): Promise<{ scanned: number; listed: number; matched: number; inserted: number; missed: number; failed: boolean }> {
  let page: MailPage<SentGmailMessage>;
  try {
    page = await listSentMessages(lookback, maxMessages);
  } catch (err) {
    await logServerError(`ingest-gmail-replies sent-mail list failed: ${describeError(err)}`, {
      action: 'cron.ingest_gmail_replies', featureArea: 'crm', source: 'cron',
    });
    return { scanned: 0, listed: 0, matched: 0, inserted: 0, missed: 0, failed: true };
  }
  const { messages: sent, listed, skipped } = page;
  if (sent.length === 0) return { scanned: 0, listed, matched: 0, inserted: 0, missed: skipped, failed: false };

  const recipients = Array.from(new Set(sent.flatMap((m) => m.toAddresses)));
  const coachByEmail = await resolveCoachIdsByEmail(supabase, recipients);

  const candidateIds = sent
    .filter((m) => m.toAddresses.some((a) => coachByEmail.has(a)))
    .map((m) => m.gmailId);
  const existingKeys = await existingGmailContactLogKeys(supabase, candidateIds);

  let matched = 0;
  const toLog: Array<{ message: SentGmailMessage; coachId: string }> = [];
  for (const message of sent) {
    // EVERY matching recipient gets a row, not just the first. One
    // message addressed to three coaches is three sends; logging only
    // coach A leaves B and C with no send record, and because the dedupe
    // key includes the gmail id, later runs would skip the message
    // entirely and never repair them. Their replies would then have
    // nothing to attribute against — precisely the failure this sync
    // exists to close.
    const coachIds = Array.from(
      new Set(
        message.toAddresses
          .map((a) => coachByEmail.get(a))
          .filter((id): id is string => Boolean(id)),
      ),
    );
    matched += coachIds.length;
    for (const coachId of coachIds) {
      if (existingKeys.has(`${message.gmailId}::${coachId}`)) continue;
      toLog.push({ message, coachId });
    }
  }
  const byHand = await loggedByHand(supabase, toLog);
  const missing = toLog.filter((r) => !byHand.has(r));

  // One insert per batch instead of one per row (Sentry N+1
  // JAVASCRIPT-NEXTJS-TG). A multi-row insert is one statement, but a failed
  // answer may still have committed (the reply lost on the way back), and
  // crm_contact_log has no unique key to catch a second copy. So before the
  // row-by-row retry the batch's keys are read again and only the rows still
  // missing are written; if that read fails the batch waits for the next run.
  const inserted = await writeInBatches(missing, {
    writeMany: (batch) =>
      supabase.from('crm_contact_log').insert(batch.map((r) => sentContactLogRow(r.message, r.coachId))),
    writeOne: (r) => insertSentContactLog(supabase, r.message, r.coachId),
    unwritten: async (batch) => {
      const landed = await existingGmailContactLogKeys(supabase, Array.from(new Set(batch.map((r) => r.message.gmailId))));
      return batch.filter((r) => !landed.has(`${r.message.gmailId}::${r.coachId}`));
    },
    onSkipped: (batch, err) =>
      logServerError(`ingest-gmail-replies sent-mail retry skipped (${batch.length} rows): ${describeError(err)}`, {
        action: 'cron.ingest_gmail_replies', featureArea: 'crm', source: 'cron',
      }),
  });
  return { scanned: sent.length, listed, matched, inserted, missed: skipped + missing.length - inserted, failed: false };
}

/**
 * Which (gmail_message_id, coach_id) pairs are already logged.
 *
 * This IS the whole idempotency contract — crm_contact_log has no unique
 * constraint on the gmail id, so nothing downstream catches a wrong answer.
 * Two rules follow from that:
 *
 *  1. FAIL CLOSED. A swallowed error would read as "nothing is logged yet"
 *     and re-insert every message in the window, once per run, forever. We
 *     throw instead so syncSentMail aborts without writing.
 *  2. CHUNK. `candidateIds` can hold up to MAX_MESSAGES ids; supabase-js
 *     puts an `.in()` list in the query string, and ~500 ids is roughly
 *     10 KB — past the usual 8 KB URL/header limit at the gateway. A 414
 *     would have hit rule 1 anyway, but chunking stops it happening at all.
 *     Each chunk is bounded well under PostgREST's 1000-row cap.
 */
async function existingGmailContactLogKeys(
  supabase: ReturnType<typeof createAdminClient>,
  gmailIds: string[],
): Promise<Set<string>> {
  const out = new Set<string>();
  if (gmailIds.length === 0) return out;

  const CHUNK = 50;
  for (let i = 0; i < gmailIds.length; i += CHUNK) {
    const chunk = gmailIds.slice(i, i + CHUNK);
    const { data, error } = await supabase
      .from('crm_contact_log')
      .select('coach_id, metadata')
      .in('metadata->>gmail_message_id', chunk)
      .range(0, 999);

    if (error) {
      throw new Error(
        `sent-sync dedupe lookup failed (${chunk.length} ids): ${error.message}. ` +
          'Aborting without writing — re-inserting would duplicate contact-log rows.',
      );
    }

    for (const row of data ?? []) {
      const id = readContactLogGmailId(row.metadata);
      if (id && row.coach_id) out.add(`${id}::${row.coach_id}`);
    }
  }
  return out;
}

/**
 * Messages someone already logged by hand: an email to the same coach within a
 * day, in a row with no Gmail id, with the same subject or none (the log forms
 * don't ask for one). A mass email without one doesn't count: a personal one can
 * follow the same day. Each hand-logged row stands for one message, the closest in time,
 * so a second email that day is still logged; a message that already has its
 * own row takes its hand-logged twin with it. Emails sent by hand in a batch are
 * logged as mass emails, each with its subject: those count under the same
 * subject. One that Resend sent was never in Gmail, so it stands for nothing here.
 * Throws like the lookup above, for its reason.
 */
async function loggedByHand<T extends { message: SentGmailMessage; coachId: string }>(
  supabase: ReturnType<typeof createAdminClient>,
  rows: readonly T[],
): Promise<Set<T>> {
  const DAY_MS = 24 * 60 * 60 * 1000;
  const subject = (s: string | null) => (s ?? '').trim().toLowerCase();
  const found = new Set<T>();
  if (rows.length === 0) return found;
  const times = rows.map((r) => Date.parse(r.message.sentAt));
  const from = new Date(Math.min(...times) - 2 * DAY_MS).toISOString();
  const to = new Date(Math.max(...times) + 2 * DAY_MS).toISOString();
  for (const ids of chunkIds([...new Set(rows.map((r) => r.coachId))], 50)) {
    const { data, error } = await supabase
      .from('crm_contact_log')
      .select('coach_id, contact_type, subject, notes, contact_date, resend_message_id, metadata')
      .in('coach_id', ids)
      .eq('contact_type', 'email')
      .gte('contact_date', from)
      .lte('contact_date', to)
      .range(0, 999);
    if (error) throw new Error(`sent-sync hand-logged lookup failed: ${error.message}`);

    const byHand = data.filter((d) => !d.resend_message_id && !readContactLogGmailId(d.metadata) && (d.subject || !isMassEmail(d)));
    const messages = [
      ...rows.filter((r) => ids.includes(r.coachId))
        .map((row) => ({ row, coachId: row.coachId, subject: row.message.subject, at: Date.parse(row.message.sentAt) })),
      ...data.filter((d) => readContactLogGmailId(d.metadata))
        .map((d) => ({ row: null, coachId: d.coach_id, subject: d.subject, at: Date.parse(d.contact_date) })),
    ];
    const pairs = byHand
      .flatMap((log) => messages
        .filter((m) => m.coachId === log.coach_id && (!log.subject || subject(log.subject) === subject(m.subject)))
        .map((m) => ({ log, m, gap: Math.abs(Date.parse(log.contact_date) - m.at) })))
      .filter((pair) => pair.gap < DAY_MS)
      .sort((a, b) => a.gap - b.gap);
    const used = new Set<unknown>();
    for (const { log, m } of pairs) {
      if (used.has(log) || used.has(m)) continue;
      used.add(log).add(m);
      if (m.row) found.add(m.row);
    }
  }
  return found;
}

/** The crm_contact_log row for one coach on one sent message (the bulk insert and the single-row writer share it). */
function sentContactLogRow(message: SentGmailMessage, coachId: string) {
  return {
    coach_id: coachId,
    contact_type: 'email' as const,
    subject: message.subject,
    notes: 'Synced from Gmail Sent (ingest-gmail-replies)',
    contact_date: message.sentAt,
    metadata: { channel: 'gmail_api', gmail_message_id: message.gmailId, gmail_thread_id: message.threadId, source: 'gmail_sent_sync' },
  };
}

/** Insert one sent-mail contact-log row. created_by intentionally omitted
 *  (nullable FK — this write has no human actor, unlike recordGmailTouch's
 *  app-triggered send). contact_date is the ACTUAL send time so a wide
 *  backfill lands with correct history instead of "now". */
async function insertSentContactLog(
  supabase: ReturnType<typeof createAdminClient>,
  message: SentGmailMessage,
  coachId: string,
): Promise<boolean> {
  const { error } = await supabase.from('crm_contact_log').insert(sentContactLogRow(message, coachId));
  if (error) {
    await logServerError(`ingest-gmail-replies sent-mail contact-log insert failed: ${error.message}`, {
      action: 'cron.ingest_gmail_replies', featureArea: 'crm', source: 'cron',
      extra: { gmailId: message.gmailId, coachId },
    });
    return false;
  }
  return true;
}

/**
 * Build the 200 for a run that did no work because the integration is not
 * usable, and raise a throttled alert.
 *
 * WHY STILL A 200. recordJobRun marks a run 'failed' only when the handler
 * throws or resolves a >=400 Response, and either would make the cron platform
 * retry a condition that only a human in Google Workspace Admin can clear. So
 * the HTTP contract stays 200 and the degradation is expressed where it can be
 * seen without causing retries:
 *
 *   - `skipped` + `detail` in the body. job-log.ts's extractOutcomeMetadata()
 *     lifts both into background_job_logs.metadata, so the cron board can tell
 *     "ran and did work" from "ran and did nothing", which a bare 'completed'
 *     could not.
 *   - a throttled logServerError at `warning`, which lands in admin_events and
 *     Sentry. This is the part that was missing: the old route returned
 *     {ok:true, skipped:'not-armed'} and nothing anywhere ever said so, which
 *     is how six weeks of green checkmarks hid an integration that had never
 *     ingested a single message.
 */
async function degradedResponse(reason: DegradedReason, detail: string): Promise<NextResponse> {
  await reportDegraded(reason, detail);
  return NextResponse.json({ ok: true, degraded: true, skipped: reason, detail });
}

/** Alert at most once per UTC day per reason. Never throws. */
async function reportDegraded(reason: DegradedReason, detail: string): Promise<void> {
  try {
    // Layer 1: in-process, guards against a burst of manual re-triggers landing
    // on one warm instance before any of them has written its job-log row.
    if (!shouldEmit(`cron.${JOB_TYPE}.${reason}`, DEGRADED_BURST_WINDOW_MS)) return;
    // Layer 2: durable. Cron invocations are cold starts, so layer 1's map is
    // empty on essentially every scheduled run and cannot deliver a daily rule
    // on its own.
    if (await alreadyAlertedToday(reason)) return;

    await logServerError(
      `ingest-gmail-replies is degraded (${reason}) — inbound coach replies are NOT being captured. ${detail}`,
      {
        action: 'cron.ingest_gmail_replies',
        featureArea: 'crm',
        source: 'cron',
        errorCode: `ingest_gmail_replies.${reason}`,
        extra: { reason },
      },
      'warning',
    );
  } catch {
    // Alerting must never fail the cron. A dropped alert is recoverable; a
    // failed run that stops ingesting mail is not.
  }
}

/**
 * True when an earlier run TODAY (UTC) already reported the same degraded
 * reason — the throttle that keeps a 24x/day cron from filing 24 alerts.
 *
 * background_job_logs is the store because it is the only cross-invocation
 * memory available without new schema, and recordJobRun already writes
 * `metadata.skipped` there for exactly this route (job-log.ts documents
 * ingest-gmail-replies as its motivating example). Keying on the calendar day
 * rather than a rolling 24h window matters: a rolling window seeded by the
 * first alert would be re-armed by every subsequent degraded run and suppress
 * the alert forever, which is the bug being fixed, not a fix for it.
 *
 * The current run's own row is written after this handler returns, so it can
 * never suppress its own alert.
 */
async function alreadyAlertedToday(reason: DegradedReason): Promise<boolean> {
  try {
    const now = new Date();
    const startOfUtcDay = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
    ).toISOString();

    const admin = createAdminClient();
    const { data } = await admin
      .from('background_job_logs')
      .select('metadata')
      .eq('job_type', JOB_TYPE)
      .gte('started_at', startOfUtcDay)
      .order('started_at', { ascending: false })
      .limit(50);

    return (data ?? []).some((row) => skippedReasonOf(row.metadata) === reason);
  } catch {
    // Unreadable job log => let the alert through. Over-reporting a real
    // outage beats staying silent about one.
    return false;
  }
}

/** Read `metadata.skipped` off a background_job_logs row, or null. */
function skippedReasonOf(metadata: Json | null): string | null {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return null;
  const value = metadata.skipped;
  return typeof value === 'string' ? value : null;
}
