import { createAdminClient } from '@/lib/supabase/admin';
import { NextRequest, NextResponse } from 'next/server';
import { getValidTimezone, DEFAULT_TIMEZONE, eventDaySpan } from '@/lib/calendar/timezone';
import { escapeICalText } from '@/lib/calendar/ical';
import { feedChangeLines } from '@/lib/calendar/change-feed';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { logServerError, logServerException } from '@/lib/server-error-logger';
import { CLASS_EVENT_TYPE } from '@/lib/calendar/class-events';
import { isMeetingEvent } from '@/lib/calendar/meeting-visibility';
import { filterMeetingsForPlayer } from '@/lib/calendar/meeting-invites';
import { loadPersonalFeed } from './personal-feed';
import { vercelWaitUntil } from '@/lib/observability/vercel-wait-until';

/**
 * Calendar Feed API Route
 *
 * Generates iCalendar (.ics) format feeds for calendar subscription.
 * Uses token-based auth (no session required) so external calendar apps
 * (Google Calendar, Apple Calendar, Outlook) can fetch via webcal:// protocol.
 *
 * SECURITY: Uses admin client to bypass RLS because calendar apps cannot
 * send session cookies. The feed_token IS the auth — validated against
 * golf_calendar_feeds table. Tokens are 256-bit random hex strings.
 */

// ============================================================================
// RATE LIMITING
// ============================================================================

const rateLimitMap = new Map<string, { count: number; resetAt: number }>();
const RATE_LIMIT = 60;
const RATE_LIMIT_WINDOW_MS = 60000;

// Feed event window: external calendar apps only need recent history plus the
// season ahead. Without a window, a team that accrues >1000 event rows would
// have the PostgREST cap silently serve only the OLDEST rows — upcoming events
// would vanish from subscribers.
const FEED_PAST_WINDOW_MS = 90 * 24 * 60 * 60 * 1000; // 90 days back
const FEED_FUTURE_WINDOW_MS = 400 * 24 * 60 * 60 * 1000; // 400 days ahead

function checkRateLimit(token: string): boolean {
  const now = Date.now();
  const entry = rateLimitMap.get(token);

  if (Math.random() < 0.01) {
    for (const [key, value] of rateLimitMap.entries()) {
      if (now > value.resetAt) {
        rateLimitMap.delete(key);
      }
    }
  }

  if (!entry || now > entry.resetAt) {
    rateLimitMap.set(token, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }

  if (entry.count >= RATE_LIMIT) {
    return false;
  }

  entry.count++;
  return true;
}

// ============================================================================
// TYPES
// ============================================================================

interface CalendarFeed {
  id: string;
  feed_token: string;
  feed_type: string;
  team_id: string | null;
  user_id: string;
  name: string | null;
  is_active: boolean;
  last_synced_at: string | null;
}

interface CalendarFeedEvent {
  id: string;
  start_time: string;
  end_time: string | null;
  title: string;
  description: string | null;
  location: string | null;
  event_type: string | null;
  all_day: boolean | null;
  status: string | null;
  /** `golf_events.metadata->change` (P-14): the event's live change mark, if any. */
  change?: unknown;
}

interface TeamAuthRpcClient {
  rpc(
    name: 'is_user_on_team',
    args: { p_user_id: string; p_team_id: string },
  ): Promise<{ data: boolean | null; error: { message: string } | null }>;
}

// ============================================================================
// MEETINGS
// ============================================================================

/**
 * A team feed is a coach's (createCalendarFeed refuses anyone else), but this
 * route only checks that the owner is ON the team, and it reads with the admin
 * client, so RLS never narrows it. An owner who does not coach the team gets
 * a player's view: only the meetings they are invited to
 * (meeting-visibility.ts). Fail closed: a failed coach check reads as "not a
 * coach", and a failed player or invite read leaves no meeting in the feed.
 */
async function scopeMeetingsToFeedOwner(
  supabase: ReturnType<typeof createAdminClient>,
  feed: CalendarFeed,
  teamId: string,
  events: CalendarFeedEvent[],
): Promise<CalendarFeedEvent[]> {
  if (!events.some(isMeetingEvent)) return events;

  const context = { action: 'calendarFeedApi.get.meetingInvites', route: '/api/calendar/feeds/[token]', featureArea: 'calendar' };
  const { data: ownerCoaches, error: coachError } = await supabase.rpc('verify_coach_owns_team', {
    p_team_id: teamId,
    p_user_id: feed.user_id,
  });
  if (coachError) {
    await logServerError(`Calendar feed coach check failed; meetings are left out: ${coachError.message}`, context, 'warning');
  } else if (ownerCoaches === true) {
    return events;
  }

  const { data: player, error: playerError } = await supabase
    .from('golf_players')
    .select('id')
    .eq('user_id', feed.user_id)
    .maybeSingle();
  if (playerError) {
    await logServerError(`Calendar feed owner lookup failed; meetings are left out: ${playerError.message}`, context, 'warning');
  }
  return filterMeetingsForPlayer(supabase, events, player?.id, context);
}

// ============================================================================
// ICAL GENERATION
// ============================================================================

function formatICalDate(dateStr: string | null): string {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  return date.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
}

function formatICalDateOnly(dateStr: string): string {
  const date = new Date(dateStr);
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

/**
 * iCal's exclusive `DTEND` for an all-day event whose stored end is the
 * INCLUSIVE last day.
 *
 * RFC 5545 §3.8.2.2 defines a DATE-valued DTEND as the first day NOT in the
 * event, and requires it to be strictly later than DTSTART. `golf_events`
 * stores the opposite: `end_time` is the last day the event runs, because
 * golf.ts writes the coach's End Date field verbatim and the editor renders it
 * back as an inclusive "Sep 3 → Sep 6". Without this shift the Transylvania
 * Invite (Sep 3–6) reached every subscriber as Sep 3–5, and a single-day
 * all-day event reached them as a zero-length span.
 */
function formatICalDateOnlyExclusiveEnd(dateStr: string): string {
  const date = new Date(dateStr);
  const next = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1),
  );
  return formatICalDateOnly(next.toISOString());
}

// escapeICalText now comes from '@/lib/calendar/ical' — see the import above.
// The local copy that used to live here never neutralised a bare carriage
// return, so a coach-supplied title containing one could terminate the
// SUMMARY: property and inject arbitrary iCalendar lines into the feed
// (CWE-93). The sibling implementation had been correct the whole time; a
// second copy was the bug, so there is now only one.

function generateVEvent(event: CalendarFeedEvent, changeLine?: string, timezone: string = DEFAULT_TIMEZONE): string {
  const lines: string[] = [];

  lines.push('BEGIN:VEVENT');
  // UID must stay stable for the same event across fetches so external
  // calendar apps update in place instead of duplicating entries.
  lines.push(`UID:${event.id}@helm-golf`);
  lines.push(`DTSTAMP:${formatICalDate(new Date().toISOString())}`);

  // Belt-and-braces against inverted ranges (end before start): emit
  // DTEND=DTSTART rather than exporting a negative-duration VEVENT that
  // external parsers reject or render unpredictably. Bad rows are being
  // repaired separately; this guards against any that remain or recur.
  const endTime =
    event.end_time && new Date(event.end_time).getTime() < new Date(event.start_time).getTime()
      ? event.start_time
      : event.end_time;

  // The app's own reading of an all-day event's days (eventDaySpan). A row written as the team's local day edges
  // (04:00Z to 03:59Z next day in New York) has a UTC date prefix a day later than the day it ends on, and the feed
  // added a day to that, so "Fall Invitational" ran Oct 2-3 in the app and Oct 2-4 in the feed (calendar audit F7).
  const span = event.all_day ? eventDaySpan({ start_time: event.start_time, end_time: endTime, all_day: true }, timezone) : null;
  if (event.all_day && span) {
    const day = (d: Date, plus = 0) => formatICalDateOnly(new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate() + plus)).toISOString());
    lines.push(`DTSTART;VALUE=DATE:${day(span.first)}`);
    // DTEND is exclusive: the day after the last day the event runs (see formatICalDateOnlyExclusiveEnd).
    lines.push(`DTEND;VALUE=DATE:${day(span.last, 1)}`);
  } else if (event.all_day) {
    // DTEND is exclusive here — see formatICalDateOnlyExclusiveEnd. Falling
    // back to start_time when end_time is absent publishes an explicit
    // one-day span instead of leaving the duration to the client's default.
    lines.push(`DTSTART;VALUE=DATE:${formatICalDateOnly(event.start_time)}`);
    lines.push(
      `DTEND;VALUE=DATE:${formatICalDateOnlyExclusiveEnd(endTime || event.start_time)}`,
    );
  } else {
    lines.push(`DTSTART:${formatICalDate(event.start_time)}`);
    lines.push(`DTEND:${formatICalDate(endTime || event.start_time)}`);
  }

  lines.push(`SUMMARY:${escapeICalText(event.title)}`);

  // P-14: while the event's change mark is live, what changed leads the description ("Moved from 3:00 PM by Coach Reyes
  // on Tue 14 April."), so a subscriber's calendar says why the event moved.
  const description = [changeLine, event.description].filter(Boolean).join('\n');
  if (description) {
    lines.push(`DESCRIPTION:${escapeICalText(description)}`);
  }

  if (event.location) {
    lines.push(`LOCATION:${escapeICalText(event.location)}`);
  }

  if (event.status) {
    // Only a cancelled event is off. 'scheduled' (the column default) and 'completed' are real events that happen or
    // happened; calling them TENTATIVE made most of the feed look unconfirmed (calendar audit F17).
    const icalStatus = event.status === 'cancelled' ? 'CANCELLED' : 'CONFIRMED';
    lines.push(`STATUS:${icalStatus}`);
  }

  if (event.event_type) {
    lines.push(`CATEGORIES:${escapeICalText(event.event_type)}`);
  }

  lines.push('END:VEVENT');

  return lines.join('\r\n');
}

function generateICal(events: CalendarFeedEvent[], feedName: string, timezone: string, changeLines: Map<string, string> = new Map()): string {
  const lines: string[] = [];

  lines.push('BEGIN:VCALENDAR');
  lines.push('VERSION:2.0');
  lines.push('PRODID:-//Helm Sports//Golf Calendar//EN');
  lines.push('CALSCALE:GREGORIAN');
  lines.push('METHOD:PUBLISH');
  lines.push(`X-WR-CALNAME:${escapeICalText(feedName)}`);
  lines.push(`X-WR-TIMEZONE:${timezone}`);
  lines.push('X-WR-CALDESC:Helm Sports Golf Calendar Feed');
  lines.push('REFRESH-INTERVAL;VALUE=DURATION:PT60M');
  lines.push('X-PUBLISHED-TTL:PT60M');

  for (const event of events) {
    lines.push(generateVEvent(event, changeLines.get(event.id), timezone));
  }

  lines.push('END:VCALENDAR');

  return lines.join('\r\n');
}

// ============================================================================
// SYNC STAMP
// ============================================================================

/**
 * Stamp `last_synced_at` on the feed row after a subscriber fetch.
 *
 * Non-blocking by design: the caller registers the returned promise with the
 * platform's waitUntil instead of awaiting it, so the response never pays for
 * the write. NEVER rejects — a failed stamp is logged and dropped, because a
 * missing sync timestamp must not cost a subscriber their calendar, and an
 * unobserved rejection is exactly the failure this replaced.
 */
async function recordFeedSync(
  supabase: ReturnType<typeof createAdminClient>,
  feed: CalendarFeed,
): Promise<void> {
  const context = {
    action: 'calendarFeedApi.get.recordSync',
    // No request URL: the feed_token is a path-segment credential (see the
    // events-query error below).
    route: '/api/calendar/feeds/[token]',
    source: 'route_handler',
    sport: 'golf',
    featureArea: 'calendar',
    teamId: feed.team_id,
    handled: true,
    extra: { feedId: feed.id, feedType: feed.feed_type },
  } satisfies Parameters<typeof logServerError>[1];

  try {
    const { error } = await supabase
      .from('golf_calendar_feeds')
      .update({ last_synced_at: new Date().toISOString() })
      .eq('id', feed.id);
    if (!error) return;
    await logServerError(
      `Calendar feed last_synced_at update failed: ${error.message}`,
      { ...context, errorCode: error.code },
      'warning',
    );
  } catch (error) {
    // Either the write threw (a fetch that died) or the log of its failure
    // did. Neither may escape: the response has already been returned, and
    // a rejection here has nowhere to go but the process-level handlers.
    await logServerException(error, context).catch(() => undefined);
  }
}

function calendarResponse(ical: string): NextResponse {
  return new NextResponse(ical, {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': `attachment; filename="helm-golf-calendar.ics"`,
      'Cache-Control': 'no-cache, no-store, must-revalidate',
    },
  });
}

// ============================================================================
// ROUTE HANDLER
// ============================================================================

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await params;

    if (!token || token.length < 32) {
      return new NextResponse('Invalid feed token', { status: 400 });
    }

    if (!checkRateLimit(token)) {
      return new NextResponse('Rate limit exceeded', { status: 429 });
    }

    // Use admin client to bypass RLS — calendar apps have no session.
    // The feed_token IS the authentication credential.
    const supabase = createAdminClient();

    // Look up the feed by token
    const { data: feed, error: feedError } = await supabase
      .from('golf_calendar_feeds')
      .select('id, feed_token, feed_type, team_id, user_id, name, is_active, last_synced_at')
      .eq('feed_token', token)
      .eq('is_active', true)
      .single();

    if (feedError || !feed) {
      return new NextResponse('Invalid or inactive feed', { status: 404 });
    }

    const typedFeed = feed as unknown as CalendarFeed;

    if (typedFeed.team_id) {
      // Generated Supabase types lag this hotfix migration until db:types runs.
      const { data: authorized, error: authError } = await (supabase as unknown as TeamAuthRpcClient).rpc('is_user_on_team', {
        p_user_id: typedFeed.user_id,
        p_team_id: typedFeed.team_id,
      });

      if (authError || authorized !== true) {
        return new NextResponse('Invalid or inactive feed', { status: 404 });
      }
    }

    // Stamp last_synced_at without blocking the response. The write is handed
    // to the platform's waitUntil so a Vercel function freeze after the
    // response cannot kill it mid-flight. Until 2026-09-02 this was a bare
    // `void ….then(() => {})` with no rejection handler and no registration:
    // the fetch died in the frozen function and surfaced as an unhandled
    // "fetch failed" (Sentry rel:cd27d9ac). recordFeedSync never rejects.
    vercelWaitUntil(recordFeedSync(supabase, typedFeed));

    // Windowed (past 90d → future 400d), ordered ASC on a stable key, and
    // paginated within the window so the PostgREST 1000-row cap can't
    // silently truncate upcoming events.
    const now = Date.now();
    const windowStart = new Date(now - FEED_PAST_WINDOW_MS).toISOString();
    const windowEnd = new Date(now + FEED_FUTURE_WINDOW_MS).toISOString();

    // "My schedule" is saved with no team: it holds its owner's own events (personal-feed.ts), scoped by their own place
    // on a team. A failed read throws to the 500 below, never a shorter calendar.
    if (!typedFeed.team_id) {
      const personal = await loadPersonalFeed(supabase, typedFeed.user_id, { start: windowStart, end: windowEnd });
      const changeLines = feedChangeLines(personal.events, { timeZone: personal.timezone, nowMs: now });
      return calendarResponse(generateICal(personal.events, typedFeed.name || 'Helm Golf Calendar', personal.timezone, changeLines));
    }
    const teamId = typedFeed.team_id;

    const { data: events, error: eventsError } = await fetchAllRowsResult((from, to) => {
      let eventsQuery = supabase
        .from('golf_events')
        .select('id, title, description, location, event_type, start_time, end_time, all_day, status, change:metadata->change')
        .eq('team_id', teamId)
        // A subscribed TEAM calendar must not export one player's class
        // schedule to every teammate's phone (2026-08-05).
        .neq('event_type', CLASS_EVENT_TYPE)
        .gte('start_time', windowStart)
        .lte('start_time', windowEnd);

      // Additional filtering by feed type
      if (typedFeed.feed_type === 'tournaments' || typedFeed.feed_type === 'tournament') {
        eventsQuery = eventsQuery.eq('event_type', 'tournament');
      } else if (typedFeed.feed_type === 'practices') {
        eventsQuery = eventsQuery.eq('event_type', 'practice');
      } else if (typedFeed.feed_type === 'qualifying') {
        // The feed type is 'qualifying'; the event type is 'qualifier'. Filtering on 'qualifying' matched no event, so the
        // feed was always empty (calendar audit F18).
        eventsQuery = eventsQuery.eq('event_type', 'qualifier');
      }
      // 'all_events' — no additional filter needed

      return eventsQuery
        .order('start_time', { ascending: true })
        .order('id', { ascending: true }) // unique tiebreaker: stable page boundaries
        .range(from, to);
    }, undefined, { table: 'golf_events', action: 'calendarFeed', feature: 'calendar_events', sport: 'golf' });

    if (eventsError) {
      await logServerError(`Calendar feed events query failed: ${eventsError.message}`, {
        action: 'calendarFeedApi.get.eventsQuery',
        // NO `url: request.url` here. The feed_token IS the credential and it
        // lives in the path, so the raw URL would persist a live, non-expiring
        // bearer into error_logs.url, admin_events.url and the Sentry
        // server_trace context. The static `route` above is what triage needs.
        route: '/api/calendar/feeds/[token]',
        source: 'route_handler',
        sport: 'golf',
        featureArea: 'calendar',
        statusCode: 500,
        extra: { teamId, feedType: typedFeed.feed_type },
      }, 'error');
      return new NextResponse('Failed to fetch events', { status: 500 });
    }

    // Get team timezone
    let feedTimezone = DEFAULT_TIMEZONE;
    const { data: teamSettings } = await supabase
      .from('golf_team_settings')
      .select('timezone')
      .eq('team_id', teamId)
      .maybeSingle();

    feedTimezone = getValidTimezone(teamSettings?.timezone);

    const feedName = typedFeed.name || 'Helm Golf Calendar';
    const feedEvents = await scopeMeetingsToFeedOwner(supabase, typedFeed, teamId, (events || []) as CalendarFeedEvent[]);
    // P-14's change line ("Moved from 1:00 PM by …") leads a changed event's description while its mark is live.
    const changeLines = feedChangeLines(feedEvents, { timeZone: feedTimezone, nowMs: now });
    const icalContent = generateICal(feedEvents, feedName, feedTimezone, changeLines);

    return calendarResponse(icalContent);
  } catch (error) {
    await logServerException(error, {
      action: 'calendarFeedApi.get',
      // See the note above: the feed_token is a path-segment credential, so
      // request.url must never reach a log sink.
      route: '/api/calendar/feeds/[token]',
      source: 'route_handler',
      sport: 'golf',
      featureArea: 'calendar',
      handled: false,
      statusCode: 500,
    });
    return new NextResponse('Internal server error', { status: 500 });
  }
}
