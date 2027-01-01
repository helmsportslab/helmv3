import { seasonFrom, toLibraryRound, type ChLibraryRound, type ChRoundListRow, type ChRoundsLibrary, type ChUnfinishedRound } from '../data/rounds-shape';
import type { ChRoundsExtras } from '../data/rounds-story';

/** Rounds sample data: design/handoff/rounds-data.js (Jonah Okafor, Fall 2026; today is 14 October). */

export const PREVIEW_ROUNDS_TODAY = '2026-10-14';

// [date, course, tees, type, score, par, putts, fairways hit/of, greens, out]
const SAMPLE: Array<[string, string, string, string, number, number, number, [number, number], number, number]> = [
  ['2026-09-26', 'Finley GC', 'Blue', 'qualifier', 72, 72, 30, [9, 14], 12, 35],
  ['2026-09-22', 'Finley GC', 'Blue', 'qualifier', 76, 72, 33, [7, 14], 10, 39],
  ['2026-09-18', 'Hope Valley CC', 'Blue', 'practice', 71, 70, 29, [10, 14], 12, 36],
  ['2026-09-12', 'Hope Valley CC', 'Blue', 'tournament', 74, 70, 31, [8, 14], 11, 37],
  ['2026-09-05', 'Finley GC', 'Blue', 'practice', 75, 72, 32, [8, 14], 10, 38],
  ['2026-08-30', 'Old Chatham GC', 'White', 'practice', 73, 72, 31, [9, 14], 11, 37],
  ['2026-08-24', 'Finley GC', 'Blue', 'practice', 77, 72, 34, [6, 14], 9, 38],
  // The board's Aug 18 round is a 75; here it is a 69 on Championship tees, so the preview shows an under-par round and a tee with no colour.
  ['2026-08-18', 'Carolina GC', 'Championship', 'qualifier', 69, 72, 27, [11, 14], 14, 34],
];

/** A round id in the shape the database uses (the review route matches a UUID). */
export const previewRoundId = (n: number) => `a0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

export function previewRow(i: number, [date, course, tees, type, score, par, putts, fir, gir, out]: (typeof SAMPLE)[number]): ChRoundListRow {
  return {
    id: previewRoundId(i + 1),
    course_name: course,
    tees_played: tees,
    round_date: date,
    round_type: type,
    total_score: score,
    score_to_par: score - par,
    front_nine: out,
    back_nine: score - out,
    holes_played: 18,
    total_putts: putts,
    total_gir: gir,
    total_gir_possible: 18,
    total_fairways_hit: fir[0],
    total_fairways: fir[1],
  };
}

const LIST: ChLibraryRound[] = SAMPLE.map((s, i) => toLibraryRound(previewRow(i, s))).filter((r): r is ChLibraryRound => r != null);
// A 9-hole practice loop: listed, but it sets no season figure (full 18 only).
const NINE = toLibraryRound({
  ...previewRow(20, ['2026-09-09', 'Finley GC', 'Blue', 'practice', 38, 36, 16, [4, 7], 5, 38]),
  id: previewRoundId(21),
  holes_played: 9,
  back_nine: null,
  total_gir_possible: 9,
});
const WITH_NINE = [...LIST.slice(0, 4), ...(NINE ? [NINE] : []), ...LIST.slice(4)];

// The in-progress round on the board: Finley GC, Blue, practice, holes 1–3 scored (4, 6, 3 on par 4, 5, 3).
// Ids are uuids, since the library draws Continue only for an address the shell lists as rebuilt (nav.rebuiltHref).
export const PREVIEW_UNFINISHED: ChUnfinishedRound = {
  id: previewRoundId(31),
  course: 'Finley GC',
  tee: 'Blue tees',
  teeColor: 'blue',
  type: 'practice',
  holes: 18,
  date: PREVIEW_ROUNDS_TODAY,
  played: [
    { n: 1, score: 4, par: 4 },
    { n: 2, score: 6, par: 5 },
    { n: 3, score: 3, par: 3 },
  ],
  toParThru: 1,
  nextHole: 4,
  readyToSubmit: false,
};

/** Holes by result that add up to each round's score to par, and the event of each qualifier and tournament. */
const extrasFor = (list: ChLibraryRound[]): ChRoundsExtras => ({
  holes: Object.fromEntries(
    list
      .filter((r) => r.holes === 18 && r.toPar != null)
      .map((r, i) => {
        const birdies = 2 + (i % 2);
        const doubles = r.toPar! >= 4 ? 1 : 0;
        const bogeys = Math.max(0, r.toPar! + birdies - 2 * doubles);
        const under = Math.max(0, -(r.toPar! + birdies - 2 * doubles));
        return [r.id, { birdies: birdies + under, doubles, bogeys, pars: 18 - birdies - under - doubles - bogeys }];
      }),
  ),
  events: Object.fromEntries(list.filter((r) => r.type === 'qualifier' || r.type === 'tournament').map((r, i) => [r.id, r.type === 'tournament' ? { name: 'Hope Valley Invitational', round: 1 } : { name: 'Fall qualifying', round: i + 1 }])),
});

const lib = (list: ChLibraryRound[], unfinished: ChUnfinishedRound[], over: Partial<ChRoundsLibrary> = {}): ChRoundsLibrary => ({
  todayIso: PREVIEW_ROUNDS_TODAY,
  rounds: { list, error: false },
  season: seasonFrom(list, '2026-08-01'),
  unfinished: { list: unfinished, error: false },
  extras: extrasFor(list),
  ...over,
});

export const PREVIEW_ROUNDS = lib(WITH_NINE, [PREVIEW_UNFINISHED]);
export const PREVIEW_ROUNDS_IDLE = lib(WITH_NINE, []);
export const PREVIEW_ROUNDS_EMPTY = lib([], []);
/** Only a 9-hole round: listed, with the season card's empty state. */
export const PREVIEW_ROUNDS_NO_SEASON = lib(NINE ? [NINE] : [], []);
export const PREVIEW_ROUNDS_FAILED = lib([], [PREVIEW_UNFINISHED], { rounds: { list: [], error: true } });
export const PREVIEW_ROUNDS_UNFINISHED_FAILED = lib(WITH_NINE, [], { unfinished: { list: [], error: true } });
/** Three unfinished rounds, the oldest with every hole scored (ready to submit). */
export const PREVIEW_ROUNDS_MANY = lib(WITH_NINE, [
  PREVIEW_UNFINISHED,
  { ...PREVIEW_UNFINISHED, id: previewRoundId(32), course: 'Hope Valley CC', date: '2026-10-02', played: [], toParThru: null, nextHole: 1 },
  {
    ...PREVIEW_UNFINISHED,
    id: previewRoundId(33),
    course: 'Governors Club',
    date: '2026-09-29',
    played: Array.from({ length: 18 }, (_, i) => ({ n: i + 1, score: 4, par: 4 })),
    toParThru: 0,
    nextHole: null,
    readyToSubmit: true,
  },
]);

/** The posted rounds loaded, then a refresh failed: `PreviewRounds` hands the page this one second (CH-11213). */
export const PREVIEW_ROUNDS_REFRESH_FAILED = lib([], [], { rounds: { list: [], error: true } });
/** Two completed rounds with no score, which no row can draw (CH-11315). */
export const PREVIEW_ROUNDS_UNSCORED = lib(WITH_NINE, [], { rounds: { list: WITH_NINE, error: false, unscored: 2 } });
/** The open round's holes didn't load (CH-11214). */
const HOLES_FAILED: ChUnfinishedRound = { ...PREVIEW_UNFINISHED, played: [], toParThru: null, holesError: true };
export const PREVIEW_ROUNDS_HOLES_FAILED = lib(WITH_NINE, [HOLES_FAILED]);
/** Every hole scored while the posted rounds couldn't be checked, so Post round is not offered (CH-11215). */
const UNCHECKED: ChUnfinishedRound = { ...PREVIEW_ROUNDS_MANY.unfinished.list[2]!, readyToSubmit: false, submitUnchecked: true };
export const PREVIEW_ROUNDS_UNCHECKED = lib(WITH_NINE, [UNCHECKED]);
/** Several unfinished rounds, one with each of those failures. */
export const PREVIEW_ROUNDS_MANY_FAILED = lib(WITH_NINE, [PREVIEW_UNFINISHED, { ...HOLES_FAILED, id: previewRoundId(32), course: 'Hope Valley CC', date: '2026-10-02' }, UNCHECKED]);
