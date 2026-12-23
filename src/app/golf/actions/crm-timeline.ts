'use server';

/**
 * Server actions powering the CRM coach activity timeline.
 *
 * `getCoachTimeline` performs a UNION-ALL across 11 sources:
 *   1. crm_contact_log     -> source='contact_log'
 *   2. email_events        -> source='email_event' (joined via contact_log)
 *   3. crm_events          -> source='crm_event'
 *   4. crm_notes           -> source='note'
 *   5. crm_tasks           -> source='task'
 *   6. crm_replies         -> source='reply'
 *   7. golf_demo_sessions  -> source='demo_session'
 *   8. emails              -> source='app_mail' (what the product sent a coach who
 *                             uses it; the outreach in that table is already in 1)
 *   9. demo_requests       -> source='demo_request' (asked for one on the website)
 *  10. crm_booking_opens   -> source='booking_open' (opened the page to book a time)
 *  11. crm_demo_opens      -> source='demo_open' (opened their own link to the live demo)
 *
 * 2026-07-29: crm_replies was the missing sixth. Every other source is outbound
 * activity (what we sent, scheduled, or logged) or internal record-keeping — so a
 * coach's timeline could show six touches from us and give no indication that
 * they had written back. That is the one event a rep most needs to see, and it
 * was the only one absent.
 *
 * 2026-07-31: golf_demo_sessions was entirely absent, despite being the single
 * strongest buying signal in the system.
 * Joined primarily on the (now largely backfilled) crm_coach_id FK, with a
 * fallback to a case-insensitive email match for the handful of sessions that
 * predate the backfill. `golf_demo_sessions` has a RESTRICTIVE deny-all RLS
 * policy (confirmed live), so unlike every other source in this file it is
 * read via createAdminClient(), not the RLS-scoped client — see the try/catch
 * around that query below. Rows marked 'automated' are left out: a mail
 * filter opened the link, not a coach.
 *
 * Implementation runs the reads in parallel via Promise.all and merges the
 * results in TypeScript. This avoids needing a Postgres RPC + leans on the
 * per-table RLS Stream A applies in its migrations (admin-only reads).
 *
 * 2026-12-21: the default window was the last 90 days, so 448 of the 467
 * coaches with logged contact opened to "No activity yet". The whole history is
 * the default now. `getCoachHistory` reads several coaches at once (a school)
 * and names any source that failed, so a failed read never looks like silence.
 *
 * Auth: every call enforces admin role.
 */

import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { isMassEmail, subjectOf } from '@/lib/crm/activity-model';
import { escapeLikePattern } from '@/lib/crm/ingest-batching';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import { logServerError } from '@/lib/server-error-logger';
import type { TimelineItem } from '@/app/golf/admin/crm/types/foundations';

// ---------------------------------------------------------------------------
// Auth helper — mirrors the resend-activity.ts pattern.
// ---------------------------------------------------------------------------
async function requireAdmin() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Unauthorized');

  const { data: profile } = await supabase
    .from('users')
    .select('role')
    .eq('id', user.id)
    .single<{ role: string }>();

  if (!profile || profile.role !== 'admin') {
    throw new Error('Forbidden');
  }

  return supabase;
}

// ---------------------------------------------------------------------------
// Internal row shapes (only the columns we actually read).
// ---------------------------------------------------------------------------
interface ContactLogRow {
  id: string;
  coach_id?: string | null;
  contact_type: string | null;
  contact_date: string | null;
  subject: string | null;
  notes: string | null;
  next_action?: string | null;
  created_by: string | null;
  resend_message_id?: string | null;
  metadata?: Record<string, unknown> | null;
}

interface AppMailRow {
  resend_message_id: string;
  to_addresses: string[];
  subject: string | null;
  sent_at: string | null;
  first_seen_at: string;
  bounced_at: string | null;
}

interface DemoRequestRow {
  id: string;
  email: string;
  organization: string | null;
  message: string | null;
  created_at: string | null;
  crm_coach_id: string | null;
}

interface EmailEventRow {
  id: string;
  event_type: string;
  occurred_at: string;
  recipient_email: string | null;
  resend_message_id: string | null;
  contact_log_id: string | null;
  crm_contact_log: { coach_id: string | null } | null;
}

interface CrmEventRow {
  id: string;
  coach_id?: string | null;
  event_type: string | null;
  title: string | null;
  description: string | null;
  start_time: string | null;
  end_time: string | null;
  location: string | null;
  meeting_url: string | null;
  status: string | null;
  outcome: string | null;
  created_by: string | null;
}

interface CrmNoteRow {
  id: string;
  coach_id?: string | null;
  body: string;
  kind: string;
  is_pinned: boolean | null;
  author_id: string | null;
  created_at: string;
}

interface CrmTaskRow {
  id: string;
  coach_id?: string | null;
  title: string;
  description: string | null;
  status: string;
  kind: string | null;
  priority: string | null;
  assignee_id: string | null;
  created_by: string | null;
  due_at: string | null;
  completed_at: string | null;
  created_at: string;
}

interface CrmReplyRow {
  id: string;
  coach_id?: string | null;
  from_address: string;
  subject: string | null;
  body_text: string | null;
  received_at: string;
  is_read: boolean;
  thread_id: string | null;
  message_id: string;
  contact_log_id: string | null;
}

interface DemoSessionTimelineRow {
  id: string;
  name: string;
  email: string;
  school: string | null;
  referrer: string | null;
  entered_at: string;
  traffic_quality: string | null;
  quality_reason: string | null;
  crm_coach_id: string | null;
}

// Minimal shape for the coach-email lookup that powers the demo-session
// fallback join — not rendered as a timeline item itself.
interface CoachEmailRow {
  id: string;
  email: string | null;
}

// ---------------------------------------------------------------------------
// getCoachTimeline — merged DESC list of activity events for one coach.
// ---------------------------------------------------------------------------
export async function getCoachTimeline(
  coachId: string,
  opts?: { limit?: number; since?: string },
): Promise<TimelineItem[]> {
  if (!coachId) return [];
  const supabase = await requireAdmin();
  assertCoachIds([coachId]);
  return (await loadHistory(supabase, [coachId], opts)).items;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_COACHES = 200;

/** The ids go into a raw filter below, and nine queries run per call. */
function assertCoachIds(ids: unknown): asserts ids is string[] {
  if (!Array.isArray(ids) || ids.length > MAX_COACHES || !ids.every((id) => typeof id === 'string' && UUID.test(id))) {
    throw new Error('Invalid coach selection');
  }
}

/** One coach's or one school's history, with the sources that could not be read. */
export interface CoachHistory {
  items: TimelineItem[];
  failedSources: string[];
}

export async function getCoachHistory(
  coachIds: string[],
  opts?: { limit?: number; since?: string },
): Promise<CoachHistory> {
  const supabase = await requireAdmin();
  assertCoachIds(coachIds);
  const parts = await Promise.all(
    chunkIds([...new Set(coachIds)]).map((batch) => loadHistory(supabase, batch, opts)),
  );
  return {
    items: parts
      .flatMap((p) => p.items)
      .sort((x, y) => Date.parse(y.occurred_at) - Date.parse(x.occurred_at)),
    failedSources: [...new Set(parts.flatMap((p) => p.failedSources))],
  };
}

const SOURCE_LABELS: Record<string, string> = {
  contact_log: 'emails and calls',
  email_events: 'opens and deliveries',
  crm_events: 'meetings',
  crm_booking_opens: 'looks at your times',
  crm_demo_opens: 'opens of the demo link',
  crm_notes: 'notes',
  crm_tasks: 'tasks',
  crm_replies: 'replies',
  crm_coaches_email_lookup: 'demo visits',
  golf_demo_sessions: 'demo visits',
  demo_requests: 'demo requests',
  app_mail: 'email from the app',
};

/** A customer gets one or more a day, so only the newest are read. */
const APP_MAIL = 100;
const ALL_TIME = '1970-01-01T00:00:00.000Z';

/** `idChunk` is one chunk of coach ids, so it is safe in a filter. */
async function loadHistory(
  supabase: Awaited<ReturnType<typeof requireAdmin>>,
  idChunk: string[],
  opts?: { limit?: number; since?: string },
): Promise<CoachHistory> {
  const limit = opts?.limit ?? 500;
  const since = opts?.since ?? ALL_TIME;

  // Run the 6 RLS-scoped source queries (+ a coach-email lookup) in parallel.
  // We don't fail the whole timeline if a single source errors — just log and
  // continue with an empty bucket.
  const [
    contactLogRes,
    emailEventsRes,
    crmEventsRes,
    crmNotesRes,
    crmTasksRes,
    crmRepliesRes,
    bookingOpensRes,
    demoOpensRes,
    coachEmailRes,
  ] = await Promise.all([
    // 1. Contact log entries (email/call/demo/meeting/note actions)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (supabase as any)
      .from('crm_contact_log')
      .select('id, coach_id, contact_type, contact_date, subject, notes, next_action, created_by, resend_message_id, metadata')
      .in('coach_id', idChunk)
      .gte('contact_date', since)
      .order('contact_date', { ascending: false })
      .limit(limit),

    // 2. Email events (sent/delivered/opened/clicked/bounced/complained/unsubscribed)
    //    These don't have coach_id directly — filter via the joined contact_log.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (supabase as any)
      .from('email_events')
      .select('id, event_type, occurred_at, recipient_email, resend_message_id, contact_log_id, crm_contact_log!inner(coach_id)')
      .in('crm_contact_log.coach_id', idChunk)
      .gte('occurred_at', since)
      .order('occurred_at', { ascending: false })
      .limit(limit),

    // 3. CRM events (scheduled demos / meetings / follow-ups)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (supabase as any)
      .from('crm_events')
      .select('id, coach_id, event_type, title, description, start_time, end_time, location, meeting_url, status, outcome, created_by')
      .in('coach_id', idChunk)
      .gte('start_time', since)
      .order('start_time', { ascending: false })
      .limit(limit),

    // 4. Notes (Phase 1 new table — Stream A migration T2)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (supabase as any)
      .from('crm_notes')
      .select('id, coach_id, body, kind, is_pinned, author_id, created_at')
      .in('coach_id', idChunk)
      .gte('created_at', since)
      .order('created_at', { ascending: false })
      .limit(limit),

    // 5. Tasks (Phase 1 new table — Stream A migration T3)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (supabase as any)
      .from('crm_tasks')
      .select('id, coach_id, title, description, status, kind, priority, assignee_id, created_by, due_at, completed_at, created_at')
      .in('coach_id', idChunk)
      .gte('created_at', since)
      .order('created_at', { ascending: false })
      .limit(limit),

    // 6. Inbound replies from the coach (Gmail poll / Resend inbound)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (supabase as any)
      .from('crm_replies')
      .select('id, coach_id, from_address, subject, body_text, received_at, is_read, thread_id, message_id, contact_log_id')
      .in('coach_id', idChunk)
      .gte('received_at', since)
      .order('received_at', { ascending: false })
      .limit(limit),

    // Opens of the booking page. A mail scanner's are left out.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (supabase as any)
      .from('crm_booking_opens')
      .select('id, coach_id, opened_at')
      .in('coach_id', idChunk)
      .neq('traffic_quality', 'automated')
      .gte('opened_at', since)
      .order('opened_at', { ascending: false })
      .limit(limit),

    // Opens of the link to the live demo, the same way.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (supabase as any)
      .from('crm_demo_opens')
      .select('id, coach_id, opened_at')
      .in('coach_id', idChunk)
      .neq('traffic_quality', 'automated')
      .gte('opened_at', since)
      .order('opened_at', { ascending: false })
      .limit(limit),

    // 7a. Coach email — not rendered itself, only used below to fall back-match
    // golf_demo_sessions rows that predate the crm_coach_id backfill.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (supabase as any)
      .from('crm_coaches')
      .select('id, email')
      .in('id', idChunk),
  ]);

  // 7b. Demo sessions (golf_demo_sessions). This runs outside the Promise.all
  // batch above because it depends on coachEmailRes for its fallback match,
  // and it reads through createAdminClient() rather than the RLS-scoped
  // `supabase` client — the table carries a RESTRICTIVE deny-all policy on
  // {public} (which covers `authenticated` too), so the admin-gated caller
  // (requireAdmin() already ran above) is the only way to read it at all.
  // Wrapped in its own try/catch so a misconfigured service-role env var
  // degrades to "demo sessions missing" rather than throwing past the admin
  // check and blanking the whole timeline.
  const coachIdByEmail = new Map(
    ((coachEmailRes?.data ?? []) as CoachEmailRow[])
      .filter((c) => c.email)
      .map((c) => [c.email!.trim().toLowerCase(), c.id] as const),
  );
  let demoSessionsRes: { data: DemoSessionTimelineRow[] | null; error: unknown };
  let demoRequestsRes: { data: DemoRequestRow[] | null; error: unknown };
  try {
    const admin = createAdminClient();
    // `.or()` takes a RAW PostgREST expression, so each address is quoted, with
    // its wildcards escaped. A `*` is a wildcard PostgREST has no escape for.
    // The ids were checked by assertCoachIds.
    const pattern = (email: string) => `"${escapeLikePattern(email).replace(/[\\"]/g, (c) => `\\${c}`)}"`;
    const matchClause = [
      `crm_coach_id.in.(${idChunk.join(',')})`,
      ...[...coachIdByEmail.keys()].filter((email) => !email.includes('*')).map((email) => `email.ilike.${pattern(email)}`),
    ].join(',');
    const requests = admin
      .from('demo_requests')
      .select('id, email, organization, message, created_at, crm_coach_id')
      .or(matchClause)
      .gte('created_at', since)
      .order('created_at', { ascending: false })
      .limit(limit);
    const visits = (admin as unknown as { from: (t: string) => any }) // eslint-disable-line @typescript-eslint/no-explicit-any
      .from('golf_demo_sessions')
      .select('id, name, email, school, referrer, entered_at, traffic_quality, quality_reason, crm_coach_id')
      .or(matchClause)
      // Chained .or() calls AND together in PostgREST — this is a second,
      // independent OR-group applied on top of the coach-match group above.
      // CLICKS ARE SCANNER NOISE elsewhere in this file; the analogous rule for
      // demo sessions is 'automated' traffic is a bot, not a coach — never
      // surface it as engagement. NULL is treated as showable (unclassified).
      .or('traffic_quality.is.null,traffic_quality.neq.automated')
      .gte('entered_at', since)
      .order('entered_at', { ascending: false })
      .limit(limit);
    [demoSessionsRes, demoRequestsRes] = await Promise.all([visits, requests]);
  } catch (error) {
    demoSessionsRes = { data: null, error };
    demoRequestsRes = { data: null, error };
  }

  // 8. Mail from the product: sign-up, passwords, messages. Resend reports it by address only.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const appMailRes: { data: AppMailRow[] | null; error: unknown } = coachIdByEmail.size === 0 ? { data: [], error: null } : await (supabase as any)
    .from('emails')
    .select('resend_message_id, to_addresses, subject, sent_at, first_seen_at, bounced_at')
    .eq('source', 'transactional')
    .is('contact_log_id', null)
    .overlaps('to_addresses', [...coachIdByEmail.keys()])
    .gte('first_seen_at', since)
    .order('first_seen_at', { ascending: false })
    .limit(APP_MAIL);

  // A partial history is better than none, so a failed source is logged and
  // named to the caller instead of thrown.
  const failedSources = new Set<string>();
  for (const [name, res] of [
    ['contact_log', contactLogRes],
    ['email_events', emailEventsRes],
    ['crm_events', crmEventsRes],
    ['crm_notes', crmNotesRes],
    ['crm_tasks', crmTasksRes],
    ['crm_replies', crmRepliesRes],
    ['crm_booking_opens', bookingOpensRes],
    ['crm_demo_opens', demoOpensRes],
    ['crm_coaches_email_lookup', coachEmailRes],
    ['golf_demo_sessions', demoSessionsRes],
    ['demo_requests', demoRequestsRes],
    ['app_mail', appMailRes],
  ] as const) {
    if (res?.error) {
      failedSources.add(SOURCE_LABELS[name] ?? name);
      await logServerError(
        `[crm-timeline] ${name} query failed: ${(res.error as { message?: string })?.message ?? String(res.error)}`,
        { action: 'crm_timeline.loadHistory', metadata: { coaches: idChunk.length, source: name } },
      );
    }
  }

  const items: TimelineItem[] = [];

  // ---- contact_log ---------------------------------------------------------
  for (const r of (contactLogRes?.data ?? []) as ContactLogRow[]) {
    if (!r.contact_date) continue;
    const subType = r.contact_type ?? 'note';
    const subject = subjectOf(r);
    const titleSubject = subject ? `: ${subject}` : '';
    items.push({
      id: `contact_log-${r.id}`,
      source: 'contact_log',
      type: subType,
      occurred_at: r.contact_date,
      title: `${humanizeContactType(subType)}${titleSubject}`,
      body: plainNote(r.notes),
      actor_id: r.created_by,
      coach_id: r.coach_id ?? null,
      metadata: {
        contact_log_id: r.id,
        subject,
        next_action: r.next_action ?? null,
        sent_with: r.resend_message_id ? 'resend' : typeof r.metadata?.gmail_message_id === 'string' ? 'gmail' : null,
        follow_up: r.metadata?.follow_up === true,
      },
    });
  }

  // ---- app_mail --------------------------------------------------------------
  for (const r of appMailRes?.data ?? []) {
    items.push({
      id: `app_mail-${r.resend_message_id}`,
      source: 'app_mail',
      type: 'email',
      occurred_at: r.sent_at ?? r.first_seen_at,
      title: r.subject ?? 'Email from the app',
      body: null,
      actor_id: null,
      coach_id: r.to_addresses.map((to) => coachIdByEmail.get(to.trim().toLowerCase())).find(Boolean) ?? null,
      metadata: { bounced: r.bounced_at !== null },
    });
  }

  // ---- demo_request ----------------------------------------------------------
  for (const r of demoRequestsRes.data ?? []) {
    if (!r.created_at) continue;
    items.push({
      id: `demo_request-${r.id}`,
      source: 'demo_request',
      type: 'request',
      occurred_at: r.created_at,
      title: 'Asked for a demo',
      body: r.message,
      actor_id: null,
      coach_id: r.crm_coach_id ?? coachIdByEmail.get(r.email.trim().toLowerCase()) ?? null,
      metadata: { school: r.organization },
    });
  }

  // ---- booking_open, demo_open -------------------------------------------------
  for (const [source, title, res] of [['booking_open', 'Looked at your times', bookingOpensRes], ['demo_open', 'Opened the demo link', demoOpensRes]] as const) {
    for (const r of (res.error ? [] : res.data ?? []) as Array<{ id: string; coach_id: string; opened_at: string }>) {
      items.push({ id: `${source}-${r.id}`, source, type: 'opened', occurred_at: r.opened_at, title, body: null, actor_id: null, coach_id: r.coach_id, metadata: {} });
    }
  }

  // ---- demo_session ----------------------------------------------------------
  // Most demo visits on record are mail filters opening the link in an invite
  // (208 of the 213 imported on 2026-07-20). The query above already leaves
  // 'automated' out, so it never reaches this loop in production.
  // The re-check below is defense in depth, not redundant: it is what makes the
  // exclusion independently verifiable at the mapping layer (and in unit tests
  // that stub the query builder without honoring filters).
  //
  // Placement note: this loop runs before email_events on purpose. The final
  // sort below is untouched (stable, by occurred_at DESC) — on an exact-
  // timestamp tie, push order is the only remaining lever, and a demo tour
  // should read as a stronger signal than an email open/click at the same
  // instant.
  for (const r of (demoSessionsRes?.data ?? []) as DemoSessionTimelineRow[]) {
    if (!r.entered_at) continue;
    if (r.traffic_quality === 'automated') continue;
    items.push({
      id: `demo_session-${r.id}`,
      source: 'demo_session',
      type: r.traffic_quality ?? 'unclassified',
      occurred_at: r.entered_at,
      title: r.school ? `Toured the demo (${r.school})` : 'Toured the demo',
      body: null,
      actor_id: null,
      coach_id: r.crm_coach_id ?? coachIdByEmail.get(r.email.trim().toLowerCase()) ?? null,
      metadata: {
        name: r.name,
        email: r.email,
        school: r.school,
        referrer: r.referrer,
        traffic_quality: r.traffic_quality,
        quality_reason: r.quality_reason,
        matched_via: r.crm_coach_id && idChunk.includes(r.crm_coach_id) ? 'crm_coach_id' : 'email',
      },
    });
  }

  // ---- email_events --------------------------------------------------------
  for (const r of (emailEventsRes?.data ?? []) as EmailEventRow[]) {
    if (!r.occurred_at) continue;
    items.push({
      id: `email_event-${r.id}`,
      source: 'email_event',
      type: r.event_type,
      occurred_at: r.occurred_at,
      title: humanizeEmailEvent(r.event_type),
      body: null,
      actor_id: null,
      coach_id: r.crm_contact_log?.coach_id ?? null,
      metadata: {
        contact_log_id: r.contact_log_id,
        recipient_email: r.recipient_email,
        resend_message_id: r.resend_message_id,
        // CLICKS ARE SCANNER NOISE: 1,073 of 1,219 all-time clicks fired on the
        // day of one 511-email send — that is email-security-gateway link
        // scanning, not coach intent. Never let a click read as stronger than
        // an open; this caveat is what lets the UI label it rather than hide
        // it (we don't silently drop clicks, we contextualize them).
        scanner_caveat: r.event_type === 'email.clicked'
          ? 'Link clicks are frequently automated email-security-gateway scans, not coach intent — do not read as stronger than an open.'
          : null,
      },
    });
  }

  // ---- crm_events ----------------------------------------------------------
  for (const r of (crmEventsRes?.data ?? []) as CrmEventRow[]) {
    if (!r.start_time) continue;
    items.push({
      id: `crm_event-${r.id}`,
      source: 'crm_event',
      type: r.event_type ?? 'other',
      occurred_at: r.start_time,
      title: r.title ?? humanizeCrmEvent(r.event_type ?? 'other'),
      body: r.description,
      actor_id: r.created_by,
      coach_id: r.coach_id ?? null,
      metadata: {
        end_time: r.end_time,
        location: r.location,
        meeting_url: r.meeting_url,
        status: r.status,
        outcome: r.outcome,
      },
    });
  }

  // ---- crm_notes -----------------------------------------------------------
  for (const r of (crmNotesRes?.data ?? []) as CrmNoteRow[]) {
    items.push({
      id: `note-${r.id}`,
      source: 'note',
      type: r.kind,
      occurred_at: r.created_at,
      title: humanizeNoteKind(r.kind),
      body: r.body,
      actor_id: r.author_id,
      coach_id: r.coach_id ?? null,
      metadata: {
        is_pinned: r.is_pinned ?? false,
      },
    });
  }

  // ---- crm_tasks -----------------------------------------------------------
  for (const r of (crmTasksRes?.data ?? []) as CrmTaskRow[]) {
    // Tasks expose two timeline beats: creation and completion. We surface the
    // most-recent beat (completed_at if completed, else created_at).
    const occurredAt = r.completed_at ?? r.created_at;
    const subType = `${r.status}${r.kind ? `:${r.kind}` : ''}`;
    items.push({
      id: `task-${r.id}`,
      source: 'task',
      type: subType,
      occurred_at: occurredAt,
      title: r.title,
      body: r.description,
      actor_id: r.assignee_id ?? r.created_by,
      coach_id: r.coach_id ?? null,
      metadata: {
        status: r.status,
        kind: r.kind,
        priority: r.priority,
        due_at: r.due_at,
        completed_at: r.completed_at,
      },
    });
  }

  // ---- crm_replies ---------------------------------------------------------
  for (const r of (crmRepliesRes?.data ?? []) as CrmReplyRow[]) {
    if (!r.received_at) continue;
    items.push({
      id: `reply-${r.id}`,
      source: 'reply',
      // Unread is the actionable state, so it belongs in the sub-type where the
      // UI can style on it, not buried in metadata.
      type: r.is_read ? 'read' : 'unread',
      occurred_at: r.received_at,
      title: r.subject ? `Wrote back: ${r.subject.replace(/^(\s*re:\s*)+/i, '')}` : 'Wrote back',
      // body_text can be a full quoted thread; the timeline clamps display, and
      // truncating here would throw away text a rep may want to expand.
      body: r.body_text,
      // Deliberately null: the coach wrote this, and actor_id resolves against
      // `users` (our internal staff). Attributing an inbound reply to a staff
      // member would be wrong in exactly the way that matters.
      actor_id: null,
      coach_id: r.coach_id ?? null,
      metadata: {
        from_address: r.from_address,
        subject: r.subject,
        is_read: r.is_read,
        thread_id: r.thread_id,
        message_id: r.message_id,
        contact_log_id: r.contact_log_id,
      },
    });
  }

  // Final sort: most-recent first.
  items.sort((a, b) => {
    const at = new Date(a.occurred_at).getTime();
    const bt = new Date(b.occurred_at).getTime();
    return bt - at;
  });

  // Opens and deliveries outnumber everything else, so a long history drops the
  // oldest of those first, and says so when emails or replies did not all fit.
  const events = items.filter((i) => i.source === 'email_event');
  const kept = new Set(events.slice(0, Math.max(0, limit - (items.length - events.length))));
  if (contactLogRes?.data?.length === limit) failedSources.add('the oldest emails and calls');
  if (crmRepliesRes?.data?.length === limit) failedSources.add('the oldest replies');
  return {
    items: items.filter((i) => i.source !== 'email_event' || kept.has(i)),
    failedSources: [...failedSources],
  };
}

// ---------------------------------------------------------------------------
// Title-builders — small label normalizers for the per-source sub-types.
// ---------------------------------------------------------------------------
/** What the senders write in a log row's note, in words for the person reading it. */
function plainNote(note: string | null): string | null {
  if (!note) return note;
  if (note.startsWith('Synced from Gmail Sent')) return 'Sent from Gmail';
  if (note === 'Sent via Gmail (direct)') return 'Sent from the CRM';
  return isMassEmail({ contact_type: 'email', notes: note }) ? 'Mass email' : note;
}

function humanizeContactType(t: string): string {
  switch (t) {
    case 'email':   return 'Email';
    case 'call':    return 'Call';
    case 'demo':    return 'Demo';
    case 'meeting': return 'Meeting';
    case 'note':    return 'Note';
    default:        return t.charAt(0).toUpperCase() + t.slice(1);
  }
}

function humanizeEmailEvent(t: string): string {
  switch (t) {
    case 'email.sent':         return 'Email sent';
    case 'email.delivered':    return 'Email delivered';
    case 'email.opened':       return 'Email opened';
    case 'email.clicked':      return 'Email link clicked (likely scanner)';
    case 'email.bounced':      return 'Email bounced';
    case 'email.complained':   return 'Marked as spam';
    case 'email.unsubscribed': return 'Unsubscribed';
    case 'email.delivery_delayed': return 'Email delayed';
    default:                   return t.replace(/^email\./, '').replace(/_/g, ' ');
  }
}

function humanizeCrmEvent(t: string): string {
  switch (t) {
    case 'demo':           return 'Demo scheduled';
    case 'follow_up':      return 'Follow-up';
    case 'call':           return 'Call';
    case 'meeting':        return 'Meeting';
    case 'email_reminder': return 'Email reminder';
    default:               return t.replace(/_/g, ' ');
  }
}

function humanizeNoteKind(k: string): string {
  switch (k) {
    case 'note':            return 'Note';
    case 'call_log':        return 'Call log';
    case 'meeting_summary': return 'Meeting summary';
    case 'internal':        return 'Internal note';
    default:                return 'Note';
  }
}
