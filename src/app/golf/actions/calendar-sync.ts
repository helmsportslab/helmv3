'use server';

import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { revalidatePath } from 'next/cache';
import type { Database } from '@/lib/types/database';
import { withAdminObserved } from '@/lib/admin/observed-action';
import { logServerError } from '@/lib/server-error-logger';
import { describeError } from '@/lib/utils/describe-error';
import {
  buildDateTimeString,
  classWindow,
  meetingDates,
  normalizeTimeOfDay,
  offsetMinutesFor,
  weekdayOf,
  NO_TEAM_DATES,
  type TeamClassDates,
} from '@/lib/golf/class-calendar';
import { readTeamClassDates } from '@/lib/golf/class-calendar-rebuild';
import { CLASS_EVENT_TYPE, classTag } from '@/lib/calendar/class-events';

// ============================================================================
// TYPES
// ============================================================================

export interface CalendarSyncResult<T = void> {
  success: boolean;
  data?: T;
  error?: string;
  eventsCreated?: number;
  eventsUpdated?: number;
  eventsDeleted?: number;
  skipped?: boolean;
  /**
   * The class produced NO meetings at all — it has no weekdays, no usable
   * times, or a term window with no days left in it.
   *
   * This is a success in the sense that nothing failed and nothing is wrong
   * with the database, which is exactly why it needed its own flag: callers
   * checked only `success` and so announced "Synced to your calendar" for a
   * class that put zero events on it. Six classes were imported in production
   * that way and the player's calendar stayed empty. A caller that reports on
   * `success` alone is now wrong on its face rather than by omission.
   */
  noMeetings?: boolean;
  /** Why there were no meetings, for the surface that has to explain it. */
  noMeetingsReason?: string;
}

interface ClassFormData {
  id?: string;
  course_code: string;
  course_name: string;
  instructor: string;
  days: string[]; // e.g., ['Monday', 'Wednesday', 'Friday']
  start_time: string; // e.g., '09:00'
  end_time: string; // e.g., '10:15'
  location: string;
  building: string;
  room: string;
  credits: number | null;
  semester: string;
  semesterStartDate?: string; // Custom semester start date (YYYY-MM-DD)
  /**
   * The day a change starts (YYYY-MM-DD): meetings before it are left as they were held, and none is added there (CAL-C77). Left out, the whole
   * term is written. Unlike `semesterStartDate` it never moves the class to another term, so it holds in a term's last weeks too.
   */
  keepBefore?: string;
  color: string;
  notes: string;
  /**
   * Caller's UTC offset in minutes, from `Date.getTimezoneOffset()` (positive
   * west of UTC). Same convention golf.ts event actions use. When omitted,
   * timestamps are written as UTC (+00:00) — explicit, matching the events
   * convention's default rather than relying on offset-naive strings.
   */
  timezoneOffset?: number;
  /**
   * The caller's IANA timezone, e.g. "America/New_York".
   *
   * REQUIRED for a correct multi-month series, and why `timezoneOffset` alone
   * is not enough: an offset is a single number captured at save time, but a
   * semester crosses a daylight-saving boundary. A schedule saved in August
   * (EDT, -04:00) stamped every December occurrence -04:00 too, and December is
   * EST — so every meeting after the change was stored an hour early. Measured
   * on production 2026-08-07: 281 of 879 class events, across 17 classes and 2
   * teams, all dated on or after 1 November.
   *
   * With the zone name the offset is resolved PER OCCURRENCE, so the wall-clock
   * time the player typed is what they get on every date. `timezoneOffset`
   * stays as the fallback for callers that have not been updated.
   */
  timezone?: string;
}

type GolfEventInsert = Database['public']['Tables']['golf_events']['Insert'];

interface ExistingClassEventRow {
  id: string;
  title: string;
  event_type: string | null;
  start_time: string;
  end_time: string | null;
  location: string | null;
  description: string | null;
}

// ============================================================================
// TIMESTAMP HELPERS — same timezone-offset convention as golf.ts events
// ============================================================================

/**
 * Recover the caller-local calendar date (YYYY-MM-DD) of a stored timestamptz.
 * PostgREST returns timestamps UTC-normalized, so the raw date portion can be
 * off by a day relative to the date the occurrence was generated for.
 */
function localDateKey(timestamp: string, timezoneOffset: number): string {
  const epoch = new Date(timestamp).getTime();
  // local wall-clock = UTC - offsetMinutes (getTimezoneOffset is positive west)
  return new Date(epoch - timezoneOffset * 60_000).toISOString().slice(0, 10);
}

function sameInstant(a: string | null, b: string | null): boolean {
  if (a === null || b === null) return a === b;
  return new Date(a).getTime() === new Date(b).getTime();
}

/**
 * Sync a class to the golf calendar by creating individual event rows
 * for each weekly occurrence throughout the semester.
 *
 * The actual golf_events table uses:
 *   - start_time (timestamptz, NOT NULL) — full datetime for event start
 *   - end_time (timestamptz, nullable) — full datetime for event end
 *   - NO start_date/end_date columns
 *
 * We tag class events with [class:<id>] in the description field so they can
 * be identified on later syncs. Re-syncing performs a DIFF against existing
 * rows — insert new occurrences, update changed ones, delete only rows whose
 * occurrence no longer exists — never a blanket delete-then-reinsert (a
 * transient failure mid-resync must not destroy the schedule).
 */
type ServerClient = Awaited<ReturnType<typeof createClient>>;

/**
 * What every class sync starts with, once: the caller is signed in, IS the player they claim to sync for, and is a member
 * of the team. A batch of classes does this once, not once per class (each is two or three round trips to the database).
 */
async function authorizeClassSync(
  playerId: string,
  teamId: string,
): Promise<{ supabase: ServerClient; playerRowId: string } | { failure: CalendarSyncResult }> {
  const supabase = await createClient();

  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) {
    return { failure: { success: false, error: 'Not authenticated' } };
  }

  // Verify user is a golf player AND is the player they claim to sync for.
  const { data: player, error: playerError } = await supabase
    .from('golf_players')
    .select('id')
    .eq('user_id', user.id)
    .single();

  if (playerError || !player || player.id !== playerId) {
    return { failure: { success: false, error: 'Not authorized to sync this calendar' } };
  }

  if (!teamId) {
    return { failure: { success: false, error: 'Player must be on a team to sync calendar' } };
  }

  // Verify player is a member of the specified team.
  const { data: membership, error: membershipError } = await supabase
    .from('golf_team_members')
    .select('team_id')
    .eq('player_id', player.id)
    .eq('team_id', teamId)
    .maybeSingle();

  if (membershipError || !membership) {
    return { failure: { success: false, error: 'Player is not a member of this team' } };
  }

  return { supabase, playerRowId: player.id };
}

interface TeamClassContext {
  /** The team's zone, never the device's: null when the team has set none, and the caller's own is kept. */
  zone: string | null;
  dates: TeamClassDates;
}

/**
 * What every class of a team is written with, read once per batch: its zone, term dates and breaks.
 *
 * Zone: a player saving a class from a tournament in another zone re-stamped every meeting hours off, which also broke class
 * status and push holds (audit 2026-10-31). The newest term's zone first, then the team's setting; a failed read of the setting is
 * "no team zone". Dates: one that can't be read fails the sync, because writing without it would put classes back on every
 * break and after the last day of classes.
 */
async function readTeamClassContext(admin: ReturnType<typeof createAdminClient>, teamId: string): Promise<TeamClassContext | { failure: string }> {
  const { dates, error } = await readTeamClassDates(admin, [teamId]);
  if (error) {
    await logServerError(`readTeamClassContext: ${error}`, { action: 'readTeamClassContext', feature: 'academics_classes', sport: 'golf', source: 'server_action', teamId });
    return { failure: 'Could not read the team’s term dates. Try again.' };
  }
  const termZone = dates.terms[0]?.timeZone;
  if (termZone) return { zone: termZone, dates };
  const { data: settings, error: settingsError } = await admin.from('golf_team_settings').select('timezone').eq('team_id', teamId).maybeSingle();
  return { zone: settingsError ? null : ((settings as { timezone?: string | null } | null)?.timezone ?? null), dates };
}

/**
 * One class: prove the row is the caller's, then the diff. The caller has already passed `authorizeClassSync`.
 * `team` is the batch's single read of the team's zone and dates (undefined: read it here). Revalidating the calendar is the caller's, once.
 */
async function syncClassCore(
  supabase: ServerClient,
  playerRowId: string,
  classData: ClassFormData,
  classId: string,
  playerId: string,
  teamId: string,
  team?: TeamClassContext,
): Promise<CalendarSyncResult> {
  // Verify the class row BELONGS to the calling player (PR #259 review,
  // verified real): without this, any teammate could pass another player's
  // classId and overwrite/delete that player's class events via the
  // tag-scoped admin writes below.
  const { data: ownedClass, error: ownedClassError } = await supabase
    .from('golf_player_classes')
    .select('id, semester')
    .eq('id', classId)
    .eq('player_id', playerRowId)
    .maybeSingle();

  if (ownedClassError || !ownedClass) {
    return { success: false, error: 'Not authorized to sync this class' };
  }

  try {
    // DS-B4: every field of `classData` is caller-controlled on a 'use server'
    // export, and the semester drove UNBOUNDED occurrence generation — "Fall
    // 9999" with a year-0001 start produced ~500k rows per meeting day, written
    // with the service-role client. Prefer the semester persisted on the class
    // row; the import path never writes one, so fall back to the submitted
    // value and let parseSemesterDates' range validation plus the hard cap
    // in `meetingDates` bound the generation.
    const semester = ownedClass.semester ?? classData.semester;
    const keepBefore = classData.keepBefore ?? '';
    if (keepBefore && !/^\d{4}-\d{2}-\d{2}$/.test(keepBefore)) return { success: false, error: 'The day a change starts must look like YYYY-MM-DD.' };
    if (!classWindow(semester, NO_TEAM_DATES, classData.semesterStartDate)) {
      return { success: false, error: 'Could not determine semester dates. Please set a semester start date.' };
    }

    // WHY THE ADMIN CLIENT: golf_events RLS only lets COACHES write team events,
    // so every player-initiated class sync was silently blocked (0 rows ever
    // written). A player syncing their OWN class schedule onto their OWN team's
    // calendar is a legitimate write, so after the explicit authz above (caller
    // IS the player, player IS a member of teamId, player OWNS the class) we
    // perform the writes with the service-role client. Every write below stays
    // scoped to this teamId + this class's tag — the admin client never touches
    // anything the checks above didn't authorize.
    const admin = createAdminClient();

    const tag = classTag(classId);
    const tzOffset = classData.timezoneOffset;
    const context = team ?? (await readTeamClassContext(admin, teamId));
    if ('failure' in context) return { success: false, error: context.failure };
    if (context.zone) classData = { ...classData, timezone: context.zone };
    // The team's own term dates, or the usual window when it has saved none (CAL-C04, classes-02).
    const semesterDates = classWindow(semester, context.dates, classData.semesterStartDate)!;

    // Logged at most once per sync call (see offsetForDate below) — a bad
    // IANA name is a per-sync condition, not a per-occurrence one, and this
    // loop can run up to MAX_GENERATED_OCCURRENCES times.
    let loggedInvalidTimezone = false;

    /**
     * The offset to stamp on a given occurrence. Prefers the caller's IANA zone
     * resolved AT THAT DATE, so a series spanning a daylight-saving change
     * keeps the same wall-clock time throughout. Falls back to the single
     * save-time offset when no zone was supplied (older callers) or the name is
     * not a zone Intl recognises.
     */
    const offsetForDate = (date: string, time: string): number | undefined => {
      if (classData.timezone) {
        const resolved = offsetMinutesFor(date, time, classData.timezone);
        if (resolved !== null) return resolved;
        // offsetMinutesFor's own catch silently returns null for an
        // unrecognized zone name — the fallback below is correct and
        // unchanged, but that failure previously had no observability at
        // all. One warning per sync (not per occurrence) is enough to
        // surface a stale/typoed timezone without spamming admin_events.
        if (!loggedInvalidTimezone) {
          loggedInvalidTimezone = true;
          void logServerError(
            `syncClassToCalendar: unrecognized IANA timezone "${classData.timezone}" — using the fixed saved-time offset for this and any remaining occurrences`,
            {
              action: 'syncClassToCalendar.offsetForDate',
              feature: 'academics_classes',
              sport: 'golf',
              playerId,
              teamId,
            },
            'warning',
          );
        }
      }
      return tzOffset;
    };

    // Build shared event fields
    const title = classData.course_code
      ? `${classData.course_code}: ${classData.course_name}`
      : classData.course_name || 'Class';
    const location = [classData.building, classData.room].filter(Boolean).join(' - ') || classData.location || null;
    const description = [
      classData.instructor && `Instructor: ${classData.instructor}`,
      classData.credits && `Credits: ${classData.credits}`,
      classData.notes,
      tag,
    ].filter(Boolean).join('\n') || tag;

    // Generate one desired occurrence per weekly meeting, keyed by local date.
    // The calendar UI matches events by comparing start_time to the displayed
    // date, so each week needs its own row.
    //
    // All date-only arithmetic here is done in UTC (explicit Z suffix +
    // getUTC*/setUTC* methods) so occurrence dates don't shift by a day
    // depending on the SERVER's timezone. The caller's wall-clock time enters
    // only through buildDateTimeString's explicit offset.
    const desiredByDate = new Map<string, GolfEventInsert>();

    // DS-B4: distinct weekday numbers only. `classData.days` is caller-supplied
    // and unbounded, and weekdayOf collapses unknown codes onto Monday, so
    // the raw array could otherwise drive the same weekly walk thousands of
    // times over.
    const dayNumbers = new Set<number>();
    for (const day of Array.isArray(classData.days) ? classData.days : []) {
      dayNumbers.add(weekdayOf(day));
    }

    // Resolve the meeting times ONCE, before generating anything. An absent
    // time keeps the long-standing 08:00/09:00 default; an unparseable one is
    // refused outright rather than silently becoming midnight.
    const startTimeOfDay = classData.start_time ? normalizeTimeOfDay(classData.start_time) : '08:00:00';
    const endTimeOfDay = classData.end_time ? normalizeTimeOfDay(classData.end_time) : '09:00:00';
    if (!startTimeOfDay || !endTimeOfDay) {
      return { success: false, error: 'Class start and end times must look like HH:MM.' };
    }
    // The database refuses an event that ends before it starts, so every meeting would fail with its words and none of ours.
    if (endTimeOfDay < startTimeOfDay) {
      return { success: false, error: 'This class ends before it starts. Open it and change its times.' };
    }

    // DS-B4: refuse rather than generate. A range with more than a year of daily meetings is crafted, not a semester.
    const dates = meetingDates(dayNumbers, semesterDates, context.dates.breaks);
    if (!dates) return { success: false, error: 'Semester range too large' };
    for (const dateStr of dates) {
      if (dateStr < keepBefore) continue;
      desiredByDate.set(dateStr, {
        team_id: teamId,
        title,
        // A class meeting is NOT a team event. Typing it makes every
        // team-scoped query able to say so in SQL instead of LIKE-scanning
        // the description — see lib/calendar/class-events.ts.
        event_type: CLASS_EVENT_TYPE,
        // start_time/end_time are timestamptz — date + class time + the
        // offset THAT DATE was actually at, resolved per occurrence from the
        // caller's IANA zone. A single save-time offset applied to a whole
        // semester put every meeting after the DST change an hour early.
        start_time: buildDateTimeString(dateStr, startTimeOfDay, offsetForDate(dateStr, startTimeOfDay)),
        end_time: buildDateTimeString(dateStr, endTimeOfDay, offsetForDate(dateStr, endTimeOfDay)),
        all_day: false,
        location,
        description,
        status: 'confirmed',
      });
    }

    // Fetch existing calendar rows for this class (paginated — a multi-semester
    // tag history can exceed the PostgREST 1000-row cap).
    const { data: existingRows, error: existingError } = await fetchAllRowsResult((from, to) =>
      admin
        .from('golf_events')
        .select('id, title, event_type, start_time, end_time, location, description')
        .eq('team_id', teamId)
        .like('description', `%${tag}%`)
        .order('id', { ascending: true })
        .range(from, to),
      undefined,
      { table: 'golf_events', action: 'syncClassToCalendar', feature: 'academics_classes', sport: 'golf' },
    );

    if (existingError) {
      return { success: false, error: `Failed to load existing class events: ${existingError.message}` };
    }

    // Diff: match existing rows to desired occurrences by local calendar date.
    const matchedByDate = new Map<string, ExistingClassEventRow>();
    const staleIds: string[] = [];
    for (const row of (existingRows ?? []) as ExistingClassEventRow[]) {
      const key = localDateKey(row.start_time, tzOffset ?? 0);
      if (key < keepBefore) continue;
      if (desiredByDate.has(key) && !matchedByDate.has(key)) {
        matchedByDate.set(key, row);
      } else {
        // Occurrence removed (day dropped / semester shortened) or duplicate.
        staleIds.push(row.id);
      }
    }

    const toInsert: GolfEventInsert[] = [];
    const toUpdate: Array<{ id: string; changes: Database['public']['Tables']['golf_events']['Update'] }> = [];

    for (const [dateKey, desired] of desiredByDate) {
      const existing = matchedByDate.get(dateKey);
      if (!existing) {
        toInsert.push(desired);
        continue;
      }
      const changed =
        existing.title !== desired.title ||
        // Self-heals a row written before class events were typed, so a
        // re-sync converges even if the one-off backfill missed it.
        existing.event_type !== desired.event_type ||
        existing.location !== desired.location ||
        existing.description !== desired.description ||
        !sameInstant(existing.start_time, desired.start_time ?? null) ||
        !sameInstant(existing.end_time, desired.end_time ?? null);
      if (changed) {
        toUpdate.push({
          id: existing.id,
          changes: {
            title: desired.title,
            event_type: desired.event_type,
            start_time: desired.start_time,
            end_time: desired.end_time,
            location: desired.location,
            description: desired.description,
          },
        });
      }
    }

    // Apply the diff: insert + update first, delete stale rows LAST so a
    // transient failure leaves extra (still-valid-looking) rows rather than a
    // hole in the schedule.
    const BATCH_SIZE = 100;

    for (let i = 0; i < toInsert.length; i += BATCH_SIZE) {
      const batch = toInsert.slice(i, i + BATCH_SIZE);
      const { error } = await admin.from('golf_events').insert(batch);
      if (error) {
        return { success: false, error: `Failed to sync class to calendar: ${error.message}` };
      }
    }

    for (const { id, changes } of toUpdate) {
      const { error } = await admin
        .from('golf_events')
        .update(changes)
        .eq('id', id)
        .eq('team_id', teamId);
      if (error) {
        return { success: false, error: `Failed to update class events: ${error.message}` };
      }
    }

    for (let i = 0; i < staleIds.length; i += BATCH_SIZE) {
      const batch = staleIds.slice(i, i + BATCH_SIZE);
      const { error } = await admin
        .from('golf_events')
        .delete()
        .eq('team_id', teamId)
        .in('id', batch);
      if (error) {
        return { success: false, error: `Failed to remove outdated class events: ${error.message}` };
      }
    }

    // Nothing wrong happened, and nothing landed on the calendar. Say so
    // explicitly — see `noMeetings` on CalendarSyncResult.
    // A change that starts after the last meeting leaves the ones already held: not a class that missed the calendar.
    const noMeetings = desiredByDate.size === 0 && !(keepBefore && dates.length > 0);
    const noMeetingsReason = !noMeetings
      ? undefined
      : dayNumbers.size === 0
        ? 'no meeting days were detected for this class'
        : `${classData.semester} has no dates left for those meeting days`;

    return {
      success: true,
      eventsCreated: toInsert.length,
      eventsUpdated: toUpdate.length,
      eventsDeleted: staleIds.length,
      ...(noMeetings ? { noMeetings, noMeetingsReason } : {}),
    };
  } catch (error) {
    // DS-B4: the date arithmetic above can throw a raw RangeError (toISOString
    // on an out-of-range Date) for a malformed semester start. A 'use server'
    // entrypoint must always answer with a CalendarSyncResult, never a stack.
    const message = `Failed to sync class to calendar: ${describeError(error)}`;
    await logServerError(message, {
      action: 'syncClassToCalendar',
      feature: 'academics_classes',
      sport: 'golf',
      source: 'server_action',
      playerId,
      teamId,
    });
    return { success: false, error: message };
  }
}

async function syncClassToCalendarImpl(
  classData: ClassFormData,
  classId: string,
  playerId: string,
  teamId: string,
): Promise<CalendarSyncResult> {
  const auth = await authorizeClassSync(playerId, teamId);
  if ('failure' in auth) return auth.failure;
  const result = await syncClassCore(auth.supabase, auth.playerRowId, classData, classId, playerId, teamId);
  if (result.success) revalidatePath('/golf/dashboard/calendar');
  return result;
}

/**
 * The most classes one batch sync takes. A schedule is five to ten sections; each class can generate up to MAX_GENERATED_OCCURRENCES
 * rows through the service role, so this bounds what one crafted call can write (20 x 400), not what a real one needs. The page
 * sends a longer list in calls of this size.
 */
const MAX_SYNC_BATCH = 20;
/** The most classes one batch removal takes: it only deletes by tag, nothing is generated. The page sends a longer list in calls of this size. */
const MAX_REMOVE_BATCH = 40;
/** How many classes of one batch run at once: each is a few round trips and up to a few dozen inserted rows. */
const BATCH_CONCURRENCY = 6;

export type ClassBatchResult = CalendarSyncResult & { classId: string };

async function runPool<T, R>(items: readonly T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]!, i);
    }
  });
  await Promise.all(workers);
  return out;
}

/**
 * Several classes onto the calendar in ONE server call. A schedule import put each class through its own call, and a page's server
 * actions run one at a time, so a five-class schedule took five of everything: the sign-in check, the player and team reads,
 * the team's zone, and, because a call that revalidates re-renders the page it was made from, five renders of the Classes page.
 * Here the checks and the zone are read once, the classes run side by side, and the calendar is revalidated once. Each class
 * still proves it is the caller's own and gets its own result, in the order given.
 */
async function syncClassesToCalendarImpl(
  items: Array<{ classData: ClassFormData; classId: string }>,
  playerId: string,
  teamId: string,
): Promise<ClassBatchResult[]> {
  if (!Array.isArray(items) || items.length === 0) return [];
  const failAll = (error: string): ClassBatchResult[] => items.map((i) => ({ classId: String(i?.classId ?? ''), success: false, error }));
  if (items.length > MAX_SYNC_BATCH) return failAll(`Too many classes in one sync (the most is ${MAX_SYNC_BATCH}).`);
  if (items.some((i) => !i || typeof i.classId !== 'string' || !i.classData)) return failAll('Each class needs an id and its details.');

  const auth = await authorizeClassSync(playerId, teamId);
  if ('failure' in auth) return failAll(auth.failure.error ?? 'Not authorized to sync this calendar');

  const team = await readTeamClassContext(createAdminClient(), teamId);
  if ('failure' in team) return failAll(team.failure);
  const results = await runPool(items, BATCH_CONCURRENCY, async ({ classData, classId }): Promise<ClassBatchResult> => {
    try {
      return { classId, ...(await syncClassCore(auth.supabase, auth.playerRowId, classData, classId, playerId, teamId, team)) };
    } catch (error) {
      const message = `Failed to sync class to calendar: ${describeError(error)}`;
      await logServerError(message, { action: 'syncClassesToCalendar', feature: 'academics_classes', sport: 'golf', source: 'server_action', playerId, teamId });
      return { classId, success: false, error: message };
    }
  });
  if (results.some((r) => r.success)) revalidatePath('/golf/dashboard/calendar');
  return results;
}

const observedSyncClassToCalendar = withAdminObserved(
  'syncClassToCalendar',
  { sport: 'golf', feature: 'academics_classes' },
  syncClassToCalendarImpl,
);

export async function syncClassToCalendar(
  classData: ClassFormData,
  classId: string,
  playerId: string,
  teamId: string
): Promise<CalendarSyncResult> {
  return observedSyncClassToCalendar(classData, classId, playerId, teamId);
}

const observedSyncClassesToCalendar = withAdminObserved(
  'syncClassesToCalendar',
  { sport: 'golf', feature: 'academics_classes' },
  syncClassesToCalendarImpl,
);

/** Several classes onto the team calendar in one call: see `syncClassesToCalendarImpl`. Results come back in the order given. */
export async function syncClassesToCalendar(
  items: Array<{ classData: ClassFormData; classId: string }>,
  playerId: string,
  teamId: string,
): Promise<ClassBatchResult[]> {
  return observedSyncClassesToCalendar(items, playerId, teamId);
}

/**
 * Remove calendar events for a class the caller is deleting.
 *
 * Pure removal path, so deletion is correct here — this is not a sync/save
 * rebuild. Same authz model as syncClassToCalendar: verify the caller is a
 * player, resolve THEIR team memberships, prove the class is not SOMEBODY
 * ELSE'S, then delete via the admin client (player RLS cannot delete
 * golf_events) scoped to the class tag AND the player's own team(s).
 *
 * An ABSENT class row is a NARROWED orphan cleanup, not a denial. Both call
 * sites in /golf/dashboard/classes discard this result and delete the
 * golf_player_classes row regardless, so a denial-on-absence would strand every
 * `[class:<id>]`-tagged event permanently the first time removal hit a
 * transient failure — the retry could never find the row again. The cleanup is
 * safe because it is doubly scoped: only events carrying THIS class's tag, and
 * only on teams the caller is already a member of.
 */
async function removeClassFromCalendarImpl(classId: string, teamId?: string): Promise<CalendarSyncResult> {
  const supabase = await createClient();

  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) {
    return { success: false, error: 'Not authenticated' };
  }

  const { data: player, error: playerError } = await supabase
    .from('golf_players')
    .select('id')
    .eq('user_id', user.id)
    .maybeSingle();

  if (playerError || !player) {
    return { success: false, error: 'Not authorized to remove class events' };
  }

  const { data: memberships, error: membershipError } = await supabase
    .from('golf_team_members')
    .select('team_id')
    .eq('player_id', player.id);

  if (membershipError) {
    return { success: false, error: `Failed to verify team membership: ${membershipError.message}` };
  }

  const memberTeamIds = (memberships ?? []).map((m) => m.team_id).filter((t): t is string => Boolean(t));
  if (memberTeamIds.length === 0) {
    // No team → class events are team-scoped, so there is nothing to remove.
    return { success: true, eventsDeleted: 0 };
  }

  if (teamId && !memberTeamIds.includes(teamId)) {
    return { success: false, error: 'Player is not a member of this team' };
  }

  const targetTeamIds = teamId ? [teamId] : memberTeamIds;

  // Class ownership (PR #259 review, verified real): a LIVE class owned by
  // someone else must never be removable — otherwise any teammate could delete
  // another player's class events via the tag-scoped delete below.
  //
  // DS-B4: this lookup runs on the SERVICE-ROLE client ON PURPOSE. On the
  // session client, golf_player_classes RLS shows a player only their OWN
  // rows, so a teammate's LIVE class read back as absent and this guard was
  // skipped entirely — RLS invisibility was being mistaken for "the class is
  // gone", and THAT is what made absence a bypass. Reading past RLS fixes it at
  // the source: absence now genuinely means the row is gone, so the orphan
  // allowance below no longer hands an attacker a live class.
  const admin = createAdminClient();
  const { data: classRow, error: classRowError } = await admin
    .from('golf_player_classes')
    .select('id, player_id')
    .eq('id', classId)
    .maybeSingle();

  if (classRowError) {
    // Unreadable is UNKNOWN ownership, not an orphan — refuse rather than guess.
    return { success: false, error: `Failed to verify class ownership: ${classRowError.message}` };
  }
  if (classRow && classRow.player_id !== player.id) {
    return { success: false, error: 'Not authorized to remove this class' };
  }
  // classRow === null → the class really is gone. Fall through to the narrowed
  // orphan cleanup: this tag only, on the caller's own teams only.

  // Authz established above — admin client also required for the delete itself
  // because player RLS has no DELETE grant on golf_events. Scoped to the class
  // tag + the player's teams.
  const tag = classTag(classId);
  const { error } = await admin
    .from('golf_events')
    .delete()
    .like('description', `%${tag}%`)
    .in('team_id', targetTeamIds);

  if (error) {
    return { success: false, error: `Failed to remove class from calendar: ${error.message}` };
  }

  revalidatePath('/golf/dashboard/calendar');
  return { success: true };
}

const observedRemoveClassFromCalendar = withAdminObserved(
  'removeClassFromCalendar',
  { sport: 'golf', feature: 'academics_classes' },
  removeClassFromCalendarImpl,
);

export async function removeClassFromCalendar(classId: string, teamId?: string): Promise<CalendarSyncResult> {
  return observedRemoveClassFromCalendar(classId, teamId);
}

/**
 * Several classes off the calendar in ONE server call, for "Delete all classes": the same checks as `removeClassFromCalendarImpl`
 * (signed in, a player, a member of the team, and no class that is someone else's), read once, with one ownership read for the
 * whole list and the deletes side by side, and the calendar revalidated once. Each class gets its own result, in the order given.
 */
async function removeClassesFromCalendarImpl(classIds: string[], teamId?: string): Promise<ClassBatchResult[]> {
  if (!Array.isArray(classIds) || classIds.length === 0) return [];
  const failAll = (error: string): ClassBatchResult[] => classIds.map((classId) => ({ classId: String(classId), success: false, error }));
  if (classIds.length > MAX_REMOVE_BATCH) return failAll(`Too many classes in one removal (the most is ${MAX_REMOVE_BATCH}).`);
  if (classIds.some((id) => typeof id !== 'string' || !id)) return failAll('Each class needs an id.');

  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) return failAll('Not authenticated');

  const { data: player, error: playerError } = await supabase.from('golf_players').select('id').eq('user_id', user.id).maybeSingle();
  if (playerError || !player) return failAll('Not authorized to remove class events');

  const { data: memberships, error: membershipError } = await supabase.from('golf_team_members').select('team_id').eq('player_id', player.id);
  if (membershipError) return failAll(`Failed to verify team membership: ${membershipError.message}`);

  const memberTeamIds = (memberships ?? []).map((m) => m.team_id).filter((t): t is string => Boolean(t));
  // No team: class events are team-scoped, so there is nothing to remove.
  if (memberTeamIds.length === 0) return classIds.map((classId) => ({ classId, success: true, eventsDeleted: 0 }));
  if (teamId && !memberTeamIds.includes(teamId)) return failAll('Player is not a member of this team');
  const targetTeamIds = teamId ? [teamId] : memberTeamIds;

  // Ownership on the SERVICE-ROLE client, as in the single removal (DS-B4): on the session client a teammate's live class
  // reads back as absent. A class that is genuinely gone is a narrowed orphan cleanup: its tag only, on the caller's teams only.
  const admin = createAdminClient();
  const { data: classRows, error: classRowsError } = await admin.from('golf_player_classes').select('id, player_id').in('id', [...new Set(classIds)]);
  if (classRowsError) return failAll(`Failed to verify class ownership: ${classRowsError.message}`);
  const ownerOf = new Map(((classRows ?? []) as Array<{ id: string; player_id: string }>).map((r) => [r.id, r.player_id]));

  const results = await runPool(classIds, BATCH_CONCURRENCY, async (classId): Promise<ClassBatchResult> => {
    const owner = ownerOf.get(classId);
    if (owner !== undefined && owner !== player.id) return { classId, success: false, error: 'Not authorized to remove this class' };
    const { error } = await admin.from('golf_events').delete().like('description', `%${classTag(classId)}%`).in('team_id', targetTeamIds);
    if (error) return { classId, success: false, error: `Failed to remove class from calendar: ${error.message}` };
    return { classId, success: true };
  });
  if (results.some((r) => r.success)) revalidatePath('/golf/dashboard/calendar');
  return results;
}

const observedRemoveClassesFromCalendar = withAdminObserved(
  'removeClassesFromCalendar',
  { sport: 'golf', feature: 'academics_classes' },
  removeClassesFromCalendarImpl,
);

/** Several classes off the team calendar in one call: see `removeClassesFromCalendarImpl`. Results come back in the order given. */
export async function removeClassesFromCalendar(classIds: string[], teamId?: string): Promise<ClassBatchResult[]> {
  return observedRemoveClassesFromCalendar(classIds, teamId);
}
