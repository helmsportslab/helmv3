import { groupLanes, holeKind, laneFreshness, nextHole, orderedHoles, type LiveHole, type LiveLane } from './model';

/**
 * What a coach reads out of the lanes: who to go and see, what was just posted, how the course is playing and when the cards
 * should be in. Pure, over the same lanes the board draws. A figure that the lanes can't support is null, never a guess: hole
 * times are the server's own, and a pace is only read from a round that was scored while it was played.
 */

const MIN = 60_000;
const time = (iso: string | null | undefined): number | null => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isNaN(t) ? null : t;
};
type Scored = LiveHole & { score: number; par: number };
const played = (lane: LiveLane): Scored[] => orderedHoles(lane).filter((h): h is Scored => h.score != null && h.par != null);
const over = (holes: readonly Scored[]): number => holes.reduce((a, h) => a + h.score - h.par, 0);

/** A pace outside these minutes a hole is not golf being played: holes typed in afterwards, or a round left open. */
const PACE = { holes: 3, min: 6, max: 25 } as const;

/** Minutes a hole so far, and when the last hole should be in (null once that moment has passed). */
export function paceOf(lane: LiveLane, now: number): { minutes: number; inAt: number | null } | null {
  const from = time(lane.startedAt);
  const last = time(lane.lastHoleAt);
  if (lane.phase !== 'on_course' || lane.thru < PACE.holes || from == null || last == null) return null;
  const each = (last - from) / lane.thru;
  if (each < PACE.min * MIN || each > PACE.max * MIN) return null;
  const inAt = last + each * (lane.holesPlanned - lane.thru);
  return { minutes: Math.round(each / MIN), inAt: inAt > now ? inAt : null };
}

export interface BoardSummary {
  players: number;
  toPar: number;
  /** Birdies or better. */
  birdies: number;
  /** When the last of them should be in; null while any player's pace is unknown. */
  lastIn: number | null;
}

/** The players on the board together. `others` are players still out who are not on it (not heard from): no time is given while there are any. Null for one player (their own row says it) and before anyone has a score. */
export function boardSummary(lanes: readonly LiveLane[], now: number, others = 0): BoardSummary | null {
  const scored = lanes.filter((l) => l.toPar != null);
  if (lanes.length < 2 || !scored.length) return null;
  const birdies = lanes.flatMap(played).filter((h) => h.score < h.par).length;
  const ins = lanes.filter((l) => l.phase === 'on_course').map((l) => paceOf(l, now)?.inAt ?? null);
  return {
    players: lanes.length,
    toPar: scored.reduce((a, l) => a + l.toPar!, 0),
    birdies,
    lastIn: !others && ins.length && ins.every((t) => t != null) ? Math.max(...(ins as number[])) : null,
  };
}

/** Why a player is worth a look. `over` is how many of their last holes the shots came on. */
export type LookReason =
  | { kind: 'dropping'; shots: number; over: number }
  | { kind: 'slow'; minutes: number; hole: number }
  | { kind: 'quiet'; since: string; hole: number | null }
  | { kind: 'unposted'; holes: number }
  | { kind: 'run'; shots: number; over: number };
export type Look = LookReason & { lane: LiveLane };

const LOOK_ORDER: readonly LookReason['kind'][] = ['dropping', 'slow', 'quiet', 'unposted', 'run'];
const LAST = 3;
const DROPPED = 3;
const GAINED = 2;
/** A hole takes about a quarter of an hour; past this, something has held the player up. */
export const SLOW_AFTER_MS = 35 * MIN;

function reasonFor(lane: LiveLane, now: number): LookReason | null {
  if (lane.phase === 'finished') return { kind: 'unposted', holes: lane.holesPlanned };
  if (lane.phase !== 'on_course') return null;
  const fresh = laneFreshness(lane, now);
  if (fresh.kind === 'gone') return null;
  const next = nextHole(lane)?.hole ?? null;
  if (fresh.kind === 'quiet') return { kind: 'quiet', since: fresh.since, hole: next };
  const last = played(lane).slice(-LAST);
  const shots = last.length === LAST ? over(last) : 0;
  if (shots >= DROPPED) return { kind: 'dropping', shots, over: LAST };
  const since = time(lane.lastHoleAt) ?? time(lane.startedAt);
  if (since != null && next != null && now - since >= SLOW_AFTER_MS) return { kind: 'slow', minutes: Math.floor((now - since) / MIN), hole: next };
  if (shots <= -GAINED) return { kind: 'run', shots: -shots, over: LAST };
  return null;
}

/** The players to go and see next, the most pressing first: one reason each. */
export function worthALook(lanes: readonly LiveLane[], now: number): Look[] {
  const rows = lanes.flatMap((lane): Look[] => {
    const r = reasonFor(lane, now);
    return r ? [{ ...r, lane }] : [];
  });
  const weight = (r: Look) => (r.kind === 'dropping' || r.kind === 'run' ? r.shots : r.kind === 'slow' ? r.minutes : 0);
  return rows.sort((a, b) => LOOK_ORDER.indexOf(a.kind) - LOOK_ORDER.indexOf(b.kind) || weight(b) - weight(a) || a.lane.name.localeCompare(b.lane.name));
}

export interface LastScore {
  id: string;
  lane: LiveLane;
  hole: number;
  par: number;
  score: number;
  /** Where that hole left the player. */
  toPar: number;
  at: string;
  /** How many holes arrived at that moment; 1 for a hole posted as it was played. */
  batch: number;
}

/** The newest holes posted, across every player. Holes of one player that arrived together are one row. */
export function lastScores(lanes: readonly LiveLane[], limit: number): LastScore[] {
  const rows = lanes.flatMap((lane) => {
    const out: LastScore[] = [];
    const holes = played(lane);
    for (const h of holes) {
      const at = time(h.at);
      if (at == null) continue;
      // A corrected hole takes the time of its correction, so "now" adds up every hole in by then, not only the ones before it.
      const toPar = over(holes.filter((o) => (time(o.at) ?? -Infinity) <= at));
      const prev = out.at(-1);
      const row = { id: `${lane.roundId}:${h.n}`, lane, hole: h.n, par: h.par, score: h.score, toPar, at: h.at!, batch: 1 };
      if (prev && prev.at === h.at) out[out.length - 1] = { ...row, batch: prev.batch + 1 };
      else out.push(row);
    }
    return out;
  });
  return rows.sort((a, b) => time(b.at)! - time(a.at)! || a.lane.name.localeCompare(b.lane.name) || b.hole - a.hole).slice(0, limit);
}

export interface CourseHole {
  n: number;
  par: number | null;
  yds: number | null;
  /** Players with a score on it. */
  played: number;
  /** Average against par, once half of them (and two at least) have played it: one bad score is not a hard hole. */
  avg: number | null;
}
export interface CourseNow {
  name: string | null;
  lanes: LiveLane[];
  holes: CourseHole[];
  hardest: (CourseHole & { avg: number }) | null;
  easiest: (CourseHole & { avg: number }) | null;
  /** Players on another course: their holes are other holes. */
  elsewhere: LiveLane[];
}

const courseKey = (l: LiveLane) => l.courseId ?? l.courseName ?? '';

/** The course most of the players still out are on (the same one until that changes): every hole with its average today, finished rounds included. */
export function courseNow(lanes: readonly LiveLane[]): CourseNow | null {
  const out = lanes.filter((l) => l.phase === 'on_course');
  if (!out.length) return null;
  const by = new Map<string, LiveLane[]>();
  for (const l of lanes) by.set(courseKey(l), [...(by.get(courseKey(l)) ?? []), l]);
  const playing = (key: string) => out.filter((l) => courseKey(l) === key).length;
  const key = [...by.keys()].sort((a, b) => playing(b) - playing(a) || a.localeCompare(b))[0]!;
  const here = by.get(key)!;
  const numbers = [...new Set(here.flatMap((l) => orderedHoles(l).map((h) => h.n)))].sort((a, b) => a - b);
  const holes = numbers.map((n): CourseHole => {
    const cells = here.flatMap((l) => l.holes.filter((h) => h.n === n));
    const scored = cells.filter((h): h is Scored => h.score != null && h.par != null);
    return { n, par: cells.find((h) => h.par != null)?.par ?? null, yds: cells.find((h) => h.yds != null)?.yds ?? null, played: scored.length, avg: scored.length >= 2 && scored.length * 2 >= here.length ? over(scored) / scored.length : null };
  });
  const rated = holes.filter((h): h is CourseHole & { avg: number } => h.avg != null);
  const hard = rated.reduce<(CourseHole & { avg: number }) | null>((a, h) => (!a || h.avg > a.avg ? h : a), null);
  const easy = rated.reduce<(CourseHole & { avg: number }) | null>((a, h) => (!a || h.avg < a.avg ? h : a), null);
  return { name: here[0]!.courseName, lanes: here, holes, hardest: hard && hard.avg > 0 ? hard : null, easiest: easy && easy.avg < 0 ? easy : null, elsewhere: out.filter((l) => !here.includes(l)) };
}

/** Everyone's score on one hole, best first, then those who have yet to play it. */
export function holeScores(lanes: readonly LiveLane[], n: number): Array<{ lane: LiveLane; score: number | null; par: number | null }> {
  return lanes
    .flatMap((lane) => orderedHoles(lane).filter((h) => h.n === n).map((h) => ({ lane, score: h.score, par: h.par })))
    .sort((a, b) => (a.score ?? Infinity) - (b.score ?? Infinity) || a.lane.name.localeCompare(b.lane.name))
    .sort((a, b) => Number(a.score == null) - Number(b.score == null));
}

export interface QualifierNow {
  id: string;
  round: number | null;
  courseName: string | null;
  out: number;
  /** Cards that are over: every hole in, posted or stopped. */
  done: number;
  leaders: LiveLane[];
}

/** Each qualifier round being played, with who leads it so far. */
export function qualifiersNow(lanes: readonly LiveLane[], now: number): QualifierNow[] {
  const g = groupLanes(lanes, now);
  const out = [...g.onCourse, ...g.quiet];
  const by = new Map<string, LiveLane[]>();
  for (const l of [...out, ...g.finished]) if (l.qualifierId) by.set(`${l.qualifierId}:${l.qualifierRound ?? ''}`, [...(by.get(`${l.qualifierId}:${l.qualifierRound ?? ''}`) ?? []), l]);
  // A round nobody is still playing is not being played: its cards are on the board and in the qualifier.
  return [...by.values()].filter((ls) => ls.some((l) => l.phase === 'on_course')).map((ls) => {
    const scored = ls.filter((l) => l.toPar != null && l.thru > 0 && l.phase !== 'stopped');
    const best = Math.min(...scored.map((l) => l.toPar!));
    const playing = ls.filter((l) => l.phase === 'on_course');
    return { id: ls[0]!.qualifierId!, round: ls[0]!.qualifierRound, courseName: ls[0]!.courseName, out: playing.length, done: ls.length - playing.length, leaders: scored.filter((l) => l.toPar === best) };
  });
}

/** The round after every hole, in the order played: the line in a player's round. */
export function roundSoFar(lane: LiveLane): Array<{ n: number; toPar: number }> {
  let toPar = 0;
  return played(lane).map((h) => ({ n: h.n, toPar: (toPar += h.score - h.par) }));
}

/** How many of each result a round holds, for its one-line summary. */
export function resultsOf(lane: LiveLane): { under: number; par: number; over: number } {
  const kinds = played(lane).map((h) => holeKind(h.score, h.par));
  return { under: kinds.filter((k) => k === 'eagle' || k === 'birdie').length, par: kinds.filter((k) => k === 'par').length, over: kinds.filter((k) => k === 'bogey' || k === 'double').length };
}
