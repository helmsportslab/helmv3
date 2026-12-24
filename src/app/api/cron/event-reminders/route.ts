/**
 * Event-reminder cron.
 *
 * Sends reminders (in-app row + push + email) for upcoming events. Two SLOTS
 * per event, on an HOURLY schedule (`0 * * * *` in vercel.json):
 *   - `event_reminder_24h`: the EARLY reminder
 *   - `event_reminder_1h`:  the LATE reminder
 *
 * PER-TEAM LEAD TIMES (2026-07-25, migration 20260725150000). Those two
 * notification_type strings are now SLOT IDENTIFIERS, not literal durations:
 * each team sets its own `event_reminder_early_hours` /
 * `event_reminder_late_minutes` on `golf_team_settings`, defaulting to the 24h
 * / 1h this route used to hard-code. Keeping the historical strings preserves
 * the UNIQUE (event_id, user_id, notification_type) idempotency key and every
 * already-sent row; all user-facing copy is generated from the team's ACTUAL
 * lead, so nothing says "Tomorrow" for a team set to 3 days.
 *
 * Because leads now differ per team, the events query looks ahead by the widest
 * lead ANY team could configure (`MAX_REMINDER_LEAD_MS`) in one pass, then
 * filters each event against its own team's window in process. One query, not
 * one per team.
 *
 * Idempotency comes from the UNIQUE (event_id, user_id, notification_type)
 * constraint on golf_calendar_notifications. Ordering matters: the external
 * fan-out (push + email) is AWAITED first, and the reminder row is only
 * upserted for recipients whose sends succeeded. A failed or frozen send is
 * therefore NOT marked done and is retried on the next hourly tick; the
 * upsert's ignoreDuplicates keeps re-runs a no-op for already-reminded users.
 *
 * All fetches are paginated (PostgREST hard-caps responses at 1000 rows) and
 * id-lists are chunked to keep request URLs bounded.
 *
 * Auth: Vercel Cron sends `Authorization: Bearer ${CRON_SECRET}`.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { fromUntyped } from '@/lib/supabase/untyped';
import { sendPushNotification } from '@/lib/notifications/push';
import { sendEmailNotification } from '@/lib/notifications/email';
import { CLASS_EVENT_TYPE } from '@/lib/calendar/class-events';
import { logServerError, logServerEvent } from '@/lib/server-error-logger';
import { recordJobRun } from '@/lib/admin/job-log';
import {
  MAX_REMINDER_LEAD_MS,
  REMINDER_WINDOW_MARGIN_MS,
  EVENT_REMINDER_FALLBACK,
  resolveEventReminderSettings,
  formatLead,
  type TeamEventReminderSettings,
  type EventReminderRow,
} from '@/lib/golf/event-reminder-settings';
import { describeError } from '@/lib/utils/describe-error';
import { getValidTimezone, DEFAULT_TIMEZONE } from '@/lib/calendar/timezone';
import { requireCronAuth } from '@/lib/cron/auth';

export const runtime = 'nodejs';
export const maxDuration = 300;
export const dynamic = 'force-dynamic';


/** Stop launching new send batches past this point so the row upsert for
 * already-completed sends always lands within maxDuration (300s). Recipients
 * skipped at the deadline are simply not marked and retry next tick. */
const SOFT_DEADLINE_MS = 240 * 1000;

/** Recipients fanned out concurrently per batch. */
const SEND_CONCURRENCY = 8;

/** Max ids per `.in(...)` filter to keep request URLs bounded. */
const ID_CHUNK_SIZE = 200;

type ReminderKind = 'event_reminder_24h' | 'event_reminder_1h';

interface EventRow {
  id: string;
  title: string;
  start_time: string;
  location: string | null;
  team_id: string;
}

interface AttendanceRow {
  event_id: string;
  player_id: string;
  status: string | null;
}

interface KindResult {
  sent: number;
  failed: number;
  skipped: number;
  /**
   * Distinct reasons the sends rejected — deduped and bounded.
   *
   * `failed` used to be a bare counter and the rejection REASON was discarded
   * (`Promise.allSettled(...).forEach(o => { if (rejected) failed += 1 })`).
   * That is how a live production failure stayed invisible for two days:
   * `coachhelm-safety-net` code invoked from this route was rejecting with
   * `permission denied for view baseball_coaches_public`, allSettled absorbed
   * it, the route still returned 200 `success: true`, `recordJobRun` recorded
   * `completed`, and the Jobs board showed the cron healthy. Sentry saw 47
   * occurrences (via the Supabase driver's own instrumentation) that no Bridge
   * surface could reach — verified 2026-08-27, escalating.
   *
   * A count answers "how many"; only the reason answers "what is wrong".
   */
  failureReasons: string[];
}

/** Bounded so one systemic failure cannot write a reason per recipient. */
const MAX_FAILURE_REASONS = 5;

/** Collapse rejections to distinct, bounded, human-readable causes. */
function summarizeFailureReasons(reasons: readonly string[]): string[] {
  const seen: string[] = [];
  for (const reason of reasons) {
    const trimmed = reason.trim().slice(0, 300);
    if (trimmed && !seen.includes(trimmed)) seen.push(trimmed);
    if (seen.length >= MAX_FAILURE_REASONS) break;
  }
  return seen;
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

export async function GET(req: NextRequest) {
  // Constant-time secret comparison. The inline `!==` this replaces
  // short-circuits at the first differing byte, so response latency leaks a
  // prefix-match oracle against CRON_SECRET. `cronSecretMatches` compares
  // buffer lengths first (timingSafeEqual THROWS on a length mismatch) and
  // still fails closed when the secret is unset.
  const unauthorized = requireCronAuth(req);
  if (unauthorized) return unauthorized;

  return recordJobRun('event-reminders', async () => {
    const supabase = createAdminClient();
    const now = new Date();
    const deadlineAt = Date.now() + SOFT_DEADLINE_MS;

    // No initializers: the catch below returns, so these are definitely
    // assigned wherever they are read (also silences CodeQL useless-assignment).
    let result24h: KindResult;
    let result1h: KindResult;

    try {
      // One look-ahead covering the widest lead any team can configure, plus
      // that team's settings, shared by both slots. Fetching this once (rather
      // than once per slot) also guarantees the two slots agree on which teams
      // have reminders switched off.
      const { events, settingsByTeam, tzByTeam } = await loadWindow(supabase, now);
      result24h = await dispatchReminders(supabase, now, events, settingsByTeam, tzByTeam, 'event_reminder_24h', deadlineAt);
      result1h = await dispatchReminders(supabase, now, events, settingsByTeam, tzByTeam, 'event_reminder_1h', deadlineAt);
    } catch (err) {
      await logServerError(
        `cron.eventReminders failed: ${describeError(err)}`,
        { action: 'cron.eventReminders', featureArea: 'calendar' },
        'error',
      );
      return NextResponse.json({ success: false, error: String(err) }, { status: 500 });
    }

    const cleared = await readEndedReminders(supabase, now);

    const anyActivity =
      result24h.sent + result24h.failed + result24h.skipped +
      result1h.sent + result1h.failed + result1h.skipped > 0;

    const failureReasons = summarizeFailureReasons([
      ...result24h.failureReasons,
      ...result1h.failureReasons,
    ]);
    const totalFailed = result24h.failed + result1h.failed;
    const totalSent = result24h.sent + result1h.sent;

    // A cause, not just a count. Previously a rejection incremented `failed`
    // and the reason was discarded, so this summary said "failed=47" with no
    // way to learn WHY from any Bridge surface — the actual
    // `permission denied for view baseball_coaches_public` existed only in
    // Sentry, via the Supabase driver's own instrumentation.
    if (failureReasons.length > 0) {
      await logServerError(
        `cron.eventReminders sends failed (${totalFailed}): ${failureReasons.join(' | ')}`,
        {
          action: 'cron.eventReminders.sendFailure',
          featureArea: 'calendar',
          extra: { failureReasons, failed: totalFailed, sent: totalSent },
        },
        'error',
      );
    }

    // DELIBERATELY still 200, even when every send failed.
    //
    // A first attempt at this returned 500 on `sent === 0 && failed > 0` so the
    // Jobs board would go red. Two existing tests rejected it, and they were
    // right: this route's documented contract is that an unsent recipient is
    // simply not marked done and retries on the next hourly tick. With a single
    // recipient, `sent === 0` is also what one flaky APNs push looks like — so
    // that rule would have turned a self-healing retry into a red cron.
    //
    // The bug was never the status code. It was that the CAUSE was invisible:
    // the rejection reason was discarded, so no Bridge surface could ever show
    // why. That is fixed above (an `error`-severity row carrying the distinct
    // reasons) and below (the reasons ride in the response body, which
    // `recordJobRun`'s metadata extractor captures as top-level scalars).
    if (anyActivity) {
      const summarySeverity = result24h.failed + result1h.failed > 0 ? 'warning' : 'info';
      await logServerEvent(
        `event_reminders cron 24h sent=${result24h.sent} failed=${result24h.failed} ` +
        `1h sent=${result1h.sent} failed=${result1h.failed}`,
        {
          action: 'cron.eventReminders.summary',
          featureArea: 'calendar',
          extra: { result24h, result1h },
          // One Bridge stream per severity. The counts are short numbers the
          // incident-signature normaliser keeps, so hashing the message made
          // every distinct tally its own incident (c6641939, 6da1400f).
          dbFingerprint: `cron-event-reminders-summary:${summarySeverity}`,
        },
        summarySeverity,
      );
    }

    return NextResponse.json({
      success: true,
      inserted24h: result24h.sent,
      inserted1h: result1h.sent,
      failed24h: result24h.failed,
      failed1h: result1h.failed,
      skipped24h: result24h.skipped,
      skipped1h: result1h.skipped,
      endedEventsCleared: cleared,
      // A STRING, not the array: recordJobRun's extractOutcomeMetadata keeps
      // only top-level scalars and drops arrays, so an array here would be
      // silently absent from background_job_logs.metadata -- the exact shape
      // of invisibility this change exists to remove. Empty when nothing
      // failed, so a healthy run reads as such.
      failureReasons: failureReasons.join(' | '),
    });
  });
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** Only events that ended this recently: a run never goes back over the reminders that piled up before it. */
const ENDED_WITHIN_MS = 2 * DAY_MS;
/** A multi-day tournament starts days before it ends. */
const LONGEST_EVENT_MS = 14 * DAY_MS;
/** How long an event with no end time is taken to last. */
const NO_END_MS = 3 * 60 * 60 * 1000;

function endedAt(e: { start_time: string; end_time: string | null; all_day: boolean | null }): number {
  if (e.end_time) return new Date(e.end_time).getTime();
  return new Date(e.start_time).getTime() + (e.all_day ? DAY_MS : NO_END_MS);
}

/**
 * A reminder is no news once its event is over: it is marked read, so the bell stops counting "Practice at 3" that
 * evening (messages-31). The row stays in the list. Best-effort: a failure is logged, and the next tick tries again.
 * Answers how many events it went over.
 */
async function readEndedReminders(supabase: ReturnType<typeof createAdminClient>, now: Date): Promise<number> {
  try {
    const { data, error } = await fetchAllRowsResult((from, to) =>
      supabase
        .from('golf_events')
        .select('id, start_time, end_time, all_day')
        .gt('start_time', new Date(now.getTime() - LONGEST_EVENT_MS).toISOString())
        .lte('start_time', now.toISOString())
        .neq('event_type', CLASS_EVENT_TYPE)
        .eq('requires_rsvp', true)
        .order('id', { ascending: true })
        .range(from, to),
      undefined,
      { table: 'golf_events', action: 'readEndedReminders', feature: 'calendar_events', sport: 'golf' },
    );
    if (error) throw error;
    const ended = (data ?? []).filter((e) => {
      const ago = now.getTime() - endedAt(e);
      return ago >= 0 && ago <= ENDED_WITHIN_MS;
    });
    for (const ids of chunk(ended.map((e) => e.id), ID_CHUNK_SIZE)) {
      const { error: writeError } = await supabase
        .from('golf_calendar_notifications')
        .update({ read_at: now.toISOString() })
        .in('event_id', ids)
        .in('notification_type', ['event_reminder_24h', 'event_reminder_1h'])
        .is('read_at', null);
      if (writeError) throw writeError;
    }
    return ended.length;
  } catch (err) {
    await logServerError(
      `cron.eventReminders could not clear the reminders of ended events: ${describeError(err)}`,
      { action: 'cron.eventReminders.clearEnded', featureArea: 'calendar' },
      'warning',
    );
    return 0;
  }
}

/**
 * One platform-wide look-ahead plus the reminder settings of every team that
 * appears in it.
 *
 * The look-ahead is the WIDEST lead any team can configure. That over-fetches
 * for teams on shorter leads — the per-team filter in `dispatchReminders`
 * discards those rows — but it is one bounded query instead of one per team,
 * and the volume is capped by the CHECK constraint's 7-day ceiling.
 */
async function loadWindow(
  supabase: ReturnType<typeof createAdminClient>,
  now: Date,
): Promise<{
  events: EventRow[];
  settingsByTeam: Map<string, TeamEventReminderSettings>;
  tzByTeam: Map<string, string>;
}> {
  const nowIso = now.toISOString();
  const horizon = new Date(now.getTime() + MAX_REMINDER_LEAD_MS).toISOString();

  // Skip cancelled events. Schema uses cancelled_at (timestamp set when an
  // event is cancelled) plus a status enum that includes 'cancelled'. Both
  // are checked so we don't remind on either signal.
  // Paginated: this is a platform-wide fetch, so it can exceed the PostgREST
  // 1000-row cap once enough teams have events in the window.
  const { data: events, error: eventsErr } = await fetchAllRowsResult((from, to) =>
    supabase
      .from('golf_events')
      .select('id, title, start_time, location, cancelled_at, status, team_id')
      .gt('start_time', nowIso)
      .lte('start_time', horizon)
      .is('cancelled_at', null)
      .neq('status', 'cancelled')
      // A synced class meeting is one player's personal commitment on the team
      // calendar, not a team event (see class-events.ts for the two markers).
      // This cron emails every non-declined attendee of whatever it finds, so a
      // class row reaching it would announce one student's timetable to
      // everyone on that event.
      //
      // Nothing has leaked, because nothing writes attendance for class rows:
      // measured 2026-08-17, all 1,427 class events — 1,275 of them still in
      // the future — carry ZERO golf_event_attendance rows, so the recipient
      // set is empty. That is an unenforced data coincidence propping up a
      // privacy boundary, not a guarantee. Any future RSVP, backfill or
      // mark-present path turns "no recipients" into a leaked timetable.
      .neq('event_type', CLASS_EVENT_TYPE)
      // Owner, 2026-10-08: RSVPs are off unless the coach turns them on, and players get no notification for an event
      // that doesn't ask for replies, so an event without RSVPs gets no reminders either.
      .eq('requires_rsvp', true)
      .order('id', { ascending: true })
      .range(from, to),
    undefined,
    { table: 'golf_events', action: 'loadWindow', feature: 'calendar_events', sport: 'golf' },
  );

  if (eventsErr) {
    throw new Error(`fetch events: ${eventsErr.message}`);
  }

  const eventRows = (events ?? []) as EventRow[];
  const settingsByTeam = new Map<string, TeamEventReminderSettings>();
  const tzByTeam = new Map<string, string>();
  if (eventRows.length === 0) return { events: eventRows, settingsByTeam, tzByTeam };

  const teamIds = Array.from(new Set(eventRows.map((e) => e.team_id).filter(Boolean)));
  for (const ids of chunk(teamIds, ID_CHUNK_SIZE)) {
    // `fromUntyped`: the three reminder columns land with migration
    // 20260725150000 and are not in the generated database types until those
    // are regenerated. Same idiom the settings panel uses for this table.
    const { data: rows, error: settingsErr } = await fetchAllRowsResult((from, to) =>
      fromUntyped(supabase, 'golf_team_settings')
        .select(
          'team_id, event_reminders_enabled, event_reminder_early_hours, event_reminder_late_minutes, timezone',
        )
        .in('team_id', ids)
        .order('team_id', { ascending: true })
        .range(from, to),
      undefined,
      { table: 'golf_team_settings', action: 'loadWindow', feature: 'calendar_events', sport: 'golf' },
    );
    if (settingsErr) {
      throw new Error(`fetch team settings: ${settingsErr.message}`);
    }
    for (const row of rows ?? []) {
      const r = row as EventReminderRow & { team_id: string; timezone?: string | null };
      settingsByTeam.set(r.team_id, resolveEventReminderSettings(r));
      // Carried SEPARATELY from TeamEventReminderSettings on purpose: that type
      // is a tested contract with its own fallback shape, and the timezone is
      // not a reminder setting — it is the team's display zone, read here only
      // because this select already has the row.
      tzByTeam.set(r.team_id, getValidTimezone(r.timezone));
    }
  }

  return { events: eventRows, settingsByTeam, tzByTeam };
}

async function dispatchReminders(
  supabase: ReturnType<typeof createAdminClient>,
  now: Date,
  allEvents: EventRow[],
  settingsByTeam: Map<string, TeamEventReminderSettings>,
  tzByTeam: Map<string, string>,
  kind: ReminderKind,
  deadlineAt: number,
): Promise<KindResult> {
  const nowMs = now.getTime();

  // Narrow the shared look-ahead to the events whose OWN team wants this slot
  // fired right now. A team with reminders switched off drops out here, before
  // any attendance or user data is read for it.
  const leadByEventId = new Map<string, number>();
  const eventRows = allEvents.filter((e) => {
    const settings = settingsByTeam.get(e.team_id) ?? EVENT_REMINDER_FALLBACK;
    if (!settings.enabled) return false;
    const leadMinutes =
      kind === 'event_reminder_24h' ? settings.earlyHours * 60 : settings.lateMinutes;
    const startMs = new Date(e.start_time).getTime();
    if (!Number.isFinite(startMs)) return false;
    const untilStart = startMs - nowMs;
    // `(now, now + lead + margin]`. Every legal lead keeps this window wider
    // than the hourly tick gap, so an event can't slip between two ticks
    // without ever being reminded.
    if (untilStart <= 0 || untilStart > leadMinutes * 60 * 1000 + REMINDER_WINDOW_MARGIN_MS) {
      return false;
    }
    leadByEventId.set(e.id, leadMinutes);
    return true;
  });

  if (eventRows.length === 0) return { sent: 0, failed: 0, skipped: 0, failureReasons: [] };

  const eventIds = eventRows.map((e) => e.id);

  // Pull invited attendees, chunked + paginated. We deliberately reuse
  // golf_event_attendance rows (the table that holds invite state) rather
  // than re-deriving from team membership: a player who explicitly declined
  // shouldn't get a 1h reminder.
  const attendanceRows: AttendanceRow[] = [];
  for (const ids of chunk(eventIds, ID_CHUNK_SIZE)) {
    const { data: attendance, error: attendanceErr } = await fetchAllRowsResult((from, to) =>
      supabase
        .from('golf_event_attendance')
        .select('event_id, player_id, status')
        .in('event_id', ids)
        .order('id', { ascending: true })
        .range(from, to),
      undefined,
      { table: 'golf_event_attendance', action: 'dispatchReminders', feature: 'calendar_events', sport: 'golf' },
    );
    if (attendanceErr) {
      throw new Error(`fetch attendance: ${attendanceErr.message}`);
    }
    attendanceRows.push(...((attendance ?? []) as AttendanceRow[]));
  }

  // Only players still on the event's team: an attendance row outlives the player's place on the roster, so a player
  // who left or was made inactive kept getting reminders (calendar audit F6).
  const activeByTeam = new Set<string>();
  const reminderTeamIds = Array.from(new Set(eventRows.map((e) => e.team_id).filter(Boolean)));
  for (const ids of chunk(reminderTeamIds, ID_CHUNK_SIZE)) {
    const { data: members, error: membersErr } = await fetchAllRowsResult((from, to) =>
      supabase
        .from('golf_team_members')
        .select('team_id, player_id')
        .in('team_id', ids)
        .eq('status', 'active')
        .order('id', { ascending: true })
        .range(from, to),
      undefined,
      { table: 'golf_team_members', action: 'dispatchReminders', feature: 'calendar_events', sport: 'golf' },
    );
    if (membersErr) {
      throw new Error(`fetch roster: ${membersErr.message}`);
    }
    for (const m of (members ?? []) as Array<{ team_id: string; player_id: string | null }>) {
      if (m.player_id) activeByTeam.add(`${m.team_id}:${m.player_id}`);
    }
  }
  const teamOfEvent = new Map(eventRows.map((e) => [e.id, e.team_id]));

  // Skip declined and anyone no longer on the active roster; remind everyone else (pending, accepted, tentative).
  const eligible = attendanceRows.filter(
    (a) => a.status !== 'declined' && activeByTeam.has(`${teamOfEvent.get(a.event_id)}:${a.player_id}`),
  );
  if (eligible.length === 0) return { sent: 0, failed: 0, skipped: 0, failureReasons: [] };

  const playerIds = Array.from(new Set(eligible.map((a) => a.player_id)));
  const userIdByPlayerId = new Map<string, string>();
  for (const ids of chunk(playerIds, ID_CHUNK_SIZE)) {
    const { data: players, error: playersErr } = await fetchAllRowsResult((from, to) =>
      supabase
        .from('golf_players')
        .select('id, user_id')
        .in('id', ids)
        .order('id', { ascending: true })
        .range(from, to),
      undefined,
      { table: 'golf_players', action: 'dispatchReminders', feature: 'calendar_events', sport: 'golf' },
    );
    if (playersErr) {
      throw new Error(`fetch players: ${playersErr.message}`);
    }
    for (const p of players ?? []) {
      if (p.user_id) userIdByPlayerId.set(p.id, p.user_id);
    }
  }

  const eventById = new Map(eventRows.map((e) => [e.id, e]));

  // Already-reminded (event, user) pairs for this cadence. Sends happen BEFORE
  // the reminder row lands, so this read (not the upsert) is what dedupes
  // across hourly ticks.
  const alreadySent = new Set<string>();
  for (const ids of chunk(eventIds, ID_CHUNK_SIZE)) {
    const { data: existing, error: existingErr } = await fetchAllRowsResult((from, to) =>
      supabase
        .from('golf_calendar_notifications')
        .select('event_id, user_id')
        .eq('notification_type', kind)
        .in('event_id', ids)
        .order('id', { ascending: true })
        .range(from, to),
      undefined,
      { table: 'golf_calendar_notifications', action: 'dispatchReminders', feature: 'calendar_events', sport: 'golf' },
    );
    if (existingErr) {
      throw new Error(`fetch existing notifications: ${existingErr.message}`);
    }
    for (const row of existing ?? []) {
      alreadySent.add(`${row.event_id}:${row.user_id}`);
    }
  }

  interface Recipient {
    userId: string;
    event: EventRow;
  }

  const pending: Recipient[] = [];
  const seen = new Set<string>();
  for (const a of eligible) {
    const userId = userIdByPlayerId.get(a.player_id);
    const event = eventById.get(a.event_id);
    if (!userId || !event) continue;
    const key = `${a.event_id}:${userId}`;
    if (alreadySent.has(key) || seen.has(key)) continue;
    seen.add(key);
    pending.push({ userId, event });
  }

  if (pending.length === 0) return { sent: 0, failed: 0, skipped: 0, failureReasons: [] };

  const rawFailureReasons: string[] = [];

  // Email needs each user's address; fetch once for the whole pending set.
  const pendingUserIds = Array.from(new Set(pending.map((r) => r.userId)));
  const emailByUserId = new Map<string, string>();
  for (const ids of chunk(pendingUserIds, ID_CHUNK_SIZE)) {
    const { data: userRows, error: usersErr } = await fetchAllRowsResult((from, to) =>
      supabase
        .from('users')
        .select('id, email')
        .in('id', ids)
        .order('id', { ascending: true })
        .range(from, to),
      undefined,
      { table: 'users', action: 'dispatchReminders', feature: 'calendar_events', sport: 'golf' },
    );
    if (usersErr) {
      throw new Error(`fetch users: ${usersErr.message}`);
    }
    for (const u of userRows ?? []) {
      if (u.email) emailByUserId.set(u.id, u.email);
    }
  }

  // Fan out push + email per recipient, awaited in bounded-concurrency
  // batches. Only recipients whose sends fully succeed get a reminder row;
  // failures (and deadline-skipped recipients) stay unmarked and are
  // retried on the next hourly tick.
  const succeeded: Recipient[] = [];
  let failed = 0;
  let skipped = 0;

  for (let i = 0; i < pending.length; i += SEND_CONCURRENCY) {
    if (Date.now() >= deadlineAt) {
      skipped += pending.length - i;
      break;
    }
    const batch = pending.slice(i, i + SEND_CONCURRENCY);
    const outcomes = await Promise.allSettled(
      batch.map((recipient) =>
        sendReminderToRecipient(
          recipient.userId,
          recipient.event,
          leadByEventId.get(recipient.event.id) ?? 0,
          emailByUserId,
          tzByTeam.get(recipient.event.team_id) ?? DEFAULT_TIMEZONE,
        ),
      ),
    );
    outcomes.forEach((outcome, idx) => {
      const recipient = batch[idx];
      if (!recipient) return;
      if (outcome.status === 'fulfilled' && outcome.value) {
        succeeded.push(recipient);
        return;
      }
      failed += 1;
      // Keep the REASON. Counting a rejection and dropping why it rejected is
      // what let a permission-denied failure read as a healthy cron.
      if (outcome.status === 'rejected') {
        rawFailureReasons.push(describeError(outcome.reason));
      } else {
        // Fulfilled-but-falsey: the send reported failure without throwing.
        rawFailureReasons.push('send returned a falsey result (no exception)');
      }
    });
  }

  if (succeeded.length === 0) {
    return { sent: 0, failed, skipped, failureReasons: summarizeFailureReasons(rawFailureReasons) };
  }

  const notifications = succeeded.map(({ userId, event }) => ({
    user_id: userId,
    event_id: event.id,
    notification_type: kind,
    // Generated from the team's ACTUAL lead, not from the slot name — a team on
    // a 3-day early reminder must not be told "Tomorrow".
    title: buildTitle(
      event,
      kind,
      leadByEventId.get(event.id) ?? 0,
      now,
      tzByTeam.get(event.team_id) ?? DEFAULT_TIMEZONE,
    ),
    message: buildMessage(event, kind, tzByTeam.get(event.team_id) ?? DEFAULT_TIMEZONE),
    action_url: `/golf/dashboard/calendar?event=${event.id}`,
  }));

  // Idempotent mark: UNIQUE (event_id, user_id, notification_type) +
  // ignoreDuplicates makes concurrent/duplicate runs a no-op.
  const { error: insertErr } = await supabase
    .from('golf_calendar_notifications')
    .upsert(notifications, {
      onConflict: 'event_id,user_id,notification_type',
      ignoreDuplicates: true,
    });

  if (insertErr) {
    throw new Error(`insert notifications: ${insertErr.message}`);
  }

  return {
    sent: succeeded.length,
    failed,
    skipped,
    failureReasons: summarizeFailureReasons(rawFailureReasons),
  };
}

/**
 * Send both external channels for one recipient. Returns true only when every
 * applicable channel succeeded — partial failure leaves the recipient
 * unmarked so the next tick retries (the channel helpers treat opt-outs and
 * missing device tokens as success, so this can't retry forever on users who
 * simply have no push setup).
 */
async function sendReminderToRecipient(
  userId: string,
  event: EventRow,
  leadMinutes: number,
  emailByUserId: Map<string, string>,
  timeZone: string,
): Promise<boolean> {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://helmsportslabs.com';
  const start = new Date(event.start_time);
  const data: Record<string, unknown> = {
    eventId: event.id,
    eventName: event.title,
    eventDate: event.start_time,
    eventDateFormatted: start.toLocaleString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZone,
    }),
    location: event.location || '',
    eventUrl: `${baseUrl}/golf/dashboard/calendar?event=${event.id}`,
    // The template renders this verbatim, so it has to describe the team's real
    // lead ("3 days", "45 minutes") rather than the slot's historical name.
    reminderWindow: formatLead(leadMinutes),
  };

  const email = emailByUserId.get(userId);
  const [pushResult, emailResult] = await Promise.all([
    sendPushNotification('event_rsvp_reminder', userId, data),
    email
      ? sendEmailNotification('event_rsvp_reminder', userId, email, data)
      : Promise.resolve({ success: true as const }),
  ]);

  // A deliberately suppressed email (outbound customer-email kill switch,
  // src/lib/email/outbound-gate.ts) must not read as a send FAILURE here —
  // this function's boolean return marks the reminder "sent" so it is never
  // retried; retrying is pointless (the switch's answer never changes
  // hour to hour) and would otherwise re-fire the push notification on
  // every hourly tick for as long as the switch stays off.
  const emailOk = emailResult.success || emailResult.error === 'customer_email_disabled';
  return pushResult.success && emailOk;
}

/**
 * Notification title. The EARLY slot names the horizon ("In 3 days: …") except
 * at the one lead where English has a better word for it; the LATE slot is
 * always imminent, so "Starting soon" holds at any legal late lead (15–720
 * minutes).
 *
 * When leadMinutes is 24h, check the actual event time to distinguish "Today"
 * from "Tomorrow" — a same-day event should not say "Tomorrow".
 */
/**
 * The team-local calendar day for an instant, as `YYYY-MM-DD`.
 *
 * `en-CA` because it formats as ISO-8601, which makes the strings directly
 * comparable and sortable — `toDateString()` was the previous approach and it
 * resolves in the PROCESS timezone, which on Vercel is UTC.
 */
function localDay(instant: Date, timeZone: string): string {
  return instant.toLocaleDateString('en-CA', { timeZone });
}

function buildTitle(
  event: EventRow,
  kind: ReminderKind,
  leadMinutes: number,
  now: Date,
  timeZone: string,
): string {
  if (kind !== 'event_reminder_24h') return `Starting soon: ${event.title}`;
  if (leadMinutes === 24 * 60) {
    const eventDay = localDay(new Date(event.start_time), timeZone);
    const todayDay = localDay(now, timeZone);
    if (eventDay === todayDay) return `Today: ${event.title}`;
    // Add the day in UTC then re-render in the team's zone. Adding to the
    // team-local calendar date directly would be wrong across a DST boundary,
    // where the local day is not 24h long.
    const tomorrowDay = localDay(new Date(now.getTime() + 24 * 60 * 60 * 1000), timeZone);
    if (eventDay === tomorrowDay) return `Tomorrow: ${event.title}`;
  }
  return `In ${formatLead(leadMinutes)}: ${event.title}`;
}

function buildMessage(event: EventRow, kind: ReminderKind, timeZone: string): string {
  const start = new Date(event.start_time);
  const timeStr = start.toLocaleString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone,
  });
  const locationStr = event.location ? ` at ${event.location}` : '';
  return kind === 'event_reminder_24h'
    ? `${timeStr}${locationStr}`
    : `Starts at ${start.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone })}${locationStr}`;
}
