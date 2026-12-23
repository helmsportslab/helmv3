import 'server-only';
import { createClient } from '@/lib/supabase/server';
import { readSpan } from './read-span';
import { chLogServer } from '../lib/track-server';
import type { ChSgTour } from '../lib/sg';
import { homeClock, isPosted, latestWithHoles, loadHomeWeek, type ChHomeClock, type ChHomeEvent, type ChHomeWeek, type ChLatestRound, type ChNewestDay } from './home';
import type { MarkEntries } from '../lib/marks-cookie';
import type { ChHomeChange } from '../screens/home/change-rows';
import { loadHomeChanges, withChange, withWas } from './home-changes';
import { lastTenHoleRounds, playerScoringAverage, playerStrokesGained } from './figure-window';
import { loadOpenRound } from './rounds';
import type { ChUnfinishedRound } from './rounds-shape';
import { countsForScoring, isFull18, lastTenFloor, loadSeasonRounds, mean, type ChRound } from './season';
import { legRows, type ChPlayerLeg } from './leg-rows';
import { replyClosedAt } from '../screens/calendar/model';
import { parsePlayerHubEvents } from '@/lib/golf/player-hub-events';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import { loadOwedAcks } from './owed-acks';
import { applySgPolicy, loadRoundCache, loadTourBenchmarks, sgAsCounted, teamTour, TEAM_TOUR_COLUMNS, type ChRoundCache } from './stats-common';
import { formatFixed } from '../lib/format';
import { formatClock, isoDay, weekdayShortUtc } from '../lib/dates';
import { dayMonth } from './home-trips';
import type { OnHomeFirst } from './home-first';
import { firstAsk } from '../screens/home/asks-parts';

export { legRows } from './leg-rows';
export type { ChLegKey, ChPlayerLeg } from './leg-rows';

/**
 * Player Home (Clubhouse; design/handoff/Player - Home.html and
 * Player - Home - Mobile.html). One server read, final data on first paint.
 *
 * Rounds posted as a total only count in the scores here (the brief, the
 * scoring chart) and in none of the leg figures (Q-123). The scoring card, the
 * legs and the brief are the newest rounds in any season (Q-122); strokes
 * gained is the season's.
 *
 * The player's own rounds only: nothing here reads a teammate's scores (a
 * player is compared against the Tour, never against teammates, as on Stats). The
 * week is the team's calendar without who else is invited. Every section
 * carries its own error flag, and a figure with no source is absent, never
 * approximated.
 */

/** Rounds in the leg figures (those with their holes among the newest ten, `lastTenHoleRounds`) and the brief's form. */
export const LEG_WINDOW = 10;
/** Scores sent for the scoring chart: 20 shown at most, and 20 before them for "vs previous". */
const SCORING_MAX = 40;

export interface ChScoringPoint {
  id: string;
  /** "Oct 12" */
  label: string;
  score: number;
  par: number | null;
}

export interface ChPlayerHome {
  /** "Good afternoon, Theo." */
  greeting: string;
  todayLabel: string;
  /** The team clock the page was read on (zone and date), for the day rollover (useHomeDayRollover). Optional for fixtures. */
  clock?: ChHomeClock;
  /** One sentence from the player's own rounds; null before their first round or when rounds didn't load. */
  brief: string | null;
  /** The coach "Message coach" opens a thread with; null opens Messages. */
  coachUserId: string | null;
  week: ChHomeWeek['week'];
  next: ChHomeEvent | null;
  today: ChHomeEvent[];
  weekNote: ChHomeWeek['weekNote'];
  /** With nothing left this week, the first event or trip after it (F-0006; no meeting past the loaded window). Optional for fixtures. */
  after?: ChHomeEvent | null;
  /** With nothing left this week, the trips or the events after it didn't load (`ChHomeWeek.afterError`, CH-2223). Absent: they loaded. */
  afterError?: true;
  latest: { rounds: ChLatestRound[]; newestDay?: ChNewestDay | null; error: boolean; holesError: boolean };
  /**
   * The rounds read (every countable round in the span, nines included) answered with at least one round. Home's "no round
   * yet" (CH-2312) asks this, not the 18-hole lists: a player with only nines has posted. Absent (fixtures): the lists decide.
   */
  hasRounds?: boolean;
  /** They joined this team within the last NEW_HERE_DAYS: with nothing on the page yet, the greeting is the welcome. */
  newHere?: true;
  /** Oldest to newest, 18-hole countable rounds, up to SCORING_MAX. */
  scoring: { points: ChScoringPoint[]; error: boolean };
  sgPerRound: number | null;
  /** S10: the read that tells measured strokes gained from estimated failed, so the figure's basis is unknown. Absent: known. */
  sgBasisUnknown?: true;
  /** Scoring average over the same newest ten, as My stats' default prints it; null when the rounds didn't load. */
  scoringLast10: { avg: number | null; n: number } | null;
  /** What the strokes gained here is measured against; null when the team's own row didn't load (no baseline is claimed). */
  tour: ChSgTour;
  handicap: number | null;
  /** Null when the rounds didn't load. `cacheError`: scrambling and three-putts didn't load. */
  legs: { rows: ChPlayerLeg[]; cacheError: boolean; benchError: boolean } | null;
  /** What the coach is waiting on, as Team Hub lists it (`loadPlayerAsks`); null when any of it didn't load (`asksError`). */
  asks?: ChPlayerAsks | null;
  /** Some of what the coach is waiting on didn't load: the row says so (CH-2225) rather than hiding. Absent: it loaded. */
  asksError?: true;
  /** The round not posted yet, whatever its age (home-02, `pickOpenRound`); null when there is none. Absent: it didn't load, or a fixture. */
  openRound?: ChUnfinishedRound | null;
  /** Finished rounds not to be offered Post round (`loadOpenRound`'s `held`): the live card says Resume round for them. Absent: none. */
  heldRounds?: string[];
  /** The open rounds didn't load: the page's notice says so. Absent: they loaded. */
  openRoundError?: true;
  /** P-14: schedule changes the coach made in the last 72 hours, newest first, for "Since you last looked". Optional for fixtures. */
  changes?: ChHomeChange[];
  /** The changes didn't load: "Since you last looked" says so (CH-2224) and keeps the device's last-looked stamp. Absent: they loaded. */
  changesError?: true;
  /** Which change marks this device has seen (`s`) or cleared (`g`), from the `ch_marks` cookie. Optional for fixtures. */
  marks?: MarkEntries;
}

/**
 * What the coach is waiting on (Home's "From your coach" row), counted as Team Hub lists it for the player: replies still
 * to give (their own invitation, unanswered, that the server would still take), posts asking for an acknowledgement they
 * haven't given, and their open tasks due within a week or overdue.
 */
export interface ChPlayerAsks {
  rsvps: number;
  acks: number;
  tasksDue: number;
  /**
   * HOME-6 (owner pick A, 3 Dec 2026): the asks themselves, by the rules the counts use, so the player answers them on Home:
   * replies soonest first, then posts to acknowledge (newest first), then tasks (soonest due). At most `ASK_ITEMS_READ`; the
   * page draws three. Absent (fixtures): the row of counts.
   */
  items?: ChAskItem[];
  /** The ask to answer first (asks-parts.ts `firstAsk`), chosen from all of them, not only the `items` sent. */
  first?: ChAskItem | null;
  /**
   * Read only when nothing is waiting on the player (HOME-C12): the coach's newest post of the last two weeks and the team's day it
   * went out, so a post that asks for no answer isn't "Nothing from your coach". Null with none; absent when an ask came first.
   */
  newestPost?: { title: string; day: string } | null;
}

/** One thing the coach asked of the player (HOME-6), with what its row says and does. */
export type ChAskItem =
  /** An event to accept; `when` on the team's clock ("Fri · 8:42 AM", "Sat · all day"). */
  | { kind: 'event'; id: string; title: string; when: string }
  /** A post that asks to be acknowledged; `body`, its first line. */
  | { kind: 'ack'; id: string; title: string; body: string | null }
  /** An open task due within ASK_TASK_DAYS or overdue; `due` is YYYY-MM-DD. */
  | { kind: 'task'; id: string; title: string; due: string };

/** HOME-6: the asks read for the page; one more than it draws, so an event Up next already asks about can be left out. */
export const ASK_ITEMS_READ = 4;

/** A task counts as due when it is due within this many days (or is overdue). */
export const ASK_TASK_DAYS = 7;

function log(read: string, error: unknown) {
  chLogServer('home', read, error);
}

const shortDate = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });

export async function loadPlayerHome(input: { teamId: string; playerId: string; firstName: string; /** The device's seen and cleared change marks (phone-hint.ts `marksHint`). */ marks?: MarkEntries; /** Offered the top of Home as soon as its own reads answer (HOME-C2). */ onFirst?: OnHomeFirst }): Promise<ChPlayerHome> {
  const supabase = await createClient();
  const now = new Date();

  // Everything that can start now does, and each later read starts when the one it needs has answered, not when its siblings have:
  // the timezone, the week, the rounds, the player and the team go together; the newest rounds' cards and the leg figures follow the
  // rounds, the Tour's averages and the coach follow the team (they used to wait for the week's events and replies too).
  const clockRead = homeClock(supabase, input.teamId, now);
  // No names: a player's Home never lists who else is invited.
  // A player's week reads reply counts, never teammates' rows (migration 20261017102000).
  // Their own replies decide which meetings are theirs to see (Decision B) and carry "You're going" / "Reply needed".
  const weekRead = loadHomeWeek(supabase, { teamId: input.teamId, tz: clockRead.then((c) => c.tz), now, names: new Map(), viewer: 'player', playerId: input.playerId });
  // Its reads start now; only the tasks' "due this week" waits for the team's day.
  const asksRead = loadPlayerAsks(supabase, { teamId: input.teamId, playerId: input.playerId, now, today: clockRead.then((c) => c.day), tz: clockRead.then((c) => c.tz) });
  // The scoring card's Last 5 / 10 / 20, the leg figures and the brief are the player's newest rounds in any season, as Stats' Last 10 is (Q-122); the season's own figures are cut below.
  // Strokes gained follows the one estimate policy (stats-sg-mix.ts, S2), applied as the rounds load, so Home's figure is My stats'.
  // The cards' holes and the per-round stats start from the rounds as read; the policy's shots read runs beside them (same round trip).
  const rawRead = loadSeasonRounds(supabase, [input.playerId], { surface: 'home', since: lastTenFloor() });
  const roundsRead = rawRead.then((res) => applySgPolicy(supabase, res, 'home'));
  const playerRead = Promise.resolve(supabase.from('golf_players').select('handicap_index, handicap').eq('id', input.playerId).maybeSingle());
  const teamRead = Promise.resolve(supabase.from('golf_teams').select(`${TEAM_TOUR_COLUMNS}, created_by, organization_id`).eq('id', input.teamId).maybeSingle());
  // Behind the Stats flag practice rounds stay out of the scores, the legs, the brief and strokes gained, so Home's figures equal My stats' (DATA-CHECKS, SHARED-11).
  // The coach's Team scoring window (`?range=`) is not read here: a player's card always reads their newest rounds (HOME-C6).
  const fullOf = (res: Awaited<typeof roundsRead>) => (res.error ? [] : res.rounds.filter(countsForScoring).filter(isFull18));
  // The leg figures are hole-level: the newest rounds with their holes (a round posted as a total only has none, Q-123). The brief and the scoring chart are scores and count every round.
  // My stats' Last 10 reads the same rounds (`lastTenHoleRounds`, N13P-64): never the newest ten that happen to have holes, which reached
  // back past the ten and printed different figures under the same "Last 10".
  const windowOf = (res: Awaited<typeof roundsRead>) => lastTenHoleRounds(fullOf(res));
  // Latest rounds lists every round, practice included.
  const latestRead = rawRead.then((res) => latestWithHoles(supabase, res.error ? [] : res.rounds.filter(isPosted), () => input.firstName));
  const cacheRead = rawRead.then((res) => {
    const window = windowOf({ ...res, sgEarly: null, sgUnknown: false });
    return window.length ? loadRoundCache(supabase, window.map((r) => r.id), 'home') : { byRound: new Map<string, ChRoundCache>(), error: false };
  });
  // Without the team's row its tour is unknown, so no benchmark is claimed (as on Stats, CH-4210).
  const benchRead = teamRead.then((team) => (team.data ? loadTourBenchmarks(supabase, teamTour(team.data), 'home') : null));
  const coachRead = teamRead.then((team) => coachFor(supabase, team.data ?? null));
  // P-14: the coach's schedule changes, read once the team's zone and the player's week (which meetings are theirs) are known.
  const changesRead = loadHomeChanges(supabase, {
    teamId: input.teamId,
    tz: clockRead.then((c) => c.tz),
    now,
    // Every meeting the player is invited to in the loaded window, not only the next one or today's.
    visibleMeetings: weekRead.then((w) => w.meetingIds),
  });
  const openRead = loadOpenRound(supabase, input.playerId);
  // The welcome is for a player's first week on the team only.
  const joinedRead = Promise.resolve(supabase.from('golf_team_members').select('joined_at').eq('team_id', input.teamId).eq('player_id', input.playerId).maybeSingle());
  input.onFirst?.(
    Promise.all([clockRead, weekRead, coachRead, joinedRead]).then(([c, w, coach, joined]) =>
      // In a player's first week the greeting may be the welcome, which waits for their rounds; the top waits with it.
      joinedLately(joined.data?.joined_at ?? null, now)
        ? null
        : {
            greeting: `${c.greeting}, ${input.firstName}`,
            todayLabel: c.todayLabel,
            clock: { tz: c.tz, day: c.day },
            week: w.week,
            next: w.next ? coachOnlyOut(w.next) : null,
            after: w.after ? coachOnlyOut(w.after) : null,
            afterError: w.afterError,
            weekNote: w.weekNote,
            messageTo: coach,
          },
    ),
  );
  const [{ greeting, todayLabel, tz, day }, wk, roundsRes, playerRes, teamRes, latest, cache, bench, coachUserId, asks, changes, open, joinedRes] = await Promise.all([
    readSpan('home.player', 'clock', clockRead),
    readSpan('home.player', 'week', weekRead),
    readSpan('home.player', 'rounds', roundsRead),
    readSpan('home.player', 'player', playerRead),
    readSpan('home.player', 'team', teamRead),
    readSpan('home.player', 'latest', latestRead),
    readSpan('home.player', 'cache', cacheRead),
    readSpan('home.player', 'bench', benchRead),
    readSpan('home.player', 'coach', coachRead),
    readSpan('home.player', 'asks', asksRead),
    readSpan('home.player', 'changes', changesRead),
    readSpan('home.player', 'open', openRead),
    readSpan('home.player', 'joined', joinedRead),
  ]);
  if (playerRes.error) log('player', playerRes.error);
  if (teamRes.error) log('team', teamRes.error);
  // Not knowing when they joined only costs the welcome: the page greets them by the day.
  if (joinedRes.error) log('joined', joinedRes.error);
  // Settled already (the rounds read waits on it): whether the player has posted at all, nines included (CH-2312).
  const raw = await rawRead;

  const full = fullOf(roundsRes);
  const window = windowOf(roundsRes);

  // Strokes gained is the one source (QA-1): the last ten counted rounds, as on Team view and Stats.
  const sg = roundsRes.error ? null : playerStrokesGained(roundsRes.rounds);
  const legs = roundsRes.error || !sg ? null : { rows: legRows(window, cache.byRound, bench, sg.legs, { shs: true }), cacheError: cache.error, benchError: bench === null || bench.size === 0 };

  const points: ChScoringPoint[] = full
    .slice(0, SCORING_MAX)
    .reverse()
    .map((r) => ({
      id: r.id,
      label: shortDate.format(new Date(`${r.round_date.slice(0, 10)}T12:00:00Z`)),
      score: r.total_score as number,
      par: r.score_to_par != null ? (r.total_score as number) - r.score_to_par : null,
    }));

  return {
    greeting: `${greeting}, ${input.firstName}`,
    todayLabel,
    clock: { tz, day },
    brief: roundsRes.error ? null : briefFor(full, legs?.rows ?? []),
    coachUserId,
    week: { ...wk.week, agenda: withWas(wk.week.agenda, changes.byEvent) },
    // Who hasn't replied, and the invitees' ids, are the coach's (Nudge and Message); a player's page never carries them.
    // Which meetings are theirs at all (Decision B, D2-8 when their own replies fail) is decided in loadHomeWeek.
    next: wk.next ? withChange(coachOnlyOut(wk.next), changes.byEvent) : null,
    today: wk.todayEvents.map((e) => withChange(coachOnlyOut(e), changes.byEvent)),
    weekNote: wk.weekNote,
    after: wk.after ? coachOnlyOut(wk.after) : null,
    ...(wk.afterError ? { afterError: true as const } : {}),
    latest: { rounds: sgAsCounted(latest.rounds, roundsRes.rounds, roundsRes.sgEarly), newestDay: latest.newestDay, error: roundsRes.error, holesError: latest.holesError },
    scoring: { points, error: roundsRes.error },
    hasRounds: !raw.error && raw.rounds.length > 0,
    ...(joinedLately(joinedRes.data?.joined_at ?? null, now) ? { newHere: true as const } : {}),
    sgPerRound: sg?.total ?? null,
    ...(roundsRes.sgUnknown ? { sgBasisUnknown: true as const } : {}),
    scoringLast10: roundsRes.error ? null : playerScoringAverage(roundsRes.rounds),
    tour: teamRes.data ? teamTour(teamRes.data) : null,
    handicap: playerRes.data?.handicap_index ?? playerRes.data?.handicap ?? null,
    legs,
    asks,
    // loadPlayerAsks answers null only when a read failed (nothing waiting is zeros): the row says so (CH-2225).
    ...(asks === null ? { asksError: true as const } : {}),
    ...(open.error ? { openRoundError: true as const } : { openRound: open.round }),
    ...(open.held.length ? { heldRounds: open.held } : {}),
    changes: changes.rows,
    ...(changes.error ? { changesError: true as const } : {}),
    marks: input.marks ?? [],
  };
}

/** A player counts as new to the team for the seven days after they joined. */
export const NEW_HERE_DAYS = 7;

/** Whether a player joined within the last NEW_HERE_DAYS; an unknown date is not new. */
export function joinedLately(joinedAt: string | null, now: Date): boolean {
  const at = joinedAt ? Date.parse(joinedAt) : Number.NaN;
  return !Number.isNaN(at) && now.getTime() - at < NEW_HERE_DAYS * 86_400_000;
}

const coachOnlyOut = ({ awaiting: _a, inviteeIds: _i, ...e }: ChHomeEvent): ChHomeEvent => e;

/**
 * The user id of the coach who created the team (golf_teams.created_by is a
 * golf_coaches.id, not a user id), else the organisation's first coach with an
 * account; null when neither loads.
 */
async function coachFor(
  supabase: Awaited<ReturnType<typeof createClient>>,
  team: { created_by: string | null; organization_id: string | null } | null,
): Promise<string | null> {
  if (!team?.organization_id) return null;
  const { data, error } = await supabase.from('golf_coaches').select('id, user_id').eq('organization_id', team.organization_id).not('user_id', 'is', null).limit(50);
  if (error) {
    log('coaches', error);
    return null;
  }
  const coaches = (data ?? []).filter((c): c is { id: string; user_id: string } => !!c.user_id);
  return (coaches.find((c) => c.id === team.created_by) ?? coaches[0])?.user_id ?? null;
}

/** "Your last three rounds average 70.0. Off the tee is gaining you 0.8 strokes a round." From the player's own rounds only. */
export function briefFor(full: ChRound[], legs: ChPlayerLeg[]): string | null {
  const scores = full.map((r) => r.total_score).filter((v): v is number => v != null);
  if (!scores.length) return null;
  const last = scores.slice(0, 3);
  const words = ['', 'round', 'two rounds', 'three rounds'];
  const first =
    last.length === 1 ? `Your last round was ${last[0]}.` : `Your last ${words[last.length]} average ${(mean(last) as number).toFixed(1)}.`;
  const withSg = legs.filter((l): l is ChPlayerLeg & { sg: number } => l.sg != null).sort((a, b) => b.sg - a.sg);
  const best = withSg[0];
  if (!best) return first;
  if (best.sg > 0.05) return `${first} ${best.label} is gaining you ${formatFixed(best.sg, 1)} strokes a round.`;
  const worst = withSg[withSg.length - 1]!;
  return worst.sg < -0.05 ? `${first} ${worst.label} is costing the most, ${formatFixed(Math.abs(worst.sg), 1)} strokes a round.` : first;
}

type Client = Awaited<ReturnType<typeof createClient>>;

/**
 * The counts behind "From your coach" (ChPlayerAsks), from Team Hub's own player reads: the hub's events
 * (get_player_hub_events, the same window) with the reply rules respondToEvent enforces (replyClosedAt, as the hub's replyIsClosed), the posts
 * the player owes an acknowledgement (loadOwedAcks, Team Hub's queue and Messages' card count the same ones, however old), and the
 * player's task assignments. Any read failing returns null
 * (logged): never an undercount; Home's row says it didn't load (`asksError`, CH-2225).
 */
export async function loadPlayerAsks(supabase: Client, input: { teamId: string; playerId: string; now: Date; today: string | Promise<string>; /** HOME-6: the team's zone, for a reply's day and time. */ tz?: string | Promise<string> }): Promise<ChPlayerAsks | null> {
  const since = new Date(input.now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  // Started beside the first wave and awaited after the second: its two reads run while the events' rules are read.
  // On Home's own client: RLS shows the player only their own posts and acknowledgements (owed-acks.ts).
  // A throw is a failed read like any other (and never an unhandled rejection when an earlier read returns first).
  const owedRead = loadOwedAcks(supabase, { teamId: input.teamId, playerId: input.playerId }).catch((error: unknown) => ({ ok: false as const, error }));
  const [eventsRes, assignRes] = await Promise.all([
    supabase.rpc('get_player_hub_events', { p_team_id: input.teamId, p_player_id: input.playerId, p_since: since }),
    // Open rows only: finished ones pile up over the years and would use up the cap.
    supabase.from('golf_task_assignments').select('task_id, status').eq('player_id', input.playerId).neq('status', 'completed').limit(1000),
  ]);
  const parsed = eventsRes.error ? null : parsePlayerHubEvents(eventsRes.data);
  if (!parsed?.ok) {
    log('asksEvents', eventsRes.error ?? (parsed && !parsed.ok ? parsed.reason : 'no events'));
    return null;
  }
  if (assignRes.error) {
    log('asksTasks', assignRes.error);
    return null;
  }
  // Only their own invitations, still unanswered (null: not invited, nothing to reply to).
  const waiting = [...new Set(parsed.rows.filter((e) => e.event_type !== 'class' && e.rsvp_status === 'pending').map((e) => e.event_id))];
  const openTasks = [...new Set((assignRes.data ?? []).filter((a) => a.status !== 'completed').map((a) => a.task_id))];
  const [rules, tasks] = await Promise.all([
    Promise.all(chunkIds(waiting).map((ids) => supabase.from('golf_events').select('id, status, cancelled_at, all_day, start_time, rsvp_deadline, requires_rsvp').in('id', ids))),
    Promise.all(chunkIds(openTasks).map((ids) => supabase.from('golf_tasks').select('id, title, due_date').in('id', ids).eq('team_id', input.teamId))),
  ]);
  const ruleErr = rules.find((r) => r.error)?.error;
  const taskErr = tasks.find((r) => r.error)?.error;
  if (ruleErr || taskErr) {
    log(ruleErr ? 'asksReplyRules' : 'asksTaskDates', ruleErr ?? taskErr);
    return null;
  }
  const owed = await owedRead;
  if (!owed.ok) {
    log('asksAnnouncements', owed.error);
    return null;
  }
  const nowMs = input.now.getTime();
  const open = rules.flatMap((r) => r.data ?? []).filter((e) => !replyClosedAt(e, nowMs));
  const rsvps = open.length;
  const toAck = owed.rows;
  const acks = toAck.length;
  const horizon = addDaysYmd(await input.today, ASK_TASK_DAYS);
  const due = tasks.flatMap((r) => r.data ?? []).filter((t) => !!t.due_date && t.due_date.slice(0, 10) <= horizon);
  const tasksDue = due.length;

  // HOME-6: the same asks as items, on the same rules, in the order the page lists them.
  const tz = input.tz ? await input.tz : 'UTC';
  const titleOf = new Map(parsed.rows.map((e) => [e.event_id, e.title]));
  const replies: ChAskItem[] = [...open]
    .sort((a, b) => Date.parse(a.start_time) - Date.parse(b.start_time))
    .map((e) => ({ kind: 'event', id: e.id, title: titleOf.get(e.id) ?? 'Team event', when: askWhen(e.start_time, !!e.all_day, tz, input.now ?? new Date()) }));
  const posts: ChAskItem[] = [...toAck]
    .sort((a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')))
    .map((a) => ({ kind: 'ack', id: a.id, title: a.title?.trim() || 'Post from your coach', body: firstLine(a.body) }));
  const todo: ChAskItem[] = [...due]
    .sort((a, b) => a.due_date!.localeCompare(b.due_date!))
    .map((t) => ({ kind: 'task', id: t.id, title: t.title?.trim() || 'Task', due: t.due_date!.slice(0, 10) }));
  const all = [...replies, ...posts, ...todo];
  if (rsvps + acks + tasksDue === 0) {
    // The same rows RLS shows this player anywhere: published, addressed to them, never a test post.
    const res = await supabase
      .from('golf_announcements')
      .select('title, published_at')
      .eq('team_id', input.teamId)
      .eq('is_test', false)
      .gte('published_at', new Date(nowMs - NEWEST_POST_DAYS * 24 * 60 * 60 * 1000).toISOString())
      .lte('published_at', input.now.toISOString())
      .order('published_at', { ascending: false })
      .limit(1);
    if (res.error) {
      log('asksNewestPost', res.error);
      return null;
    }
    const post = res.data?.[0];
    const newestPost = post?.published_at ? { title: post.title?.trim() || 'Post from your coach', day: isoDay(post.published_at, tz) } : null;
    return { rsvps, acks, tasksDue, items: [], first: null, newestPost };
  }
  return { rsvps, acks, tasksDue, items: all.slice(0, ASK_ITEMS_READ), first: firstAsk(all, await input.today) };
}

/** How long a post that asks for nothing stays on Home. */
const NEWEST_POST_DAYS = 14;

/** A post's first line, cut to a phone row ("Bus leaves the lot Sunday at 7:00 AM"); null with no body. */
function firstLine(body: unknown): string | null {
  if (typeof body !== 'string') return null;
  const line = body.split(/\r?\n/).map((l) => l.trim()).find(Boolean);
  return line ? (line.length > 90 ? `${line.slice(0, 89).trimEnd()}…` : line) : null;
}

/**
 * "Fri · 8:42 AM", "Sat · all day", or "Fri, Jan 15 · 10:00 AM" past the next six days, on the team's clock (the client restyles
 * the time for a 24-hour reader). Exported for its test.
 */
export function askWhen(start: string, allDay: boolean, tz: string, now: Date): string {
  const at = new Date(start);
  const date = allDay ? start.slice(0, 10) : isoDay(at, tz);
  const noon = `${date}T12:00:00Z`;
  const days = Math.round((Date.parse(noon) - Date.parse(`${isoDay(now, tz)}T12:00:00Z`)) / 86_400_000);
  const day = days >= 0 && days < 7 ? weekdayShortUtc(noon) : dayMonth(date);
  return `${day} · ${allDay ? 'all day' : formatClock(at, tz)}`;
}

function addDaysYmd(ymd: string, n: number): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
