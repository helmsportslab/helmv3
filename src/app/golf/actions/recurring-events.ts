'use server';

/**
 * Server Actions for Recurring Events
 *
 * Handles:
 * - Creating recurring events with RRULE
 * - Editing recurring events (this/thisAndFuture/all)
 * - Deleting recurring events with scope
 * - Expanding recurring events for display
 * - Managing event exclusions and academic exclusions
 *
 * SERIES MODEL: golf_events has `recurrence_rule` (text) and `parent_event_id`
 * (uuid) columns. A series root has `recurrence_rule` populated and
 * `parent_event_id = NULL`. Sibling occurrences have `parent_event_id =
 * <root.id>` and `recurrence_rule = NULL`. The pre-existing
 * idx_golf_events_parent_event_id partial index makes sibling lookups cheap.
 *
 * Legacy recurring events created before this columns existed had neither
 * field set; series matching for those falls through to a title/team/type
 * heuristic for backward compatibility.
 */

import { anyObjectionableLanguage, OBJECTIONABLE_LANGUAGE_MESSAGE } from '@/lib/moderation/word-filter';
import { after } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { fromUntyped } from '@/lib/supabase/untyped';
import { revalidatePath } from 'next/cache';
import { formatSafeErrorResponse } from '@/lib/validation/server-action-validator';
import { describeError, describeWriteFailure } from '@/lib/utils/describe-error';

/** Build timezone offset string from minutes (e.g. 360 → "-06:00") */
function formatTimezoneOffset(offsetMinutes: number): string {
  const sign = offsetMinutes <= 0 ? '+' : '-';
  const absMinutes = Math.abs(offsetMinutes);
  const hours = Math.floor(absMinutes / 60);
  const minutes = absMinutes % 60;
  return `${sign}${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

/**
 * The UTC offset suffix for one occurrence. With the series' IANA zone it is that zone's offset on the occurrence's own
 * date, so a series across a daylight-saving change keeps its wall time (CAL-05: one offset taken at save time put every
 * occurrence after 1 Nov an hour off). Without a zone, or for one Intl does not know, the single offset as before.
 */
function occurrenceTz(date: string, time: string, timeZone: string | undefined, fallbackOffset: number | undefined): string {
  if (timeZone) {
    const minutes = offsetMinutesFor(date, time.length === 5 ? `${time}:00` : time, timeZone);
    if (minutes != null) return formatTimezoneOffset(minutes);
  }
  return fallbackOffset !== undefined ? formatTimezoneOffset(fallbackOffset) : '';
}
/** Minutes `timeZone` is ahead of UTC at the instant `ms` (EDT is -240). Null when the zone can't be read. */
function zoneOffsetAt(ms: number, timeZone: string): number | null {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(ms));
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
    const wall = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
    return Math.round((wall - Math.floor(ms / 1000) * 1000) / 60_000);
  } catch (err) {
    void logServerError(`zoneOffsetAt could not read ${timeZone}: ${String(err)}`, { action: 'golf.recurringEvents.zoneOffsetAt' });
    return null;
  }
}

/**
 * `ms` moved by `wallDeltaMs` of wall-clock time in `timeZone`: a practice at 4 PM moved a day across a clock change stays at
 * 4 PM there. A millisecond delta landed it at 3 PM (audit 2026-10-31, the Nov 1 change). Without a zone, the plain delta.
 */
function shiftWall(ms: number, wallDeltaMs: number, timeZone: string | undefined): number {
  const off = timeZone ? zoneOffsetAt(ms, timeZone) : null;
  if (off == null) return ms + wallDeltaMs;
  const wall = ms + off * 60_000 + wallDeltaMs;
  // The target's own offset, settled in two passes (the guess can sit across the change itself).
  let out = wall - off * 60_000;
  for (let i = 0; i < 2; i += 1) {
    const o = zoneOffsetAt(out, timeZone!);
    if (o == null) break;
    out = wall - o * 60_000;
  }
  return out;
}

/**
 * The series' RSVP deadline as one instant, shared by every occurrence. The editor sends datetime-local wall time
 * ("YYYY-MM-DDTHH:MM"), which used to be stored with no offset, so Postgres read it as UTC (an ET coach's 6 PM became
 * 2 PM). It takes the zone's offset on the deadline's own date, as occurrences do; a string with an offset passes.
 */
function seriesRsvpDeadline(deadline: string | undefined, timeZone: string | undefined, fallbackOffset: number | undefined): string | null {
  if (!deadline) return null;
  if (/(?:Z|[+-]\d{2}:?\d{2})$/.test(deadline)) return deadline;
  const [date, rawTime] = deadline.split('T');
  if (!date) return null;
  const time = rawTime || '00:00';
  return `${date}T${time}${occurrenceTz(date, time, timeZone, fallbackOffset)}`;
}
import { type ExpandedEvent } from '@/lib/calendar/recurrence';
import { format, parseISO } from 'date-fns';
import { offsetMinutesFor } from '@/lib/golf/timezone';
import { resolveTeamTimeZone } from '@/lib/calendar/availability';
import { formatNoticeWhen } from '@/lib/calendar/timezone';
import { activeRosterPlayerIds, onRoster } from '@/lib/calendar/active-roster';
import {
  generateOccurrences,
  parseRecurrenceRule,
  serializeRecurrenceRule,
  MAX_SERIES_OCCURRENCES,
  type RecurrenceRule,
} from '@/lib/golf/recurrence';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { logServerError } from '@/lib/server-error-logger';
import { resolveCoachTeamIdWithCookie } from '@/lib/golf/resolve-team-server';
import { validateCoachTeamAccess } from '@/lib/golf/resolve-team';
import { withAdminObserved } from '@/lib/admin/observed-action';
import { refuseScoredDelete } from '@/lib/golf/practice-event-delete';

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Get team_id for a coach via organization lookup
 * Note: golf_coaches doesn't have team_id directly - we get it from golf_teams via organization_id
 */
async function getCoachTeamId(
  supabase: Awaited<ReturnType<typeof createClient>>,
  organizationId: string | null,
  coachId: string | null
): Promise<string | null> {
  // Cookie-aware: honours the program head's golf_active_team selection
  // (validated server-side) so coach WRITES target the toggled team.
  return resolveCoachTeamIdWithCookie(supabase, organizationId, coachId);
}

/**
 * Resolve the team a write should land on, preferring the caller's explicit
 * `teamId` ONLY after proving they staff it.
 *
 * `input.teamId || coachTeamId` trusted whatever the client sent. Nothing
 * re-checked it, so the one place the men's/women's wall is enforced for this
 * write was the RLS policy — and a program head staffed on both Shenandoah
 * squads satisfies that for either team, so the database would have accepted a
 * men's series created while the coach was toggled to the women's team. For any
 * other coach a hand-edited request could target a sibling team they do not
 * staff, and the failure would surface as a generic insert error rather than a
 * refusal.
 *
 * Same rule the cookie already goes through (`validateCoachTeamAccess`), which
 * is exactly the point: an explicit id must not be more trusted than a cookie.
 */
async function resolveWriteTeamId(
  supabase: Awaited<ReturnType<typeof createClient>>,
  coachId: string,
  organizationId: string | null,
  requestedTeamId: string | null | undefined,
  fallbackTeamId: string | null,
): Promise<{ ok: true; teamId: string } | { ok: false; error: string }> {
  if (requestedTeamId && requestedTeamId !== fallbackTeamId) {
    const allowed = await validateCoachTeamAccess(
      supabase, coachId, requestedTeamId, organizationId,
    );
    if (!allowed) {
      return { ok: false, error: 'You are not a coach of that team.' };
    }
    return { ok: true, teamId: requestedTeamId };
  }

  const teamId = requestedTeamId || fallbackTeamId;
  if (!teamId) return { ok: false, error: 'Coach not assigned to a team' };
  return { ok: true, teamId };
}


// ============================================================================
// TYPES
// ============================================================================

export type RecurringEditScope = 'this' | 'thisAndFuture' | 'all';

const RECURRING_EDIT_SCOPES: readonly RecurringEditScope[] = ['this', 'thisAndFuture', 'all'];

function isRecurringEditScope(value: unknown): value is RecurringEditScope {
  return typeof value === 'string' && (RECURRING_EDIT_SCOPES as readonly string[]).includes(value);
}

interface ActionResult<T = void> {
  success: boolean;
  data?: T;
  error?: string;
  /** P-4: the target row changed since the caller read it (`expectedUpdatedAt`). */
  code?: 'stale';
}

interface CreateRecurringEventInput {
  title: string;
  description?: string;
  eventType: string;
  startDate: string; // ISO date
  endDate?: string; // ISO date
  startTime?: string; // HH:mm
  endTime?: string; // HH:mm
  location?: string;
  recurrenceRule: string; // RRULE string
  requiresRsvp?: boolean;
  rsvpDeadline?: string;
  maxAttendees?: number;
  teamId?: string;
  timezoneOffset?: number; // Minutes from UTC (from Date.getTimezoneOffset())
  /** The series' IANA zone; when present each occurrence takes that zone's offset on its own date (CAL-05). */
  timeZone?: string;
  // golf_player ids invited onto every occurrence's attendance (roll-call).
  // Mirrors GolfEventInput.attendeeIds on the one-off create path.
  attendeeIds?: string[];
  /**
   * All-day series. The one-off create path has always persisted this; the
   * recurring path never accepted it, so a coach who ticked "All day" and set
   * the event to repeat got a series of MIDNIGHT-anchored timed events instead
   * of all-day ones.
   */
  allDay?: boolean;
  /**
   * Makes the create safe to repeat (same contract as createGolfEvent's
   * `requestId`): it becomes the series root's primary key, so a repeat after a
   * lost reply hits the key instead of creating a second series, and the
   * existing root is returned once it is read back as this coach's own series
   * on this team. Without it the create behaves as it always has.
   */
  requestId?: string;
}

interface EditRecurringEventInput {
  eventId: string;
  originalStartDate: string; // ISO date - identifies which instance
  scope: RecurringEditScope;
  timezoneOffset?: number; // Minutes from UTC (from Date.getTimezoneOffset())
  /** The series' IANA zone, for occurrences a rule change appends (CAL-05). */
  timeZone?: string;
  /** P-4: the target row's `updated_at` as the caller read it; the edit is refused as stale when it differs. */
  expectedUpdatedAt?: string;
  updates: {
    title?: string;
    description?: string;
    startDate?: string;
    endDate?: string;
    startTime?: string;
    endTime?: string;
    location?: string;
    recurrenceRule?: string;
    /** Require RSVP for every event in scope; undefined leaves each event's own setting. */
    requiresRsvp?: boolean;
    /** A new type for every event in scope (never 'class': class meetings come from a schedule). */
    eventType?: string;
    /** Players to invite to every event in scope. Someone already on a date keeps their reply there. */
    addAttendeeIds?: string[];
    /** The only way to take players off: each named player leaves every event in scope. */
    removeAttendeeIds?: string[];
    /** The coach chose "Save and tell": each player taken off gets one notice for the series (CAL-C44). */
    tellRemoved?: boolean;
  };
}

/**
 * Shown when the requested window ends before it starts. `golf_events` carries
 * `CHECK (end_time IS NULL OR start_time IS NULL OR end_time >= start_time)`, so
 * such a window is not storable — the create and edit paths both refuse it up
 * front rather than letting it surface as a 23514 behind "Please try again."
 *
 * Word-for-word the message `updateGolfEvent` already returns for the same
 * SQLSTATE (golf.ts), so a coach reads one sentence whichever scope they pick.
 */
const END_BEFORE_START_ERROR =
  'End time must be after the start time. Adjust the event end as well.';

// ============================================================================
// HELPER: Series row utilities (scoped edit/delete + root promotion)
// ============================================================================

/** Lightweight series row used by scoped edit/delete logic. */
interface SeriesRowLite {
  id: string;
  start_time: string | null;
  end_time: string | null;
}

/** Split an array into chunks of at most `size` items. */
function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
  return chunks;
}

/** Keep `.in('id', …)` URLs short and per-row write bursts polite. */
const ID_CHUNK_SIZE = 200;
const ROW_UPDATE_CONCURRENCY = 20;

/** The columns a series edit writes the same to every row (title, notes, place, reply setting). */
const EDIT_LITERAL_COLUMNS = ['title', 'description', 'location', 'requires_rsvp', 'event_type'] as const;

/** The types a coach can give a series: updateGolfEvent's, less 'class'. */
const SERIES_EVENT_TYPES: readonly string[] = ['practice', 'tournament', 'qualifier', 'meeting', 'travel', 'other'];

/**
 * The first moment a series edit or cancel reaches (calendar-03). A date that has started is the record: who came, and
 * the practice hours. "All" is all upcoming, and "this and following" from a played date skips the played ones after it.
 */
function firstOpenStart(from: string | null | undefined, nowIso: string): string {
  return from && Date.parse(from) >= Date.parse(nowIso) ? from : nowIso;
}

/** The date a cancellation notice names: the one it was asked on, or the first one cancelled when that one was played. */
function firstCancelledStart(asked: string | null, fromStart: string, rows: ReadonlyArray<Pick<SeriesRowLite, 'start_time'>>): string | null {
  if (asked && Date.parse(asked) >= Date.parse(fromStart)) return asked;
  const starts = rows.flatMap((r) => (r.start_time ? [r.start_time] : [])).sort((a, b) => Date.parse(a) - Date.parse(b));
  return starts[0] ?? asked;
}

const ALL_STARTED_DELETE = 'Every date in this series has already started, so there is nothing left to cancel.';
const ALL_STARTED_EDIT = 'Every date in this series has already started. Open one date to change it by itself.';
const PLAYERS_ALL_STARTED = 'These dates have already started, so their players stay as they are. Pick This event to change one date by itself.';
/** Every date to come is open to the whole team (or, for a meeting, is the coach's own), so an added player went on none of them. */
const noneAddedWords = (meeting: boolean, saved: boolean) =>
  `${saved ? 'The changes were saved, but no one' : 'No one'} was added: ${meeting ? 'the meetings to come have no players yet. Open the next one and add them there.' : 'the dates to come are already open to the whole team.'}`;
const PLAYERS_ALL_STARTED_SAVED = 'The changes were saved, but the players stay as they are: every date here has already started.';

/** The dates still to come, soonest first, by their stored start. Only these take a series' player changes: the attendance of a date that has started is the record. */
function stillToCome(rows: ReadonlyArray<Pick<SeriesRowLite, 'id' | 'start_time'>>, nowIso: string): string[] {
  const now = Date.parse(nowIso);
  return rows
    .flatMap((row) => (row.start_time && Date.parse(row.start_time) >= now ? [{ id: row.id, at: Date.parse(row.start_time) }] : []))
    .sort((a, b) => a.at - b.at)
    .map((row) => row.id);
}

/**
 * Fetch the members of a series, paginated past the PostgREST 1000-row cap.
 * (Generation is capped at MAX_SERIES_OCCURRENCES, but extensions and legacy
 * data mean we never assume a single page.)
 */
async function fetchSeriesRows(
  supabase: Awaited<ReturnType<typeof createClient>>,
  opts: {
    teamId: string | null;
    /** Modern series: match `parent_event_id = rootId OR id = rootId`. */
    rootId?: string | null;
    /** Legacy series (pre parent_event_id): title/type heuristic. */
    legacy?: { title: string; eventType: string };
    /** Only rows with `start_time >= fromStart`. */
    fromStart?: string;
    /** With `fromStart`: this row too, whenever it starts. */
    alsoId?: string | null;
    /** Only children (excludes the root row itself). */
    childrenOfRootOnly?: boolean;
    /** Also read the fields a series edit writes literally, so a failed edit can put them back (audit F5). */
    withEditFields?: boolean;
  },
): Promise<{ data: SeriesRowLite[] | null; error: { message: string } | null }> {
  return fetchAllRowsResult<SeriesRowLite>((from, to) => {
    let query = fromUntyped(supabase, 'golf_events')
      .select(opts.withEditFields ? `id, start_time, end_time, ${EDIT_LITERAL_COLUMNS.join(', ')}` : 'id, start_time, end_time')
      .eq('team_id', opts.teamId);
    if (opts.rootId && opts.childrenOfRootOnly) {
      query = query.eq('parent_event_id', opts.rootId);
    } else if (opts.rootId) {
      query = query.or(`parent_event_id.eq.${opts.rootId},id.eq.${opts.rootId}`);
    } else if (opts.legacy) {
      query = query.eq('title', opts.legacy.title).eq('event_type', opts.legacy.eventType);
    }
    if (opts.fromStart && opts.alsoId) query = query.or(`start_time.gte.${opts.fromStart},id.eq.${opts.alsoId}`);
    else if (opts.fromStart) query = query.gte('start_time', opts.fromStart);
    return query.order('id', { ascending: true }).range(from, to);
  }, undefined, { table: 'golf_events', action: 'recurringEventsSeriesLookup', feature: 'calendar_events', sport: 'golf' });
}

/** Lightweight attendance row used only to resolve attendee user_ids. */
interface AttendanceRowLite {
  id: string;
  player_id?: string | null;
  player: { user_id: string | null } | Array<{ user_id: string | null }> | null;
}

/**
 * Attendee user_ids for a set of event ids, chunked to keep `.in()` URLs
 * short. MUST be called BEFORE any delete of those event ids: golf_events →
 * golf_event_attendance cascades on delete, so reading attendance after the
 * rows are gone always returns empty (2026-07-10 calendar-travel audit).
 *
 * Paginated past the PostgREST 1000-row cap (mirrors fetchSeriesRows above):
 * a season-length series ('all'/'thisAndFuture' scope) times a full roster
 * can produce well over 1000 attendance rows per 200-event id chunk, and an
 * unpaginated `.select().in()` silently truncates there with no error,
 * dropping attendees from the cancellation notify list (2026-07-10
 * calendar-travel REPAIR audit, P1).
 */
async function fetchSeriesAttendeeUserIds(
  supabase: Awaited<ReturnType<typeof createClient>>,
  eventIds: string[],
  /** The series' team: only players still on its active roster are told (calendar audit F6). */
  teamId: string | null = null,
): Promise<string[]> {
  const userIds = new Set<string>();
  const roster = await activeRosterPlayerIds(supabase as never, teamId);
  for (const ids of chunkArray(eventIds, ID_CHUNK_SIZE)) {
    if (ids.length === 0) continue;
    const { data: attendances, error } = await fetchAllRowsResult<AttendanceRowLite>(
      (from, to) =>
        supabase
          .from('golf_event_attendance')
          .select('id, player_id, player:golf_players(user_id)')
          .in('event_id', ids)
          .order('id', { ascending: true })
          .range(from, to),
      undefined,
      {
        table: 'golf_event_attendance',
        action: 'recurringEventsAttendeeLookup',
        feature: 'calendar_events',
        sport: 'golf',
      },
    );
    if (error) {
      await logServerError(`fetchSeriesAttendeeUserIds: ${error.message}`, {
        action: 'recurring_events.fetchSeriesAttendeeUserIds',
        extra: { chunkSize: ids.length },
      });
      continue;
    }
    for (const row of onRoster((attendances ?? []) as unknown as AttendanceRowLite[], roster)) {
      const playerRef = row.player;
      const playerRow = Array.isArray(playerRef) ? playerRef[0] ?? null : playerRef;
      if (playerRow?.user_id) userIds.add(playerRow.user_id);
    }
  }
  return [...userIds];
}

/**
 * Cancellation notification fan-out for a recurring-series delete
 * (2026-07-10 calendar-travel audit, P1). Mirrors deleteGolfEventImpl's
 * soft-cancel fan-out in golf.ts (in-app 'event_cancelled' rows + email) but
 * keyed on a SET of event ids, since a series delete can span up to
 * MAX_SERIES_OCCURRENCES rows. `userIds`/`eventIds` must be resolved BEFORE
 * the delete (see fetchSeriesAttendeeUserIds) — this only performs the
 * deferred WRITE side, via after(), fire-and-forget: a notify failure never
 * blocks or fails a delete that already committed.
 */
function deferRecurringDeleteNotify(opts: {
  userIds: string[];
  eventIds: string[];
  teamId: string | null;
  title: string;
  startTime: string | null;
  allDay: boolean | null;
  location: string | null;
  scope: RecurringEditScope;
  requiresRsvp: boolean;
}): void {
  const { userIds, eventIds, title, startTime, location, scope } = opts;
  // Owner, 2026-10-08: RSVPs are off unless the coach turns them on, and players get no notification for an event
  // that doesn't ask for replies, including its cancellation.
  if (!opts.requiresRsvp) return;
  if (userIds.length === 0 || eventIds.length === 0) return;

  after(async () => {
    try {
      const adminClient = createAdminClient();
      // In the team's zone (F-0001): the server runs in UTC.
      const timeZone = await resolveTeamTimeZone(opts.teamId ? [opts.teamId] : [], adminClient, 'recurring_events.deleteNotify');
      const startLabel = formatNoticeWhen(startTime, opts.allDay, timeZone);
      const scopeLabel = scope === 'all' ? 'All upcoming dates' : 'This and future occurrences';
      const detail = `${scopeLabel} cancelled — ${startLabel}${location ? ` at ${location}` : ''}`;

      const inAppPromise = (async () => {
        // One notice per player, with no event: this runs after the rows are gone, and a row naming a deleted event
        // fails its foreign key, so nobody got the in-app notice (audit 2026-10-31); one per occurrence would also have
        // put forty rows in a player's Bell for one series.
        const notifications = userIds.map((uid) => ({
          user_id: uid,
          event_id: null,
          notification_type: 'event_cancelled',
          title: `Cancelled: ${title}`,
          message: detail,
          action_url: `/golf/dashboard/calendar`,
        }));
        for (const chunk of chunkArray(notifications, ID_CHUNK_SIZE)) {
          const { error: notifError } = await fromUntyped(adminClient, 'golf_calendar_notifications').insert(chunk);
          if (notifError) {
            await logServerError(`deleteRecurringEvent notification insert failed: ${notifError.message}`, {
              action: 'recurring_events.deleteRecurringEvent.notify',
              extra: { scope },
            });
          }
        }
      })();

      const emailPromise = (async () => {
        const { sendEmailNotification } = await import('@/lib/notifications/email');
        const { data: userRows } = await adminClient.from('users').select('id, email').in('id', userIds);
        const recipients = (userRows ?? [])
          .filter((u) => Boolean(u.email))
          .map((u) => ({ id: u.id, email: u.email as string }));
        if (recipients.length === 0) return;
        const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://helmsportslabs.com';
        const results = await Promise.allSettled(
          recipients.map((u) =>
            sendEmailNotification('team_announcement', u.id, u.email, {
              title: `Event cancelled: ${title}`,
              content: `This recurring event has been cancelled. ${detail}`,
              announcementUrl: `${baseUrl}/golf/dashboard/calendar`,
            }),
          ),
        );
        const failed = results.filter((r) => r.status === 'rejected').length;
        if (failed > 0) {
          await logServerError(
            `deleteRecurringEvent cancellation email failed for ${failed}/${recipients.length} recipients`,
            { action: 'recurring_events.deleteRecurringEvent.notify', extra: { scope } },
          );
        }
      })();

      const channelResults = await Promise.allSettled([inAppPromise, emailPromise]);
      for (const result of channelResults) {
        if (result.status === 'rejected') {
          await logServerError(
            `deleteRecurringEvent cancellation fan-out failed: ${describeError(result.reason)}`,
            { action: 'recurring_events.deleteRecurringEvent.notify', extra: { scope } },
          );
        }
      }
    } catch (notifyErr) {
      await logServerError(
        `deleteRecurringEvent notify threw: ${describeError(notifyErr)}`,
        { action: 'recurring_events.deleteRecurringEvent.notify', extra: { scope } },
      );
    }
  });
}

/**
 * ROOT PROMOTION (2026-06-10 calendar audit, P0 #1).
 *
 * The series root row carries `recurrence_rule`, and every child references
 * it via `parent_event_id … ON DELETE CASCADE` — so deleting the root
 * cascade-wipes the entire series. Before any delete whose target set
 * includes the root, promote the earliest SURVIVING child to be the new
 * root: copy the recurrence rule onto it, null its parent pointer, and
 * repoint the remaining children. Only then may the old root be deleted.
 *
 * Ordered so a crash at any point never leaves the series headless:
 *   1. promote new root  (failure → abort, nothing deleted yet)
 *   2. repoint children  (single atomic UPDATE; failure → abort)
 *   3. caller deletes    (old root has no dependents left)
 *
 * Returns `promoted: false` when there is nothing to save (no children, or
 * every child is itself in the delete set — the cascade is then harmless
 * because everything it could touch is being deleted explicitly anyway).
 */
async function promoteSeriesRoot(
  supabase: Awaited<ReturnType<typeof createClient>>,
  root: { id: string; team_id: string | null; recurrence_rule: string | null },
  deleteIds: ReadonlySet<string>,
): Promise<{ success: boolean; promoted: boolean; error?: string }> {
  const failure = {
    success: false,
    promoted: false,
    error: 'Failed to delete event occurrence. Please try again.',
  };

  const { data: children, error: childrenError } = await fetchSeriesRows(supabase, {
    teamId: root.team_id,
    rootId: root.id,
    childrenOfRootOnly: true,
  });

  if (childrenError) {
    await logServerError(`[promoteSeriesRoot fetch Error]: ${childrenError.message}`, {
      action: 'recurring_events.promoteSeriesRoot',
      extra: { rootId: root.id },
    });
    return failure;
  }

  const survivors = (children ?? []).filter((child) => !deleteIds.has(child.id));
  if (survivors.length === 0) {
    return { success: true, promoted: false };
  }

  // The earliest remaining occurrence becomes the new root (stable id tiebreak).
  survivors.sort((a, b) => {
    const aMs = a.start_time ? Date.parse(a.start_time) : Number.POSITIVE_INFINITY;
    const bMs = b.start_time ? Date.parse(b.start_time) : Number.POSITIVE_INFINITY;
    if (aMs !== bMs) return aMs - bMs;
    return a.id.localeCompare(b.id);
  });
  const newRoot = survivors[0]!;

  // Step 1: promote — transfer the series metadata, detach from the old root.
  const { data: promotedRows, error: promoteError } = await fromUntyped(supabase, 'golf_events')
    .update({ recurrence_rule: root.recurrence_rule, parent_event_id: null })
    .eq('id', newRoot.id)
    .select('id');

  if (promoteError || !promotedRows || promotedRows.length === 0) {
    await logServerError(
      `[promoteSeriesRoot promote Error]: ${promoteError ? String(promoteError.message ?? promoteError) : 'matched 0 rows'}`,
      { action: 'recurring_events.promoteSeriesRoot', extra: { rootId: root.id, newRootId: newRoot.id } },
    );
    return failure;
  }

  // Step 2: repoint every remaining child at the new root (atomic UPDATE).
  // Children that are themselves about to be deleted get repointed too —
  // they are deleted explicitly by id right after, so nothing relies on the
  // old root's cascade.
  const { error: repointError } = await fromUntyped(supabase, 'golf_events')
    .update({ parent_event_id: newRoot.id })
    .eq('parent_event_id', root.id)
    .neq('id', newRoot.id);

  if (repointError) {
    await logServerError(`[promoteSeriesRoot repoint Error]: ${String(repointError.message ?? repointError)}`, {
      action: 'recurring_events.promoteSeriesRoot',
      extra: { rootId: root.id, newRootId: newRoot.id },
    });
    return failure;
  }

  return { success: true, promoted: true };
}

/**
 * Event-local calendar date + wall time for a stored timestamptz.
 *
 * `offsetMinutes` is `Date.getTimezoneOffset()` semantics (minutes from UTC,
 * positive west) — the same value both calendar callers send. When it is
 * undefined we fall back to the server's local frame, matching how the
 * create path interprets a `${date}T${time}` string without a tz suffix.
 */
function localParts(iso: string, offsetMinutes: number | undefined): { date: string; time: string } {
  if (offsetMinutes === undefined) {
    const d = parseISO(iso);
    return { date: format(d, 'yyyy-MM-dd'), time: format(d, 'HH:mm:ss') };
  }
  const shifted = new Date(Date.parse(iso) - offsetMinutes * 60_000);
  const s = shifted.toISOString();
  return { date: s.slice(0, 10), time: s.slice(11, 19) };
}

/**
 * SERIES RULE UPDATE + EXTENSION (2026-06-10 calendar audit, P2).
 *
 * Applied for scope 'all' edits that carry `updates.recurrenceRule`. The
 * parsed rule is canonicalized and stored on the series root; when the new
 * rule reaches PAST the series' last materialized occurrence (bigger COUNT,
 * later UNTIL, extra weekdays), the missing occurrences are appended as new
 * child rows cloned from the root.
 *
 * Deliberate semantics:
 * - Extension dates anchor on the series' FIRST occurrence and only dates
 *   strictly after the LAST existing occurrence are added — occurrences the
 *   coach deleted or rescheduled mid-series are never resurrected.
 * - Shrinking a rule never deletes rows (house rule: no destructive writes
 *   in save paths) — the coach removes occurrences via explicit deletes.
 * - Total materialized series size stays under MAX_SERIES_OCCURRENCES.
 * - Ordering: children are inserted (one atomic INSERT) BEFORE the root's
 *   rule is rewritten, so a failure can never leave a rule that promises
 *   occurrences which were silently dropped… the rows are the ground truth.
 */
async function applySeriesRuleUpdate(
  supabase: Awaited<ReturnType<typeof createClient>>,
  opts: {
    rootId: string;
    teamId: string | null;
    newRuleString: string;
    timezoneOffset?: number;
    timeZone?: string;
  },
): Promise<ActionResult> {
  const failure = { success: false, error: 'Failed to update the recurrence rule. Please try again.' };

  const newRule: RecurrenceRule | null = parseRecurrenceRule(opts.newRuleString);
  if (!newRule) {
    return { success: false, error: 'Invalid recurrence rule' };
  }
  const canonicalRule = serializeRecurrenceRule(newRule);

  // Current materialized series (paginated — never assume a single page).
  const { data: seriesRows, error: seriesError } = await fetchSeriesRows(supabase, {
    teamId: opts.teamId,
    rootId: opts.rootId,
  });
  if (seriesError || !seriesRows || seriesRows.length === 0) {
    await logServerError(
      `[applySeriesRuleUpdate fetch Error]: ${seriesError ? seriesError.message : 'series matched 0 rows'}`,
      { action: 'recurring_events.applySeriesRuleUpdate', extra: { rootId: opts.rootId } },
    );
    return failure;
  }

  const { data: rootRow, error: rootError } = await supabase
    .from('golf_events')
    .select('*')
    .eq('id', opts.rootId)
    .single();
  if (rootError || !rootRow) {
    await logServerError(
      `[applySeriesRuleUpdate root Error]: ${rootError ? String(rootError.message ?? rootError) : 'root not found'}`,
      { action: 'recurring_events.applySeriesRuleUpdate', extra: { rootId: opts.rootId } },
    );
    return failure;
  }

  const timed = seriesRows.filter((row): row is SeriesRowLite & { start_time: string } => !!row.start_time);
  if (timed.length > 0) {
    timed.sort((a, b) => Date.parse(a.start_time) - Date.parse(b.start_time));
    const anchorDate = localParts(timed[0]!.start_time, opts.timezoneOffset).date;
    const lastDate = localParts(timed[timed.length - 1]!.start_time, opts.timezoneOffset).date;

    const capacity = Math.max(0, MAX_SERIES_OCCURRENCES - seriesRows.length);
    // New dates copy the next one to come: the played ones keep the schedule they were played on (calendar-03).
    const nowMs = Date.now();
    const next = timed.find((row) => Date.parse(row.start_time) >= nowMs) ?? timed[timed.length - 1]!;
    const newDates = generateOccurrences(anchorDate, newRule)
      .filter((date) => date > lastDate)
      .slice(0, capacity);

    if (newDates.length > 0) {
      let like = rootRow;
      if (next.id !== opts.rootId) {
        const { data: nextRow, error: nextError } = await supabase.from('golf_events').select('*').eq('id', next.id).single();
        if (nextError || !nextRow) {
          await logServerError(`[applySeriesRuleUpdate next Error]: ${nextError ? describeError(nextError) : 'next date not found'}`, {
            action: 'recurring_events.applySeriesRuleUpdate',
            extra: { rootId: opts.rootId },
          });
          return failure;
        }
        like = nextRow;
      }
      const tz = opts.timezoneOffset !== undefined ? formatTimezoneOffset(opts.timezoneOffset) : '';
      const startTime = like.start_time ? localParts(like.start_time, opts.timezoneOffset).time : '00:00:00';
      const endTime = like.end_time ? localParts(like.end_time, opts.timezoneOffset).time : null;

      const childRows = newDates.map((date) => ({
        title: like.title,
        description: like.description ?? null,
        event_type: like.event_type,
        start_time: `${date}T${startTime}${occurrenceTz(date, startTime, opts.timeZone, opts.timezoneOffset) || tz}`,
        end_time: endTime ? `${date}T${endTime}${occurrenceTz(date, endTime, opts.timeZone, opts.timezoneOffset) || tz}` : null,
        location: like.location ?? null,
        created_by: like.created_by,
        team_id: like.team_id,
        status: 'confirmed',
        requires_rsvp: like.requires_rsvp ?? false,
        rsvp_deadline: like.rsvp_deadline ?? null,
        max_attendees: like.max_attendees ?? null,
        recurrence_rule: null,
        parent_event_id: opts.rootId,
      }));

      // Single INSERT statement — atomic, so a failure appends nothing.
      const { error: insertError } = await fromUntyped(supabase, 'golf_events').insert(childRows);
      if (insertError) {
        await logServerError(
          `[applySeriesRuleUpdate insert Error]: ${String(insertError.message ?? insertError)}`,
          { action: 'recurring_events.applySeriesRuleUpdate', extra: { rootId: opts.rootId, newCount: newDates.length } },
        );
        return failure;
      }
    }
  }

  if (rootRow.recurrence_rule !== canonicalRule) {
    const { error: ruleError } = await fromUntyped(supabase, 'golf_events')
      .update({ recurrence_rule: canonicalRule })
      .eq('id', opts.rootId);
    if (ruleError) {
      await logServerError(
        `[applySeriesRuleUpdate rule Error]: ${String(ruleError.message ?? ruleError)}`,
        { action: 'recurring_events.applySeriesRuleUpdate', extra: { rootId: opts.rootId } },
      );
      return failure;
    }
  }

  return { success: true };
}

// ============================================================================
// CREATE RECURRING EVENT
// ============================================================================

const REQUEST_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** The create's own words for an invitation failure: the series is real, the invitations are not. */
const SERIES_INVITATIONS_FAILED = "The series was created, but its invitations didn't all go out.";

async function createRecurringEventImpl(
  input: CreateRecurringEventInput
): Promise<ActionResult<{ eventId: string; invitationsError?: string }>> {
  if (input.requestId !== undefined && !REQUEST_ID_RE.test(input.requestId)) {
    return { success: false, error: 'Request id must be a UUID' };
  }
  if (anyObjectionableLanguage([input.title, input.location, input.description])) return { success: false, error: OBJECTIONABLE_LANGUAGE_MESSAGE };
  try {
    const supabase = await createClient();

    // Get current coach
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      return { success: false, error: 'Not authenticated' };
    }

    const { data: coach, error: coachError } = await supabase
      .from('golf_coaches')
      .select('id, organization_id')
      .eq('user_id', user.id)
      .single();

    if (coachError || !coach) {
      return { success: false, error: 'Coach not found' };
    }

    // Get team_id via organization
    const coachTeamId = await getCoachTeamId(supabase, coach.organization_id, coach.id);

    // Validate recurrence rule (shared parser — supports multi-weekday BYDAY,
    // biweekly INTERVAL=2, COUNT, and inclusive UNTIL; legacy stored strings
    // parse unchanged).
    const parsedRule = parseRecurrenceRule(input.recurrenceRule);
    if (!parsedRule) {
      return { success: false, error: 'Invalid recurrence rule' };
    }

    // Generate occurrence dates (hard-capped at MAX_SERIES_OCCURRENCES).
    const occurrenceDates = generateOccurrences(input.startDate, parsedRule);

    if (occurrenceDates.length === 0) {
      return { success: false, error: 'No occurrences generated from recurrence rule' };
    }

    // Create the series root first so we can stamp parent_event_id on the
    // remaining occurrences. Two queries instead of one buys a clean,
    // queryable series identity (`WHERE parent_event_id = root.id OR id =
    // root.id`) that the edit + delete scope dialogs lean on.
    const teamResolution = await resolveWriteTeamId(
      supabase, coach.id, coach.organization_id, input.teamId, coachTeamId,
    );
    if (!teamResolution.ok) {
      return { success: false, error: teamResolution.error };
    }
    const teamId = teamResolution.teamId;

    const rootDate = occurrenceDates[0]!;
    // The root's own date's offset, as every child takes: a Weekdays series created on a Saturday before a clock change
    // starts on Monday, and the offset of the day it was made put that first practice an hour off (audit 2026-10-31).
    const rootTz = (time: string | undefined) => occurrenceTz(rootDate, time ?? '00:00', input.timeZone, input.timezoneOffset);
    const rsvpDeadline = seriesRsvpDeadline(input.rsvpDeadline, input.timeZone, input.timezoneOffset);

    // Same invariant the edit path guards (see END_BEFORE_START_ERROR): every
    // occurrence gets its start and end from the same date, so an end earlier
    // than the start is rejected by `golf_events_end_after_start` on the very
    // first insert and the coach only ever sees "Failed to create recurring
    // event. Please try again." Say what is actually wrong instead.
    if (input.startTime && input.endTime) {
      const rootStartMs = Date.parse(`${rootDate}T${input.startTime}${rootTz(input.startTime)}`);
      const rootEndMs = Date.parse(`${rootDate}T${input.endTime}${rootTz(input.endTime)}`);
      if (Number.isFinite(rootStartMs) && Number.isFinite(rootEndMs) && rootEndMs < rootStartMs) {
        return { success: false, error: END_BEFORE_START_ERROR };
      }
    }

    const rootRow = {
      // The request id IS the root's id, so a repeat of the same create collides
      // on the primary key instead of inserting a second series.
      ...(input.requestId ? { id: input.requestId } : {}),
      title: input.title,
      description: input.description || null,
      event_type: input.eventType,
      start_time: input.startTime ? `${rootDate}T${input.startTime}${rootTz(input.startTime)}` : `${rootDate}T00:00:00${rootTz(undefined)}`,
      end_time: input.endTime ? `${rootDate}T${input.endTime}${rootTz(input.endTime)}` : null,
      location: input.location || null,
      created_by: coach.id,
      team_id: teamId,
      status: 'confirmed',
      requires_rsvp: input.requiresRsvp || false,
      rsvp_deadline: rsvpDeadline,
      max_attendees: input.maxAttendees || null,
      all_day: input.allDay ?? false,
      recurrence_rule: input.recurrenceRule,
      parent_event_id: null,
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: rootInsert, error: rootError } = await (supabase as any)
      .from('golf_events')
      .insert(rootRow)
      .select('id')
      .single();

    if (rootError && input.requestId && (rootError as { code?: string }).code === '23505') {
      // The id is taken. A repeat of a create that already landed (the reply was
      // lost) only if the root reads back as the same series, made by this coach,
      // on this team. RLS hides another team's row from this read, so an id that
      // collides with anything else comes back empty and is refused below, never
      // reported as saved. Occurrences, invitations and the fan-out already ran
      // with the first attempt, so a repeat sends none of them again.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data: existing, error: existingError } = await (supabase as any)
        .from('golf_events')
        .select('id, team_id, created_by, title, recurrence_rule, parent_event_id')
        .eq('id', input.requestId)
        .maybeSingle();
      if (
        !existingError &&
        existing &&
        existing.team_id === teamId &&
        existing.created_by === coach.id &&
        existing.title === input.title &&
        existing.recurrence_rule === input.recurrenceRule &&
        existing.parent_event_id === null
      ) {
        revalidatePath('/golf/dashboard/calendar');
        return { success: true, data: { eventId: existing.id as string } };
      }
    }

    if (rootError || !rootInsert?.id) {
      await logServerError(`[createRecurringEvent Error]: ${describeError(rootError)}`, { action: 'recurring_events.createRecurringEvent' });
      return { success: false, error: 'Failed to create recurring event. Please try again.' };
    }

    const rootId = rootInsert.id as string;
    const childIds: string[] = [];

    if (occurrenceDates.length > 1) {
      const childRows = occurrenceDates.slice(1).map((date) => ({
        title: input.title,
        description: input.description || null,
        event_type: input.eventType,
        start_time: `${date}T${input.startTime ?? '00:00:00'}${occurrenceTz(date, input.startTime ?? '00:00:00', input.timeZone, input.timezoneOffset)}`,
        end_time: input.endTime ? `${date}T${input.endTime}${occurrenceTz(date, input.endTime, input.timeZone, input.timezoneOffset)}` : null,
        location: input.location || null,
        created_by: coach.id,
        team_id: teamId,
        status: 'confirmed',
        requires_rsvp: input.requiresRsvp || false,
        rsvp_deadline: rsvpDeadline,
        max_attendees: input.maxAttendees || null,
        all_day: input.allDay ?? false,
        recurrence_rule: null,
        parent_event_id: rootId,
      }));

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data: childInsert, error: childError } = await (supabase as any)
        .from('golf_events')
        .insert(childRows)
        .select('id');

      if (childError) {
        // Roll back the root so we don't leave a half-built series. Log
        // separately if the rollback itself fails so we can find the
        // orphan root id from observability instead of from a database scan.
        const { error: rollbackError } = await supabase
          .from('golf_events')
          .delete()
          .eq('id', rootId);
        if (rollbackError) {
          await logServerError(
            `[createRecurringEvent rollbackFailed]: orphan root id=${rootId}; ${rollbackError.message}`,
            {
              action: 'recurring_events.createRecurringEvent.rollbackFailed',
              featureArea: 'calendar',
              extra: { rootId, code: rollbackError.code },
            },
          );
        }
        await logServerError(`[createRecurringEvent child Error]: ${describeError(childError)}`, { action: 'recurring_events.createRecurringEvent' });
        return { success: false, error: 'Failed to create recurring event. Please try again.' };
      }

      childIds.push(...(childInsert ?? []).map((row: { id: string }) => row.id));
    }

    const seriesEventIds = [rootId, ...childIds];
    // Set below when the invitations could not be written; the series stays.
    let invitationsError: string | undefined;

    // Invite selected attendees onto EVERY occurrence's roll-call/attendance
    // panel (2026-07-10 calendar-travel audit, P0). Mirrors the one-off
    // create path's sendEventInvitations, but as one batched upsert instead
    // of a per-occurrence loop — a series can carry up to
    // MAX_SERIES_OCCURRENCES rows.
    if (input.attendeeIds && input.attendeeIds.length > 0) {
      // ONLY PLAYERS ON THE SERIES' OWN TEAM MAY BE ATTACHED.
      //
      // The comment above says this "mirrors the one-off create path's
      // sendEventInvitations". It mirrored that function's WRITE and skipped
      // its roster intersect — the one check that makes the one-off path safe
      // was the single thing not carried over. `input.attendeeIds` was then
      // used verbatim as `player_id`, on every occurrence in the series.
      //
      // RLS does not close this. `golf_event_attendance_insert_coach` checks
      // only `is_golf_team_coach(e.team_id)` — that the caller coaches the
      // EVENT's team — and never that the named player belongs to it. So any
      // `golf_players.id` on the platform, including one from a program the
      // coach has no relationship to, was upserted as a pending attendee and
      // counted in that event's attendance totals.
      //
      // `teamId` is the resolved, ownership-proven team from
      // resolveTeamForCoach above — not anything the client sent.
      const { data: roster, error: rosterError } = await supabase
        .from('golf_team_members')
        .select('player_id')
        .eq('team_id', teamId)
        .eq('status', 'active');

      // Cannot establish who belongs => attach nobody, but still fall through
      // to the team-wide fan-out below: the series exists and stays created,
      // and a coach can invite through the per-occurrence edit flow. Writing
      // the unvalidated list on a failed read is exactly the defect being
      // fixed, so this fails closed rather than open.
      if (rosterError) {
        invitationsError = SERIES_INVITATIONS_FAILED;
        await logServerError(
          `[createRecurringEvent attendance Error]: could not verify the series roster, attached nobody: ${describeError(rosterError)}`,
          {
            action: 'recurring_events.createRecurringEvent.attendance',
            featureArea: 'calendar',
            extra: { rootId },
          },
        );
      }

      const onTeam = new Set(
        (roster ?? []).map((row: { player_id: string | null }) => row.player_id).filter(Boolean),
      );
      // rosterError => empty set => nobody eligible => no attendance rows written.
      const invitedPlayerIds = rosterError ? [] : input.attendeeIds.filter((id) => onTeam.has(id));
      const rejectedIds = rosterError ? [] : input.attendeeIds.filter((id) => !onTeam.has(id));

      if (rejectedIds.length > 0) {
        console.warn(
          `[recurringEvents] refused to attach ${rejectedIds.length} player(s) who are not active members of team ${teamId} to series ${rootId}`,
        );
      }

      const attendanceRows = seriesEventIds.flatMap((eventId) =>
        invitedPlayerIds.map((playerId) => ({
          event_id: eventId,
          player_id: playerId,
          status: 'pending' as const,
          notified_at: new Date().toISOString(),
        })),
      );
      for (const chunk of chunkArray(attendanceRows, ID_CHUNK_SIZE)) {
        const { error: attendanceError } = await supabase
          .from('golf_event_attendance')
          .upsert(chunk, { onConflict: 'event_id,player_id' });
        if (attendanceError) {
          // Don't fail the whole create — the series exists; a coach can
          // still invite players via the per-occurrence edit flow. But say so:
          // the coach used to be told "players notified" for a series nobody
          // was invited to.
          invitationsError = SERIES_INVITATIONS_FAILED;
          await logServerError(`[createRecurringEvent attendance Error]: ${attendanceError.message}`, {
            action: 'recurring_events.createRecurringEvent.attendance',
            extra: { rootId },
          });
          break;
        }
      }
    }

    // Tell the players the coach picked that the series was created (in-app, email and push), as createGolfEventImpl does
    // for a single event. Nobody picked means the series is open to the team and tells no one (Q-108, CAL-C45).
    // Deferred via after() and fired ONCE for the whole series, not once per occurrence.
    const fanOutTeamId = teamId;
    const fanOutTitle = input.title;
    const fanOutStartDate = input.startDate;
    const fanOutLocation = input.location || '';
    const fanOutNotifies = input.requiresRsvp === true;
    after(async () => {
      // Owner, 2026-10-08: RSVPs are off unless the coach turns them on, and players get no notification for an event
      // that doesn't ask for replies.
      if (!fanOutNotifies) return;
      const invited = new Set(input.attendeeIds ?? []);
      if (invited.size === 0) return;
      try {
        const adminClient = createAdminClient();
        // Same silent fan-out as createGolfEvent, and worse in scope: this one
        // announces a whole RECURRING SERIES. A failed roster read meant nobody
        // was told about a season of practices, and because this runs inside
        // after() there is no return value to carry the failure — no error, no
        // feedback, no record.
        //
        // It must not fail the request: the series was created and stays
        // created. Logging is what makes a missed fan-out visible at all.
        const { data: teamMembers, error: teamMembersError } = await adminClient
          .from('golf_team_members')
          .select('player_id')
          .eq('team_id', fanOutTeamId)
          .eq('status', 'active');

        if (teamMembersError) {
          await logServerError(
            `[recurringEvents.fanOut] roster read failed — no one was notified about this series: ${describeError(teamMembersError)}`,
            { action: 'recurringEvents.createSeries.fanOut', featureArea: 'calendar' },
          );
          return;
        }

        const playerIds = (teamMembers ?? [])
          .map((m) => m.player_id)
          .filter((id): id is string => id !== null && invited.has(id));
        if (playerIds.length === 0) return;

        const { data: players, error: playersError } = await adminClient
          .from('golf_players')
          .select('id, user_id')
          .in('id', playerIds);

        if (playersError) {
          await logServerError(
            `[recurringEvents.fanOut] player lookup failed — no one was notified about this series: ${describeError(playersError)}`,
            { action: 'recurringEvents.createSeries.fanOut', featureArea: 'calendar' },
          );
          return;
        }

        const userIds = (players ?? [])
          .map((p) => p.user_id)
          .filter((id): id is string => Boolean(id));
        if (userIds.length === 0) return;

        // Through the one writer of an invitation's Bell row (calendar audit F19), linking to the series' first event.
        const inAppPromise = (async () => {
          const { writeEventInvitationNotices } = await import('@/lib/calendar/rsvp');
          const { error: notifError } = await writeEventInvitationNotices({
            eventId: rootId,
            userIds,
            title: `New event: ${fanOutTitle}`,
            message: `${fanOutStartDate}${fanOutLocation ? ` at ${fanOutLocation}` : ''}`,
          });
          if (notifError) {
            await logServerError(`createRecurringEvent notification insert failed: ${notifError}`, {
              action: 'recurring_events.createRecurringEvent.notifications',
            });
          }
        })();

        const emailPromise = (async () => {
          const { sendEmailNotification } = await import('@/lib/notifications/email');
          const { data: userRows } = await adminClient
            .from('users')
            .select('id, email')
            .in('id', userIds);
          const recipients = (userRows ?? [])
            .filter((u) => Boolean(u.email))
            .map((u) => ({ id: u.id, email: u.email as string }));
          if (recipients.length === 0) return;
          const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://helmsportslabs.com';
          const results = await Promise.allSettled(
            recipients.map((u) =>
              sendEmailNotification('event_rsvp_reminder', u.id, u.email, {
                eventName: fanOutTitle,
                eventDate: fanOutStartDate,
                location: fanOutLocation,
                eventUrl: `${baseUrl}/golf/dashboard/calendar`,
              })
            )
          );
          const failed = results.filter((r) => r.status === 'rejected').length;
          if (failed > 0) {
            await logServerError(`createRecurringEvent email notification failed for ${failed}/${recipients.length} recipients`, {
              action: 'recurring_events.createRecurringEvent.notifications',
            });
          }
        })();

        const pushPromise = (async () => {
          const { sendBulkPushNotification } = await import('@/lib/notifications/push');
          await sendBulkPushNotification('event_rsvp_reminder', userIds, {
            eventName: fanOutTitle,
            eventId: rootId,
          });
        })();

        const channelResults = await Promise.allSettled([inAppPromise, emailPromise, pushPromise]);
        const channelNames = ['inApp', 'email', 'push'] as const;
        for (let i = 0; i < channelResults.length; i++) {
          const result = channelResults[i];
          if (result?.status === 'rejected') {
            await logServerError(`createRecurringEvent ${channelNames[i]} fan-out failed: ${describeError(result.reason)}`, {
              action: 'recurring_events.createRecurringEvent.notifications',
              extra: { channel: channelNames[i], rootId },
            });
          }
        }
      } catch (notifErr) {
        await logServerError(`createRecurringEvent notification creation failed: ${describeError(notifErr)}`, {
          action: 'recurring_events.createRecurringEvent.notifications',
        });
      }
    });

    revalidatePath('/golf/dashboard/calendar');
    return { success: true, data: { eventId: rootId, ...(invitationsError ? { invitationsError } : {}) } };
  } catch (error) {
    await logServerError(`[createRecurringEvent Error]: ${describeError(error)}`, { action: 'recurring_events.createRecurringEvent' });
    return formatSafeErrorResponse(error);
  }
}

const observedCreateRecurringEvent = withAdminObserved(
  'createRecurringEvent',
  { demoSafe: true, sport: 'golf', feature: 'calendar_events' },
  createRecurringEventImpl,
);

/** Whether the coach is on the team's staff (golf_team_coach_staff), the rule every other calendar write uses. A failed read denies. */
async function coachIsOnStaff(supabase: Awaited<ReturnType<typeof createClient>>, coachId: string, teamId: string | null): Promise<boolean> {
  if (!teamId) return false;
  const { data, error } = await supabase.from('golf_team_coach_staff').select('coach_id').eq('team_id', teamId).eq('coach_id', coachId).limit(1).maybeSingle();
  return !error && !!data;
}

export async function createRecurringEvent(
  input: CreateRecurringEventInput
): Promise<ActionResult<{ eventId: string; invitationsError?: string }>> {
  return observedCreateRecurringEvent(input);
}

// ============================================================================
// EDIT RECURRING EVENT
// ============================================================================

const SERIES_EDIT_INVITATIONS_FAILED = "The changes were saved, but the new invitations didn't go out.";

/**
 * The dates the coach invited anyone to (`notified_at`; a player's own reply to an open event has none). A date without an
 * invite list is open to the whole team. Null when the lists can't be read.
 */
async function datesWithList(supabase: Awaited<ReturnType<typeof createClient>>, eventIds: string[]): Promise<Set<string> | null> {
  const listed = new Set<string>();
  for (const ids of chunkArray(eventIds, ID_CHUNK_SIZE)) {
    const { data, error } = await fetchAllRowsResult<{ id: string; event_id: string; notified_at: string | null }>(
      (from, to) => supabase.from('golf_event_attendance').select('id, event_id, notified_at').in('event_id', ids).order('id', { ascending: true }).range(from, to),
      undefined,
      { table: 'golf_event_attendance', action: 'recurringEventsInviteLists', feature: 'calendar_events', sport: 'golf' },
    );
    if (error) return null;
    for (const row of data ?? []) if (row.notified_at) listed.add(row.event_id);
  }
  return listed;
}

/**
 * Adds players to, and takes players off, the dates given (CAL-C12): for a series, only those still to come. Only the
 * team's active players are added, and one already on a date keeps the reply they gave there. A date open to the whole
 * team stays open, since a list of one would shut everyone else out, unless the coach starts the list from an open date
 * still to come (`openedId`; a played one takes no players, so no list starts there). `noneAdded`: there was no date to add them to.
 * The Bell row goes once for the series, and only when it asks for replies (`notice`).
 */
async function syncSeriesPlayers(
  supabase: Awaited<ReturnType<typeof createClient>>,
  opts: { teamId: string | null; openedId: string; eventIds: string[]; addIds: string[]; removeIds: string[]; tellRemoved: boolean; notice: { title: string } | null },
): Promise<{ invitationsError?: string; tellError?: string; removeFailed?: boolean; noneAdded?: boolean }> {
  const { teamId, openedId, eventIds, addIds, removeIds, tellRemoved, notice } = opts;
  let tellError: string | undefined;
  let invitationsError: string | undefined;
  let noneAdded = false;
  const inviteFailed = async (error: unknown) => {
    invitationsError = SERIES_EDIT_INVITATIONS_FAILED;
    await logServerError(`[editRecurringEvent invitations Error]: ${describeError(error)}`, {
      action: 'recurring_events.editRecurringEvent.invitations',
      featureArea: 'calendar_events',
      extra: { dates: eventIds.length },
    });
  };

  if (addIds.length > 0) {
    // As on create: who is on the team is read here, and a failed read invites no one.
    const { data: roster, error: rosterError } = await supabase.from('golf_team_members').select('player_id').eq('team_id', teamId ?? '').eq('status', 'active');
    if (rosterError) await inviteFailed(rosterError);
    const onTeam = new Set((roster ?? []).map((row) => row.player_id));
    const listed = rosterError ? null : await datesWithList(supabase, [...new Set([openedId, ...eventIds])]);
    if (!rosterError && !listed) await inviteFailed('the invite lists could not be read');
    const players = listed ? addIds.filter((id) => onTeam.has(id)) : [];
    const dates = listed?.has(openedId) || !eventIds.includes(openedId) ? eventIds.filter((id) => listed?.has(id)) : eventIds;
    noneAdded = players.length > 0 && !dates.length;
    const firstDate = dates[0];
    const notifiedAt = new Date().toISOString();
    const rows = dates.flatMap((eventId) => players.map((playerId) => ({ event_id: eventId, player_id: playerId, status: 'pending' as const, notified_at: notifiedAt })));
    for (const chunk of chunkArray(rows, ID_CHUNK_SIZE)) {
      const { error } = await supabase.from('golf_event_attendance').upsert(chunk, { onConflict: 'event_id,player_id', ignoreDuplicates: true });
      if (error) {
        await inviteFailed(error);
        break;
      }
    }
    if (notice && firstDate && players.length > 0 && !invitationsError) {
      after(async () => {
        const { data: accounts, error } = await createAdminClient().from('golf_players').select('user_id').in('id', players);
        const { writeEventInvitationNotices } = await import('@/lib/calendar/rsvp');
        const userIds = (accounts ?? []).map((p) => p.user_id).filter((id): id is string => Boolean(id));
        const failed = error ? describeError(error) : (await writeEventInvitationNotices({ eventId: firstDate, title: notice.title, message: dates.length > 1 ? 'Reply for each date.' : 'Reply on the calendar.', userIds })).error;
        if (failed) await logServerError(`editRecurringEvent invitation notices failed: ${failed}`, { action: 'recurring_events.editRecurringEvent.invitations', featureArea: 'calendar_events' });
      });
    }
  }

  if (removeIds.length > 0) {
    const removed: { event_id: string; player_id: string }[] = [];
    for (const ids of chunkArray(eventIds, ID_CHUNK_SIZE)) {
      const { data, error } = await supabase.from('golf_event_attendance').delete().in('event_id', ids).in('player_id', removeIds).select('event_id, player_id');
      if (error) {
        await logServerError(`editRecurringEvent attendee removal failed: ${describeError(error)}`, {
          action: 'recurring_events.editRecurringEvent.removeAttendees',
          featureArea: 'calendar_events',
          extra: { dates: eventIds.length },
        });
        return { invitationsError, removeFailed: true };
      }
      removed.push(...(data ?? []));
    }
    if (tellRemoved) {
      const { tellRemovedPlayers } = await import('@/lib/calendar/removed-players');
      tellError = await tellRemovedPlayers({ asked: removeIds, removed });
    }
  }
  return { invitationsError, tellError, noneAdded };
}

async function editRecurringEventImpl(
  input: EditRecurringEventInput
): Promise<ActionResult<{ invitationsError?: string; tellError?: string }>> {
  if (anyObjectionableLanguage([input.updates.title, input.updates.location, input.updates.description])) return { success: false, error: OBJECTIONABLE_LANGUAGE_MESSAGE };
  try {
    const supabase = await createClient();

    // Get current coach
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      return { success: false, error: 'Not authenticated' };
    }

    const { data: coach } = await supabase
      .from('golf_coaches')
      .select('id')
      .eq('user_id', user.id)
      .single();

    if (!coach) {
      return { success: false, error: 'Coach not found' };
    }

    // Get the target event
    const { data: targetEvent, error: fetchError } = await supabase
      .from('golf_events')
      .select('*')
      .eq('id', input.eventId)
      .single();

    if (fetchError || !targetEvent) {
      return { success: false, error: 'Event not found' };
    }

    // Any coach on the event's team staff, as single-event edits and attendance authorise (audit 2026-10-31: an
    // assistant could edit one practice of a series but not cancel or move the series the head coach created).
    if (!(await coachIsOnStaff(supabase, coach.id, targetEvent.team_id))) {
      return { success: false, error: 'Not authorized' };
    }

    // P-4 concurrency: the target row is checked against the version the caller read (the later rows are not, one by one).
    if (input.expectedUpdatedAt && targetEvent.updated_at !== input.expectedUpdatedAt) {
      return { success: false, error: 'This event changed since you opened it.', code: 'stale' };
    }

    // Resolve the series root id. Modern recurring rows have either
    // recurrence_rule (root) or parent_event_id (child). Legacy rows have
    // neither — those fall back to the title/team/type heuristic below.
    const rootId: string | null =
      targetEvent.parent_event_id ?? (targetEvent.recurrence_rule ? targetEvent.id : null);

    // ------------------------------------------------------------------
    // Build update payloads (2026-06-10 calendar audit, P0 #2).
    //
    // Non-date fields apply LITERALLY to every matched row. Date fields use
    // PER-ROW DELTA semantics for series scopes: both calendar callers always
    // send startDate/startTime, so we compare the requested start against the
    // edited occurrence's CURRENT start to decide whether dates changed at
    // all. Unchanged → date columns are omitted entirely (a title-only edit
    // never touches dates). Changed → every matched row is shifted by the
    // same delta, preserving each occurrence's own date, instead of writing
    // one literal timestamp that collapses the series onto a single day.
    //
    // golf_events uses start_time/end_time (timestamptz), no start_date.
    // ------------------------------------------------------------------
    const tz = input.timezoneOffset !== undefined ? formatTimezoneOffset(input.timezoneOffset) : '';
    const literalUpdates: Record<string, unknown> = {};
    if (input.updates.title) literalUpdates.title = input.updates.title;
    // '' clears the field (stored as null), as on updateGolfEvent.
    if (input.updates.description !== undefined) literalUpdates.description = input.updates.description || null;
    if (input.updates.location !== undefined) literalUpdates.location = input.updates.location || null;
    if (input.updates.requiresRsvp !== undefined) literalUpdates.requires_rsvp = input.updates.requiresRsvp === true;
    if (input.updates.eventType !== undefined) {
      if (!SERIES_EVENT_TYPES.includes(input.updates.eventType)) return { success: false, error: 'Pick a type for this event.' };
      literalUpdates.event_type = input.updates.eventType;
    }
    const addIds = Array.from(new Set(input.updates.addAttendeeIds ?? []));
    const removeIds = Array.from(new Set(input.updates.removeAttendeeIds ?? []));
    const changesPlayers = addIds.length > 0 || removeIds.length > 0;

    const targetDate = (targetEvent.start_time ?? '').slice(0, 10);
    const oldStartMs = targetEvent.start_time ? Date.parse(targetEvent.start_time) : NaN;
    const oldEndMs = targetEvent.end_time ? Date.parse(targetEvent.end_time) : null;

    // Requested new start for the EDITED occurrence (same construction the
    // previous single-event path used: a date without a time means midnight).
    let newStartMs: number | null = null;
    if (input.updates.startDate && input.updates.startTime) {
      newStartMs = Date.parse(`${input.updates.startDate}T${input.updates.startTime}${tz}`);
    } else if (input.updates.startDate) {
      newStartMs = Date.parse(`${input.updates.startDate}T00:00:00${tz}`);
    } else if (input.updates.startTime && targetDate) {
      newStartMs = Date.parse(`${targetDate}T${input.updates.startTime}${tz}`);
    }

    // Requested new end for the EDITED occurrence. The end only moves when an
    // end time is provided (a bare endDate has never been applied here).
    let newEndMs: number | null = null;
    if (input.updates.endTime) {
      const endDate = input.updates.endDate ?? input.updates.startDate ?? targetDate;
      if (endDate) newEndMs = Date.parse(`${endDate}T${input.updates.endTime}${tz}`);
    }

    const startChanged =
      newStartMs !== null &&
      Number.isFinite(newStartMs) &&
      (!Number.isFinite(oldStartMs) || newStartMs !== oldStartMs);
    const endChanged = newEndMs !== null && Number.isFinite(newEndMs) && newEndMs !== oldEndMs;
    const startDeltaMs =
      startChanged && newStartMs !== null && Number.isFinite(oldStartMs) ? newStartMs - oldStartMs : 0;
    // The same move as wall-clock time in the team's zone, which every other row of the series takes.
    const oldOff = input.timeZone && Number.isFinite(oldStartMs) ? zoneOffsetAt(oldStartMs, input.timeZone) : null;
    const newOff = input.timeZone && newStartMs !== null && Number.isFinite(newStartMs) ? zoneOffsetAt(newStartMs, input.timeZone) : null;
    const wallDeltaMs = oldOff != null && newOff != null ? startDeltaMs + (newOff - oldOff) * 60_000 : startDeltaMs;

    // ANSWER AN IMPOSSIBLE WINDOW HERE, not with a Postgres error. The other
    // half of the same invariant the scope-'this' carry below protects:
    // `golf_events_end_after_start` requires `end_time >= start_time`, and
    // nothing between the calendar form and this action checks it —
    // FairwayEventEditor renders start/end as two independent `<input
    // type="time">`s with no relative validation. Pulling a 16:00–18:00
    // practice's end back to 14:00 therefore reached Postgres as
    //   23514 golf_events_end_after_start
    // (verified against production inside a rolled-back transaction) and came
    // back to the coach as "Failed to update ... Please try again." — advice
    // that can never work, because the retry sends the same window.
    //
    // Every scope needs this one check: 'this' writes `newEndMs` literally,
    // and the series scopes derive `newDurationMs` from it, which goes NEGATIVE
    // for a backwards window and drags every occurrence's end before its own
    // start. Comparing against the effective start (the new one when the start
    // moved, otherwise the stored one) covers both.
    const effectiveStartMs = startChanged && newStartMs !== null ? newStartMs : oldStartMs;
    if (
      newEndMs !== null &&
      Number.isFinite(newEndMs) &&
      Number.isFinite(effectiveStartMs) &&
      newEndMs < effectiveStartMs
    ) {
      return { success: false, error: END_BEFORE_START_ERROR };
    }

    // Ids of rows actually touched by a MEANINGFUL change for 'thisAndFuture'/
    // 'all' (2026-07-10 calendar-travel audit, P1). Populated only inside
    // those two scope branches below — stays empty for 'this' (that single-
    // occurrence path is reached via golf.ts's updateGolfEvent, which already
    // notifies) and for no-op edits, so the post-switch fan-out below is a
    // no-op unless there's something worth telling an attendee about.
    let notifiedIds: string[] = [];
    /** The dates whose players change: the one opened, or those of a series still to come. Null when the edit reached none. */
    let playerDates: string[] | null = null;

    switch (input.scope) {
      case 'this': {
        playerDates = [input.eventId];
        // Edit just this single event — literal semantics are correct here,
        // but unchanged date fields are still omitted.
        const updates: Record<string, unknown> = { ...literalUpdates };
        if (startChanged && newStartMs !== null) updates.start_time = new Date(newStartMs).toISOString();
        if (endChanged && newEndMs !== null) {
          updates.end_time = new Date(newEndMs).toISOString();
        } else if (startChanged && oldEndMs !== null && Number.isFinite(oldEndMs)) {
          // CARRY THE END WITH THE START. Moving a 10:00–11:00 practice to 14:00
          // used to write start_time alone and leave end_time at 11:00, which
          // Postgres rejects outright: `golf_events_end_after_start` requires
          // `end_time >= start_time`, so that request deterministically fails
          // with SQLSTATE 23514. This is a real, independently reproduced
          // single-occurrence defect; do not conflate it with failures from the
          // batched series branch below, whose PostgREST error must be diagnosed
          // from `describeWriteFailure` telemetry.
          //
          // The occurrence keeps its duration, which is what 'thisAndFuture'
          // already did in this same situation (see `startDeltaMs` below). The
          // two scopes disagreeing was the whole defect — a coach dragging one
          // practice later succeeded or failed depending on which radio button
          // was selected.
          //
          // `Math.max` is a no-op whenever the row has a start to measure from:
          // shifting both ends by one delta preserves `end >= start`, which the
          // constraint already guarantees of the stored row. It only bites for a
          // row that has an end but NO start — there `startDeltaMs` is 0, so the
          // untouched old end could still land before the new start.
          const shiftedEndMs = oldEndMs + startDeltaMs;
          updates.end_time = new Date(Math.max(shiftedEndMs, newStartMs!)).toISOString();
        }
        if (Object.keys(updates).length === 0) break; // nothing changed — no-op success

        // 2026-05-17: audit Q-NEW-7. .select('id') so we can count
        // affected rows; return a real error when the scope filter
        // matches nothing instead of returning success: true.
        const { data: affected, error: updateError } = await fromUntyped(supabase, 'golf_events')
          .update(updates)
          .eq('id', input.eventId)
          .select('id');

        if (updateError) {
          await logServerError(`[editRecurringEvent Error]: ${describeError(updateError)}`, {
            action: 'recurring_events.editRecurringEvent',
            featureArea: 'calendar_events',
            extra: describeWriteFailure(updateError, {
              scope: input.scope,
              eventId: input.eventId,
              rootId,
              columns: Object.keys(updates),
            }),
          });
          return { success: false, error: 'Failed to edit event occurrence. Please try again.' };
        }
        if (!affected || affected.length === 0) {
          await logServerError(`editRecurringEvent.this matched 0 rows for eventId=${input.eventId}`, { action: 'recurring_events.editRecurringEvent.zeroRows' });
          return { success: false, error: 'No matching event was found to update.' };
        }
        break;
      }

      case 'thisAndFuture':
      case 'all': {
        const nowIso = new Date().toISOString();
        const fromStart = firstOpenStart(input.scope === 'thisAndFuture' ? input.originalStartDate : null, nowIso);
        // "This and following" includes the date it was asked on, even when that one has been played.
        const alsoId = input.scope === 'thisAndFuture' && fromStart === nowIso ? input.eventId : null;
        const failMessage =
          input.scope === 'all'
            ? 'Failed to update all event occurrences. Please try again.'
            : 'Failed to update future event occurrences. Please try again.';
        const zeroMessage =
          input.scope === 'all'
            ? ALL_STARTED_EDIT
            : 'No matching future events were found to update.';
        // A finished series can still be made longer: the new dates are added below.
        const extending = input.scope === 'all' && !!rootId && input.updates.recurrenceRule !== undefined;

        if (!startChanged && !endChanged) {
          // Non-date edit: one batched UPDATE across the series — literal
          // fields apply uniformly, date columns are never touched.
          if (Object.keys(literalUpdates).length === 0) {
            if (!changesPlayers) break; // nothing to change
            const { data: rows, error: rowsError } = await fetchSeriesRows(supabase, {
              teamId: targetEvent.team_id,
              rootId,
              legacy: rootId ? undefined : { title: targetEvent.title, eventType: targetEvent.event_type },
              fromStart,
              alsoId,
            });
            if (rowsError) {
              await logServerError(`[editRecurringEvent fetch Error]: ${describeError(rowsError)}`, {
                action: 'recurring_events.editRecurringEvent',
                featureArea: 'calendar_events',
                extra: { scope: input.scope, eventId: input.eventId, rootId },
              });
              return { success: false, error: failMessage };
            }
            if (!rows?.length && !extending) return { success: false, error: zeroMessage };
            playerDates = stillToCome(rows ?? [], nowIso);
            if (!playerDates.length && !extending) return { success: false, error: PLAYERS_ALL_STARTED };
            break;
          }

          // The single-event rule (calendar-events.ts `meaningfulChange`): a title, place, type or time change tells the
          // players; notes or the reply setting alone tell no one. A series notes-only edit used to notify every row
          // (calendar audit F11). The edited occurrence's stored values are the "before", as on a single save,
          // read before the write.
          const seriesMeaningful =
            (literalUpdates.title !== undefined && literalUpdates.title !== targetEvent.title) ||
            (literalUpdates.event_type !== undefined && literalUpdates.event_type !== targetEvent.event_type) ||
            (literalUpdates.location !== undefined && literalUpdates.location !== (targetEvent.location ?? null));

          let query = fromUntyped(supabase, 'golf_events').update(literalUpdates);
          if (rootId) {
            // Walk by parent_event_id, but ALSO scope by team_id as
            // defense-in-depth: even if a sibling row's parent_event_id was
            // ever forged, we'd never bleed updates across teams.
            query = query
              .eq('team_id', targetEvent.team_id)
              .or(`parent_event_id.eq.${rootId},id.eq.${rootId}`);
          } else {
            // Legacy fallback for rows created before parent_event_id existed.
            query = query
              .eq('team_id', targetEvent.team_id)
              .eq('title', targetEvent.title)
              .eq('event_type', targetEvent.event_type);
          }
          query = alsoId ? query.or(`start_time.gte.${fromStart},id.eq.${alsoId}`) : query.gte('start_time', fromStart);

          // 2026-05-17: audit Q-NEW-7. Select + count.
          const { data: affected, error: updateError } = await query.select('id, start_time');

          if (updateError) {
            await logServerError(`[editRecurringEvent Error]: ${describeError(updateError)}`, {
              action: 'recurring_events.editRecurringEvent',
              featureArea: 'calendar_events',
              extra: describeWriteFailure(updateError, {
                scope: input.scope,
                eventId: input.eventId,
                rootId,
                teamId: targetEvent.team_id,
                columns: Object.keys(literalUpdates),
                fromStart,
                legacyFallback: !rootId,
              }),
            });
            return { success: false, error: failMessage };
          }
          if (!affected || affected.length === 0) {
            if (extending) break;
            if (fromStart !== nowIso) await logServerError(`editRecurringEvent.${input.scope} matched 0 rows`, {
              action: 'recurring_events.editRecurringEvent.zeroRows',
              extra: { eventId: input.eventId, rootId, fromDate: fromStart },
            });
            return { success: false, error: zeroMessage };
          }
          playerDates = stillToCome(affected, nowIso);
          if (seriesMeaningful) notifiedIds = affected.map((row: { id: string }) => row.id);
          break;
        }

        // DATE EDIT — per-row delta. Fetch the matched rows (paginated past
        // the PostgREST 1000-row cap), then shift each row's OWN start/end by
        // the delta instead of collapsing the series onto one timestamp.
        const { data: matchedRows, error: matchError } = await fetchSeriesRows(supabase, {
          teamId: targetEvent.team_id,
          rootId,
          legacy: rootId ? undefined : { title: targetEvent.title, eventType: targetEvent.event_type },
          fromStart,
          alsoId,
          withEditFields: true,
        });

        if (matchError) {
          await logServerError(`[editRecurringEvent fetch Error]: ${describeError(matchError)}`, {
            action: 'recurring_events.editRecurringEvent',
            featureArea: 'calendar_events',
            extra: describeWriteFailure(matchError, {
              scope: input.scope,
              eventId: input.eventId,
              rootId,
              teamId: targetEvent.team_id,
              fromStart,
            }),
          });
          return { success: false, error: failMessage };
        }
        if (!matchedRows || matchedRows.length === 0) {
          if (extending) break;
          if (fromStart !== nowIso) await logServerError(`editRecurringEvent.${input.scope} matched 0 rows`, {
            action: 'recurring_events.editRecurringEvent.zeroRows',
            extra: { eventId: input.eventId, rootId, fromDate: fromStart },
          });
          return { success: false, error: zeroMessage };
        }

        // Duration is anchored on the edited occurrence's NEW start so a
        // duration change propagates: each row's end = its (new) start +
        // the new duration. When only the start moved, ends shift by the
        // same delta.
        const anchorStartMs = startChanged && newStartMs !== null ? newStartMs : oldStartMs;
        const newDurationMs =
          endChanged && newEndMs !== null && Number.isFinite(anchorStartMs) ? newEndMs - anchorStartMs : null;

        // RETRY-SAFE (calendar audit F5). Each row's new time is a delta from the edited occurrence's stored start, so a
        // batch that failed part-way used to leave the series split, and the retry measured a zero delta from a moved
        // anchor (or shifted the moved rows twice): the series could not be finished. Now the edited occurrence is written
        // last, and when any write fails the rows already written are put back to their stored times, so the series is
        // whole again and the coach's retry computes the same move from the same starting point.
        playerDates = stillToCome(matchedRows, nowIso); // by the stored start: moving a played date doesn't reopen its attendance
        const before = new Map(matchedRows.map((r) => [r.id, { ...r }]));
        const anchorRows = matchedRows.filter((r) => r.id === input.eventId);
        const batches = [...chunkArray(matchedRows.filter((r) => r.id !== input.eventId), ROW_UPDATE_CONCURRENCY), ...(anchorRows.length ? [anchorRows] : [])];
        const written: typeof matchedRows = [];
        for (const rows of batches) {
          const results: { error: { message?: string } | null }[] = await Promise.all(
            rows.map((row) => {
              const rowStartMs = row.start_time ? Date.parse(row.start_time) : NaN;
              const payload: Record<string, unknown> = { ...literalUpdates };

              let newRowStartMs: number | null = Number.isFinite(rowStartMs) ? rowStartMs : null;
              if (startChanged && newStartMs !== null) {
                newRowStartMs = Number.isFinite(rowStartMs) ? shiftWall(rowStartMs, wallDeltaMs, input.timeZone) : newStartMs;
                payload.start_time = new Date(newRowStartMs).toISOString();
              }

              if (newDurationMs !== null && newRowStartMs !== null) {
                payload.end_time = new Date(newRowStartMs + newDurationMs).toISOString();
              } else if (startChanged && row.end_time) {
                const rowEndMs = Date.parse(row.end_time);
                if (Number.isFinite(rowEndMs)) {
                  payload.end_time = new Date(shiftWall(rowEndMs, wallDeltaMs, input.timeZone)).toISOString();
                }
              }

              return fromUntyped(supabase, 'golf_events').update(payload).eq('id', row.id).select('id');
            }),
          );

          rows.forEach((row, i) => {
            if (!results[i]?.error) written.push(row);
          });
          const failed = results.find((result) => result.error);
          if (failed?.error) {
            const restore = await Promise.all(
              written.map((done) => before.get(done.id)!).map((row) =>
                fromUntyped(supabase, 'golf_events')
                  .update({
                    ...Object.fromEntries(Object.keys(literalUpdates).map((k) => [k, (row as unknown as Record<string, unknown>)[k] ?? null])),
                    start_time: row.start_time,
                    end_time: row.end_time,
                  })
                  .eq('id', row.id)
                  .select('id'),
              ),
            );
            const unrestored = restore.filter((r: { error: unknown }) => r.error).length;
            await logServerError(
              `[editRecurringEvent perRow Error]: ${describeError(failed.error)} (${written.length} written, ${written.length - unrestored} restored, ${unrestored} left moved)`,
              {
                action: 'recurring_events.editRecurringEvent.perRow',
                featureArea: 'calendar_events',
                extra: describeWriteFailure(failed.error, {
                  scope: input.scope,
                  eventId: input.eventId,
                  rootId,
                  seriesRows: matchedRows.length,
                }),
              },
            );
            // A row that couldn't be put back is still moved, and the same retry would move it a second time: say so
            // instead of inviting a blind retry.
            if (unrestored > 0) {
              return { success: false, error: 'Some occurrences moved and others did not. Reload the calendar before changing this series again.' };
            }
            return { success: false, error: failMessage };
          }
        }
        notifiedIds = matchedRows.map((row) => row.id);
        break;
      }
    }

    let invitationsError: string | undefined;
    let tellError: string | undefined;
    if (changesPlayers && playerDates?.length) {
      const players = await syncSeriesPlayers(supabase, {
        teamId: targetEvent.team_id,
        openedId: input.eventId,
        eventIds: playerDates,
        addIds,
        removeIds,
        tellRemoved: input.updates.tellRemoved === true,
        notice:
          (literalUpdates.requires_rsvp ?? targetEvent.requires_rsvp) === true
            ? { title: `You're invited: ${input.updates.title || targetEvent.title}` }
            : null,
      });
      if (players.removeFailed) return { success: false, error: 'Event updated, but removing attendees failed. Please retry.' };
      invitationsError = players.invitationsError;
      tellError = players.tellError;
      if (players.noneAdded) {
        const saved = startChanged || endChanged || removeIds.length > 0 || Object.keys(literalUpdates).length > 0 || input.updates.recurrenceRule !== undefined;
        const words = noneAddedWords((literalUpdates.event_type ?? targetEvent.event_type) === 'meeting', saved);
        if (!saved) return { success: false, error: words };
        invitationsError = words;
      }
    } else if (changesPlayers) {
      invitationsError = PLAYERS_ALL_STARTED_SAVED;
    }

    // Series-wide notify (2026-07-10 calendar-travel audit, P1):
    // 'thisAndFuture'/'all' edits previously never told attendees a
    // reschedule/edit happened at all. Deferred via after() — a series can
    // carry up to MAX_SERIES_OCCURRENCES rows — same fire-and-forget contract
    // as golf.ts's fan-outs: a notify failure never fails the save that
    // already committed above.
    if (notifiedIds.length > 0) {
      const idsToNotify = notifiedIds;
      const notifyScope = input.scope;
      const notifyEventId = input.eventId;
      const notifyRootId = rootId ?? input.eventId;
      after(async () => {
        try {
          const { notifyEventUpdate, notifyEventSeriesUpdate } = await import('@/lib/calendar/rsvp');
          const adminClient = createAdminClient();
          // P-4: a move over twelve weeks is one Bell row per player, not twelve.
          const results = await Promise.allSettled(
            idsToNotify.length > 1 ? [notifyEventSeriesUpdate(notifyRootId, idsToNotify, adminClient)] : idsToNotify.map((id) => notifyEventUpdate(id, adminClient)),
          );
          const failed = results.filter((r) => r.status === 'rejected').length;
          if (failed > 0) {
            await logServerError(`editRecurringEvent notify failed for ${failed}/${idsToNotify.length} occurrences`, {
              action: 'recurring_events.editRecurringEvent.notify',
              extra: { eventId: notifyEventId, scope: notifyScope },
            });
          }
        } catch (notifyErr) {
          await logServerError(`editRecurringEvent notify threw: ${describeError(notifyErr)}`, {
            action: 'recurring_events.editRecurringEvent.notify',
            extra: { eventId: notifyEventId, scope: notifyScope },
          });
        }
      });
    }

    // Rule change / series extension — scope 'all' only (a recurrence rule
    // describes the whole series). Runs AFTER the row updates above so any
    // appended occurrences clone the post-edit schedule. Legacy rootless
    // series have nowhere to store a rule — skip with a log rather than
    // failing an edit whose row updates already succeeded.
    if (input.scope === 'all' && input.updates.recurrenceRule !== undefined) {
      if (rootId) {
        const ruleResult = await applySeriesRuleUpdate(supabase, {
          rootId,
          teamId: targetEvent.team_id,
          newRuleString: input.updates.recurrenceRule,
          timezoneOffset: input.timezoneOffset,
          timeZone: input.timeZone,
        });
        if (!ruleResult.success) return { success: false, error: ruleResult.error, code: ruleResult.code };
      } else {
        await logServerError(
          `editRecurringEvent: recurrenceRule update ignored for legacy rootless series (eventId=${input.eventId})`,
          { action: 'recurring_events.editRecurringEvent.legacyRuleIgnored' },
        );
      }
    }

    revalidatePath('/golf/dashboard/calendar');
    return invitationsError || tellError ? { success: true, data: { ...(invitationsError ? { invitationsError } : {}), ...(tellError ? { tellError } : {}) } } : { success: true };
  } catch (error) {
    await logServerError(`[editRecurringEvent Error]: ${describeError(error)}`, {
      action: 'recurring_events.editRecurringEvent',
      featureArea: 'calendar_events',
      extra: describeWriteFailure(error, { scope: input.scope, eventId: input.eventId, threw: true }),
    });
    return formatSafeErrorResponse(error);
  }
}

const observedEditRecurringEvent = withAdminObserved(
  'editRecurringEvent',
  { demoSafe: true, sport: 'golf', feature: 'calendar_events' },
  editRecurringEventImpl,
);

export async function editRecurringEvent(
  input: EditRecurringEventInput
): Promise<ActionResult<{ invitationsError?: string; tellError?: string }>> {
  return observedEditRecurringEvent(input);
}

// ============================================================================
// DELETE RECURRING EVENT
// ============================================================================

/**
 * Delete occurrences of a recurring series. Both call forms are supported:
 *
 *   deleteRecurringEvent(eventId, scope)                      // preferred
 *   deleteRecurringEvent(eventId, originalStartDate, scope)   // legacy
 *
 * For 'thisAndFuture' the cutoff is the explicit `originalStartDate` when the
 * legacy form is used, otherwise the target occurrence's own start_time.
 *
 * ROOT PROMOTION (2026-06-10 calendar audit, P0 #1): whenever the delete set
 * contains the series ROOT but not the whole series, the earliest surviving
 * child is promoted to root first — so the parent_event_id ON DELETE CASCADE
 * can never wipe occurrences the coach asked to keep.
 */
async function deleteRecurringEventImpl(
  eventId: string,
  scopeOrOriginalStartDate: RecurringEditScope | string,
  maybeScope?: RecurringEditScope
): Promise<ActionResult> {
  try {
    const scope: RecurringEditScope | null =
      maybeScope ?? (isRecurringEditScope(scopeOrOriginalStartDate) ? scopeOrOriginalStartDate : null);
    if (!scope) {
      return { success: false, error: 'Invalid delete scope' };
    }
    const explicitFromDate =
      maybeScope !== undefined && !isRecurringEditScope(scopeOrOriginalStartDate)
        ? scopeOrOriginalStartDate
        : null;

    const supabase = await createClient();

    // Get current coach
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      return { success: false, error: 'Not authenticated' };
    }

    const { data: coach } = await supabase
      .from('golf_coaches')
      .select('id')
      .eq('user_id', user.id)
      .single();

    if (!coach) {
      return { success: false, error: 'Coach not found' };
    }

    // Get the target event
    const { data: targetEvent, error: fetchError } = await supabase
      .from('golf_events')
      .select('*')
      .eq('id', eventId)
      .single();

    if (fetchError || !targetEvent) {
      return { success: false, error: 'Event not found' };
    }

    // Any coach on the event's team staff, as single-event edits and attendance authorise (audit 2026-10-31: an
    // assistant could edit one practice of a series but not cancel or move the series the head coach created).
    if (!(await coachIsOnStaff(supabase, coach.id, targetEvent.team_id))) {
      return { success: false, error: 'Not authorized' };
    }

    const rootId: string | null =
      targetEvent.parent_event_id ?? (targetEvent.recurrence_rule ? targetEvent.id : null);
    const targetIsRoot = !targetEvent.parent_event_id && !!targetEvent.recurrence_rule;

    switch (scope) {
      case 'this': {
        const scored = await refuseScoredDelete(supabase, [eventId], 'event');
        if (scored) return { success: false, error: scored };
        // P0 #1: deleting the ROOT row would cascade-wipe every child via
        // the parent_event_id FK. Promote the earliest child to root FIRST;
        // only a childless root is deleted directly.
        if (targetIsRoot) {
          const promo = await promoteSeriesRoot(
            supabase,
            { id: targetEvent.id, team_id: targetEvent.team_id, recurrence_rule: targetEvent.recurrence_rule },
            new Set([eventId]),
          );
          if (!promo.success) {
            return { success: false, error: 'Failed to delete event occurrence. Please try again.' };
          }
        }

        // 2026-05-17: audit Q-NEW-7. Select + count.
        const { data: affected, error: deleteError } = await supabase
          .from('golf_events')
          .delete()
          .eq('id', eventId)
          .select('id');

        if (deleteError) {
          await logServerError(`[deleteRecurringEvent Error]: ${describeError(deleteError)}`, { action: 'recurring_events.deleteRecurringEvent' });
          return { success: false, error: 'Failed to delete event occurrence. Please try again.' };
        }
        if (!affected || affected.length === 0) {
          await logServerError(`deleteRecurringEvent.this matched 0 rows for eventId=${eventId}`, { action: 'recurring_events.deleteRecurringEvent.zeroRows' });
          return { success: false, error: 'No matching event was found to delete.' };
        }
        break;
      }

      case 'thisAndFuture':
      case 'all': {
        const askedFrom = scope === 'thisAndFuture' ? explicitFromDate ?? targetEvent.start_time : null;
        if (scope === 'thisAndFuture' && !askedFrom) {
          return { success: false, error: 'Could not determine the occurrence date for this delete.' };
        }
        // A played date is never deleted here: its attendance goes with the row by foreign key (calendar-03).
        const nowIso = new Date().toISOString();
        const fromStart = firstOpenStart(askedFrom, nowIso);
        const failMessage =
          scope === 'all' ? 'Failed to delete event series. Please try again.' : 'Failed to delete future event occurrences. Please try again.';
        const zeroMessage = fromStart === nowIso ? ALL_STARTED_DELETE : 'No matching future events were found to delete.';

        if (rootId) {
          // Resolve the exact delete set first — if the ROOT falls inside it
          // while earlier children survive (possible once single occurrences
          // have been rescheduled), the root must be promoted away before
          // anything is deleted. Paginated: a series can exceed one page.
          const { data: matchedRows, error: matchError } = await fetchSeriesRows(supabase, {
            teamId: targetEvent.team_id,
            rootId,
            fromStart,
          });

          if (matchError) {
            await logServerError(`[deleteRecurringEvent fetch Error]: ${matchError.message}`, { action: 'recurring_events.deleteRecurringEvent' });
            return { success: false, error: failMessage };
          }
          if (!matchedRows || matchedRows.length === 0) {
            if (fromStart !== nowIso) await logServerError(`deleteRecurringEvent.${scope} matched 0 rows`, {
              action: 'recurring_events.deleteRecurringEvent.zeroRows',
              extra: { eventId, rootId, fromDate: fromStart },
            });
            return { success: false, error: zeroMessage };
          }

          const deleteIds = new Set(matchedRows.map((row) => row.id));
          const noticeStart = firstCancelledStart(targetEvent.start_time, fromStart, matchedRows);
          // PRAC-C11: before the root is promoted, so a refused delete changes nothing at all.
          const scored = await refuseScoredDelete(supabase, [...deleteIds], 'series');
          if (scored) return { success: false, error: scored };

          // MUST run before any DELETE below: golf_event_attendance cascades
          // off golf_events, so attendee ids are unreadable once the rows are
          // gone (2026-07-10 calendar-travel audit, P1).
          const attendeeUserIds = await fetchSeriesAttendeeUserIds(supabase, [...deleteIds], targetEvent.team_id);

          if (deleteIds.has(rootId)) {
            // Need the root's rule to transfer onto the promoted child.
            let rootRecurrenceRule: string | null = targetEvent.recurrence_rule;
            if (targetEvent.id !== rootId) {
              const { data: rootRow } = await supabase
                .from('golf_events')
                .select('recurrence_rule')
                .eq('id', rootId)
                .single();
              rootRecurrenceRule = rootRow?.recurrence_rule ?? null;
            }

            const promo = await promoteSeriesRoot(
              supabase,
              { id: rootId, team_id: targetEvent.team_id, recurrence_rule: rootRecurrenceRule },
              deleteIds,
            );
            if (!promo.success) {
              return { success: false, error: failMessage };
            }

            if (promo.promoted) {
              // Promotion repointed every child at the new root, so the
              // parent_event_id filter no longer matches the delete set —
              // delete the captured ids explicitly (chunked: short URLs).
              let affectedCount = 0;
              for (const ids of chunkArray([...deleteIds], ID_CHUNK_SIZE)) {
                const { data: affected, error: deleteError } = await supabase
                  .from('golf_events')
                  .delete()
                  .in('id', ids)
                  .eq('team_id', targetEvent.team_id)
                  .select('id');

                if (deleteError) {
                  await logServerError(`[deleteRecurringEvent Error]: ${describeError(deleteError)}`, { action: 'recurring_events.deleteRecurringEvent' });
                  return { success: false, error: failMessage };
                }
                affectedCount += affected?.length ?? 0;
              }
              if (affectedCount === 0) {
                if (fromStart !== nowIso) await logServerError(`deleteRecurringEvent.${scope} matched 0 rows`, {
                  action: 'recurring_events.deleteRecurringEvent.zeroRows',
                  extra: { eventId, rootId, fromDate: fromStart },
                });
                return { success: false, error: zeroMessage };
              }
              deferRecurringDeleteNotify({
                userIds: attendeeUserIds,
                eventIds: [...deleteIds],
                teamId: targetEvent.team_id,
                title: targetEvent.title,
                startTime: noticeStart,
                allDay: targetEvent.all_day,
                location: targetEvent.location,
                scope,
                requiresRsvp: targetEvent.requires_rsvp === true,
              });
              break;
            }
            // promoted === false → no child survives the cutoff: the whole
            // series is going away, so the cascade is harmless. Fall through
            // to the single filtered DELETE below.
          }

          const { data: affected, error: deleteError } = await supabase
            .from('golf_events')
            .delete()
            .eq('team_id', targetEvent.team_id)
            .or(`parent_event_id.eq.${rootId},id.eq.${rootId}`)
            .gte('start_time', fromStart)
            .select('id');

          if (deleteError) {
            await logServerError(`[deleteRecurringEvent Error]: ${describeError(deleteError)}`, { action: 'recurring_events.deleteRecurringEvent' });
            return { success: false, error: failMessage };
          }
          if (!affected || affected.length === 0) {
            if (fromStart !== nowIso) await logServerError(`deleteRecurringEvent.${scope} matched 0 rows`, {
              action: 'recurring_events.deleteRecurringEvent.zeroRows',
              extra: { eventId, rootId, fromDate: fromStart },
            });
            return { success: false, error: zeroMessage };
          }
          deferRecurringDeleteNotify({
            userIds: attendeeUserIds,
            eventIds: [...deleteIds],
            teamId: targetEvent.team_id,
            title: targetEvent.title,
            startTime: noticeStart,
            allDay: targetEvent.all_day,
            location: targetEvent.location,
            scope,
            requiresRsvp: targetEvent.requires_rsvp === true,
          });
          break;
        }

        // Legacy series (pre parent_event_id): heuristic filter, no cascade
        // risk — but attendee ids still need resolving BEFORE the delete
        // (same cascade concern as above).
        const { data: legacyMatchedRows, error: legacyMatchError } = await fetchSeriesRows(supabase, {
          teamId: targetEvent.team_id,
          legacy: { title: targetEvent.title, eventType: targetEvent.event_type },
          fromStart,
        });
        if (legacyMatchError) {
          await logServerError(`[deleteRecurringEvent fetch Error]: ${legacyMatchError.message}`, { action: 'recurring_events.deleteRecurringEvent' });
          return { success: false, error: failMessage };
        }
        const legacyIds = (legacyMatchedRows ?? []).map((row) => row.id);
        const noticeStart = firstCancelledStart(targetEvent.start_time, fromStart, legacyMatchedRows ?? []);
        const scored = await refuseScoredDelete(supabase, legacyIds, 'series');
        if (scored) return { success: false, error: scored };
        const legacyAttendeeUserIds = await fetchSeriesAttendeeUserIds(supabase, legacyIds, targetEvent.team_id);

        const { data: affected, error: deleteError } = await supabase
          .from('golf_events')
          .delete()
          .eq('team_id', targetEvent.team_id)
          .eq('title', targetEvent.title)
          .eq('event_type', targetEvent.event_type)
          .gte('start_time', fromStart)
          .select('id');

        if (deleteError) {
          await logServerError(`[deleteRecurringEvent Error]: ${describeError(deleteError)}`, { action: 'recurring_events.deleteRecurringEvent' });
          return { success: false, error: failMessage };
        }
        if (!affected || affected.length === 0) {
          if (fromStart !== nowIso) await logServerError(`deleteRecurringEvent.${scope} matched 0 rows`, {
            action: 'recurring_events.deleteRecurringEvent.zeroRows',
            extra: { eventId, rootId, fromDate: fromStart },
          });
          return { success: false, error: zeroMessage };
        }
        deferRecurringDeleteNotify({
          userIds: legacyAttendeeUserIds,
          eventIds: affected.map((row) => row.id),
          teamId: targetEvent.team_id,
          title: targetEvent.title,
          startTime: noticeStart,
          allDay: targetEvent.all_day,
          location: targetEvent.location,
          scope,
          requiresRsvp: targetEvent.requires_rsvp === true,
        });
        break;
      }

    }

    revalidatePath('/golf/dashboard/calendar');
    return { success: true };
  } catch (error) {
    await logServerError(`[deleteRecurringEvent Error]: ${describeError(error)}`, { action: 'recurring_events.deleteRecurringEvent' });
    return formatSafeErrorResponse(error);
  }
}

const observedDeleteRecurringEvent = withAdminObserved(
  'deleteRecurringEvent',
  { demoSafe: true, sport: 'golf', feature: 'calendar_events' },
  deleteRecurringEventImpl,
);

export async function deleteRecurringEvent(
  eventId: string,
  scopeOrOriginalStartDate: RecurringEditScope | string,
  maybeScope?: RecurringEditScope
): Promise<ActionResult> {
  return observedDeleteRecurringEvent(eventId, scopeOrOriginalStartDate, maybeScope);
}

// ============================================================================
// GET EXPANDED EVENTS
// ============================================================================

/**
 * Get events for a date range.
 * Since we store individual occurrences (no recurrence_rule column),
 * this is a simple date-range query.
 */
async function getExpandedEventsImpl(
  startDate: string,
  endDate: string,
  teamId?: string
): Promise<ActionResult<ExpandedEvent[]>> {
  try {
    const supabase = await createClient();

    // Get current user
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      return { success: false, error: 'Not authenticated' };
    }

    // Build query for events in date range
    // golf_events uses start_time (ISO timestamp), not start_date
    let query = supabase
      .from('golf_events')
      .select('*')
      .gte('start_time', startDate)
      .lte('start_time', endDate)
      .neq('status', 'cancelled');

    if (teamId) {
      query = query.eq('team_id', teamId);
    }

    const { data: events, error: eventsError } = await query.order('start_time', { ascending: true });

    if (eventsError) {
      await logServerError(`[getExpandedEvents Error]: ${describeError(eventsError)}`, { action: 'recurring_events.getExpandedEvents' });
      return { success: false, error: 'Failed to fetch events. Please try again.' };
    }

    // Map to ExpandedEvent format
    const expandedEvents: ExpandedEvent[] = (events || []).map(event => {
      const eventStartDate = event.start_time ? parseISO(event.start_time) : new Date();
      return {
        id: event.id,
        parentId: event.parent_event_id || null,
        title: event.title,
        eventType: event.event_type,
        startDate: eventStartDate,
        endDate: event.end_time ? parseISO(event.end_time) : null,
        startTime: event.start_time || null,
        endTime: event.end_time || null,
        isRecurringInstance: false,
        originalStartDate: eventStartDate,
      };
    });

    return { success: true, data: expandedEvents };
  } catch (error) {
    await logServerError(`[getExpandedEvents Error]: ${describeError(error)}`, { action: 'recurring_events.getExpandedEvents' });
    return formatSafeErrorResponse(error);
  }
}

const observedGetExpandedEvents = withAdminObserved(
  'getExpandedEvents',
  { sport: 'golf', feature: 'calendar_events' },
  getExpandedEventsImpl,
);

export async function getExpandedEvents(
  startDate: string,
  endDate: string,
  teamId?: string
): Promise<ActionResult<ExpandedEvent[]>> {
  return observedGetExpandedEvents(startDate, endDate, teamId);
}

// ============================================================================
// ACADEMIC EXCLUSIONS
// ============================================================================

/**
 * Create an academic exclusion period.
 * golf_academic_exclusions schema: player_id, start_date, end_date, reason, excluded_by
 */
async function createAcademicExclusionImpl(input: {
  name: string;
  startDate: string;
  endDate: string;
  excludePractices: boolean;
  excludeMatches: boolean;
  excludeAllEvents: boolean;
  teamId?: string;
  playerIds?: string[]; // Players to exclude
}): Promise<ActionResult<{ id: string }>> {
  try {
    const supabase = await createClient();

    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      return { success: false, error: 'Not authenticated' };
    }

    const { data: coach } = await supabase
      .from('golf_coaches')
      .select('id, organization_id')
      .eq('user_id', user.id)
      .single();

    if (!coach) {
      return { success: false, error: 'Coach not found' };
    }

    const coachTeamId = await getCoachTeamId(supabase, coach.organization_id, coach.id);
    const teamResolution = await resolveWriteTeamId(
      supabase, coach.id, coach.organization_id, input.teamId, coachTeamId,
    );
    if (!teamResolution.ok) {
      return { success: false, error: teamResolution.error };
    }
    const teamId = teamResolution.teamId;
    if (!teamId) {
      return { success: false, error: 'Team ID is required' };
    }

    // If specific playerIds provided, create exclusions for each
    // Otherwise, get all team members and create exclusions for all
    let playerIds = input.playerIds;
    if (!playerIds || playerIds.length === 0) {
      const { data: members, error: membersError } = await supabase
        .from('golf_team_members')
        .select('player_id')
        .eq('team_id', teamId);

      // A failed read here lands in "No players found to exclude" — a claim
      // about the roster, made when the roster was never read. The coach is
      // told their team is empty rather than that we could not check.
      if (membersError) {
        await logServerError(
          `[recurringEvents] roster read failed — would have reported the team as having no players: ${describeError(membersError)}`,
          { action: 'recurringEvents.createExclusion', featureArea: 'calendar' },
        );
        return { success: false, error: "Couldn't load your roster. Please try again." };
      }

      playerIds = (members || []).map(m => m.player_id);
    }

    if (playerIds.length === 0) {
      return { success: false, error: 'No players found to exclude' };
    }

    // Build reason from exclusion settings
    const reasonParts = [input.name];
    if (!input.excludeAllEvents) {
      if (input.excludePractices) reasonParts.push('(practices)');
      if (input.excludeMatches) reasonParts.push('(matches)');
    }
    const reason = reasonParts.join(' ');

    // Insert academic exclusions - one per player
    // Schema: player_id (NOT NULL), start_date, end_date, reason, excluded_by
    const exclusions = playerIds.map(playerId => ({
      player_id: playerId,
      start_date: input.startDate,
      end_date: input.endDate,
      reason,
      excluded_by: coach.id,
    }));

    const { data: result, error: insertError } = await supabase
      .from('golf_academic_exclusions')
      .insert(exclusions)
      .select('id');

    if (insertError) {
      await logServerError(`[createAcademicExclusion Error]: ${describeError(insertError)}`, { action: 'recurring_events.createAcademicExclusion' });
      return { success: false, error: 'Failed to create academic exclusion. Please try again.' };
    }

    revalidatePath('/golf/dashboard/calendar');
    return { success: true, data: { id: result?.[0]?.id || '' } };
  } catch (error) {
    await logServerError(`[createAcademicExclusion Error]: ${describeError(error)}`, { action: 'recurring_events.createAcademicExclusion' });
    return formatSafeErrorResponse(error);
  }
}

const observedCreateAcademicExclusion = withAdminObserved(
  'createAcademicExclusion',
  { demoSafe: true, sport: 'golf', feature: 'academics_classes' },
  createAcademicExclusionImpl,
);

export async function createAcademicExclusion(input: {
  name: string;
  startDate: string;
  endDate: string;
  excludePractices: boolean;
  excludeMatches: boolean;
  excludeAllEvents: boolean;
  teamId?: string;
  playerIds?: string[]; // Players to exclude
}): Promise<ActionResult<{ id: string }>> {
  return observedCreateAcademicExclusion(input);
}

async function deleteAcademicExclusionImpl(id: string): Promise<ActionResult> {
  try {
    const supabase = await createClient();

    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      return { success: false, error: 'Not authenticated' };
    }

    const { error: deleteError } = await supabase
      .from('golf_academic_exclusions')
      .delete()
      .eq('id', id);

    if (deleteError) {
      await logServerError(`[deleteAcademicExclusion Error]: ${describeError(deleteError)}`, { action: 'recurring_events.deleteAcademicExclusion' });
      return { success: false, error: 'Failed to delete academic exclusion. Please try again.' };
    }

    revalidatePath('/golf/dashboard/calendar');
    return { success: true };
  } catch (error) {
    await logServerError(`[deleteAcademicExclusion Error]: ${describeError(error)}`, { action: 'recurring_events.deleteAcademicExclusion' });
    return formatSafeErrorResponse(error);
  }
}

const observedDeleteAcademicExclusion = withAdminObserved(
  'deleteAcademicExclusion',
  { demoSafe: true, sport: 'golf', feature: 'academics_classes' },
  deleteAcademicExclusionImpl,
);

export async function deleteAcademicExclusion(id: string): Promise<ActionResult> {
  return observedDeleteAcademicExclusion(id);
}
