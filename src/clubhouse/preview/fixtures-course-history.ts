import { toCourseHistory, type ChCourseHistory, type ChCourseListRow } from '../data/course-page-shape';
import type { ChPlayHole } from '../data/stats-extra';

/**
 * One player's rounds at one made-up course, for /clubhouse-preview/course-history (EAR-C71). Built by the same shape
 * the live page uses (`toCourseHistory`), so a floor or a label that changes there changes here.
 */
const PARS = [4, 5, 3, 4, 4, 3, 5, 4, 4, 4, 4, 3, 5, 4, 4, 3, 4, 5] as const;
const YARDS = [402, 531, 178, 415, 388, 196, 548, 421, 377, 409, 436, 164, 522, 398, 445, 187, 391, 539] as const;

/** Each round's strokes over or under par, hole by hole. */
const CARDS: readonly { date: string; tees: string; type: string; notes: string | null; over: readonly number[] }[] = [
  { date: '2026-10-24', tees: 'Blue', type: 'tournament', notes: 'Wind was in on 7. Lay back of the creek and trust the wedge.', over: [0, -1, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, -1, 0, 1, 0, 0, 0] },
  { date: '2026-10-03', tees: 'Blue', type: 'practice', notes: null, over: [0, 0, 1, 1, 0, 0, 1, 0, -1, 0, 1, 0, 0, 0, 1, 0, 0, 0] },
  { date: '2026-09-12', tees: 'Blue', type: 'qualifier', notes: null, over: [1, -1, 0, 0, 0, 1, 1, 0, 0, 0, 2, 0, -1, 0, 1, 0, 0, -1] },
  { date: '2026-04-18', tees: 'White', type: 'practice', notes: null, over: [0, -1, 0, 0, -1, 0, 0, 1, 0, 0, 1, 0, -1, 0, 0, 0, 0, -1] },
  { date: '2026-03-14', tees: 'Blue', type: 'practice', notes: null, over: [1, 0, 0, 1, 0, 0, 2, 0, 0, 1, 1, 0, 0, 0, 1, 1, 0, 0] },
  { date: '2025-10-11', tees: 'Blue', type: 'tournament', notes: null, over: [0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0] },
];

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

/** `read`: the holes loaded, their read failed, or no round here has hole scores. */
function build(name: string, take: number, who: string | null, read: 'holes' | 'failed' | 'none' = 'holes'): ChCourseHistory {
  const cards = CARDS.slice(0, take);
  const holes = new Map<string, ChPlayHole[]>();
  const list = cards.map((c, r): ChCourseListRow => {
    const id = `preview-course-round-${r + 1}`;
    const card = PARS.map((par, i): ChPlayHole => {
      const over = c.over[i] ?? 0;
      return { n: i + 1, par, score: par + over, putts: over < 0 ? 1 : 2, gir: over <= 0, fairway: par === 3 ? null : (i + r) % 3 !== 0, yards: YARDS[i] };
    });
    holes.set(id, card);
    const scores = card.map((h) => h.score ?? 0);
    return {
      id, course_id: null, course_name: name, course_city: 'Raleigh', course_state: 'NC', tee_id: null, tees_played: c.tees,
      round_date: c.date, round_type: c.type, holes_played: 18, total_score: sum(scores), score_to_par: sum(c.over),
      front_nine: sum(scores.slice(0, 9)), back_nine: sum(scores.slice(9)), total_putts: sum(card.map((h) => h.putts ?? 0)),
      total_gir: card.filter((h) => h.gir).length, total_gir_possible: 18,
      total_fairways_hit: card.filter((h) => h.fairway).length, total_fairways: card.filter((h) => h.fairway !== null).length, notes: c.notes,
    };
  });
  const res = toCourseHistory({ rawKey: `n-${encodeURIComponent(name.toLowerCase())}`, list, holes: read === 'failed' ? null : read === 'none' ? new Map() : holes, library: null, coachNote: null, window: 'all', seasonStart: '2026-08-01', who });
  if (res.kind !== 'ok') throw new Error(`Preview course history: ${res.kind}`);
  return res.data;
}

export const PREVIEW_COURSE_HISTORY = build('Pine Hollow Golf Club', CARDS.length, null);
export const PREVIEW_COURSE_HISTORY_COACH = build('Pine Hollow Golf Club', CARDS.length, 'Jonah');
/** One round here: every average is still under its floor. */
export const PREVIEW_COURSE_HISTORY_ONE = build('Pine Hollow Golf Club', 1, null);
export const PREVIEW_COURSE_HISTORY_LONG = build('The Country Club at Old Pine Hollow Lakes, Championship Course', CARDS.length, null);
/** The rounds loaded and their holes didn't, and rounds posted as totals only: both CH-11333, in different words. */
export const PREVIEW_COURSE_HISTORY_HOLES_FAILED = build('Pine Hollow Golf Club', CARDS.length, null, 'failed');
export const PREVIEW_COURSE_HISTORY_FEW_HOLES = build('Pine Hollow Golf Club', CARDS.length, null, 'none');
