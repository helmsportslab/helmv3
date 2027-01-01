/**
 * Team stats' scoring detail (packages/more-detail, 1 Jan 2027): when and where the team scores, what its rounds are made of and the
 * strokes it gives away. Pure, over the rounds and the hole counts `loadTeamStats` already read; no read of its own. A part with
 * nothing behind it is absent, never zero.
 */
import { courseDisplayName, courseFilterKey } from './course-key';
import { ROUND_KINDS, roundKind, type ChRoundKind } from './stats-filter';
import { MIN_SG_ROUNDS } from '../lib/stat-definitions';
import { effectiveCount, effectiveRounds, weightedMean } from './stats-weight';

/** A course is set against par from this many whole rounds: one round is that day, not the course. */
const COURSE_MIN_ROUNDS = 2;
const COURSES_SHOWN = 3;

export interface DetailRound {
  id: string;
  player_id: string;
  course_id?: string | null;
  course_name: string | null;
  course_library_name?: string | null;
  holes_played: number | null;
  round_type: string | null;
  score_to_par: number | null;
}

/** The hole counts a round's cache row holds; null is unknown, never none. */
export interface DetailHoles {
  eagles: number | null;
  birdies: number | null;
  pars?: number | null;
  bogeys?: number | null;
  double_bogeys: number | null;
  triple_plus: number | null;
  three_putts: number | null;
  total_putts: number | null;
  penalty_strokes: number | null;
}

/** To par per 18 holes over `rounds` whole rounds. */
export interface ChToParOver {
  toPar: number;
  rounds: number;
}
export type ChSaveKey = 'threePutts' | 'doubles' | 'penalties';
export interface ChStrokesToSave {
  key: ChSaveKey;
  /** How many a round, per 18 holes. */
  perRound: number;
  rounds: number;
  /** The player with the most a round, from three whole rounds; null when nobody has any. */
  most: { playerId: string; name: string; perRound: number } | null;
}

export interface ChLedgerDetail {
  kinds?: Array<ChToParOver & { kind: ChRoundKind }>;
  /** The courses played most in the window, most rounds first. */
  courses?: Array<ChToParOver & { name: string }>;
  /** Every scored hole by result, over the rounds whose counts are all known; `triple` is the part of `double` that is worse. */
  mix?: { counts: Record<'eagle' | 'birdie' | 'par' | 'bogey' | 'double', number>; triple: number; rounds: number };
  saves?: ChStrokesToSave[];
}

const sumOf = (...v: Array<number | null | undefined>): number | null => (v.every((x): x is number => typeof x === 'number') ? v.reduce((a, b) => a + b, 0) : null);

const SAVES: ReadonlyArray<{ key: ChSaveKey; of: (h: DetailHoles) => number | null }> = [
  // No putt recorded is not a round without a three-putt (`cachedPutts`).
  { key: 'threePutts', of: (h) => (h.total_putts ? h.three_putts : null) },
  { key: 'doubles', of: (h) => sumOf(h.double_bogeys, h.triple_plus) },
  { key: 'penalties', of: (h) => h.penalty_strokes },
];

export function ledgerDetail(input: {
  /** The window's rounds, newest or oldest first. */
  rounds: readonly DetailRound[];
  holesOf: (roundId: string) => DetailHoles | undefined;
  players: ReadonlyArray<{ id: string; name: string }>;
}): ChLedgerDetail {
  const out: ChLedgerDetail = {};
  const par = input.rounds.filter((r) => r.score_to_par != null);
  const over = (rs: DetailRound[]): ChToParOver | null => {
    const toPar = weightedMean(rs, (r) => r.score_to_par);
    return toPar == null ? null : { toPar, rounds: effectiveRounds(rs) };
  };
  const kinds = ROUND_KINDS.flatMap((kind) => {
    const o = over(par.filter((r) => roundKind(r.round_type) === kind));
    return o ? [{ kind, ...o }] : [];
  });
  if (kinds.length) out.kinds = kinds;

  // Grouped as the course filter keeps them, by the name each goes by, so a row and the page it opens hold the same rounds.
  const byCourse = new Map<string, { name: string; rounds: DetailRound[] }>();
  for (const r of par) {
    const course = { course_id: r.course_id ?? null, course_name: r.course_name, course_library_name: r.course_library_name };
    const key = courseFilterKey(course);
    if (!key) continue;
    const g = byCourse.get(key);
    if (g) g.rounds.push(r);
    else byCourse.set(key, { name: courseDisplayName(course), rounds: [r] });
  }
  const courses = [...byCourse.values()]
    .flatMap((g) => {
      const o = over(g.rounds);
      return o && o.rounds >= COURSE_MIN_ROUNDS ? [{ name: g.name, ...o }] : [];
    })
    .sort((a, b) => b.rounds - a.rounds || a.name.localeCompare(b.name))
    .slice(0, COURSES_SHOWN);
  if (courses.length) out.courses = courses;

  const known = input.rounds.flatMap((r) => {
    const h = input.holesOf(r.id);
    return h ? [{ ...r, h }] : [];
  });
  const whole = known.filter(({ h }) => (sumOf(h.eagles, h.birdies, h.pars, h.bogeys, h.double_bogeys, h.triple_plus) ?? 0) > 0);
  if (whole.length) {
    const add = (pick: (h: DetailHoles) => number | null | undefined) => whole.reduce((a, { h }) => a + (pick(h) ?? 0), 0);
    const triple = add((h) => h.triple_plus);
    out.mix = {
      counts: { eagle: add((h) => h.eagles), birdie: add((h) => h.birdies), par: add((h) => h.pars), bogey: add((h) => h.bogeys), double: add((h) => h.double_bogeys) + triple },
      triple,
      rounds: effectiveRounds(whole),
    };
  }

  const saves = SAVES.flatMap(({ key, of }): ChStrokesToSave[] => {
    const pick = (r: (typeof known)[number]) => of(r.h);
    const perRound = weightedMean(known, pick);
    if (perRound == null) return [];
    const each = input.players.flatMap((p) => {
      const mine = known.filter((r) => r.player_id === p.id);
      const v = effectiveCount(mine, pick) >= MIN_SG_ROUNDS ? weightedMean(mine, pick) : null;
      return v ? [{ playerId: p.id, name: p.name, perRound: v }] : [];
    });
    each.sort((a, b) => b.perRound - a.perRound || a.name.localeCompare(b.name));
    return [{ key, perRound, rounds: effectiveCount(known, pick), most: each[0] ?? null }];
  });
  if (saves.length) out.saves = saves;
  return out;
}
