/**
 * Stats preview fixtures: the handoff's sample team and Jonah's profile
 * (design/handoff/stats*.jsx), shaped as the real loaders' output. The
 * GolfStats object starts from the real calculator's empty result, so the
 * shape can't drift from production.
 */
import { focusLoopOf, type ChFocusLoopRow, type ChFocusPost } from '../data/focus-loop-shape';
import type { ChViewer as ChFocusViewer } from '../data/coachhelm-voice';
import { calculateStatsFromShots, type GolfStats } from '@/lib/utils/golf-stats-calculator-shots';
import type { ChTeamStats } from '../data/stats-team';
import type { ChPlayerProfile } from '../data/stats-player';
import type { ChStatsReads } from '../data/stats-reads';
import type { ChPlayerSeason } from '../data/season';
import type { ChWindowSeason } from '../data/stats-weight';
import { filterFor, type ChFilter, type ChFilterOptions, type ChPickRound, type ChRoundKind } from '../data/stats-filter';
import { PREVIEW_TEAM_SG, previewSgRow } from './fixtures-team-sg';

const WEEKS = ['Aug 30', 'Sep 6', 'Sep 13', 'Sep 20', 'Sep 27', 'Oct 4', 'Oct 12'];
const P = [
  // Theo is the cast's freshman on four rounds: his line sits where the shared table (fixtures-team-sg.ts) puts him.
  ['theo', 'Theo Marchetti', [78, 77, 77, 76, 76, 77, 76], [-2.8, -2.7, -2.5, -2.4, -2.3, -2.2, -2.2]],
  ['sofia', 'Sofia Alvarez', [72, 72, 71, 72, 71, 71, 71], [0.9, 1.0, 1.0, 1.1, 1.2, 1.2, 1.2]],
  ['ava', 'Ava Lindqvist', [73, 74, 72, 72, 72, 73, 72], [0.4, 0.3, 0.5, 0.6, 0.5, 0.6, 0.6]],
  ['jonah', 'Jonah Okafor', [72, 72, 73, 74, 75, 74, 75], [0.8, 0.5, 0.2, -0.3, -0.6, -0.8, -0.9]],
  ['eli', 'Eli Brandt', [74, 75, 74, 75, 75, 74, 75], [-0.2, -0.3, -0.4, -0.4, -0.5, -0.5, -0.5]],
  ['priya', 'Priya Natarajan', [78, 77, 77, 76, 75, 75, 74], [-2.9, -2.5, -2.1, -1.8, -1.5, -1.3, -1.2]],
] as const;

/** Each player's window means (what the trend's list shows and sorts by): the grid's total and scoring average. */
const MEANS: Record<(typeof P)[number][0], { sgMean: number; scoreMean: number }> = {
  theo: { sgMean: previewSgRow('theo').total as number, scoreMean: 76.4 },
  sofia: { sgMean: 1.2, scoreMean: 71.6 },
  ava: { sgMean: 0.6, scoreMean: 72.4 },
  jonah: { sgMean: -0.9, scoreMean: 74.1 },
  eli: { sgMean: -0.5, scoreMean: 74.8 },
  priya: { sgMean: -1.2, scoreMean: 75.2 },
};

/**
 * A fixture trend's newer half against its older half (A1), as the loader shapes it (`roundHalves`): the change of the halves' means,
 * and its standard error from about `perPoint` rounds behind each point on a spread of `sd` a round (the loader measures both).
 */
/** A fixture figure to two places, as the loader stores it. */
const hundredths = (v: number) => Math.round(v * 100) / 100;
const halvesOf = (xs: readonly number[], sd: number, perPoint: number) => {
  const half = Math.floor(xs.length / 2);
  const m = (a: readonly number[]) => a.reduce((t, v) => t + v, 0) / a.length;
  return { delta: hundredths(m(xs.slice(xs.length - half)) - m(xs.slice(0, half))), se: hundredths(sd * Math.sqrt(2 / (half * perPoint))) };
};
const TEAM_SG = [-1.0, -0.8, -0.6, -0.3, -0.1, 0.0, 0.0];
const TEAM_SCORE = [74.8, 74.4, 74.2, 73.9, 73.1, 73.5, 73.4];
const TEAM_DAYS = [74.8, 74.6, 74.2, 74.4, 73.9, 73.8, 73.1, 73.5, 73.6, 73.4];
const LEG_WEEKS = {
  'Off the tee': [0.1, 0.2, 0.2, 0.3, 0.3, 0.4, 0.4],
  Approach: [-1.2, -1.1, -1.0, -0.9, -0.9, -0.8, -0.8],
  'Around green': [0.0, -0.1, 0.1, 0.0, 0.1, 0.1, 0.1],
  Putting: [0.1, 0.2, 0.1, 0.3, 0.2, 0.3, 0.3],
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** 'Sep 27' as the season's calendar date. */
const isoDay = (label: string) => {
  const [m, d] = label.split(' ') as [string, string];
  return `2026-${String(MONTHS.indexOf(m) + 1).padStart(2, '0')}-${d.padStart(2, '0')}`;
};

/** What the filter sheet can list, from rounds shaped like the fixtures' (newest first). */
function optionsFrom(rounds: ChPickRound[]): ChFilterOptions {
  const counts = new Map<string, number>();
  for (const r of rounds) if (r.course) counts.set(r.course, (counts.get(r.course) ?? 0) + 1);
  return {
    rounds,
    total: rounds.length,
    courses: [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
    seasonStart: '2026-08-01',
  };
}

const TEAM_KINDS: ChRoundKind[] = ['tournament', 'practice', 'qualifier', 'tournament', 'practice'];
const TEAM_COURSES = ['Finley GC', 'Oakmont CC', 'Pine Needles'];
/** Each player's last three weekly rounds, newest first, so the sheet has a real list to pick from. */
const TEAM_PICK_ROUNDS: ChPickRound[] = P.flatMap(([id, name, scores], pi) =>
  [6, 5, 4].map((w, j) => ({
    id: `${id}-${w}`,
    date: isoDay(WEEKS[w] as string),
    // A few nine-hole rounds, so the sheet's list shows how they read.
    holes: (pi * 3 + j) % 7 === 3 ? 9 : 18,
    kind: TEAM_KINDS[(pi * 3 + j) % TEAM_KINDS.length] ?? null,
    course: TEAM_COURSES[(pi + j) % TEAM_COURSES.length] ?? null,
    score: scores[w] as number,
    player: name,
  })),
).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.id.localeCompare(b.id)));

/** A grid row's leg samples for the ranked dot plot: `n` whole rounds with shots, each leg's own spread about 1.2 a round. */
const rankLegs = (n: number) => [1.1, 1.3, 0.9, 1.2].map((sd) => ({ n, se: hundredths(sd / Math.sqrt(n)) }));

/** A grid row's identity and strokes gained from the shared table. */
const gridSg = (id: string) => {
  const r = previewSgRow(id);
  return { id: r.cast.id, name: r.cast.name, rounds: r.rounds, legs: r.legs ?? [null, null, null, null], total: r.total };
};

export const PREVIEW_TEAM_STATS: ChTeamStats = {
  teamName: 'Varsity',
  season: 'Fall 2026',
  window: 'last10',
  last: 10,
  filter: filterFor('last10'),
  filterOptions: optionsFrom(TEAM_PICK_ROUNDS),
  activeCount: 7,
  roundCount: 64,
  roundsEffective: 64,
  figures: [
    { key: 'sg', series: [-1.0, -0.8, -0.6, -0.3, -0.1, 0.0, 0.0], label: 'Team SG per round', value: PREVIEW_TEAM_SG.total, unit: '', digits: 1, signed: true, delta: 0.4, se: 0.7, lowerIsBetter: false, context: 'vs previous 10', note: `vs Tour · ${PREVIEW_TEAM_SG.rounds} rounds with shots`, gauge: { kind: 'sg' } },
    { key: 'score', series: [74.8, 74.4, 74.2, 73.9, 73.1, 73.5, 73.4], label: 'Scoring average', value: 73.6, unit: '', digits: 1, delta: -0.9, se: 0.76, lowerIsBetter: true, context: 'vs previous 10', gauge: { kind: 'par', toPar: 1.6 } },
    { key: 'gir', series: [56, 57, 59, 60, 60, 62, 63], label: 'Greens in regulation', value: 61, unit: '%', digits: 0, delta: 3, se: 2.4, lowerIsBetter: false, context: 'Tour averages 66%', gauge: { kind: 'rate', ref: 66 } },
    { key: 'putts', series: [31.2, 30.9, 30.8, 30.5, 30.4, 30.1, 30.4], label: 'Putts per round', value: 30.4, unit: '', digits: 1, delta: 0.3, se: 0.42, lowerIsBetter: true, context: 'vs previous 10', gauge: { kind: 'putts' } },
    { key: 'scramble', series: [44, 46, 49, 50, 52, 54, 53], label: 'Scrambling', value: 52, unit: '%', digits: 0, delta: 4, se: 5.6, lowerIsBetter: false, context: 'vs previous 10', gauge: { kind: 'rate' } },
    { key: 'birdies', series: [2.1, 2.3, 2.3, 2.5, 2.6, 2.8, 2.7], label: 'Birdies per round', value: 2.6, unit: '', digits: 1, delta: 0.2, se: 0.25, lowerIsBetter: false, context: 'Eagles not counted', gauge: { kind: 'holes' } },
  ],
  weeks: WEEKS,
  days: ['Aug 30', 'Sep 3', 'Sep 9', 'Sep 14', 'Sep 20', 'Sep 25', 'Sep 29', 'Oct 4', 'Oct 8', 'Oct 12'].map((label, i) => ({ label, score: TEAM_DAYS[i]!, toPar: Math.round((TEAM_DAYS[i]! - 72) * 10) / 10 })),
  // About six rounds a round day, nine a week (64 rounds), on the team's own spread: scoring's halves clear their standard error.
  daysHalves: halvesOf(TEAM_DAYS, 3.4, 6.4),
  team: { sg: [...TEAM_SG], score: [...TEAM_SCORE], sgMean: PREVIEW_TEAM_SG.total, scoreMean: 73.6, parMean: 72, sgHalves: halvesOf(TEAM_SG, 3.8, 9), scoreHalves: halvesOf(TEAM_SCORE, 3.4, 9) },
  // A player plays about one and a half rounds a week: no player's halves clear one round's spread over seven weeks.
  players: P.map(([id, name, score, sg]) => ({ id, name, first: name.split(' ')[0]!, score: [...score], sg: [...sg], ...MEANS[id], sgHalves: halvesOf(sg, 3.8, 1.5), scoreHalves: halvesOf(score, 3.6, 1.5) })),
  legWeeks: LEG_WEEKS,
  legHalves: Object.fromEntries(Object.entries(LEG_WEEKS).map(([leg, weeks]) => [leg, halvesOf(weeks, 1.2, 9)])),
  // Each player's legs and total are the shared table's (fixtures-team-sg.ts), so the Team board and the Player file print the same.
  grid: [
    { ...gridSg('theo'), change: null, avg: 76.4, spread: { sg: { n: 4, se: 1.9 }, legs: rankLegs(4), score: { n: 4, se: 1.8 } } },
    { ...gridSg('sofia'), change: 0.3, avg: 71.6, spread: { sg: { n: 10, se: 0.66 }, legs: rankLegs(10), score: { n: 10, se: 0.8 } } },
    { ...gridSg('ava'), change: 0.2, avg: 72.4, spread: { sg: { n: 10, se: 0.6 }, legs: rankLegs(10), score: { n: 10, se: 0.9 } } },
    { ...gridSg('eli'), change: -0.3, avg: 74.8, spread: { sg: { n: 6, se: 0.82 }, legs: rankLegs(6), score: { n: 10, se: 1.0 } } },
    { ...gridSg('priya'), change: 1.7, avg: 75.2, spread: { sg: { n: 10, se: 0.7 }, legs: rankLegs(10), score: { n: 10, se: 0.95 } } },
    { ...gridSg('jonah'), change: -1.7, avg: 73.6, spread: { sg: { n: 10, se: 0.68 }, legs: rankLegs(10), score: { n: 10, se: 0.88 } } },
    { ...gridSg('sam'), change: null, avg: 76.5, spread: { sg: { n: 2, se: 2.69 }, legs: rankLegs(2), score: { n: 2, se: 2.55 } } },
  ],
  legTotals: [...PREVIEW_TEAM_SG.legs],
  putting: {
    putts: 220 + 211,
    bands: [
      { label: '0–3 ft', made: 118, attempts: 122, bench: null },
      { label: '3–5 ft', made: 64, attempts: 92, bench: 88.03 },
      { label: '5–10 ft', made: 30, attempts: 71, bench: 56.64 },
      { label: '10–15 ft', made: 14, attempts: 80, bench: 30.82 },
      { label: '15–25 ft', made: 4, attempts: 58, bench: 16.35 },
      { label: '25+ ft', made: 1, attempts: 40, bench: 5.47 },
    ],
  },
  bests: [
    { label: 'Low round', playerId: 'theo', name: 'Theo Marchetti', value: '69 (−3)', meta: 'Pine Needles · Oct 11', under: true, roundId: 'round-low' },
    { label: 'Most birdies', playerId: 'sofia', name: 'Sofia Alvarez', value: '6', meta: 'Finley GC · Sep 27' },
    { label: 'Best SG round', playerId: 'theo', name: 'Theo Marchetti', value: '+4.1', meta: 'Oakmont CC · Oct 12' },
    { label: 'Longest putt made', playerId: 'ava', name: 'Ava Lindqvist', value: '42 ft', meta: 'Finley GC · Oct 8' },
    { label: 'Most improved', playerId: 'priya', name: 'Priya Natarajan', value: '−4.0', meta: 'To par per 18, first five rounds to latest five' },
  ],
  tour: 'pga',
  sgChange: { delta: 0.4, context: 'vs previous 10', se: 0.7 },
  sgRounds: PREVIEW_TEAM_SG.rounds,
  roundsError: false,
  cacheError: false,
  puttsError: false,
  longestError: false,
};

// The profile's pooled rate, detail counts and comparison all describe the same window.
const GIR_PERCENT = (77 / 164) * 100;
const SCRAMBLE_MADE = 33;
const SCRAMBLE_ATTEMPTS = 71;
const SCRAMBLE_PERCENT = (SCRAMBLE_MADE / SCRAMBLE_ATTEMPTS) * 100;

function jonahStats(): GolfStats {
  const s = calculateStatsFromShots([], [], []);
  const dist = (eagle: number, birdie: number, par: number, bogey: number, doublePlus: number, total: number, avgToPar: number) => ({ eagle, birdie, par, bogey, doublePlus, total, avgToPar });
  return {
    ...s,
    roundsPlayed: 10,
    holesPlayed: 180,
    scoringAverage: JONAH_AVG,
    scoringAverage18: JONAH_AVG,
    eaglesPerRound: 1 / 10,
    birdiesPerRound: 1.9,
    parsPerRound: 100 / 10,
    bogeysPerRound: 4.8,
    doublePlusPerRound: 1.2,
    scoringByPar: { par3: dist(0, 4, 22, 10, 4, 40, 0.3), par4: dist(0, 9, 60, 30, 7, 106, 0.32), par5: dist(1, 6, 16, 8, 3, 34, -0.07) },
    fairwayOpportunities: 118,
    fairwayPercentage: (74 / 118) * 100,
    fairwayPctPar4: 65,
    fairwayPctPar5: 58,
    missLeftPct: 20,
    missRightPct: 17,
    drivingDistanceDriverOnly: 266,
    drivingDistanceNonDriverOnly: 238,
    penaltiesPerRound: 0.6,
    teePenaltiesPerRound: 0.3,
    girOpportunities: 164,
    girPercentage: GIR_PERCENT,
    // No hit counts are supplied for these examples. Omit impossible whole-shot rates.
    girPct50_75: null,
    girPct75_100: null,
    girPct100_125: 57,
    girPct125_150: 44,
    girPct150_175: null,
    girPct175_200: null,
    girPct200_225: 15,
    girPct200Plus: null,
    girPctFromFairway: null,
    girPctFromRough: 35,
    girPctFromSand: 18,
    approachProximityAvg: 35,
    approachProx30_75: 19,
    approachProx75_100: 22,
    approachProx100_125: 29,
    approachProx125_150: 33,
    approachProx150_175: 37,
    approachProx175_200: 46,
    approachProx200_225: 56,
    approachProx200Plus: 56,
    approachMissTotal: 87,
    approachMissShortPct: 34,
    approachMissShortLeftPct: 9,
    approachMissShortRightPct: 11,
    approachMissLeftPct: 12,
    approachMissRightPct: 14,
    approachMissLongLeftPct: 4,
    approachMissLongPct: 10,
    approachMissLongRightPct: 6,
    scrambleAttempts: SCRAMBLE_ATTEMPTS,
    scramblingPercentage: SCRAMBLE_PERCENT,
    scramblingPctFringe: 64,
    scrambleFringeAttempts: 18,
    scramblingPctFairway: 56,
    scrambleFairwayAttempts: 14,
    scramblingPctRough: 36,
    scrambleRoughAttempts: 27,
    scramblingPctSand: 33,
    scrambleSandAttempts: 12,
    scramblingPct0_10: 60,
    scramblingPct10_20: 45,
    scramblingPct20_30: 28,
    sandSavePercentage: 37,
    totalPutts: 298,
    puttsPerGir: 1.84,
    threePuttsPerRound: 0.8,
    onePuttsTotal: 54,
    firstPuttDistanceAvg: 18.5,
    puttMakePct0_3: 89,
    puttMakeCount0_3: 64,
    puttMakePct3_5: 62,
    puttMakeCount3_5: 38,
    puttMakePct5_10: 40,
    puttMakeCount5_10: 51,
    puttMakePct10_15: 20,
    puttMakeCount10_15: 40,
    puttMakePct15_20: 13,
    puttMakeCount15_20: 33,
    puttMissLeftPct: 18,
    puttMissRightPct: 22,
    puttMissShortPct: 36,
    puttMissLongPct: 12,
    puttMissLowPct: 64,
    puttMissHighPct: 36,
    approachPuttAvgLeaveByBand: { '20_30': 3.1, '30_40': 3.9, '40_plus': 5.2 },
    // The parity pass: the figures Game detail's "More detail" and the Rounds tab read.
    avgScoreToPar: 1.6,
    bestRound: 72,
    worstRound: 75,
    totalEagles: 1,
    totalBirdies: 19,
    totalPars: 100,
    totalBogeys: 48,
    totalDoublePlus: 12,
    practiceScoringAvg: 73.4,
    practiceRounds: 6,
    qualifyingScoringAvg: 74,
    qualifyingRounds: 3,
    tournamentScoringAvg: 75,
    tournamentRounds: 1,
    mostBirdiesRound: 4,
    mostBirdiesRow: 2,
    mostParsRow: 6,
    longestNo3PuttStreak: 34,
    longestHoleOut: 42,
    drivingDistanceAvg: 259,
    fairwaysHit: 74,
    fairwayPctDriver: 61,
    fairwayPctNonDriver: 71,
    missLeftPctDriver: 58,
    missRightPctDriver: 42,
    missLeftPctNonDriver: 45,
    missRightPctNonDriver: 55,
    girPerRound: 8.5,
    girTotal: 77,
    girPctPar3: 52,
    girPctPar4: 45,
    girPctPar5: 50,
    girCountFromFairway: 70,
    girCountFromRough: 52,
    girCountFromSand: 11,
    girCountByDistance: { '50_75': 10, '75_100': 17, '100_125': 23, '125_150': 32, '150_175': 27, '175_200': 14, '200_plus': 10 },
    scrambleCountByDistance: { '0_10': 28, '10_20': 25, '20_30': 18 },
    approachProximityWhenHitGreen: 28,
    approachProximityWhenMissedGreen: 52,
    approachEff30_75: { fairway: 2.3, rough: 2.6, sand: null },
    approachEff75_100: { fairway: 2.5, rough: 2.8, sand: 3.1 },
    approachEff100_125: { fairway: 2.7, rough: 3.0, sand: null },
    approachEff125_150: { fairway: 2.9, rough: 3.2, sand: null },
    approachEff150_175: { fairway: 3.0, rough: 3.3, sand: null },
    approachEff175_200: { fairway: 3.2, rough: 3.5, sand: null },
    approachEff200_225: { fairway: 3.4, rough: null, sand: null },
    approachEff225Plus: { fairway: null, rough: null, sand: null },
    approachMissByBand: {
      '75_100': { short: 30, long: 10, left: 30, right: 30, total: 10 },
      '125_150': { short: 38, long: 12, left: 25, right: 25, total: 16 },
      '150_175': { short: 41, long: 9, left: 27, right: 23, total: 22 },
      '175_200': { short: 46, long: 8, left: 23, right: 23, total: 13 },
    },
    scramblesMade: SCRAMBLE_MADE,
    sandSaveAttempts: 11,
    sandSavesMade: 4,
    scramblingByMissDirection: {
      short: { attempts: 30, made: 12, pct: 40, shareOfMisses: 42 },
      long: { attempts: 9, made: 4, pct: 44, shareOfMisses: 13 },
      left: { attempts: 20, made: 10, pct: 50, shareOfMisses: 28 },
      right: { attempts: 18, made: 9, pct: 50, shareOfMisses: 25 },
    },
    atgEfficiencyAvg: 2.4,
    atgEfficiency0_10: 2.2,
    atgEfficiency10_20: 2.5,
    atgEfficiency20_30: 2.7,
    atgEffFairway: 2.3,
    atgEffRough: 2.6,
    atgEffSand: 2.8,
    atgEffByDistanceLie: {
      '0_10': { fairway: 2.1, rough: 2.3, sand: 2.6 },
      '10_20': { fairway: 2.4, rough: 2.6, sand: 2.8 },
      '20_30': { fairway: 2.6, rough: 2.8, sand: null },
    },
    atgProximityAvg: 6.5,
    atgProximityByLie: { fairway: 5.2, rough: 7.4, sand: 9.1 },
    puttsPerRound: 29.8,
    puttsPerHole: 1.66,
    approachPuttAvgLeave: 1.1,
    puttMakePct20_25: 9,
    puttMakePct25_30: 6,
    puttMakePct30_35: 4,
    puttMakePct35Plus: 3,
    firstPuttDistanceByBand: { '0_3': 10, '3_5': 12, '5_10': 25, '10_15': 20, '15_20': 14, '20_25': 8, '25_30': 5, '30_35': 3, '35_plus': 3 },
    puttEff0_5: 1.12,
    puttEff5_10: 1.6,
    puttEff10_15: 1.85,
    puttEff15_20: 1.94,
    puttEff20_25: 2.0,
    puttEff25_30: 2.05,
    puttEff30_35: 2.1,
    puttEff35Plus: 2.2,
    puttProximity0_5: 1.6,
    puttProximity5_10: 2.2,
    puttProximity10_15: 2.9,
    puttProximity15_20: 3.4,
    puttProximity20Plus: 4.6,
    puttingByBreak: {
      left_to_right: breakStats(96, 20, 0.36, 0.44, 0.2, [0.9, 0.6, 0.38, 0.22, 0.14, 0.08, 0.05, 0.04, 0.02], [20, 14, 18, 14, 10, 8, 6, 4, 2]),
      straight: breakStats(110, 28, 0.4, 0.4, 0.2, [0.95, 0.66, 0.44, 0.24, 0.13, 0.1, 0.06, 0.04, 0.03], [26, 16, 22, 16, 12, 8, 6, 3, 1]),
      right_to_left: breakStats(84, 18, 0.34, 0.46, 0.2, [0.88, 0.58, 0.36, 0.2, 0.12, 0.07, 0.04, 0.03, 0.02], [18, 10, 14, 12, 14, 6, 6, 3, 1]),
      multiple: breakStats(8, 6, 0.3, 0.3, 0.4, [0.9, 0.5, 0.3, 0.2, 0.1, 0.05, 0.03, 0.02, 0.01], [2, 1, 1, 1, 1, 1, 1, 0, 0]),
    },
  };
}

/** A break's putting stats from make rates and counts by the nine distance bands (fixture only). */
function breakStats(total: number, _: number, missShort: number, missLow: number, missHigh: number, rates: number[], counts: number[]): GolfStats['puttingByBreak']['straight'] {
  const pick = (i: number) => (counts[i] ? Math.round(rates[i]! * 100) : null);
  const made = counts.reduce((a, c, i) => a + c * rates[i]!, 0);
  return {
    totalPutts: total,
    makePct0_3: pick(0),
    makePct3_5: pick(1),
    makePct5_10: pick(2),
    makePct10_15: pick(3),
    makePct15_20: pick(4),
    makePct20_25: pick(5),
    makePct25_30: pick(6),
    makePct30_35: pick(7),
    makePct35Plus: pick(8),
    count0_3: counts[0]!,
    count3_5: counts[1]!,
    count5_10: counts[2]!,
    count10_15: counts[3]!,
    count15_20: counts[4]!,
    count20_25: counts[5]!,
    count25_30: counts[6]!,
    count30_35: counts[7]!,
    count35Plus: counts[8]!,
    overallMakePct: Math.round((made / counts.reduce((a, b) => a + b, 0)) * 100),
    missShortPct: Math.round(missShort * 100),
    missLowPct: Math.round(missLow * 100),
    missHighPct: Math.round(missHigh * 100),
  };
}

const season = (avg: number, trend: number[], sg: number | null, rounds: number, status: ChPlayerSeason['status']): ChPlayerSeason => ({
  rounds,
  avg,
  toPar: avg - 72,
  trend,
  formChange: status === 'slipping' ? 2.1 : null,
  sgPerRound: sg,
  sgRounds: rounds,
  sgLegs: { tee: 0.3, approach: -1.2, around: -0.1, putting: 0.2 },
  status,
  recent: [],
  lastRoundDate: '2026-10-12',
});

const JONAH_ROUNDS = [
  ['Oakmont CC', 'Oct 12', 74, 2, '10/18', 28, -1.1],
  ['Pine Needles', 'Oct 8', 75, 3, '11/18', 31, -1.6],
  ['Finley GC', 'Oct 4', 75, 3, '12/18', 29, -1.2],
  ['Finley GC', 'Sep 27', 75, 3, '13/18', 32, -1.4],
  ['Lonnie Poole GC', 'Sep 23', 73, 1, '14/18', 30, -0.2],
  ['Finley GC', 'Sep 20', 74, 2, '15/18', 28, -0.8],
  ['Finley GC', 'Sep 13', 73, 1, '10/18', 31, 0.1],
  ['Pinehurst No. 8', 'Sep 9', 72, 0, '11/18', 29, 0.6],
  ['Finley GC', 'Sep 6', 72, 0, '12/18', 30, 0.5],
  ['Finley GC', 'Aug 30', 73, 1, '13/18', 30, 0.2],
] as const;

/**
 * Jonah's Last 10, oldest first, and their average: the headline, the chart and Game detail all read these rounds
 * (P005-D2: the hero said 74.1 while Game detail and the chart said 73.6).
 */
const JONAH_SCORES = JONAH_ROUNDS.map((r) => r[2] as number).reverse();
const JONAH_AVG = Math.round((JONAH_SCORES.reduce((a, b) => a + b, 0) / JONAH_SCORES.length) * 10) / 10;

/** Jonah's rounds as the sheet lists them (his kinds run newest first). */
const JONAH_KINDS = ['practice', 'qualifier', 'practice', 'tournament', 'practice', 'practice', 'qualifier', 'practice', 'practice', 'qualifier'] as const;
const JONAH_PICK_ROUNDS: ChPickRound[] = JONAH_ROUNDS.map(([course, date, score], i) => ({ id: `j${i}`, date: isoDay(date), kind: JONAH_KINDS[i] ?? null, course, holes: 18, score, player: null }));

/** A season summary as the profile's window summary: every round is 18 holes, so the whole-round counts are the round counts. */
const windowSeason = (s: ChPlayerSeason): ChWindowSeason => ({ ...s, effRounds: s.rounds, effSgRounds: s.sgRounds, holeRounds: s.rounds });

export const PREVIEW_PLAYER: ChPlayerProfile = {
  synthetic: true,
  viewer: 'coach',
  window: 'last10',
  last: 10,
  filter: filterFor('last10'),
  filterOptions: optionsFrom(JONAH_PICK_ROUNDS),
  id: 'jonah',
  name: 'Jonah Okafor',
  firstName: 'Jonah',
  classYear: 'Sophomore',
  gradYear: 2029,
  hometown: 'Charlotte, NC',
  status: 'active',
  handicap: 3.9,
  season: season(74.1, [72, 72, 73, 74, 75, 74, 75], -0.9, 21, 'slipping'),
  win: windowSeason(season(JONAH_AVG, JONAH_SCORES.slice(-7), -0.9, 10, 'slipping')),
  teamAvg: 72.8,
  tour: 'pga',
  sgChange: { delta: -1.3, context: 'vs previous 10', se: 1.7 },
  puttBands: [
    { label: '0–3 ft', made: 57, attempts: 64, bench: null },
    { label: '3–5 ft', made: 24, attempts: 38, bench: 88.03 },
    { label: '5–10 ft', made: 20, attempts: 51, bench: 56.64 },
    { label: '10–15 ft', made: 8, attempts: 40, bench: 30.82 },
    { label: '15–25 ft', made: 5, attempts: 46, bench: 16.35 },
    { label: '25+ ft', made: 1, attempts: 34, bench: 5.47 },
  ],
  extra: {
    bests9: null,
    nineRounds: 0,
    bests: {
      score: { value: 72, date: 'Sep 9', course: 'Pinehurst No. 8' },
      toPar: { value: 0, date: 'Sep 9', course: 'Pinehurst No. 8' },
      gir: { value: 83.3, date: 'Sep 23', course: 'Lonnie Poole GC' },
      putts: { value: 28, date: 'Oct 12', course: 'Oakmont CC' },
    },
    series: {
      score: [...JONAH_ROUNDS].reverse().map((r) => ({ label: r[1], value: r[2] })),
      gir: [...JONAH_ROUNDS].reverse().map((r) => ({ label: r[1], value: Math.round((Number(r[4].split('/')[0]) / 18) * 1000) / 10 })),
      fairway: [...JONAH_ROUNDS].reverse().map((r, i) => ({ label: r[1], value: [57, 64, 71, 50, 64, 57, 71, 64, 57, 64][i]! })),
      putts: [...JONAH_ROUNDS].reverse().map((r) => ({ label: r[1], value: r[5] })),
    },
    compare: {
      lastRounds: 10,
      previousRounds: 10,
      lastHoleRounds: 10,
      previousHoleRounds: 10,
      rows: [
        { label: 'Scoring avg', last: 73.6, previous: 72.9, unit: '', digits: 1, lowerIsBetter: true, se: 1.6 },
        { label: 'Greens in regulation', last: GIR_PERCENT, previous: 52.8, unit: '%', digits: 1, lowerIsBetter: false, se: 5.4 },
        { label: 'Fairways hit', last: 62.7, previous: 61.1, unit: '%', digits: 1, lowerIsBetter: false, se: 6.0 },
        { label: 'Putts per round', last: 29.8, previous: 30.6, unit: '', digits: 1, lowerIsBetter: true, se: 0.7 },
      ],
    },
    sgCompare: {
      last: { total: -0.9, tee: 0.3, approach: -1.2, around: -0.1, putting: 0.2, rounds: 10 },
      previous: { total: -0.6, tee: 0.1, approach: -0.7, around: -0.2, putting: 0.2, rounds: 10 },
    },
    // Jonah's ten rounds by kind, from JONAH_ROUNDS and the kinds on `rounds` below.
    byType: [
      { type: 'tournament', rounds: 1, avg: 75, toPar: 3, sg: -1.4, sgRounds: 1, gir: { made: 13, of: 18 }, fairways: null, scrambling: null, putts: 32, puttRounds: 1 },
      { type: 'qualifier', rounds: 3, avg: 73.7, toPar: 1.7, sg: -0.4, sgRounds: 3, gir: null, fairways: null, scrambling: null, putts: 30.7, puttRounds: 3 },
      { type: 'practice', rounds: 6, avg: 73.3, toPar: 1.3, sg: -0.4, sgRounds: 6, gir: null, fairways: null, scrambling: null, putts: 29.3, puttRounds: 6 },
    ],
    holeSplits: { birdieConversion: { made: 18, of: 77 }, parOrBetter: { made: 120, of: 180 }, bounceBack: { made: 6, of: 54 }, rounds: 10 },
    pressure: { gap: 0.8, pressureRounds: 4, practiceRounds: 6 },
    opening: { delta: 0.3, rounds: 10 },
    toughest: {
      holes: [
        { hole: 7, course: 'The Cardinal', par: 4, avgToPar: 0.9, plays: 10, doublePlus: 3 },
        { hole: 14, course: 'The Cardinal', par: 4, avgToPar: 0.7, plays: 10, doublePlus: 2 },
        { hole: 11, course: 'The Cardinal', par: 3, avgToPar: 0.6, plays: 9, doublePlus: 1 },
        { hole: 4, course: 'The Cardinal', par: 5, avgToPar: 0.4, plays: 10, doublePlus: 1 },
        { hole: 16, course: 'The Cardinal', par: 4, avgToPar: 0.4, plays: 8, doublePlus: 1 },
      ],
      belowFloor: false,
      minPlays: 3,
    },
    holesError: false,
    // Three of the twelve doubles or worse were triples or worse (the scoring mix says so on its double or worse).
    triplePlus: 3,
    approach: [
      { label: '50-125 yd', value: 26, bench: 18, shots: 55, belowFloor: false, floor: 10, greenHitPct: 62 },
      { label: '125-175 yd', value: 40, bench: 30, shots: 72, belowFloor: false, floor: 10, greenHitPct: 41 },
      { label: '175+ yd', value: null, bench: 45, shots: 7, belowFloor: true, floor: 10, greenHitPct: null },
    ],
    approachError: false,
    spray: {
      driving: {
        shots: 118,
        avgForward: 258,
        avgRemaining: 152,
        playable: 92,
        trouble: 18,
        penalty: 8,
        dominant: 'Center',
        bands: [
          { sector: 'long_left', label: 'Long Left', count: 0, pct: 0, avgForward: null, avgRemaining: null },
          { sector: 'long', label: 'Long', count: 1, pct: 0.8, avgForward: 272, avgRemaining: 120 },
          { sector: 'long_right', label: 'Long Right', count: 0, pct: 0, avgForward: null, avgRemaining: null },
          { sector: 'left', label: 'Left', count: 24, pct: 20.3, avgForward: 251, avgRemaining: 158 },
          { sector: 'center', label: 'Center', count: 71, pct: 60.2, avgForward: 262, avgRemaining: 148 },
          { sector: 'right', label: 'Right', count: 20, pct: 16.9, avgForward: 249, avgRemaining: 160 },
          { sector: 'short_left', label: 'Short Left', count: 1, pct: 0.8, avgForward: 210, avgRemaining: 190 },
          { sector: 'short', label: 'Short', count: 1, pct: 0.8, avgForward: 204, avgRemaining: 196 },
          { sector: 'short_right', label: 'Short Right', count: 0, pct: 0, avgForward: null, avgRemaining: null },
        ],
      },
      approach: {
        shots: 164,
        avgForward: 141,
        avgRemaining: 34,
        playable: 120,
        trouble: 38,
        penalty: 6,
        dominant: 'Center',
        bands: [
          { sector: 'long_left', label: 'Long Left', count: 4, pct: 2.4, avgForward: 150, avgRemaining: 22 },
          { sector: 'long', label: 'Long', count: 9, pct: 5.5, avgForward: 149, avgRemaining: 24 },
          { sector: 'long_right', label: 'Long Right', count: 5, pct: 3, avgForward: 152, avgRemaining: 25 },
          { sector: 'left', label: 'Left', count: 13, pct: 7.9, avgForward: 139, avgRemaining: 27 },
          { sector: 'center', label: 'Center', count: 77, pct: 47, avgForward: 140, avgRemaining: 29 },
          { sector: 'right', label: 'Right', count: 14, pct: 8.5, avgForward: 141, avgRemaining: 28 },
          { sector: 'short_left', label: 'Short Left', count: 10, pct: 6.1, avgForward: 137, avgRemaining: 35 },
          { sector: 'short', label: 'Short', count: 24, pct: 14.6, avgForward: 138, avgRemaining: 33 },
          { sector: 'short_right', label: 'Short Right', count: 8, pct: 4.9, avgForward: 140, avgRemaining: 34 },
        ],
      },
    },
    sprayError: false,
    puttBandsNine: [
      { label: '0–3 ft', made: 57, attempts: 64, bench: null },
      { label: '3–5 ft', made: 24, attempts: 38, bench: 88.03 },
      { label: '5–10 ft', made: 20, attempts: 51, bench: 56.64 },
      { label: '10–15 ft', made: 8, attempts: 40, bench: 30.82 },
      { label: '15–20 ft', made: 4, attempts: 33, bench: 16.35 },
      { label: '20–25 ft', made: 1, attempts: 13, bench: 16.35 },
      { label: '25–30 ft', made: 1, attempts: 16, bench: 5.47 },
      { label: '30–35 ft', made: 0, attempts: 10, bench: 5.47 },
      { label: '35+ ft', made: 0, attempts: 8, bench: 5.47 },
    ],
    puttsError: false,
    truncated: false,
  },
  // The legs add up to the round's total: approach carries the difference.
  rounds: JONAH_ROUNDS.map(([course, date, score, toPar, gir, putts, sg], i) => ({
    id: `j${i}`,
    course,
    date,
    holes: 18,
    type: (['practice', 'qualifier', 'practice', 'tournament', 'practice', 'practice', 'qualifier', 'practice', 'practice', 'qualifier'] as const)[i] ?? null,
    score,
    toPar,
    gir,
    fairwaysPct: [57, 64, 50, 71, 64, 57, 79, 50, 64, 71][i] ?? null,
    girPct: gir ? (Number(gir.split('/')[0]) / Number(gir.split('/')[1])) * 100 : null,
    scramblePct: [40, 50, 33, 60, 45, 38, 55, 42, 50, 47][i] ?? null,
    putts,
    sg,
    sgLegs: [0.2, Math.round((sg - 0.2) * 10) / 10, -0.1, 0.1] as [number, number, number, number],
  })),
  comparisons: [
    { label: 'SG total', group: 'Strokes gained', you: -0.9, team: PREVIEW_TEAM_SG.total, bench: null, unit: '', digits: 1, lowerIsBetter: false, sg: true },
    { label: 'SG off the tee', group: 'Strokes gained', you: 0.3, team: PREVIEW_TEAM_SG.legs[0], bench: null, unit: '', digits: 1, lowerIsBetter: false, sg: true },
    { label: 'SG approach', group: 'Strokes gained', you: -1.2, team: PREVIEW_TEAM_SG.legs[1], bench: null, unit: '', digits: 1, lowerIsBetter: false, sg: true },
    { label: 'SG around green', group: 'Strokes gained', you: -0.1, team: PREVIEW_TEAM_SG.legs[2], bench: null, unit: '', digits: 1, lowerIsBetter: false, sg: true },
    { label: 'SG putting', group: 'Strokes gained', you: 0.2, team: PREVIEW_TEAM_SG.legs[3], bench: null, unit: '', digits: 1, lowerIsBetter: false, sg: true },
    { label: 'Scoring avg', group: 'Scoring', you: 74.1, team: 72.8, bench: null, unit: '', digits: 1, lowerIsBetter: true },
    { label: 'Par 3 scoring', group: 'Scoring', you: 3.3, team: null, bench: 3.0, unit: '', digits: 2, lowerIsBetter: true },
    { label: 'Par 4 scoring', group: 'Scoring', you: 4.32, team: null, bench: 3.97, unit: '', digits: 2, lowerIsBetter: true },
    { label: 'Par 5 scoring', group: 'Scoring', you: 4.93, team: null, bench: 4.55, unit: '', digits: 2, lowerIsBetter: true },
    { label: 'Big numbers', group: 'Scoring', you: 6.7, team: 5.4, bench: 2, unit: '%', digits: 1, lowerIsBetter: true },
    { label: 'Fairways hit', group: 'Driving', you: 63, team: 62, bench: null, unit: '%', digits: 0, lowerIsBetter: false },
    { label: 'Greens in regulation', group: 'Approach', you: GIR_PERCENT, team: 61, bench: 66, unit: '%', digits: 0, lowerIsBetter: false },
    { label: 'Proximity 50–125 yd', group: 'Approach', you: 26, team: null, bench: 18, unit: ' ft', digits: 0, lowerIsBetter: true, floor: 'Needs 10 approaches from the range.' },
    { label: 'Proximity 125–175 yd', group: 'Approach', you: 40, team: null, bench: 30, unit: ' ft', digits: 0, lowerIsBetter: true, floor: 'Needs 10 approaches from the range.' },
    { label: 'Proximity 175+ yd', group: 'Approach', you: null, team: null, bench: 45, unit: ' ft', digits: 0, lowerIsBetter: true, floor: 'Needs 10 approaches from the range.' },
    { label: 'Scrambling', group: 'Short game', you: SCRAMBLE_PERCENT, team: 52, bench: null, unit: '%', digits: 0, lowerIsBetter: false },
    { label: 'Scrambling from the fairway', group: 'Short game', you: 56, team: null, bench: 65, unit: '%', digits: 0, lowerIsBetter: false },
    { label: 'Scrambling from the rough', group: 'Short game', you: 36, team: null, bench: 58, unit: '%', digits: 0, lowerIsBetter: false },
    { label: 'Sand saves', group: 'Short game', you: 37, team: 41, bench: 50, unit: '%', digits: 0, lowerIsBetter: false },
    { label: 'Putts per round', group: 'Putting', you: 31.2, team: 30.4, bench: null, unit: '', digits: 1, lowerIsBetter: true },
    { label: '3-putts per round', group: 'Putting', you: 0.8, team: 0.7, bench: null, unit: '', digits: 2, lowerIsBetter: true },
    { label: 'Make 3–5 ft', group: 'Putting', you: 63, team: null, bench: 88.03, unit: '%', digits: 0, lowerIsBetter: false, floor: 'Needs 10 putts in the band.' },
    { label: 'Make 5–10 ft', group: 'Putting', you: 39, team: null, bench: 56.64, unit: '%', digits: 0, lowerIsBetter: false, floor: 'Needs 10 putts in the band.' },
    { label: 'Make 10–15 ft', group: 'Putting', you: 20, team: null, bench: 30.82, unit: '%', digits: 0, lowerIsBetter: false, floor: 'Needs 10 putts in the band.' },
    { label: 'Make 15–25 ft', group: 'Putting', you: 11, team: null, bench: 16.35, unit: '%', digits: 0, lowerIsBetter: false, floor: 'Needs 10 putts in the band.' },
    { label: 'Make 25+ ft', group: 'Putting', you: 3, team: null, bench: 5.47, unit: '%', digits: 0, lowerIsBetter: false, floor: 'Needs 10 putts in the band.' },
    { label: 'Penalty strokes', group: 'Course management', you: 0.6, team: 0.5, bench: 0.3, unit: '', digits: 1, lowerIsBetter: true },
    { label: 'Pressure gap', group: 'Pressure', you: 0.8, team: null, bench: 0.5, unit: '', digits: 1, lowerIsBetter: true, signed: true, floor: 'Needs 3 tournament or qualifier rounds and 3 practice rounds.' },
    { label: 'Opening hole', group: 'Pressure', you: 0.3, team: null, bench: 0.1, unit: '', digits: 1, lowerIsBetter: true, signed: true, floor: 'Needs 5 rounds scored hole by hole.' },
  ],
  stats: jonahStats(),
  // The personal-best card's attesting line (P005-C2).
  attestingCoach: 'Maya Reyes',
  statsError: false,
  cacheError: false,
  // The Tour's averages (golf_pga_standards, tour = pga).
  bench: {
    gir_pct: 66,
    penalty_rate_per_round: 0.3,
    big_number_rate: 2,
    scoring_par_3: 3.0,
    scoring_par_4: 3.97,
    scoring_par_5: 4.55,
    approach_proximity_50_125ft: 18,
    approach_proximity_125_175ft: 30,
    approach_proximity_175_plus_ft: 45,
    scrambling_pct_fairway: 65,
    scrambling_pct_rough: 58,
    scrambling_pct_sand: 50,
    putts_made_3_5ft_pct: 88.03,
    putts_made_5_10ft_pct: 56.64,
    putts_made_10_15ft_pct: 30.82,
    putts_made_15_25ft_pct: 16.35,
    putts_made_25_plus_ft_pct: 5.47,
  },
  focusAreas: [
    { id: 'f1', title: 'Approach 125–150 yds', baseline: 38, current: 35, target: 30, metric: 'approach_proximity', status: 'active' },
    { id: 'f2', title: 'Short putts', baseline: 55, current: 62, target: 75, metric: 'putts_made_3_5ft_pct', status: 'active' },
  ],
  goals: [{ id: 'g1', title: 'Break 70 in competition', metric: null, state: 'active', current: 72, target: 69, baseline: 74 }],
  devError: false,
  nav: { index: 4, total: 7, prev: 'ava', next: 'eli' },
  roundsError: false,
};

export const PREVIEW_PLAYER_EARLY: ChPlayerProfile = {
  ...PREVIEW_PLAYER,
  id: 'sam',
  name: 'Sam Whitfield',
  firstName: 'Sam',
  classYear: 'Junior',
  gradYear: 2028,
  hometown: 'Bologna, IT',
  handicap: 6.0,
  season: { ...season(76.5, [77, 76], null, 2, 'early'), sgLegs: { tee: null, approach: null, around: null, putting: null } },
  win: windowSeason({ ...season(76.5, [77, 76], null, 2, 'early'), sgLegs: { tee: null, approach: null, around: null, putting: null } }),
  rounds: PREVIEW_PLAYER.rounds.slice(0, 2),
  // No strokes gained yet: no change to show, and no figures in the comparison table.
  sgChange: { delta: null, context: '' },
  puttBands: null,
  extra: {
    ...PREVIEW_PLAYER.extra,
    series: { score: PREVIEW_PLAYER.extra.series.score.slice(-2), gir: PREVIEW_PLAYER.extra.series.gir.slice(-2), fairway: PREVIEW_PLAYER.extra.series.fairway.slice(-2), putts: PREVIEW_PLAYER.extra.series.putts.slice(-2) },
    compare: null,
    pressure: { gap: null, pressureRounds: 0, practiceRounds: 2 },
    opening: { delta: null, rounds: 2 },
    toughest: { holes: [], belowFloor: true, minPlays: 3 },
    approach: null,
    spray: null,
    puttBandsNine: null,
  },
  comparisons: PREVIEW_PLAYER.comparisons.map((c) => (c.sg ? { ...c, you: null, team: null } : c)),
  stats: null,
  focusAreas: [],
  goals: [],
  nav: { index: 7, total: 7, prev: 'priya', next: 'theo' },
};

/** Team stats under a filter (tournaments, September): twelve of the team's rounds. */
const TEAM_FILTER: ChFilter = { ...filterFor('last10'), types: ['tournament'], from: '2026-09-01', to: '2026-09-29' };
export const PREVIEW_TEAM_FILTERED: ChTeamStats = { ...PREVIEW_TEAM_STATS, filter: TEAM_FILTER, roundCount: 12 };
/** A filter that matches nothing: no team figure is shown, and Clear filters is the way back. */
export const PREVIEW_TEAM_NOMATCH: ChTeamStats = {
  ...PREVIEW_TEAM_STATS,
  filter: { ...filterFor('season'), courses: ['Pine Needles'], types: ['qualifier'] },
  roundCount: 0,
  grid: [],
  players: [],
  putting: null,
  bests: [],
};
/** Two rounds match: the early-read note, and the figures still draw. */
/**
 * `?state=totalsonly`: what most real players look like today. Six rounds posted as totals, so a scoring average and a line, and
 * nothing that needs holes or shots: no greens, putts or strokes gained.
 */
export const PREVIEW_PLAYER_TOTALS: ChPlayerProfile = {
  ...PREVIEW_PLAYER_EARLY,
  season: { ...season(76.5, [77, 76, 78, 75, 77, 76], null, 6, 'steady'), sgLegs: { tee: null, approach: null, around: null, putting: null } },
  win: { ...windowSeason({ ...season(76.5, [77, 76, 78, 75, 77, 76], null, 6, 'steady'), sgLegs: { tee: null, approach: null, around: null, putting: null } }), holeRounds: 0 },
  rounds: PREVIEW_PLAYER.rounds.slice(0, 6).map((r) => ({ ...r, sg: null })),
  extra: { ...PREVIEW_PLAYER_EARLY.extra, holeRounds: 0, series: { ...PREVIEW_PLAYER_EARLY.extra.series, score: PREVIEW_PLAYER.extra.series.score.slice(-6), gir: [], fairway: [] } },
  comparisons: PREVIEW_PLAYER.comparisons.map((c) => ({ ...c, you: null, team: null })),
};

/** `?state=totalsonly`: the team, the same way. An average and its line, and every shot figure empty. */
export const PREVIEW_TEAM_TOTALS: ChTeamStats = {
  ...PREVIEW_TEAM_STATS,
  holeRoundCount: 0,
  roundsEffective: 24,
  figures: PREVIEW_TEAM_STATS.figures.map((f) => (f.key === 'score' ? f : { ...f, value: null, delta: null, series: f.series.map(() => null) })),
  team: { ...PREVIEW_TEAM_STATS.team, sg: PREVIEW_TEAM_STATS.team.sg.map(() => null), sgMean: null },
  players: PREVIEW_TEAM_STATS.players.map((p) => ({ ...p, sg: p.sg.map(() => null) })),
  legWeeks: Object.fromEntries(Object.keys(PREVIEW_TEAM_STATS.legWeeks).map((k) => [k, []])) as unknown as ChTeamStats['legWeeks'],
  legTotals: [null, null, null, null] as never,
  grid: PREVIEW_TEAM_STATS.grid.map((g) => ({ ...g, legs: g.legs.map(() => null), total: null, change: null })),
  putting: null as never,
};

export const PREVIEW_TEAM_EARLY_FILTER: ChTeamStats = { ...PREVIEW_TEAM_STATS, filter: { ...filterFor('last10'), courses: ['Oakmont CC'] }, roundCount: 2 };

/**
 * The leg grid as one real team reads it (Demo University Golf, Last 10; the values are the ones on the coach's Stats page): every
 * leg is a clear gain or loss, the worst leg is deep, and the grid's scale (+2.0 to -4.9) is wider than the fixture team's, so the
 * zero line, the bars and the median ticks are checked against numbers that fill the cells (`?state=demo`).
 */
const demoSpread = { sg: { n: 10, se: 0.9 }, legs: rankLegs(10), score: { n: 10, se: 0.9 } };
export const PREVIEW_TEAM_DEMO: ChTeamStats = {
  ...PREVIEW_TEAM_STATS,
  grid: [
    { id: 'cole', name: 'Cole Bennett', rounds: 10, legs: [1.9, -1.6, -0.2, -4.9], total: -4.8, change: 4.4, avg: 73.1, spread: demoSpread, last: { score: 74, toPar: 2, label: 'Pebble Beach Golf Club · Oct 14' } },
    { id: 'jackson', name: 'Jackson Hale', rounds: 10, legs: [1.2, -1.9, 0.1, -4.9], total: -5.4, change: -7.8, avg: 74.2, spread: demoSpread, last: { score: 77, toPar: 5, label: 'Pebble Beach Golf Club · Oct 14' } },
    { id: 'dylan', name: 'Dylan Brooks', rounds: 10, legs: [1.5, -2.7, -0.7, -3.3], total: -5.2, change: 0.5, avg: 74.0, spread: demoSpread, last: { score: 75, toPar: 3, label: 'Pebble Beach Golf Club · Oct 14' } },
    { id: 'tyler', name: 'Tyler Hayes', rounds: 10, legs: [2.0, -3.1, 0.3, -2.5], total: -3.3, change: 0.3, avg: 74.7, spread: demoSpread, last: { score: 76, toPar: 4, label: 'Pebble Beach Golf Club · Oct 14' } },
    { id: 'marcus', name: 'Marcus Reed', rounds: 10, legs: [1.0, -3.4, -0.7, -3.3], total: -6.4, change: -1.0, avg: 75.9, spread: demoSpread, last: { score: 78, toPar: 6, label: 'Pebble Beach Golf Club · Oct 14' } },
    { id: 'evan', name: 'Evan Park', rounds: 10, legs: [-0.2, -4.4, -0.6, -1.9], total: -7.1, change: 3.8, avg: 76.3, spread: demoSpread, last: { score: 75, toPar: 3, label: 'Pebble Beach Golf Club · Oct 14' } },
    { id: 'owen', name: 'Owen Cole', rounds: 10, legs: [-0.2, -4.5, 0.1, -2.1], total: -6.7, change: 0.9, avg: 76.0, spread: demoSpread, last: null },
  ],
};

/** Both lengths: the per-18 note under the count line, and the team's rounds counted in whole rounds (a few are 9 holes). */
/** The team on Last 20 (`?last=20`): the switch on Last 20, the Window figure and every "vs previous" caption saying 20. */
export const PREVIEW_TEAM_LAST20: ChTeamStats = {
  ...PREVIEW_TEAM_STATS,
  last: 20,
  filter: filterFor('last10', 20),
  figures: PREVIEW_TEAM_STATS.figures.map((x) => (x.context === 'vs previous 10' ? { ...x, context: 'vs previous 20' } : x)),
  sgChange: { ...PREVIEW_TEAM_STATS.sgChange, context: 'vs previous 20' },
};

export const PREVIEW_TEAM_NINES: ChTeamStats = { ...PREVIEW_TEAM_STATS, filter: { ...filterFor('last10'), holes: 'all' }, roundsEffective: 60.5 };

/** Jonah's window with a 9-hole round in it (Both): its score drawn per 18 holes, the round row named, and the 9-hole best listed on its own. */
export const PREVIEW_PLAYER_NINES: ChPlayerProfile = {
  ...PREVIEW_PLAYER,
  filter: { ...filterFor('last10'), holes: 'all' },
  win: { ...PREVIEW_PLAYER.win, effRounds: 9.5, effSgRounds: 9.5 },
  rounds: PREVIEW_PLAYER.rounds.map((r, i) => (i === 1 ? { ...r, holes: 9, score: 37, toPar: 1 } : r)),
  extra: { ...PREVIEW_PLAYER.extra, nineRounds: 1, bests9: { score: { value: 37, date: PREVIEW_PLAYER.rounds[1]!.date, course: PREVIEW_PLAYER.rounds[1]!.course }, toPar: { value: 1, date: PREVIEW_PLAYER.rounds[1]!.date, course: PREVIEW_PLAYER.rounds[1]!.course }, gir: null, putts: null } },
};

/** Jonah's qualifier rounds: three of his ten. */
export const PREVIEW_PLAYER_FILTERED: ChPlayerProfile = {
  ...PREVIEW_PLAYER,
  filter: { ...filterFor('last10'), types: ['qualifier'] },
  win: { ...PREVIEW_PLAYER.win, rounds: 3, sgRounds: 3, effRounds: 3, effSgRounds: 3 },
  rounds: PREVIEW_PLAYER.rounds.filter((r) => r.type === 'qualifier'),
};
/** A filter that matches none of Jonah's rounds. */
export const PREVIEW_PLAYER_NOMATCH: ChPlayerProfile = {
  ...PREVIEW_PLAYER,
  filter: { ...filterFor('season'), from: '2026-03-01', to: '2026-03-31' },
  win: { ...PREVIEW_PLAYER.win, rounds: 0, sgRounds: 0, effRounds: 0, effSgRounds: 0, avg: null, sgPerRound: null },
  rounds: [],
  stats: null,
};

/**
 * CoachHelm chs-11: the prescription and verdict loop on each focus area, built by the page's own
 * shaping from synthetic prescription rows with supercharge 04 example 11's numbers: short putts still short of the horizon (22 of
 * 40 in), 5–10 ft putts Worked (31 of 42 against 18 of 31), greens Did not move (24 of 40); the approach area has no criterion.
 */
const LOOP_AT = '2026-10-19T06:00:00Z';
const loopVerdict = (word: 'worked' | 'did_not_move', made: number, n: number, lower: number, upper: number) => ({
  word,
  post: { value: made / n, made, n, window_start: '2026-09-01', window_end: '2026-10-17' },
  lower_bound_90: lower,
  upper_bound_90: upper,
  bound_method: 'normal' as const,
  expected_without_coaching: 0.635,
  threshold: 0.7,
  horizon: { attempts: 40 },
  computed_at: LOOP_AT,
});
const LOOP_ROWS: Array<{ row: ChFocusLoopRow; post: ChFocusPost | null }> = [
  {
    row: { id: 'f2', title: 'Short putts', from_insight_id: null, target_metric: 'putts_made_3_5ft_pct', baseline_value: 0.55, baseline_n: 40, criterion: { direction: 'higher', threshold: 0.85, unit: 'pct' }, horizon: { attempts: 40 }, verdict: null, started_at: '2026-10-01' },
    post: { made: 18, n: 22 },
  },
  {
    row: { id: 'f3', title: '5–10 ft putts', from_insight_id: null, target_metric: 'putts_made_5_10ft_pct', baseline_value: 18 / 31, baseline_n: 31, criterion: { direction: 'higher', threshold: 0.7, unit: 'pct' }, horizon: { attempts: 40 }, verdict: loopVerdict('worked', 31, 42, 0.651, 0.82), started_at: '2026-09-01' },
    post: null,
  },
  {
    row: { id: 'f4', title: 'Greens in regulation', from_insight_id: null, target_metric: 'gir_pct', baseline_value: 0.58, baseline_n: 54, criterion: { direction: 'higher', threshold: 0.7, unit: 'pct' }, horizon: { attempts: 40 }, verdict: loopVerdict('did_not_move', 24, 40, 0.501, 0.699), started_at: '2026-09-01' },
    post: null,
  },
];
const withLoops = (viewer: ChFocusViewer): ChPlayerProfile['focusAreas'] => {
  const loops = new Map(LOOP_ROWS.map(({ row, post }) => [row.id, focusLoopOf(row, post, viewer, '2026-10-21T12:00:00Z')]));
  return [
    ...PREVIEW_PLAYER.focusAreas,
    { id: 'f3', title: '5–10 ft putts', baseline: 58, current: 74, target: 70, metric: 'putts_made_5_10ft_pct', status: 'active' },
    { id: 'f4', title: 'Greens in regulation', baseline: 58, current: 60, target: 70, metric: 'gir_pct', status: 'active' },
  ].map((f) => {
    const loop = loops.get(f.id);
    return loop ? { ...f, loop } : f;
  });
};
export const PREVIEW_PLAYER_LOOPS: ChPlayerProfile = { ...PREVIEW_PLAYER, focusAreas: withLoops({ role: 'coach', first: PREVIEW_PLAYER.firstName }) };
export const PREVIEW_PLAYER_LOOPS_SELF: ChPlayerProfile = { ...PREVIEW_PLAYER, viewer: 'player', nav: null, focusAreas: withLoops({ role: 'player' }) };

/** The player's own page with two of CoachHelm's suggested goals waiting to be answered (Goals, par-19). */
export const PREVIEW_PLAYER_SUGGESTED: ChPlayerProfile = {
  ...PREVIEW_PLAYER,
  viewer: 'player',
  nav: null,
  goalSuggestions: [
    { id: 'gs1', metric: 'sg_putting', target: 0.3, days: 30 },
    { id: 'gs2', metric: 'approach_proximity', target: 32, days: 60 },
  ],
};

/**
 * What CoachHelm sees per Game detail section (data/stats-reads.ts, spec D build A), for Jonah: two reads costing strokes on
 * approach and one working, one costing off the tee (its link opens the Deep dive on it), one working on the greens, none in
 * scoring or the short game. `PREVIEW_PLAYER_READS` is a coach's (the Deep dive of Jonah); `PREVIEW_SELF_READS` the player's own.
 */
const COACH_DIVE = '/golf/dashboard/coachhelm?view=deep-dive&player=jonah';
const OWN_DIVE = '/golf/dashboard/coachhelm?view=deep-dive';
export const PREVIEW_PLAYER_READS: ChStatsReads = {
  status: 'ready',
  byArea: {
    approach: { costing: 2, working: 1, href: COACH_DIVE },
    tee: { costing: 1, working: 0, href: `${COACH_DIVE}&insight=in-fw` },
    putting: { costing: 0, working: 1, href: `${COACH_DIVE}&insight=in-inside3` },
  },
};
export const PREVIEW_SELF_READS: ChStatsReads = {
  status: 'ready',
  byArea: {
    approach: { costing: 2, working: 1, href: OWN_DIVE },
    tee: { costing: 1, working: 0, href: `${OWN_DIVE}&insight=in-fw` },
    putting: { costing: 0, working: 1, href: `${OWN_DIVE}&insight=in-inside3` },
  },
};
export const PREVIEW_READS_FAILED: ChStatsReads = { status: 'failed' };

/**
 * Team stats with rounds whose strokes gained was estimated from the scorecard (stats-sg-mix.ts): some of them, then all. The preview
 * route does not offer these yet (it needs one line there); the screen tests draw them.
 */
export const PREVIEW_TEAM_STATS_SGMIXED: ChTeamStats = {
  ...PREVIEW_TEAM_STATS,
  sgMix: { measured: 44, estimated: 6, estimatedCounted: true },
  grid: PREVIEW_TEAM_STATS.grid.map((g, i) => ({ ...g, sgMix: i === 1 ? { measured: Math.max(0, g.rounds - 6), estimated: Math.min(6, g.rounds), estimatedCounted: true } : { measured: g.rounds, estimated: 0, estimatedCounted: true } })),
};
export const PREVIEW_TEAM_STATS_SGEST: ChTeamStats = {
  ...PREVIEW_TEAM_STATS,
  sgMix: { measured: 0, estimated: 50, estimatedCounted: true },
  grid: PREVIEW_TEAM_STATS.grid.map((g) => ({ ...g, sgMix: { measured: 0, estimated: g.rounds, estimatedCounted: true } })),
};

/**
 * Preview only: the Strokes ledger's fields (clubhouse_team_stats_ledger) on the team fixture, for /clubhouse-preview/stats?ledger=1.
 * Sample figures for the preview page; the app reads every one of these from the team's own rounds (data/stats-ledger.ts).
 */
export const PREVIEW_TEAM_LEDGER: ChTeamStats = {
  ...PREVIEW_TEAM_STATS,
  weekStarts: WEEKS.map((_, i) => new Date(Date.UTC(2026, 7, 31 + i * 7)).toISOString().slice(0, 10)),
  fairwaysRate: 58,
  fairwaysTour: 60,
  doublesPerRound: 1.4,
  biggestGap: 1,
  gapShare: 55,
  movers: [{ playerId: 'jonah', name: 'Jonah Okafor', leg: 1, delta: -1.9 }, { playerId: 'priya', name: 'Priya Natarajan', leg: 3, delta: 1.4 }],
  events: [
    { id: 'ev-1', name: 'Old Town', startDate: '2026-09-21', endDate: '2026-09-22' },
    { id: 'ev-2', name: 'Fall Classic', startDate: '2026-10-05', endDate: '2026-10-06' },
  ],
  nextEvent: { id: 'ev-3', name: 'Spring Opener', startDate: '2027-02-09', endDate: '2027-02-10' },
  eventsError: false,
  sgWeekRounds: WEEKS.map((_, i) => (i === 0 ? 2 : 9)),
  sgUsual: { lo: -2.7, hi: -2.2 },
  ledgerToday: '2026-12-14',
  detail: {
    kinds: [
      { kind: 'tournament', toPar: 3.1, rounds: 18 },
      { kind: 'qualifier', toPar: 2.2, rounds: 12 },
      { kind: 'practice', toPar: 0.9, rounds: 20 },
    ],
    courses: [
      { name: 'Old Town Club', toPar: 1.4, rounds: 16 },
      { name: 'Bermuda Run West', toPar: 2.6, rounds: 9 },
    ],
    mix: { counts: { eagle: 2, birdie: 118, par: 531, bogey: 212, double: 37 }, triple: 6, rounds: 50 },
    saves: [
      { key: 'threePutts', perRound: 1.3, rounds: 50, most: { playerId: 'jonah', name: 'Jonah Okafor', perRound: 2.1 } },
      { key: 'doubles', perRound: 0.7, rounds: 50, most: { playerId: 'theo', name: 'Theo Lindqvist', perRound: 1.5 } },
      { key: 'penalties', perRound: 0.4, rounds: 50, most: null },
    ],
  },
  team: { ...PREVIEW_TEAM_STATS.team, toPar: PREVIEW_TEAM_STATS.team.score.map((v) => (v == null ? null : Math.round((v - 72) * 10) / 10)), toParMean: 1.6 },
};

/** The ledger for a team whose rounds were posted without shots: no strokes gained anywhere, its scoring known. */
export const PREVIEW_TEAM_LEDGER_NO_SHOTS: ChTeamStats = {
  ...PREVIEW_TEAM_LEDGER,
  team: { ...PREVIEW_TEAM_LEDGER.team, sg: PREVIEW_TEAM_LEDGER.team.sg.map(() => null), sgMean: null, sgHalves: null },
  figures: PREVIEW_TEAM_LEDGER.figures.map((f) => (f.key === 'sg' ? { ...f, value: null, delta: null, series: f.series.map(() => null) } : f)),
  legTotals: [null, null, null, null],
  legWeeks: Object.fromEntries(Object.keys(PREVIEW_TEAM_STATS.legWeeks).map((k) => [k, []])) as unknown as ChTeamStats['legWeeks'],
  legHalves: {},
  biggestGap: undefined,
  gapShare: undefined,
  movers: undefined,
  sgUsual: undefined,
  sgWeekRounds: undefined,
  sgRounds: 0,
  sgPlayers: { counted: 0, of: PREVIEW_TEAM_LEDGER.grid.length },
  grid: PREVIEW_TEAM_LEDGER.grid.map((g, i) => ({ ...g, legs: [null, null, null, null], total: null, change: null, sgRounds: i % 3 })),
};
