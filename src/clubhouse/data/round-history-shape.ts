import { averageArc, COMPARE_MIN_ROUNDS } from './course-history-shape';
import { groupCourseRounds } from './course-key';
import { recordMarks, sameTees, type ChMarkRound, type ChRecordMark } from './record-marks';
import { countsInAverages, isScoreCountable, recordedPutts } from './round-scope';
import { baseline, baselineWords, USUAL_MIN_ROUNDS, type ChPlayHole } from './stats-extra';

/*
 * P-7: what a round's review says about it against the player's other rounds (the review's stage 3): the usual for the
 * four round figures, the record chips, the course it belongs to, each hole's "here before" and the two ghosts that can be
 * drawn over the arc. Measured against the CURRENT history (owner call 3). Pure: no Supabase, no React.
 */

/** The light list of the player's completed, non-test rounds, as `round-history.ts` reads it. */
export interface ChHistoryRoundRow {
  id: string;
  course_id: string | null;
  course_name: string | null;
  tees_played: string | null;
  tee_id: string | null;
  round_date: string;
  holes_played: number | null;
  total_score: number | null;
  front_nine: number | null;
  back_nine: number | null;
  total_putts: number | null;
  /** The round's type; a practice round never sets or meets a record (DF-C-12). Absent in older fixtures, which then count. */
  round_type?: string | null;
  /** Which round of a qualifier it was, and when it was started: they order rounds of one date (RND-C26). Absent in older fixtures. */
  qualifier_round_number?: number | null;
  created_at?: string | null;
  /** The round's stored strokes gained, for the usual of each part of the game. Absent in older fixtures. */
  strokes_gained_total?: number | null;
  strokes_gained_tee?: number | null;
  strokes_gained_approach?: number | null;
  strokes_gained_around_green?: number | null;
  strokes_gained_putting?: number | null;
}

/** The round under review, in the same terms. */
export type ChHistoryRound = ChHistoryRoundRow;

export type ChUsualWords = ReturnType<typeof baselineWords>;

/** The player's usual in numbers, from the same rounds as `usual`: what the review's brass marks stand for. A figure under its floor is null. */
export interface ChUsualFigures {
  rounds: number;
  /** Practice rounds are among them (too few scoring rounds for a usual without). */
  practice: boolean;
  score: number | null;
  /** Shares from 0 to 1, over every fairway and green of those rounds. */
  fairways: number | null;
  greens: number | null;
  putts: number | null;
  /** Par or better on the holes where the green was missed. */
  saves: number | null;
  sg: { total: number | null; tee: number | null; approach: number | null; around: number | null; putting: number | null };
  /** Average strokes to par on each kind of hole. */
  par: Record<3 | 4 | 5, number | null>;
}

/** The player's 18-hole rounds at this course, oldest first, this one among them. */
export interface ChRoundsHere {
  rounds: Array<{ id: string; date: string; score: number; here: boolean }>;
  /** Of every other round here, not only the ones drawn. */
  average: number;
  /** This round's place by score, 1 the lowest, and whether another round shares it. */
  rank: number;
  tied: boolean;
  of: number;
}

export interface ChReviewHistory {
  /** The course this round belongs to and how many countable rounds the player has there, this one included; null with no course. */
  course: { key: string; name: string; rounds: number } | null;
  records: ChRecordMark[];
  /** The player's usual for the four round figures; null for a nine-hole round (its usual would mix the two). */
  usual: ChUsualWords | null;
  /** Null under five rounds, and for a nine-hole round; absent in older fixtures. */
  figures?: ChUsualFigures | null;
  /** Null under three rounds here, and for a nine-hole round; absent in older fixtures. */
  played?: ChRoundsHere | null;
  /** Earlier plays of each hole at this course, from two: average strokes to par and how many. Keyed by hole number. */
  hereBefore: Record<number, { avg: number; n: number }>;
  ghosts: {
    /** Average running score to par after each hole at this course, other 18-hole rounds with every hole, from three. */
    average: number[] | null;
    /** The lowest other 18-hole round here from the same tees with every hole. */
    best: { cum: number[]; score: number; date: string; /** Played before this round. */ earlier: boolean } | null;
  };
  /** The read failed (GAP-S-27): the review says so once, instead of reading as a player with no history. */
  failed?: true;
}

/** The history whose read failed: nothing to compare with, and flagged so the review can say so. */
export const HISTORY_FAILED: ChReviewHistory = { failed: true, course: null, records: [], usual: null, hereBefore: {}, ghosts: { average: null, best: null } };

/** "Rounds here" draws the newest this-many, and needs this many to be a picture of anything. */
export const PLAYED_SHOWN = 12;
export const PLAYED_MIN = 3;

/** The usual reads the last this-many countable 18-hole rounds with hole scores before this one, at any course. */
export const USUAL_WINDOW = 20;
/** "Here before" shows from two earlier plays of the hole. */
export const HERE_BEFORE_MIN = 2;

const countable = (r: ChHistoryRoundRow) => isScoreCountable({ holes_played: r.holes_played, total_score: r.total_score, front_nine: r.front_nine, back_nine: r.back_nine, total_putts: r.total_putts });
/**
 * A round a record chip may read: countable in a score and not practice, as every figure on Stats, Home and the Roster reads (DF-C-12:
 * "Season low" once named a practice round, and a scoring round's low was measured against practice rounds).
 */
const scoring = (r: ChHistoryRoundRow) => countable(r) && countsInAverages({ round_type: r.round_type ?? null });
type Placed = Pick<ChHistoryRoundRow, 'round_date' | 'id' | 'qualifier_round_number' | 'created_at'>;
/** Whether `a` was played before `b`: by date, then round number, then start, then id (RND-C26: ids alone put round 2 before round 1). */
const before = (a: Placed, b: Placed): boolean => {
  const [da, db] = [a.round_date.slice(0, 10), b.round_date.slice(0, 10)];
  if (da !== db) return da < db;
  const [na, nb] = [a.qualifier_round_number, b.qualifier_round_number];
  if (na != null && nb != null && na !== nb) return na < nb;
  const [ta, tb] = [Date.parse(a.created_at ?? ''), Date.parse(b.created_at ?? '')];
  if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) return ta < tb;
  return a.id < b.id;
};
/** Every hole of an 18-hole round scored. */
const complete = (holes: readonly ChPlayHole[] | undefined): holes is ChPlayHole[] => !!holes && holes.length === 18 && holes.every((h) => h.score != null);

const mean = (xs: readonly number[]): number | null => (xs.length ? xs.reduce((a, x) => a + x, 0) / xs.length : null);
const numbers = (xs: ReadonlyArray<number | null | undefined>) => xs.filter((x): x is number => x != null);
/** A figure stored on each round is a usual only from as many rounds as the usual itself needs. */
const floored = (xs: ReadonlyArray<number | null | undefined>) => (numbers(xs).length >= USUAL_MIN_ROUNDS ? mean(numbers(xs)) : null);
/** The mean over every hole that has the figure, when enough of the rounds have one. */
const across = (cards: ReadonlyArray<readonly ChPlayHole[]>, of: (h: ChPlayHole) => number | boolean | null) => {
  const each = cards.map((c) => numbers(c.map((h) => { const v = of(h); return v == null ? null : Number(v); })));
  return each.filter((xs) => xs.length).length >= USUAL_MIN_ROUNDS ? mean(each.flat()) : null;
};

function usualFigures(rounds: readonly ChHistoryRoundRow[], cards: ReadonlyArray<readonly ChPlayHole[]>, practice: boolean, measured?: ReadonlySet<string>): ChUsualFigures | null {
  if (rounds.length < USUAL_MIN_ROUNDS) return null;
  const shot = measured ? rounds.filter((r) => measured.has(r.id)) : rounds;
  const toPar = (par: number) => across(cards, (h) => (h.par === par && h.score != null ? h.score - h.par : null));
  return {
    rounds: rounds.length,
    practice,
    score: floored(rounds.map((r) => r.total_score)),
    fairways: across(cards, (h) => (h.par === 3 ? null : h.fairway)),
    greens: across(cards, (h) => h.gir),
    putts: floored(rounds.map((r) => recordedPutts(r.total_putts))),
    saves: across(cards, (h) => (h.gir === false && h.score != null ? h.score <= h.par : null)),
    sg: {
      total: floored(shot.map((r) => r.strokes_gained_total)),
      tee: floored(shot.map((r) => r.strokes_gained_tee)),
      approach: floored(shot.map((r) => r.strokes_gained_approach)),
      around: floored(shot.map((r) => r.strokes_gained_around_green)),
      putting: floored(shot.map((r) => r.strokes_gained_putting)),
    },
    par: { 3: toPar(3), 4: toPar(4), 5: toPar(5) },
  };
}

/** This round among the player's 18-hole rounds here, by date; the drawn ones always hold this round. */
function roundsHere(round: ChHistoryRound, courseOthers: readonly ChHistoryRoundRow[]): ChRoundsHere | null {
  if ((round.holes_played ?? 18) !== 18 || round.total_score == null || !countable(round)) return null;
  const others = courseOthers.filter((r) => (r.holes_played ?? 18) === 18 && countable(r) && r.total_score != null);
  if (others.length + 1 < PLAYED_MIN) return null;
  const score = round.total_score;
  const all = [...others, round].sort((a, b) => (before(a, b) ? -1 : 1));
  const at = all.findIndex((r) => r.id === round.id);
  const start = Math.max(0, Math.min(at, all.length - PLAYED_SHOWN));
  return {
    rounds: all.slice(start, start + PLAYED_SHOWN).map((r) => ({ id: r.id, date: r.round_date.slice(0, 10), score: r.total_score as number, here: r.id === round.id })),
    average: mean(others.map((r) => r.total_score as number)) as number,
    rank: 1 + others.filter((r) => (r.total_score as number) < score).length,
    tied: others.some((r) => r.total_score === score),
    of: all.length,
  };
}

const mark = (r: ChHistoryRoundRow, group: string | null): ChMarkRound => ({
  id: r.id,
  date: r.round_date.slice(0, 10),
  holesPlayed: r.holes_played ?? 18,
  total: r.total_score,
  front: r.front_nine,
  back: r.back_nine,
  putts: r.total_putts,
  courseGroup: group,
});

export function toReviewHistory(input: {
  round: ChHistoryRound;
  /** The player's other completed, non-test rounds (this one may be among them; it is never compared with itself). */
  list: readonly ChHistoryRoundRow[];
  /** Holes for the rounds that were read (the usual's and the course's). */
  holes: ReadonlyMap<string, readonly ChPlayHole[]>;
  /** The rounds whose strokes gained were measured from shots; left out, every stored figure counts. */
  measured?: ReadonlySet<string>;
  seasonStart: string;
}): ChReviewHistory {
  const { round, holes, seasonStart, measured } = input;
  const others = input.list.filter((r) => r.id !== round.id);
  const all = [round, ...others];
  const groups = groupCourseRounds(all);
  let groupKey: string | null = null;
  for (const [k, g] of groups) if (g.rounds.some((r) => r.id === round.id)) groupKey = k;
  const group = groupKey ? groups.get(groupKey)! : null;
  const groupOf = new Map<string, string>();
  for (const [k, g] of groups) for (const r of g.rounds) groupOf.set(r.id, k);

  const name = group ? group.name || round.course_name?.trim() || null : null;
  const course = group && groupKey && name ? { key: groupKey, name, rounds: group.rounds.filter(countable).length } : null;

  const records = scoring(round)
    ? recordMarks(
        mark(round, groupKey),
        others.filter(scoring).map((r) => mark(r, groupOf.get(r.id) ?? null)),
        { seasonStart, courseName: name },
      )
    : [];

  // The usual: the last 20 countable 18-hole rounds with every hole, before this one. Practice is left out, as every average leaves
  // it out; a player with too few scoring rounds for a usual gets one from all of them, and the words say so (RND-C26).
  const earlier = others.filter((r) => (r.holes_played ?? 18) === 18 && countable(r) && before(r, round) && complete(holes.get(r.id))).sort((a, b) => (before(a, b) ? 1 : -1));
  const counting = earlier.filter(scoring).slice(0, USUAL_WINDOW);
  const usualRounds = counting.length >= USUAL_MIN_ROUNDS ? counting : earlier.slice(0, USUAL_WINDOW);
  const practice = !usualRounds.every(scoring);
  const words = baselineWords(
    baseline(
      usualRounds.map((r) => holes.get(r.id)!),
      // A posted round keeps no start hole (submit clears draft_data), so play order is hole order.
      usualRounds.map(() => null),
    ),
    practice,
  );
  // A nine-hole round keeps only the big-numbers usual, worded per round ("usually 1.4 a round"), never halved (P-7 4.5.3).
  const usual = (round.holes_played ?? 18) === 18 ? words : { bounce: null, ppg: null, closing: null, big: words.big };

  // Here before: earlier plays of each hole at this course.
  const hereBefore: ChReviewHistory['hereBefore'] = {};
  const courseOthers = group ? group.rounds.filter((r) => r.id !== round.id) : [];
  const sums = new Map<number, { sum: number; n: number }>();
  // 18-hole rounds only, either side: a posted nine keeps no record of which nine it was (stored 1 to 9), so its holes
  // can't be matched by number (P-7 4.1.2).
  const eighteen = (round.holes_played ?? 18) === 18;
  for (const r of eighteen ? courseOthers : []) {
    if (!before(r, round) || (r.holes_played ?? 18) !== 18) continue;
    for (const h of holes.get(r.id) ?? []) {
      if (h.score == null) continue;
      const s = sums.get(h.n) ?? { sum: 0, n: 0 };
      s.sum += h.score - h.par;
      s.n++;
      sums.set(h.n, s);
    }
  }
  for (const [n, s] of sums) if (s.n >= HERE_BEFORE_MIN) hereBefore[n] = { avg: s.sum / s.n, n: s.n };

  // Ghosts: only for an 18-hole round, from other 18-hole rounds here with every hole.
  const fullHere = (round.holes_played ?? 18) === 18 ? courseOthers.filter((r) => (r.holes_played ?? 18) === 18 && complete(holes.get(r.id))) : [];
  const arc = fullHere.length >= COMPARE_MIN_ROUNDS ? averageArc(fullHere.map((r) => holes.get(r.id)!)) : null;
  const sameTee = fullHere.filter((r) => r.total_score != null && sameTees({ teeId: r.tee_id, tees: r.tees_played }, { teeId: round.tee_id, tees: round.tees_played }));
  const bestRow = sameTee.reduce<ChHistoryRoundRow | null>((a, r) => (!a || (r.total_score as number) < (a.total_score as number) ? r : a), null);
  const best = bestRow
    ? {
        cum: (() => {
          let c = 0;
          return [...holes.get(bestRow.id)!].sort((a, b) => a.n - b.n).map((h) => (c += (h.score as number) - h.par));
        })(),
        score: bestRow.total_score as number,
        date: bestRow.round_date.slice(0, 10),
        earlier: before(bestRow, round),
      }
    : null;

  const figures = eighteen ? usualFigures(usualRounds, usualRounds.map((r) => holes.get(r.id)!), practice, measured) : null;
  // A score that can't count (a nine missing) is not compared with ones that do; the record marks leave it out the same way.
  if (figures && !countable(round)) figures.score = null;
  return { course, records, usual, figures, played: roundsHere(round, courseOthers), hereBefore, ghosts: { average: arc?.mean ?? null, best } };
}

/** The ids whose holes the history needs: the usual's candidates (newest first) and the course's other rounds. */
export function historyHoleIds(round: ChHistoryRound, list: readonly ChHistoryRoundRow[]): string[] {
  const others = list.filter((r) => r.id !== round.id);
  const earlier = others.filter((r) => (r.holes_played ?? 18) === 18 && countable(r) && before(r, round)).sort((a, b) => (before(a, b) ? 1 : -1));
  // A few spare in case some of the newest have a gap in their card. The scoring rounds first; all of them only where those may be too few.
  const spare = USUAL_WINDOW + 10;
  const counting = earlier.filter(scoring).slice(0, spare);
  const usual = [...counting, ...(counting.length < spare ? earlier.slice(0, spare) : [])].map((r) => r.id);
  const groups = groupCourseRounds([round, ...others]);
  const here: string[] = [];
  for (const g of groups.values()) if (g.rounds.some((r) => r.id === round.id)) for (const r of g.rounds) if (r.id !== round.id) here.push(r.id);
  return [...new Set([...usual, ...here])];
}
