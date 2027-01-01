import 'server-only';
import type { createClient } from '@/lib/supabase/server';
import type { ProgramPulse } from '@/lib/coachhelm/v3/chat/program-pulse';
import { recentWindowStart } from '@/lib/coachhelm/recent-players';
import { chLogServer } from '../lib/track-server';
import { formatWith, isoDay } from '../lib/dates';
import { courseDisplayName } from './course-key';
import type { ChAskBoard, ChAskLastRound, ChAskLegKey, ChAskMover, ChAskNextEvent, ChAskScoring, ChAskStrokes } from './coachhelm-chat-shape';
import { lastTenHoleRounds, lastTenRounds, playerScoringAverage, playerStrokesGained, type ChLegKey } from './figure-window';
import { lastTenFloor, shortDate, type ChRound } from './season';
import { loadSgRounds } from './stats-common';
import { teamLastTenRounds, teamLastTenStrokesGained } from './stats-team-sg';
import { weightedMean } from './stats-weight';

/**
 * The figures on CoachHelm Ask's home. Nothing here is a new sum: the team's strokes gained is Team stats' (`teamLastTenStrokesGained`), a
 * player's is My stats' (`playerStrokesGained`), movers compare rounds from the same window, and the next event is the team summary's. A read
 * that fails is `failed`, never an empty board.
 *
 * A player's board takes one player id and reads only that player's rounds.
 */

type Supabase = Awaited<ReturnType<typeof createClient>>;

const SURFACE = 'coachhelm.ask';
const LEGS: ReadonlyArray<{ key: ChAskLegKey & ChLegKey; label: string; pick: (r: ChRound) => number | null }> = [
  { key: 'tee', label: 'Off the tee', pick: (r) => r.strokes_gained_tee },
  { key: 'approach', label: 'Approach', pick: (r) => r.strokes_gained_approach },
  { key: 'around', label: 'Around the green', pick: (r) => r.strokes_gained_around_green },
  { key: 'putting', label: 'Putting', pick: (r) => r.strokes_gained_putting },
];

/** A team's day counts once this many players played it, so one player's round is never drawn as the team's. */
const DAY_PLAYERS = 3;
const DAYS_SHOWN = 10;

const FAILED: ChAskBoard = { failed: true, strokes: null, scoring: null };

function byDay(list: readonly ChRound[]): Map<string, ChRound[]> {
  const days = new Map<string, ChRound[]>();
  for (const r of list) {
    const day = r.round_date.slice(0, 10);
    days.set(day, [...(days.get(day) ?? []), r]);
  }
  return days;
}

export function teamStrokes(rounds: readonly ChRound[], players: ReadonlyArray<{ id: string; name: string }>): ChAskStrokes | null {
  const sg = teamLastTenStrokesGained(rounds, players.map((p) => p.id));
  if (sg.total == null) return null;
  const own = players.filter((p) => sg.ready.has(p.id)).map((p) => ({ name: p.name, legs: playerStrokesGained(rounds.filter((r) => r.player_id === p.id)).legs }));
  return {
    total: sg.total,
    legs: LEGS.map(({ key, label }, i) => {
      const worst = own.reduce<{ name: string; value: number } | null>((low, p) => {
        const value = p.legs[key];
        return value != null && value < 0 && (!low || value < low.value) ? { name: p.name, value } : low;
      }, null);
      return { key, label, value: sg.legs[i] ?? null, worst };
    }),
    rounds: sg.rounds,
    players: sg.ready.size,
  };
}

/** The team's average over every player's last ten, and the newest days enough of them played. */
export function teamScoring(rounds: readonly ChRound[], playerIds: readonly string[]): ChAskScoring | null {
  const window = teamLastTenRounds(rounds, playerIds).filter((r) => r.total_score != null);
  const avg = weightedMean(window, (r) => r.total_score);
  if (avg == null) return null;
  const enough = Math.min(DAY_PLAYERS, playerIds.length);
  const points = [...byDay(window.filter((r) => r.score_to_par != null))]
    .filter(([, day]) => new Set(day.map((r) => r.player_id)).size >= enough)
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-DAYS_SHOWN)
    .map(([day, list]) => ({ id: day, label: shortDate(day), toPar: list.reduce((sum, r) => sum + r.score_to_par!, 0) / list.length, rounds: list.length }));
  return { avg, rounds: window.length, points };
}

/**
 * Who moved: a player's last three counted rounds against the three before, by a stroke or more, the biggest move first. Counted as Scoring
 * counts them (18 holes, no practice): a nine-hole +4 beside an 18-hole +8 is the same golf, not four strokes better. Nobody whose newest
 * round is older than the recent window has moved lately.
 */
export function teamMovers(rounds: readonly ChRound[], players: ReadonlyArray<{ id: string; name: string }>, today: string): ChAskMover[] {
  const since = recentWindowStart(today);
  return players
    .flatMap((p) => {
      const six = lastTenRounds(rounds.filter((r) => r.player_id === p.id))
        .filter((r) => r.score_to_par != null)
        .slice(0, 6);
      if (six.length < 6 || six[0]!.round_date.slice(0, 10) < since) return [];
      const mean = (list: readonly ChRound[]) => list.reduce((sum, r) => sum + r.score_to_par!, 0) / list.length;
      const delta = mean(six.slice(0, 3)) - mean(six.slice(3));
      if (Math.abs(delta) < 1) return [];
      return [{ id: p.id, name: p.name, delta, since: shortDate(six[2]!.round_date), rounds: six.map((r) => r.score_to_par!).reverse() }];
    })
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
}

export function playerBoard(rounds: readonly ChRound[]): ChAskBoard {
  const sg = playerStrokesGained(rounds);
  const scoring = playerScoringAverage(rounds);
  const points = lastTenRounds(rounds)
    .filter((r) => r.score_to_par != null)
    .reverse()
    .map((r) => ({ id: r.id, label: shortDate(r.round_date), toPar: r.score_to_par!, rounds: 1 }));
  return {
    failed: false,
    strokes: sg.total == null ? null : { total: sg.total, legs: LEGS.map(({ key, label }) => ({ key, label, value: sg.legs[key], worst: null })), rounds: lastTenHoleRounds(rounds).filter((r) => r.strokes_gained_total != null).length, players: null },
    scoring: scoring.avg == null ? null : { avg: scoring.avg, rounds: scoring.n, points },
    last: lastRound(rounds),
  };
}

function lastRound(rounds: readonly ChRound[]): ChAskLastRound | null {
  // The newest round whatever it was, practice and nines too: "last" is a claim about the calendar. The loader's order is newest first.
  const r = rounds.find((x) => x.total_score != null);
  if (!r || r.total_score == null) return null;
  const holes = r.holes_played ?? 18;
  const parts = r.total_only ? [] : LEGS.flatMap(({ label, pick }) => (pick(r) == null ? [] : [{ label, value: pick(r)! }])).sort((a, b) => b.value - a.value);
  const best = parts[0];
  const worst = parts[parts.length - 1];
  return {
    id: r.id,
    course: courseDisplayName(r) || 'Course not named',
    date: shortDate(r.round_date),
    kind: [holes === 18 ? null : `${holes} holes`, r.round_type === 'practice' ? 'Practice round' : null].filter(Boolean).join(', ') || null,
    score: r.total_score,
    toPar: r.score_to_par,
    best: best && best.value > 0 ? best : null,
    worst: worst && worst.value < 0 ? worst : null,
  };
}

/** The next event, as the team summary read it. A calendar that did not read stays absent. */
export function pulseBoard(pulse: ProgramPulse | null, timezone: string, now: Date): Pick<ChAskBoard, 'next'> {
  if (!pulse || pulse.next_event === undefined) return {};
  return { next: pulse.next_event ? nextEvent(pulse.next_event, timezone, now) : null };
}

function nextEvent(e: NonNullable<ProgramPulse['next_event']>, timezone: string, now: Date): ChAskNextEvent {
  // An all-day event is stored as its calendar day, so it is read in UTC: in the team's zone it would land a day early.
  const timeZone = e.all_day ? 'UTC' : timezone;
  const at = new Date(e.start_time);
  const days = Math.round((Date.parse(isoDay(at, timeZone)) - Date.parse(isoDay(now, timezone))) / 86_400_000);
  const weekday = formatWith(at, { timeZone, weekday: 'short' });
  return {
    id: e.id,
    title: e.title,
    place: e.location?.trim() || null,
    month: formatWith(at, { timeZone, month: 'short' }),
    day: formatWith(at, { timeZone, day: 'numeric' }),
    when: e.all_day ? `${weekday}, all day` : `${weekday}, ${formatWith(at, { timeZone, hour: 'numeric', minute: '2-digit' })}`,
    away: days < 0 || (!e.all_day && at < now) ? 'Under way' : days === 0 ? 'Today' : days < 2 ? 'Tomorrow' : `In ${days} days`,
    href: `/golf/dashboard/calendar?event=${e.id}`,
    replies: e.replies ?? null,
  };
}

async function read(sb: Supabase, ids: string[], timezone: string, shape: (rounds: ChRound[]) => ChAskBoard): Promise<ChAskBoard> {
  try {
    const loaded = await loadSgRounds(sb, ids, { surface: SURFACE, since: lastTenFloor(new Date(), timezone) });
    if (loaded.error) return FAILED;
    return { ...shape(loaded.rounds), ...(loaded.sgUnknown ? { sgBasisUnknown: true as const } : {}) };
  } catch (err) {
    // The chat works without its figures, so the home says they did not load instead of the page failing.
    chLogServer(SURFACE, 'home figures', err, 'coachhelm');
    return FAILED;
  }
}

export function loadTeamAskRounds(sb: Supabase, roster: ReadonlyArray<{ id: string; name: string }>, timezone: string): Promise<ChAskBoard> {
  const ids = roster.map((p) => p.id);
  const today = isoDay(new Date(), timezone);
  return read(sb, ids, timezone, (rounds) => ({ failed: false, strokes: teamStrokes(rounds, roster), scoring: teamScoring(rounds, ids), movers: teamMovers(rounds, roster, today) }));
}

export function loadPlayerAskBoard(sb: Supabase, playerId: string, timezone: string): Promise<ChAskBoard> {
  return read(sb, [playerId], timezone, playerBoard);
}
