/**
 * ============================================================================
 * CoachHelm · program pulse — the deterministic status read
 * ----------------------------------------------------------------------------
 * What the Brief shows under the composer, and what the agent's opening
 * suggestions are derived from.
 *
 * Deterministic on purpose. No model runs here. Every item is a database read
 * turned into a sentence with a fixed template, so the same program state
 * always produces the same words — which is the only way a status line is worth
 * reading. A generated summary that phrases things differently on each refresh
 * teaches a coach to skim past it.
 *
 * The counts in the copy come from the query that produced the item. There is
 * no path in this file that writes a number into a sentence without having
 * counted it, which is the specific thing the interface must never do.
 *
 * Every item carries evidence (what it is based on) and, where one exists, an
 * action. An item a coach can see but not act on is a notification, not a
 * command center.
 * ========================================================================== */

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';
import { applyInsightVisibility } from '@/lib/coachhelm/v3/insight-visibility';
import type { CoachChatContext } from './context';
import { CLASS_EVENT_TYPE } from '@/lib/calendar/class-events';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { formatDateOnlyShort } from '@/lib/golf/date-only';
import { todayIsoInZone } from '@/lib/golf/timezone';
import { withCanonicalRoundTotal } from '@/lib/golf/round-total';
import { isScoreCountable } from '@/lib/golf/round-score-countable';
import { RECENT_PLAYER_WINDOW_DAYS, recentWindowStart, recentlyActivePlayerIds } from '@/lib/coachhelm/recent-players';

type Sb = SupabaseClient<Database>;

/** How urgently this wants the coach's attention. Drives ordering only. */
export type PulseTone = 'attention' | 'neutral' | 'positive';

export interface PulseItem {
  id: string;
  /** The finding, in one line. Never a bare count without its subject. */
  headline: string;
  /** What it is based on — the sentence a coach checks the claim against. */
  evidence: string;
  tone: PulseTone;
  /** Ordering weight. Higher surfaces first. */
  weight: number;
  /** Where to go. Omitted when there is genuinely nowhere useful. */
  action?: { label: string; href: string };
  /** A question this item makes worth asking, seeded into the composer. */
  ask?: string;
}

/** The team's next event in the coming two weeks, or one still under way, with its replies when it asks for them. */
export interface PulseNextEvent {
  id: string;
  title: string;
  start_time: string;
  /** Its `start_time` is a calendar day, not a clock time. */
  all_day?: boolean;
  location?: string | null;
  event_type: string | null;
  /** Absent when it asks for no reply, or when the replies did not read. */
  replies?: { asked: number; going: number; maybe: number; out: number };
}

/** The reads the pulse is made from, by the name `ProgramPulse.failed` uses. */
export type PulseSource = 'rounds' | 'events' | 'attendance' | 'tasks' | 'focus' | 'signals';

export interface ProgramPulse {
  items: PulseItem[];
  /** Most recent round anywhere on the team, or null. */
  latest_round_at: string | null;
  /** Roster members with no rounds at all — the honest coverage warning. */
  players_without_rounds: number;
  /** Roster members with a countable round in the last `recent_window_days`
   *  days: what the coverage line and the strokes-lost opener count. */
  players_with_recent_rounds: number;
  recent_window_days: number;
  active_roster: number;
  /** Team events (not cancelled, classes left out) starting in the next seven days. Absent when the events read failed: an unread
   *  calendar is not an empty one. */
  upcoming_week_events?: number;
  /** The next team event, one under way included, or null with none in two weeks. Absent when the events did not read. */
  next_event?: PulseNextEvent | null;
  /** When this read ran. */
  as_of: string;
  /**
   * The reads that failed (a failed read contributes no rows, which is not "nothing to report"). Absent when every read
   * landed, so a caller that never looks at it sees exactly what it always did. When `rounds` is in it, `players_without_rounds`,
   * `players_with_recent_rounds`, `latest_round_at` and the `coverage-*` and `movement-*` items were made from no rounds at
   * all and say nothing; an item whose source is listed is missing or untrue, never a finding.
   */
  failed?: PulseSource[];
}

const DAY = 86400_000;

/**
 * Run one read, and let it fail alone.
 *
 * Supabase's query builder is `PromiseLike`, not a Promise — `.then(...).catch(...)`
 * does not exist on it, which is a quiet way to end up with an unhandled
 * rejection that takes the whole surface down. `await`ing inside a real
 * try/catch is the version that actually degrades.
 */
async function safeRows<T>(query: PromiseLike<{ data: T[] | null; error?: unknown }>): Promise<{ rows: T[]; failed: boolean }> {
  try {
    const { data, error } = await query;
    // Supabase answers a failed read as `{ data: null, error }` and does not throw, so the error is what says it failed.
    return error ? { rows: [], failed: true } : { rows: data ?? [], failed: false };
  } catch {
    return { rows: [], failed: true };
  }
}

/**
 * The same degrade-don't-throw contract as `safeRows`, for a `head: true`
 * count. A failed count must not blank the pulse — it falls back to 0, and the
 * caller then omits the signals item rather than printing a number it did not
 * actually measure.
 */
async function safeCount(query: PromiseLike<{ count: number | null; error?: unknown }>): Promise<{ count: number; failed: boolean }> {
  try {
    const { count, error } = await query;
    return error ? { count: 0, failed: true } : { count: count ?? 0, failed: false };
  } catch {
    return { count: 0, failed: true };
  }
}

/**
 * The Program Pulse's "N open signals" item.
 *
 * Extracted and given a real total because BOTH halves of it were wrong, and
 * both were only visible against production data (#1479).
 *
 * 1. THE COUNT WAS THE QUERY LIMIT. The headline used `signals.length`, and
 *    `signals` is a `.limit(50)` page. Demo University Golf's roster carries
 *    **148** insights (124 with `status = 'active'`) and the Brief read
 *    "50 open signals across 7 players". It would have read 50 for a team with
 *    fifty and for a team with five hundred — a cap presented as a measurement.
 *    `total` is now counted separately and the page is used only for evidence.
 *
 * 2. THE EVIDENCE REPEATED ITSELF. It took the two newest titles verbatim, so
 *    when the two newest came from the same generator on adjacent bands the
 *    line read:
 *
 *        Downhill putts inside 4-6 ft: a real penalty ·
 *        Downhill putts inside 0-3 ft: a real penalty
 *
 *    Same finding, twice, differing by a numeric range. Both are true — the
 *    slope generator runs an independent test per band and both cleared
 *    significance — but a coach reading them learns less than from one line,
 *    and it is why a real signal reads as padding. Titles are now compared with
 *    their numbers stripped, so two bands of one finding count as one, and the
 *    second slot goes to a genuinely different signal when the roster has one.
 *
 * Pure and exported so this is testable without standing up six query mocks.
 */
export function buildSignalsPulseItem(
  signals: readonly { player_id?: string | null; title?: string | null }[],
  total: number,
): PulseItem | null {
  if (total <= 0 || signals.length === 0) return null;

  const players = new Set(signals.map((s) => s.player_id).filter(Boolean));

  // Strip digits, ranges and units so "inside 0-3 ft" and "inside 4-6 ft"
  // collapse to one shape. Deliberately crude: the goal is to stop ONE finding
  // being said twice, not to cluster unrelated signals, and anything smarter
  // risks merging two genuinely different problems into a single line.
  const shapeOf = (title: string) =>
    title
      .toLowerCase()
      .replace(/[\d.]+\s*(?:-\s*[\d.]+)?\s*(?:ft|feet|yd|yds|yards|%)?/g, '#')
      .replace(/\s+/g, ' ')
      .trim();

  const seen = new Set<string>();
  const distinct: string[] = [];
  for (const s of signals) {
    const title = s.title?.trim();
    if (!title) continue;
    const shape = shapeOf(title);
    if (seen.has(shape)) continue;
    seen.add(shape);
    distinct.push(title);
    if (distinct.length === 2) break;
  }

  // Every signal on the roster being one restated finding is itself honest
  // information — show the one, do not pad it back to two.
  if (distinct.length === 0) return null;

  return {
    id: 'signals-open',
    headline: `${total} open signal${total === 1 ? '' : 's'} across ${players.size} player${players.size === 1 ? '' : 's'}`,
    evidence: distinct.join(' · '),
    tone: 'neutral',
    weight: 70,
    action: { label: 'Review signals', href: '/golf/dashboard/intelligence?view=signals' },
  };
}

/**
 * Read the program's current state.
 *
 * Individually degradable: one failing query must not blank the whole surface,
 * so each read is caught and simply contributes nothing. A pulse with four
 * items instead of five is a much better outcome than an error page, and the
 * missing item is not silently reported as "all clear" — items only ever assert
 * what was actually found.
 */
export async function getProgramPulse(sb: Sb, ctx: CoachChatContext): Promise<ProgramPulse> {
  const asOf = new Date().toISOString();
  const playerIds = ctx.roster.map((p) => p.id);
  const nameById = new Map(ctx.roster.map((p) => [p.id, p.name]));

  if (playerIds.length === 0) {
    return {
      items: [],
      latest_round_at: null,
      players_without_rounds: 0,
      players_with_recent_rounds: 0,
      recent_window_days: RECENT_PLAYER_WINDOW_DAYS,
      active_roster: 0,
      as_of: asOf,
    };
  }

  const now = Date.now();
  const items: PulseItem[] = [];

  // Replies are read for the events shown, not for the players: a team's replies since it began pass one page of 1,000, and the week's
  // own fell off the end, so players who had replied were called out as not having.
  const eventsQuery = safeRows(
    sb
      .from('golf_events')
      .select('id, title, start_time, all_day, location, event_type, requires_rsvp, status')
      .eq('team_id', ctx.team_id)
      // Team events only — a player's class schedule is not the program's
      // next two weeks (see read-tools.ts).
      .neq('event_type', CLASS_EVENT_TYPE)
      .gte('start_time', new Date(now).toISOString())
      .lte('start_time', new Date(now + 14 * DAY).toISOString())
      .order('start_time', { ascending: true })
      .limit(30),
  );
  // What already started and is not over, for `next_event` alone: an all-day event is stored at midnight UTC of its day, so the read above
  // loses it the evening before in the Americas, and for the whole of its own day.
  const underWayQuery = safeRows(
    sb
      .from('golf_events')
      .select('id, title, start_time, end_time, all_day, location, event_type, requires_rsvp, status')
      .eq('team_id', ctx.team_id)
      .neq('event_type', CLASS_EVENT_TYPE)
      .lt('start_time', new Date(now).toISOString())
      .gte('start_time', new Date(now - 14 * DAY).toISOString())
      .order('start_time', { ascending: true })
      .limit(100),
  );
  const repliesQuery = Promise.all([eventsQuery, underWayQuery]).then(([{ rows: ahead }, { rows: started }]) => {
    const asked = [...started.filter((e) => notOver(e, now, ctx.timezone)), ...ahead].filter((e) => e.status !== 'cancelled' && e.requires_rsvp).map((e) => e.id);
    if (asked.length === 0) return { rows: [], failed: false };
    return safeRows(
      fetchAllRowsResult((from, to) =>
        sb
          .from('golf_event_attendance')
          .select('event_id, player_id, status')
          .in('event_id', asked)
          .in('player_id', playerIds)
          .order('id', { ascending: true })
          .range(from, to),
      ),
    );
  });

  const [completedRoundsRead, eventsRead, underWayRead, attendanceRead, tasksRead, focusRead, signalsRead, signalCountRead] = await Promise.all([
    safeRows(
      sb
        .from('golf_rounds')
        .select('player_id, round_date, score_to_par, holes_played, total_score, front_nine, back_nine, total_putts')
        .in('player_id', playerIds)
        .eq('is_test', false)
        .eq('status', 'completed')
        .order('round_date', { ascending: false })
        .limit(400),
    ),
    eventsQuery,
    underWayQuery,
    repliesQuery,
    safeRows(
      sb
        .from('golf_tasks')
        .select('id, title, due_date, status')
        .eq('team_id', ctx.team_id)
        .neq('status', 'completed')
        .limit(100),
    ),
    safeRows(
      sb
        .from('golf_player_focus_areas')
        .select('id, player_id, title, status, updated_at')
        .in('player_id', playerIds)
        .eq('status', 'active')
        .limit(100),
    ),
    safeRows(
      applyInsightVisibility(
        sb
          .from('golf_coach_insights')
          .select('id, player_id, title, created_at')
          .in('player_id', playerIds),
      )
        .order('created_at', { ascending: false })
        .limit(50),
    ),
    // The TOTAL, separately. The page above is capped at 50 and was previously
    // also used as the count, so the headline reported the cap — "50 open
    // signals" on a roster carrying 148. `head: true` fetches no rows. #1479.
    safeCount(
      applyInsightVisibility(
        sb
          .from('golf_coach_insights')
          .select('id', { count: 'exact', head: true })
          .in('player_id', playerIds),
      ),
    ),
  ]);

  const completedRounds = completedRoundsRead.rows;
  const events = eventsRead.rows;
  const attendance = attendanceRead.rows;
  const tasks = tasksRead.rows;
  const focus = focusRead.rows;
  const signals = signalsRead.rows;
  const signalCount = signalCountRead.count;
  // Which reads did not land, said on the result: a read that failed is no rows, and no rows is not "no rounds" or "nothing flagged".
  const failed: PulseSource[] = [];
  if (completedRoundsRead.failed) failed.push('rounds');
  if (eventsRead.failed) failed.push('events');
  if (attendanceRead.failed) failed.push('attendance');
  if (tasksRead.failed) failed.push('tasks');
  if (focusRead.failed) failed.push('focus');
  if (signalsRead.failed || signalCountRead.failed) failed.push('signals');

  // ── Data freshness + coverage ───────────────────────────────────────────
  // "Latest round" and the performance movement read rounds that count in a
  // SCORE (Q-123: a fully scored round, or an 18-hole round posted as a total
  // only), so a 37-stroke 18-hole round is still not "the most recent round on
  // the team", and a qualifier posted as a total is (the pulse said "no rounds
  // in 60 days" over a week of qualifiers, swap audit F-58).
  // Coverage ("has no recorded rounds") still counts every completed round.
  const rounds = completedRounds.map((r) => withCanonicalRoundTotal(r)).filter(isScoreCountable);
  const latestRoundAt = rounds[0]?.round_date ?? null;
  const withRounds = new Set(completedRounds.map((r) => r.player_id));
  const withoutRounds = ctx.roster.filter((p) => !withRounds.has(p.id));
  // Recent coverage (2026-09 audit row 49): countable rounds in the window.
  // The read above is the newest 400 completed rounds, so it holds the
  // window unless a roster posts more than 400 rounds in it; it carries no
  // is_test filter (both are the Program Pulse read's, audit row 48).
  const recentlyCovered = recentlyActivePlayerIds(
    rounds,
    recentWindowStart(new Date(now).toISOString().slice(0, 10)),
  );

  if (withoutRounds.length > 0) {
    items.push({
      id: 'coverage-no-rounds',
      headline:
        withoutRounds.length === 1
          ? `${withoutRounds[0]!.name} has no recorded rounds`
          : `${withoutRounds.length} players have no recorded rounds`,
      // One player is already named in the headline, so the line under it says something else.
      evidence:
        withoutRounds.length === 1
          ? 'No figures until a first round is posted.'
          : withoutRounds.length <= 4
            ? withoutRounds.map((p) => p.name).join(', ')
            : `${withoutRounds
                .slice(0, 3)
                .map((p) => p.name)
                .join(', ')} and ${withoutRounds.length - 3} more`,
      tone: 'attention',
      weight: 55,
      action: { label: 'Open roster', href: '/golf/dashboard/roster' },
    });
  }

  if (latestRoundAt) {
    const days = Math.floor((now - new Date(latestRoundAt).getTime()) / DAY);
    if (days >= 7) {
      items.push({
        id: 'coverage-stale',
        headline: `No rounds recorded in ${days} days`,
        evidence: `The most recent round anywhere on the team was ${formatDate(latestRoundAt)}.`,
        tone: 'attention',
        weight: 60,
      });
    }
  }

  // ── Performance movement — measured, not asserted ───────────────────────
  // Compares each player's last three recorded rounds against the three before,
  // and only speaks when the team-wide direction is consistent. A one-player
  // swing is not "the team is declining". A player whose newest round is older
  // than the recent window has not moved lately, whatever the scores say, so
  // they are left out, and each mover says which days it speaks of (CH-C8).
  const movementSince = recentWindowStart(asOf);
  const byPlayer = new Map<string, { date: string; toPar: number }[]>();
  for (const r of rounds) {
    if (typeof r.score_to_par !== 'number') continue;
    const list = byPlayer.get(r.player_id) ?? [];
    list.push({ date: r.round_date, toPar: r.score_to_par });
    byPlayer.set(r.player_id, list);
  }

  let improved = 0;
  let declined = 0;
  const movers: { name: string; delta: number; days: string }[] = [];
  for (const [pid, list] of byPlayer) {
    const newest = list[0];
    const oldestOfThree = list[2];
    if (list.length < 6 || !newest || !oldestOfThree) continue;
    if (newest.date.slice(0, 10) < movementSince) continue;
    const recent = list.slice(0, 3).reduce((a, b) => a + b.toPar, 0) / 3;
    const prior = list.slice(3, 6).reduce((a, b) => a + b.toPar, 0) / 3;
    const delta = recent - prior;
    if (Math.abs(delta) < 1) continue;
    if (delta < 0) improved += 1;
    else declined += 1;
    movers.push({ name: nameById.get(pid) ?? 'Player', delta, days: daySpan(oldestOfThree.date, newest.date) });
  }

  if (declined >= 2 && declined > improved) {
    const worst = movers.filter((m) => m.delta > 0).sort((a, b) => b.delta - a.delta);
    items.push({
      id: 'movement-decline',
      headline: `${declined} players are scoring worse over their last three rounds`,
      evidence: worst
        .slice(0, 3)
        .map((m) => `${m.name} +${m.delta.toFixed(1)} strokes (${m.days})`)
        .join(' · '),
      tone: 'attention',
      weight: 80,
      ask: `Which players have lost the most ground over their last three rounds, and where?`,
    });
  } else if (improved >= 2 && improved > declined) {
    const best = movers.filter((m) => m.delta < 0).sort((a, b) => a.delta - b.delta);
    items.push({
      id: 'movement-improve',
      headline: `${improved} players are scoring better over their last three rounds`,
      evidence: best
        .slice(0, 3)
        .map((m) => `${m.name} −${Math.abs(m.delta).toFixed(1)} strokes (${m.days})`)
        .join(' · '),
      tone: 'positive',
      weight: 40,
    });
  }

  // ── Signals ─────────────────────────────────────────────────────────────
  const signalsItem = buildSignalsPulseItem(signals, signalCount);
  if (signalsItem) items.push(signalsItem);

  // ── RSVPs ───────────────────────────────────────────────────────────────
  const liveEvents = events.filter((e) => e.status !== 'cancelled' && e.requires_rsvp);
  for (const event of liveEvents.slice(0, 3)) {
    const forEvent = attendance.filter((a) => a.event_id === event.id);
    const pending = forEvent.filter((a) => a.status !== 'accepted' && a.status !== 'declined');
    if (pending.length === 0) continue;
    items.push({
      id: `rsvp-${event.id}`,
      headline: `${pending.length} player${pending.length === 1 ? ' hasn’t' : 's haven’t'} replied to ${event.title}`,
      evidence: `${formatDateTime(event.start_time, ctx.timezone)} · ${forEvent.length - pending.length} of ${forEvent.length} replied`,
      tone: 'attention',
      weight: 85,
      action: { label: 'Open calendar', href: '/golf/dashboard/calendar' },
      ask: `Send an RSVP reminder for ${event.title}`,
    });
  }

  // ── Events with no preparation ──────────────────────────────────────────
  const nextCompetition = events.find(
    (e) => e.status !== 'cancelled' && (e.event_type === 'tournament' || e.event_type === 'match'),
  );
  if (nextCompetition) {
    const practicesBefore = events.filter(
      (e) =>
        e.event_type === 'practice' &&
        new Date(e.start_time).getTime() < new Date(nextCompetition.start_time).getTime(),
    );
    if (practicesBefore.length === 0) {
      items.push({
        id: 'prep-gap',
        headline: `No practice scheduled before ${nextCompetition.title}`,
        evidence: `${formatDateTime(nextCompetition.start_time, ctx.timezone)}, with nothing on the calendar in between.`,
        tone: 'attention',
        weight: 75,
        ask: `Create a practice before ${nextCompetition.title}`,
      });
    }
  }

  // ── Stalled focus areas ─────────────────────────────────────────────────
  const stalled = focus.filter(
    (f) => f.updated_at && now - new Date(f.updated_at).getTime() > 21 * DAY,
  );
  if (stalled.length > 0) {
    items.push({
      id: 'focus-stalled',
      headline: `${stalled.length} active focus area${stalled.length === 1 ? '' : 's'} ${stalled.length === 1 ? 'has' : 'have'} no recent progress`,
      evidence: stalled
        .slice(0, 3)
        .map((f) => `${nameById.get(f.player_id) ?? 'Player'}: ${f.title}`)
        .join(' · '),
      tone: 'attention',
      weight: 65,
      action: { label: 'Open development', href: '/golf/dashboard/intelligence?view=players' },
    });
  }

  // ── Overdue tasks ───────────────────────────────────────────────────────
  // The team's calendar day, not UTC's — this drives the Brief's
  // "N tasks are overdue" card, and `due_date` is a calendar date. Against
  // `new Date().toISOString().slice(0, 10)` a task due TODAY read as overdue
  // from 20:00 EDT onward. Same fix as `read-tools.ts`'s get_open_tasks; see
  // `todayIsoInZone`.
  const today = todayIsoInZone(ctx.timezone);
  const overdue = tasks.filter((t) => t.due_date && String(t.due_date).slice(0, 10) < today);
  if (overdue.length > 0) {
    items.push({
      id: 'tasks-overdue',
      headline: `${overdue.length} task${overdue.length === 1 ? ' is' : 's are'} overdue`,
      evidence: overdue
        .slice(0, 3)
        .map((t) => t.title)
        .join(' · '),
      tone: 'attention',
      weight: 50,
      action: { label: 'Open tasks', href: '/golf/dashboard/tasks' },
    });
  }

  items.sort((a, b) => b.weight - a.weight);

  const next = [...underWayRead.rows.filter((e) => notOver(e, now, ctx.timezone)), ...events].find((e) => e.status !== 'cancelled');
  const asked = next?.requires_rsvp && !attendanceRead.failed ? attendance.filter((a) => a.event_id === next.id) : [];

  return {
    items,
    latest_round_at: latestRoundAt,
    players_without_rounds: withoutRounds.length,
    players_with_recent_rounds: ctx.roster.filter((p) => recentlyCovered.has(p.id)).length,
    recent_window_days: RECENT_PLAYER_WINDOW_DAYS,
    active_roster: ctx.roster.length,
    ...(eventsRead.failed ? {} : { upcoming_week_events: events.filter((e) => e.status !== 'cancelled' && Date.parse(e.start_time) <= now + 7 * DAY).length }),
    ...(eventsRead.failed || underWayRead.failed
      ? {}
      : {
          next_event: next
            ? {
                id: next.id,
                title: next.title,
                start_time: next.start_time,
                all_day: !!next.all_day,
                location: next.location,
                event_type: next.event_type,
                ...(asked.length > 0
                  ? { replies: { asked: asked.length, going: countIn(asked, GOING), maybe: countIn(asked, MAYBE), out: countIn(asked, OUT) } }
                  : {}),
              }
            : null,
        }),
    as_of: asOf,
    ...(failed.length > 0 ? { failed } : {}),
  };
}

/**
 * Opening suggestions, derived from the pulse.
 *
 * Bounded at five and drawn from what is actually true of this program right
 * now. Hardcoded prompts ("Compare two players on lag putting") are worse than
 * useless on a team with three rounds recorded: they advertise capability the
 * data cannot support, and the first answer is a disappointment.
 */
export function suggestionsFromPulse(pulse: ProgramPulse, teamName: string): string[] {
  const out: string[] = [];
  for (const item of pulse.items) {
    if (item.ask) out.push(item.ask);
    if (out.length >= 3) break;
  }
  out.push(...generalOpeners(pulse, teamName));
  return [...new Set(out)].slice(0, 5);
}

/**
 * "Where is the team losing the most strokes?" is a team comparison; with
 * fewer current players than this it is one or two players' answer offered as
 * the team's (2026-09 audit row 49).
 */
export const MIN_COVERED_FOR_STROKES_OPENER = 3;
const STROKES_OPENER = 'Where is the team losing the most strokes?';

/**
 * The openers that are NOT tied to a specific finding.
 *
 * `suggestionsFromPulse` mixes these with the items' own asks, which is right
 * for the drawer — a flat list of pills is all it has room for. The full Ask
 * page renders the findings themselves, so it needs the generic openers
 * separately or the same question appears twice: once as a bare pill and once
 * as the ask on the row that prompted it.
 *
 * Gated on the same coverage rule as the mixed list: offering "Where is the
 * team losing the most strokes?" to a program with no recorded rounds
 * advertises an answer that does not exist, and below
 * `MIN_COVERED_FOR_STROKES_OPENER` recently covered players it is not a team
 * answer.
 */
export function generalOpeners(pulse: ProgramPulse, teamName: string): string[] {
  if (pulse.active_roster === 0 || pulse.players_without_rounds >= pulse.active_roster) return [];
  const out = [`Brief me on ${teamName}`];
  if (pulse.players_with_recent_rounds >= MIN_COVERED_FOR_STROKES_OPENER) out.push(STROKES_OPENER);
  return out;
}

/**
 * The coverage sentence, or null when there is nothing honest to say.
 *
 * Stated as what IS recorded rather than what is missing. "2 players have no
 * rounds" reads as a fault list; "6 of 8 players have recorded rounds" is the
 * same fact as the denominator on every number above it, which is what the
 * coach is actually being asked to weigh. Counted over the recent window
 * (`recent_window_days`), not all time: a player whose last round was in
 * April is not covering today's answers.
 */
export function coverageLine(pulse: ProgramPulse): string | null {
  if (pulse.active_roster === 0) return null;
  const days = pulse.recent_window_days;
  const recent = pulse.players_with_recent_rounds;
  if (recent === 0) {
    const withRounds = pulse.active_roster - pulse.players_without_rounds;
    if (withRounds === 0) return `No player has a recorded round yet.`;
    return `No player has a round in the last ${days} days. ${withRounds} of ${pulse.active_roster} have older rounds; answers draw on those.`;
  }
  if (recent === pulse.active_roster) {
    return `All ${pulse.active_roster} players have a round in the last ${days} days.`;
  }
  return `${recent} of ${pulse.active_roster} players have a round in the last ${days} days. Answers cover those ${recent}.`;
}

/**
 * The `T12:00:00Z` noon anchor this used to carry survives the Americas but
 * NOT the far east: at +13/+14 (Pacific/Kiritimati) noon UTC is already the
 * next calendar day, so a stored 2026-08-02 formatted as "Aug 3". Measured:
 *
 *   zone                 noon-anchor   naive `new Date(iso)`
 *   UTC                  Aug 2         Aug 2
 *   America/New_York     Aug 2         Aug 1   <- naive fails
 *   Pacific/Midway       Aug 2         Aug 1   <- naive fails
 *   Pacific/Kiritimati   Aug 3   <-    Aug 2      anchor fails
 *
 * Only reading the digits out of the string and formatting with an explicit
 * `timeZone: 'UTC'` is correct in every zone, which is what `date-only.ts` does.
 */
function formatDate(iso: string): string {
  return formatDateOnlyShort(iso);
}

// Every word the reply column still holds, as Calendar reads them (`rsvpOf`). Anything else is not answered yet.
const GOING = ['accepted', 'attending'];
const MAYBE = ['tentative', 'maybe'];
const OUT = ['declined', 'not_attending', 'excused', 'unexcused'];
const countIn = (rows: ReadonlyArray<{ status: string | null }>, words: readonly string[]) => rows.filter((r) => r.status != null && words.includes(r.status)).length;

/** Whether an event that started is still on: an all-day one through its last day in the team's zone, a timed one until it ends. */
function notOver(e: { start_time: string; end_time: string | null; all_day: boolean | null }, now: number, timezone: string): boolean {
  if (Date.parse(e.start_time) >= now) return false;
  const last = e.end_time ?? e.start_time;
  return e.all_day ? last.slice(0, 10) >= todayIsoInZone(timezone) : Date.parse(last) > now;
}

/** "Sep 26 to Sep 28", or the one day when both ends are the same. */
function daySpan(from: string, to: string): string {
  const [a, b] = [formatDate(from), formatDate(to)];
  return a === b ? a : `${a} to ${b}`;
}

function formatDateTime(iso: string, timezone: string): string {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: timezone,
  }).format(new Date(iso));
}
