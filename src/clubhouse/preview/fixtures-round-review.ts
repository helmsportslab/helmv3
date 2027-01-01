import { toHoles, toReview, type ChHoleRow, type ChReviewRoundRow, type ChReviewTypeEdit, type ChRoundReview, type ChShotRow } from '../data/round-review-shape';
import { previewRoundId } from './fixtures-rounds';
import { buildDebrief, type ChDebriefHistoryRow } from '../data/round-debrief-shape';
import { HISTORY_FAILED, toReviewHistory, type ChHistoryRoundRow } from '../data/round-history-shape';
import type { ChPlayHole } from '../data/stats-extra';

/**
 * A round review from design/handoff/rounds-review.jsx: Finley GC, Blue tees
 * (6,984 yds, 73.1 / 133), Wed Oct 14, practice, 74 (+2). Holes and shots are
 * built like the board's `buildRound` and go through the page's own shaping.
 */

// Finley GC, Blue: [par, yards] (rounds-data.js FINLEY scaled to 6,984).
const FINLEY: Array<[number, number]> = [
  [4, 397],
  [5, 518],
  [3, 170],
  [4, 381],
  [4, 425],
  [3, 197],
  [5, 532],
  [4, 355],
  [4, 412],
  [4, 388],
  [4, 371],
  [3, 181],
  [5, 541],
  [4, 417],
  [4, 343],
  [3, 161],
  [5, 504],
  [4, 441],
];
// Strokes against par per hole: +2 over the round, a bogey on each par 5 and two birdies.
const PATTERN = [0, 1, 0, 0, -1, 0, 1, 0, 0, 0, -1, 0, 1, 0, 0, 0, 1, 0];

function build(): { holes: ChHoleRow[]; shots: ChShotRow[] } {
  const holes: ChHoleRow[] = [];
  const shots: ChShotRow[] = [];
  FINLEY.forEach(([par, y], i) => {
    const n = i + 1;
    const d = PATTERN[i]!;
    const score = par + d;
    const putts = d < 0 ? 1 : d > 0 && i % 2 ? 3 : 2;
    const teeLie = par === 3 ? (d <= 0 ? 'green' : 'sand') : i % 3 === 1 ? 'rough' : 'fairway';
    let k = 0;
    const add = (s: Partial<ChShotRow>) =>
      shots.push({
        hole_number: n,
        shot_number: ++k,
        shot_type: 'approach',
        club_type: null,
        result: 'green',
        lie_after: 'green',
        distance_to_hole_before: null,
        distance_unit_before: 'yards',
        distance_to_hole_after: null,
        distance_unit_after: 'yards',
        miss_direction: null,
        putt_break: null,
        putt_slope: null,
        is_penalty: false,
        ...s,
      });
    const teeTo = par === 3 ? (teeLie === 'green' ? 24 : 18) : Math.round(y * (par === 5 ? 0.46 : 0.36));
    add({
      shot_type: 'tee',
      club_type: par === 3 ? null : i % 4 === 2 ? 'non_driver' : 'driver',
      result: teeLie,
      lie_after: teeLie,
      distance_to_hole_before: y,
      distance_to_hole_after: teeTo,
      distance_unit_after: teeLie === 'green' ? 'feet' : 'yards',
      miss_direction: teeLie === 'rough' ? 'right' : null,
    });
    let from = teeTo;
    let fromUnit = teeLie === 'green' ? 'feet' : 'yards';
    const approaches = Math.max(0, score - putts - 1);
    for (let a = 0; a < approaches; a++) {
      const last = a === approaches - 1;
      const to = last ? 12 + ((i * 7) % 26) : Math.round(from * 0.3);
      add({
        shot_type: from < 40 ? 'around_green' : 'approach',
        result: last ? 'green' : 'fairway',
        lie_after: last ? 'green' : 'fairway',
        distance_to_hole_before: from,
        distance_unit_before: fromUnit,
        distance_to_hole_after: to,
        distance_unit_after: last ? 'feet' : 'yards',
      });
      from = to;
      fromUnit = last ? 'feet' : 'yards';
    }
    for (let p = 0; p < putts; p++) {
      const last = p === putts - 1;
      add({
        shot_type: 'putting',
        club_type: 'putter',
        result: last ? 'hole' : 'green',
        lie_after: last ? 'hole' : 'green',
        distance_to_hole_before: p === 0 ? from : 3,
        distance_unit_before: 'feet',
        distance_to_hole_after: last ? 0 : 3,
        distance_unit_after: 'feet',
        putt_break: ['left_to_right', 'straight', 'right_to_left'][i % 3]!,
        putt_slope: ['uphill', 'level', 'downhill'][i % 3]!,
      });
    }
    holes.push({ hole_number: n, par, yardage: y, score, putts, fairway_hit: par === 3 ? null : teeLie === 'fairway', gir: score - putts <= par - 2, penalty_strokes: 0 });
  });
  return { holes, shots };
}

const { holes: HOLES, shots: SHOTS } = build();
const sum = (from: number, to: number, k: 'score' | 'par') => HOLES.filter((h) => h.hole_number >= from && h.hole_number <= to).reduce((a, h) => a + (h[k] ?? 0), 0);

export const PREVIEW_REVIEW_ROUND: ChReviewRoundRow = {
  id: previewRoundId(99),
  player_id: 'preview-player',
  course_name: 'Finley GC',
  tees_played: 'Blue',
  round_date: '2026-10-14',
  round_type: 'practice',
  total_score: sum(1, 18, 'score'),
  score_to_par: sum(1, 18, 'score') - sum(1, 18, 'par'),
  front_nine: sum(1, 9, 'score'),
  back_nine: sum(10, 18, 'score'),
  holes_played: 18,
  total_putts: HOLES.reduce((a, h) => a + (h.putts ?? 0), 0),
  total_fairways_hit: HOLES.filter((h) => h.fairway_hit).length,
  total_fairways: HOLES.filter((h) => h.par !== 3).length,
  total_gir: HOLES.filter((h) => h.gir).length,
  total_gir_possible: 18,
  course_rating: 73.1,
  course_slope: 133,
  ai_recap:
    'Ball-striking carried this one at Finley. The damage came on the par 5s, where four bogeys undid two birdies, and the putter held steady. Scoring the long holes is the work before Thursday.',
  notes: 'Wind picked up on the back nine. Lag putting felt good.',
  // Approach gained, putting lost: the legs add up to the total, as the stored figures do.
  strokes_gained_total: 0.6,
  strokes_gained_tee: 0.4,
  strokes_gained_approach: 1.3,
  strokes_gained_around_green: -0.2,
  strokes_gained_putting: -0.9,
};

const review = (over: Partial<Parameters<typeof toReview>[1]> = {}, row: Partial<ChReviewRoundRow> = {}): ChRoundReview =>
  toReview({ ...PREVIEW_REVIEW_ROUND, ...row }, { holes: toHoles(HOLES, SHOTS), holesError: false, shotsError: false, playerName: null, teeYards: 6984, tour: 'pga', ...over });

export const PREVIEW_REVIEW = review();
export const PREVIEW_REVIEW_COACH = review({ playerName: 'Jonah Okafor' });
export const PREVIEW_REVIEW_NO_SHOTS = review({ shotsError: true });
export const PREVIEW_REVIEW_NO_HOLES = review({ holes: [], holesError: true });
/** Posted with its score only: no holes, no recap, no notes. */
export const PREVIEW_REVIEW_TOTAL_ONLY = review({ holes: [] }, { ai_recap: null, notes: null });
export const PREVIEW_REVIEW_HOLE_BY_HOLE = review({ holes: toHoles(HOLES, []) });
/** Posted without shots: the round has no strokes gained at all (CH-11313). */
export const PREVIEW_REVIEW_NO_SG = review({}, { strokes_gained_total: null, strokes_gained_tee: null, strokes_gained_approach: null, strokes_gained_around_green: null, strokes_gained_putting: null });
/**
 * CoachHelm's 30-second debrief (chs-30) on the player's own round, built by the page's own shaping from twelve earlier rounds
 * (synthetic: putts about 33, about +6 to par), the top open read (par 5s, 5.6 a hole) and its attached drill.
 */
const DEBRIEF_HISTORY: ChDebriefHistoryRow[] = [33, 34, 32, 35, 33, 31, 34, 33, 32, 34, 35, 33].map((putts, i) => ({
  total_putts: putts,
  total_fairways_hit: 7 + (i % 3),
  total_fairways: 14,
  total_gir: 8 + (i % 4),
  total_gir_possible: 18,
  score_to_par: 4 + (i % 5),
}));
export const PREVIEW_REVIEW_DEBRIEF: ChRoundReview = {
  ...PREVIEW_REVIEW,
  debrief: buildDebrief(PREVIEW_REVIEW, {
    history: DEBRIEF_HISTORY,
    read: { id: 'preview-read-par5', title: 'Par 5 scoring', metric: 'scoring_par_5', yourValue: 5.6 },
    next: { drill: { title: 'Wedge ladder', minutes: 15 }, focus: null },
  }),
};
/** The debrief with no earlier rounds, no open read and no next step: the round's counted facts alone. */
export const PREVIEW_REVIEW_DEBRIEF_THIN: ChRoundReview = { ...PREVIEW_REVIEW, debrief: buildDebrief(PREVIEW_REVIEW, { history: [], read: null, next: null }) };
export { HOLES as PREVIEW_REVIEW_HOLES, SHOTS as PREVIEW_REVIEW_SHOTS, FINLEY as PREVIEW_FINLEY, PATTERN as PREVIEW_FINLEY_PATTERN };

const COACH_NOTE = 'Good patience on the back nine. The tee shot on 14 is the one to fix before Thursday: pick a target and commit to the club before you take the stance.';
/** A coach opens a round that has no note yet (the coach is offered Add a note), and one that has a note. */
export const PREVIEW_REVIEW_COACH_NOTED = review({ playerName: 'Jonah Okafor', coachNote: COACH_NOTE });
/** The player reads the note their coach left; a player with no note sees nothing (PREVIEW_REVIEW). */
export const PREVIEW_REVIEW_PLAYER_NOTED = review({ coachNote: COACH_NOTE });
/** The note's read failed. */
export const PREVIEW_REVIEW_NOTE_FAILED = review({ coachNoteError: true });

/** A coach's view whose tee and player reads failed: no name and no yardage (CH-11216). */
export const PREVIEW_REVIEW_DETAILS_MISSING = review({ coachView: true, playerError: true, teeError: true, teeYards: null });
/** Which Tour the strokes gained is against didn't load (CH-11217). */
export const PREVIEW_REVIEW_TOUR_FAILED = review({ tour: null, tourError: true });
/** The player's other rounds didn't load (CH-11290). */
export const PREVIEW_REVIEW_HISTORY_FAILED: ChRoundReview = { ...PREVIEW_REVIEW, history: HISTORY_FAILED };

/** Seven earlier rounds at Finley from the same tees, all above this one's 74: its records, the usual, "here before" and both ghosts. */
const EARLIER_OVER: readonly number[][] = [
  [1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1],
  [0, 1, 1, 0, 0, 0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0],
  [0, 0, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 2, 0, 0, 1, 0, 1],
  [1, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 1, 0, 0, 1],
  [0, 1, 0, 0, 1, 0, 2, 0, 0, 0, 1, 0, 1, 0, 0, 1, 1, 0],
  [1, 1, 0, 1, 0, 0, 0, 1, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1],
  [0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0],
];
const add = (xs: readonly number[]) => xs.reduce((a, x) => a + x, 0);
const historyRow = (r: ChReviewRoundRow, over: Partial<ChHistoryRoundRow> = {}): ChHistoryRoundRow => ({
  id: r.id,
  course_id: null,
  course_name: r.course_name,
  tees_played: r.tees_played,
  tee_id: null,
  round_date: r.round_date,
  holes_played: r.holes_played,
  total_score: r.total_score,
  front_nine: r.front_nine,
  back_nine: r.back_nine,
  total_putts: r.total_putts,
  round_type: 'qualifier',
  ...over,
});
function finleyHistory() {
  const holes = new Map<string, readonly ChPlayHole[]>();
  const list = EARLIER_OVER.map((overs, i): ChHistoryRoundRow => {
    const id = previewRoundId(110 + i);
    const card = FINLEY.map(([par, yards], h): ChPlayHole => ({ n: h + 1, par, score: par + overs[h]!, putts: overs[h]! > 1 ? 3 : 2, gir: overs[h] === 0, fairway: par === 3 ? null : (h + i) % 3 !== 0, yards }));
    holes.set(id, card);
    const scores = card.map((h) => h.score ?? 0);
    return historyRow(PREVIEW_REVIEW_ROUND, { id, round_date: `2026-0${8 + (i % 2)}-${String(4 + i * 3).padStart(2, '0')}`, total_score: add(scores), front_nine: add(scores.slice(0, 9)), back_nine: add(scores.slice(9)), total_putts: add(card.map((h) => h.putts ?? 0)) });
  });
  return toReviewHistory({ round: historyRow(PREVIEW_REVIEW_ROUND), list, holes, seasonStart: '2026-08-01' });
}
export const PREVIEW_REVIEW_HISTORY: ChRoundReview = { ...review({}, { round_type: 'qualifier' }), history: finleyHistory() };

/** Started and posted with one hole scored: no running line can be drawn. */
export const PREVIEW_REVIEW_ONE_HOLE = review(
  { holes: toHoles(HOLES.slice(0, 1), SHOTS.filter((s) => s.hole_number === 1)) },
  { total_score: null, score_to_par: null, front_nine: null, back_nine: null, total_putts: 2, total_fairways_hit: 1, total_fairways: 1, total_gir: 1, total_gir_possible: 1, ai_recap: null, strokes_gained_total: null, strokes_gained_tee: null, strokes_gained_approach: null, strokes_gained_around_green: null, strokes_gained_putting: null },
);
/** Nine holes, with no back nine. */
const NINE = HOLES.slice(0, 9);
export const PREVIEW_REVIEW_NINE = review(
  { holes: toHoles(NINE, SHOTS.filter((s) => (s.hole_number ?? 0) <= 9)), teeYards: 3387 },
  {
    holes_played: 9,
    total_score: sum(1, 9, 'score'),
    score_to_par: sum(1, 9, 'score') - sum(1, 9, 'par'),
    back_nine: null,
    total_putts: add(NINE.map((h) => h.putts ?? 0)),
    total_fairways_hit: NINE.filter((h) => h.fairway_hit).length,
    total_fairways: NINE.filter((h) => h.par !== 3).length,
    total_gir: NINE.filter((h) => h.gir).length,
    total_gir_possible: 9,
    ai_recap: null,
    notes: null,
  },
);
export const PREVIEW_REVIEW_NO_RECAP = review({}, { ai_recap: null });
/** A course typed in by hand: no tee, rating or slope, and no yardage on the fourth. */
export const PREVIEW_REVIEW_UNLINKED = review(
  { teeYards: null, holes: toHoles(HOLES.map((h) => (h.hole_number === 4 ? { ...h, yardage: null } : h)), SHOTS.map((s) => (s.hole_number === 4 && s.shot_number === 1 ? { ...s, distance_to_hole_before: null } : s))) },
  { course_name: 'Miller’s back field loop', tees_played: null, course_rating: null, course_slope: null },
);
/** The player left the team: a coach reads the round as history. */
export const PREVIEW_REVIEW_FORMER = review({ coachView: true, playerFormer: true, coachNote: COACH_NOTE });
/** One hole changed after posting and one waiting for the coach; the player can ask for more. */
export const PREVIEW_REVIEW_CORRECTIONS = review(
  {
    correctable: true,
    correctionWaits: true,
    corrections: [
      { id: 'preview-correction-1', holeNumber: 5, status: 'applied', scoreBefore: 4, scoreAfter: 3, askedAt: '2026-10-14T21:10:00Z', decidedAt: '2026-10-14T22:05:00Z' },
      { id: 'preview-correction-2', holeNumber: 7, status: 'waiting', scoreBefore: 6, scoreAfter: 5, askedAt: '2026-10-15T13:20:00Z', decidedAt: null },
    ],
  },
  { round_type: 'qualifier' },
);
/** The player's own type choice, which is what offers Correct this hole; no qualifiers to pick from. */
export const PREVIEW_REVIEW_TYPE_EDIT: ChReviewTypeEdit = { viewer: 'player', current: { type: 'qualifier', qualifierId: null, roundNumber: null }, options: { qualifiers: [], readFailed: false } };
/** A long day: 95, 23 over, on a course with a 37-character name. */
const STRESS_OVER = [2, 1, 1, 2, 1, 0, 3, 1, 1, 1, 2, 1, 2, 0, 1, 1, 2, 1];
const STRESS = HOLES.map((h, i) => ({ ...h, score: (h.par ?? 0) + STRESS_OVER[i]!, putts: STRESS_OVER[i]! > 1 ? 3 : 2, gir: STRESS_OVER[i] === 0, fairway_hit: h.par === 3 ? null : i % 3 === 0 }));
const stressSum = (from: number, to: number) => add(STRESS.slice(from - 1, to).map((h) => h.score));
export const PREVIEW_REVIEW_STRESS = review(
  { holes: toHoles(STRESS, []) },
  {
    course_name: 'Pine Hollow Lakes Golf Club, North 18',
    total_score: stressSum(1, 18),
    score_to_par: add(STRESS_OVER),
    front_nine: stressSum(1, 9),
    back_nine: stressSum(10, 18),
    total_putts: add(STRESS.map((h) => h.putts)),
    total_fairways_hit: STRESS.filter((h) => h.fairway_hit).length,
    total_gir: STRESS.filter((h) => h.gir).length,
    ai_recap: null,
    notes: null,
    strokes_gained_total: -14.2,
    strokes_gained_tee: -3.1,
    strokes_gained_approach: -5.6,
    strokes_gained_around_green: -2.2,
    strokes_gained_putting: -3.3,
  },
);
