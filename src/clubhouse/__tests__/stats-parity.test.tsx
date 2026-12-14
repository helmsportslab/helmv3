import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { calculateStatsFromShots } from '@/lib/utils/golf-stats-calculator-shots';

/**
 * Parity with the production player stats page (docs/clubhouse/pages/P005-stats-player/PARITY.md): the figures
 * computed from rounds, holes and shots; the reads behind them; Game detail's "More detail"; the Rounds tab's bests
 * and comparison; and the standing table. Each state's number is in docs/clubhouse/catalog/stats-player.md
 * (CH-5209 to CH-5212, CH-5311 to CH-5319).
 */

const hapticSpy = vi.hoisted(() => vi.fn());
vi.mock('../lib/haptics', () => ({ haptic: hapticSpy }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, useSearchParams: () => new URLSearchParams(), usePathname: () => '/golf/dashboard/stats' }));
const logServer = vi.hoisted(() => vi.fn());
vi.mock('../lib/track-server', () => ({ chLogServer: logServer }));
const tables = vi.hoisted(() => ({ current: {} as import('./supabase-fake').ChFakeTables }));
vi.mock('@/lib/supabase/server', async () => (await import('./supabase-fake')).fakeServer(tables));
vi.mock('@/app/golf/actions/development', () => ({ createFocusArea: vi.fn(), acceptFocusArea: vi.fn(), declineFocusArea: vi.fn() }));
const detailed = vi.hoisted(() => vi.fn());
const spray = vi.hoisted(() => vi.fn());
vi.mock('@/app/golf/actions/stats-data', () => ({ getDetailedStats: detailed, getSprayChartData: spray }));

import { approachBands } from '../data/stats-detail';
import { bandPutts, PUTT_BANDS, PUTT_BANDS_NINE } from '../data/stats-common';
import { PUTT_MAKE_BANDS, PUTT_REPORT_BAND_OF, puttMakeBandFor } from '@/lib/golf/putt-make';
import type { ChRound } from '../data/season';
import { loadPlayerProfile, type ChPlayerProfile } from '../data/stats-player';
import { openingDelta, perRoundSeries, personalBests, pressureGap, toughestHoles, windowCompare, type ChHoleRow } from '../data/stats-figures';
import { statsRowsOf } from './stats-rows';
import { StatsPlayer } from '../screens/stats/StatsPlayer';
import { FairwayStrip } from '../screens/stats/charts';
import { CrumbProvider } from '../shell/crumbs';
import { PhoneChromeProvider } from '../shell/phone-chrome';
import { ToastProvider } from '../ui/Toast';
import './dialog-polyfill';
import { PREVIEW_PLAYER, PREVIEW_PLAYER_EARLY } from '../preview/fixtures-stats';
import { filterFor } from '../data/stats-filter';

const code = (c: string) => document.querySelector(`[data-ch-code="${c}"]`);
const codes = (c: string) => [...document.querySelectorAll(`[data-ch-code="${c}"]`)];
function shell(node: React.ReactNode) {
  return (
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <CrumbProvider>
          <PhoneChromeProvider>
            <div className="ch-root" data-ui="clubhouse">
              {node}
            </div>
          </PhoneChromeProvider>
        </CrumbProvider>
      </ToastProvider>
    </LazyMotion>
  );
}
const wrap = (node: React.ReactNode) => render(shell(node));
/** At phone width for the length of a describe. */
function phoneWidth() {
  const real = window.matchMedia;
  beforeEach(() => {
    window.matchMedia = ((q: string) => ({ ...real(q), matches: q === '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' })) as typeof window.matchMedia;
  });
  afterEach(() => {
    window.matchMedia = real;
  });
}

const x = PREVIEW_PLAYER.extra;
// A test that chooses a window chooses it for the filter too (the screens read the filter, whose window is the window).
const player = (over: Partial<ChPlayerProfile> = {}): ChPlayerProfile => ({ ...PREVIEW_PLAYER, ...(over.window ? { filter: filterFor(over.window) } : {}), ...over });
const withExtra = (over: Partial<ChPlayerProfile['extra']>, rest: Partial<ChPlayerProfile> = {}) => player({ extra: { ...x, ...over }, ...rest });
const showPlayer = (data: ChPlayerProfile, coachId: string | null = 'c1') => wrap(<StatsPlayer layout="tabs" data={data} coachId={coachId} />);
async function openTab(name: RegExp) {
  await userEvent.setup().click(screen.getByRole('tab', { name }));
}
/** The panel titled `title`, in Game detail. */
const panel = (title: string) => [...document.querySelectorAll('.ch-gm-p')].find((p) => p.querySelector('.ch-gm-p__t')?.textContent === title) as HTMLElement;
const section = (id: string) => document.getElementById(`gm-${id}`) as HTMLElement;
const cells = (el: Element) => [...el.querySelectorAll('td')].map((c) => c.textContent);
const rowOf = (el: Element, head: string) => [...el.querySelectorAll('tbody tr')].find((r) => r.querySelector('th')?.textContent === head) as HTMLElement;
const tile = (el: Element, label: string) => [...el.querySelectorAll('dl.ch-gx-tiles > div')].find((d) => d.querySelector('dt')!.textContent === label) as HTMLElement;

beforeEach(() => {
  logServer.mockClear();
  router.refresh.mockClear();
  detailed.mockReset();
  spray.mockReset();
  tables.current = {};
});
afterEach(() => cleanup());

/* ─── The figures from rounds, holes and shots ─── */

const round = (id: string, date: string, over: Partial<ChRound> = {}): ChRound => ({
  id,
  player_id: 'p1',
  course_name: 'Finley GC',
  tees_played: null,
  round_date: date,
  round_type: 'tournament',
  total_score: 74,
  score_to_par: 2,
  front_nine: 37,
  back_nine: 37,
  holes_played: 18,
  total_putts: 30,
  total_gir: 9,
  total_gir_possible: 18,
  total_fairways_hit: 8,
  total_fairways: 14,
  strokes_gained_total: null,
  strokes_gained_tee: null,
  strokes_gained_approach: null,
  strokes_gained_around_green: null,
  strokes_gained_putting: null,
  ...over,
});

// Greens, fairways and putts come from each round's stats row (DF-P-01): these fixtures set them on the round, so the rows copy them.
const bestsOf = (rs: ChRound[]) => personalBests(rs, statsRowsOf(rs));
const seriesOf = (rs: ChRound[]) => perRoundSeries(rs, statsRowsOf(rs));
const compareOf = (last: ChRound[], previous: ChRound[] | null) => windowCompare(last, previous, statsRowsOf([...last, ...(previous ?? [])]));

describe('greens, fairways and putts read the stats row, never the round header (DF-P-01)', () => {
  it('a round whose header predates the 17 Oct GIR rule reads its stats row', () => {
    // The header still says 9 greens; the row the rule change rewrote says 12. My stats' table reads the row, so the card does too.
    const r = round('a', '2026-10-01', { total_gir: 9, total_gir_possible: 18, total_putts: 33 });
    const rows = statsRowsOf([r]);
    rows.set('a', { ...rows.get('a')!, greens_hit: 12, total_putts: 30 });
    expect(personalBests([r], rows).gir!.value).toBe(66.7);
    expect(perRoundSeries([r], rows).putts.map((p) => p.value)).toEqual([30]);
    const c = windowCompare([r], [round('b', '2026-09-01')], rows)!;
    expect(c.rows.find((x) => x.label === 'Greens in regulation')!.last).toBe(66.7);
    // A round with no stats row has no greens, whatever its header holds.
    expect(personalBests([round('z', '2026-10-02')], new Map()).gir).toBeNull();
  });
});

describe('personal bests', () => {
  it('the lowest score, the lowest to par, the best GIR and the fewest putts, each with its course and date; a tie goes to the earliest round', () => {
    const rounds = [
      round('c', '2026-09-20', { total_score: 70, score_to_par: -2, total_gir: 14, course_name: 'Late GC', total_putts: 27 }),
      round('b', '2026-09-10', { total_score: 70, score_to_par: -2, total_gir: 16, course_name: 'Early GC', total_putts: 27 }),
      round('a', '2026-09-01', { total_score: 75, score_to_par: 3, total_gir: 9, total_putts: 33 }),
    ];
    const b = bestsOf(rounds);
    expect(b.score).toEqual({ value: 70, date: 'Sep 10', course: 'Early GC' });
    expect(b.toPar).toEqual({ value: -2, date: 'Sep 10', course: 'Early GC' });
    expect(b.gir).toEqual({ value: 88.9, date: 'Sep 10', course: 'Early GC' });
    expect(b.putts).toEqual({ value: 27, date: 'Sep 10', course: 'Early GC' });
  });

  it('a round with no value for a figure is not in it: a missing to par is never read as even, a missing putt count never as zero', () => {
    const rounds = [
      round('a', '2026-09-01', { total_score: 80, score_to_par: null, total_putts: null, total_gir: null, total_gir_possible: null }),
      round('z', '2026-09-03', { total_score: 78, score_to_par: 6, total_putts: 0 }),
    ];
    const b = bestsOf(rounds);
    expect(b.score!.value).toBe(78);
    expect(b.toPar!.value).toBe(6);
    expect(b.putts).toBeNull();
    expect(b.gir!.value).toBe(50);
    expect(bestsOf([])).toEqual({ score: null, toPar: null, gir: null, putts: null });
  });

  it('takes the rounds it is given, whatever their length: a 9-hole score is its own best, listed apart from the 18-hole ones by the loader', () => {
    const nine = round('nine', '2026-09-02', { total_score: 30, score_to_par: -6, holes_played: 9 });
    expect(bestsOf([nine]).score).toEqual({ value: 30, date: 'Sep 2', course: 'Finley GC' });
    expect(bestsOf([round('a', '2026-09-01', { total_score: 80 }), nine]).score!.value).toBe(30);
  });
});

describe('the score, GIR, fairways and putts of each round', () => {
  it('one point per round, oldest first, and a round with no value has no point', () => {
    const s = seriesOf([
      round('c', '2026-09-03', { total_score: 71, total_fairways: null, total_fairways_hit: null }),
      round('b', '2026-09-02', { total_score: 75, total_putts: null }),
      round('a', '2026-09-01', { total_score: 73, total_gir: 18, total_gir_possible: 18 }),
    ]);
    // Each point carries its date, so a line spaces rounds by real time (stats and charts audit 2026-11-15, CH-11).
    expect(s.score).toEqual([
      { label: 'Sep 1', value: 73, at: '2026-09-01' },
      { label: 'Sep 2', value: 75, at: '2026-09-02' },
      { label: 'Sep 3', value: 71, at: '2026-09-03' },
    ]);
    expect(s.gir.map((p) => p.value)).toEqual([100, 50, 50]);
    expect(s.fairway.map((p) => p.label)).toEqual(['Sep 1', 'Sep 2']);
    expect(s.putts.map((p) => p.label)).toEqual(['Sep 1', 'Sep 3']);
  });
});

describe('this window against the one before', () => {
  it('summed numerators over summed denominators, never a mean of percentages; none without an earlier window', () => {
    expect(compareOf([round('a', '2026-09-01')], null)).toBeNull();
    const last = [round('a', '2026-09-10', { total_gir: 2, total_gir_possible: 4, total_score: 70, total_putts: 28 }), round('b', '2026-09-09', { total_gir: 9, total_gir_possible: 18, total_score: 74, total_putts: 32 })];
    const before = [round('c', '2026-09-01', { total_gir: 18, total_gir_possible: 18, total_score: 76, total_putts: 30 })];
    const c = compareOf(last, before)!;
    expect(c.lastRounds).toBe(2);
    expect(c.previousRounds).toBe(1);
    const row = (l: string) => c.rows.find((r) => r.label === l)!;
    // 11 of 22 is 50%, not the mean of 50% and 50% by another weighting: (2 + 9) / (4 + 18).
    expect(row('Greens in regulation')).toMatchObject({ last: 50, previous: 100, lowerIsBetter: false });
    expect(row('Scoring avg')).toMatchObject({ last: 72, previous: 76, lowerIsBetter: true });
    expect(row('Putts per round')).toMatchObject({ last: 30, previous: 30, lowerIsBetter: true });
  });

  it('each change carries its standard error (A1): the pooled score spread under five rounds; rates and putts none until five rounds measure them', () => {
    const c = compareOf(
      [round('a', '2026-09-10', { total_gir: 9, total_gir_possible: 18, total_score: 72, total_putts: 30 })],
      [round('b', '2026-09-01', { total_gir: 9, total_gir_possible: 18, total_score: 74, total_putts: 31 })],
    )!;
    const se = (l: string) => c.rows.find((r) => r.label === l)!.se;
    // 3.6 a round over one round each side: √(3.6² + 3.6²).
    expect(se('Scoring avg')).toBeCloseTo(Math.sqrt(2) * 3.6, 6);
    expect(se('Greens in regulation')).toBeNull();
    expect(se('Putts per round')).toBeNull();
    const five = (p: string, girs: number[]) => girs.map((g, i) => round(`${p}${i}`, `2026-09-${String(10 + i).padStart(2, '0')}`, { total_gir: g, total_gir_possible: 18, total_score: 72 + i, total_putts: 30 + i }));
    const both = compareOf(five('n', [9, 10, 11, 12, 13]), five('o', [6, 7, 8, 9, 10]))!;
    expect(both.rows.find((r) => r.label === 'Greens in regulation')!.se).toBeGreaterThan(0);
    expect(both.rows.find((r) => r.label === 'Putts per round')!.se).toBeGreaterThan(0);
  });
});

// Swap audit C-16: the strip set the fairway share of all tee shots beside left and right as shares of the misses only
// (63% fairway with 20% left and 17% right of something else). Every zone is now a share of the same tee shots.
describe('where drives finish (C-16)', () => {
  it('C-16 left, fairway, right and the misses with no side, each of the same tee shots, adding up to the whole', () => {
    // 20 tee shots: 10 fairways, 6 left, 2 right, 2 missed with no side logged.
    render(<FairwayStrip opportunities={20} hit={10} left={6} right={2} />);
    const zones = [...document.querySelectorAll('.ch-fws__z')].map((z) => z.textContent);
    expect(zones).toEqual(['30%Left', '50%Fairway', '10%Right', '10%Other']);
    expect(document.querySelector('.ch-fws__cap')!.textContent).toBe('Miss biasLeft by 20 pts');
    cleanup();
    render(<FairwayStrip opportunities={4} hit={2} left={1} right={1} />);
    expect([...document.querySelectorAll('.ch-fws__z')].map((z) => z.textContent)).toEqual(['25%Left', '50%Fairway', '25%Right']);
    cleanup();
    // Thirds: rounded one by one they read 33 + 33 + 33; together they add to 100.
    render(<FairwayStrip opportunities={3} hit={1} left={1} right={1} />);
    expect([...document.querySelectorAll('.ch-fws__z')].map((z) => z.textContent)).toEqual(['34%Left', '33%Fairway', '33%Right']);
  });
});

describe('the pressure gap', () => {
  const mk = (type: string, n: number, toPar: number, from: number) => Array.from({ length: n }, (_, i) => round(`${type}${from + i}`, `2026-09-${String(10 + from + i).padStart(2, '0')}`, { round_type: type, score_to_par: toPar }));
  it('tournament and qualifier rounds against practice, in strokes to par; a legacy "qualifying" counts as a qualifier, an unknown type as practice', () => {
    const g = pressureGap([...mk('tournament', 2, 4, 0), ...mk('qualifying', 1, 4, 3), ...mk('practice', 2, 2, 5), ...mk('casual', 1, 2, 8)]);
    expect(g).toEqual({ gap: 2, pressureRounds: 3, practiceRounds: 3 });
  });
  it('needs 3 tournament or qualifier rounds, 3 practice rounds and 5 in all', () => {
    expect(pressureGap([...mk('tournament', 2, 4, 0), ...mk('practice', 6, 2, 2)]).gap).toBeNull();
    expect(pressureGap([...mk('tournament', 6, 4, 0), ...mk('practice', 2, 2, 6)]).gap).toBeNull();
    expect(pressureGap([...mk('tournament', 3, 4, 0), ...mk('practice', 3, 2, 3)]).gap).toBe(2);
    expect(pressureGap([round('n', '2026-09-01', { round_type: null }), ...mk('tournament', 3, 4, 0), ...mk('practice', 3, 2, 3)]).pressureRounds).toBe(3);
  });
});

describe('the opening hole', () => {
  const hole = (r: string, n: number, par: number, score: number): ChHoleRow => ({ round_id: r, hole_number: n, par, score });
  it('hole 1 against holes 2 to 18 in strokes to par, pooled; none under five rounds with both', () => {
    const five = ['a', 'b', 'c', 'd', 'e'].flatMap((r) => [hole(r, 1, 4, 5), hole(r, 2, 4, 4), hole(r, 3, 3, 4)]);
    // Hole 1 is +1 every round; the rest average (0 + 1) / 2 = +0.5.
    expect(openingDelta(five)).toEqual({ delta: 0.5, rounds: 5 });
    expect(openingDelta(five.filter((h) => h.round_id !== 'e')).delta).toBeNull();
    expect(openingDelta(five.filter((h) => h.round_id !== 'e')).rounds).toBe(4);
  });
});

describe('the toughest holes', () => {
  const h = (n: number, par: number, score: number, r: string): ChHoleRow => ({ round_id: r, hole_number: n, par, score });
  const oneCourse = () => ({ key: 'c', name: 'The Cardinal' });
  it('by hole number with each play graded against its own par; a hole needs three plays; the five worst, worst first', () => {
    const rows: ChHoleRow[] = [
      // Hole 7: a par 4 at one course, a par 5 at another; +2, +2 (on the par 5), +0: average 1.33, two double bogeys or worse, shown as a par 4 (the par it was played at most).
      h(7, 4, 6, 'a'),
      h(7, 5, 7, 'b'),
      h(7, 4, 4, 'c'),
      // Hole 2: +3 once, only one play: under the floor, however bad.
      h(2, 4, 7, 'a'),
      ...[1, 3, 4, 5, 6, 8].flatMap((n, i) => ['a', 'b', 'c'].map((r) => h(n, 4, 4 + (i % 2), r))),
    ];
    // One course for every round here: the floor and the order are what this pins (course grouping: data/__tests__/toughest-holes).
    const t = toughestHoles(rows, oneCourse);
    expect(t.holes[0]).toEqual({ hole: 7, course: 'The Cardinal', par: 4, avgToPar: 1.33, plays: 3, doublePlus: 2 });
    expect(t.holes.some((x) => x.hole === 2)).toBe(false);
    expect(t.holes).toHaveLength(5);
    expect(t.holes.map((x) => x.avgToPar)).toEqual([...t.holes.map((x) => x.avgToPar)].sort((a, b) => b - a));
    expect(t.belowFloor).toBe(false);
  });
  it('holes scored but none played three times say so; no holes say nothing is under a floor', () => {
    expect(toughestHoles([h(1, 4, 5, 'a'), h(2, 4, 6, 'a')], oneCourse)).toMatchObject({ holes: [], belowFloor: true, minPlays: 3 });
    expect(toughestHoles([], oneCourse)).toMatchObject({ holes: [], belowFloor: false });
  });
});

describe('putts by distance', () => {
  const put = (feet: number, made: boolean) => ({ roundId: 'r', feet, made });
  it('bands are cut as the calculator cuts them, (3, 5] and so on: a three-footer is in 0–3 and a five-footer in 3–5', () => {
    const bands = bandPutts([put(3, true), put(3.1, true), put(5, false), put(5.1, false), put(25, true), put(25.5, true), put(200, false)], new Map());
    const by = (l: string) => bands.find((b) => b.label === l)!;
    expect(by('0–3 ft')).toMatchObject({ attempts: 1, made: 1 });
    expect(by('3–5 ft')).toMatchObject({ attempts: 2, made: 1 });
    expect(by('5–10 ft')).toMatchObject({ attempts: 1, made: 0 });
    expect(by('15–25 ft')).toMatchObject({ attempts: 1, made: 1 });
    expect(by('25+ ft')).toMatchObject({ attempts: 2, made: 1 });
  });

  it('bands are the shared lib\u2019s: the same edges, every putt in the band the shared cut puts it in', () => {
    expect(PUTT_BANDS_NINE.map((b) => b.fine)).toEqual(PUTT_MAKE_BANDS.map((b) => [b.id]));
    expect(PUTT_BANDS_NINE.map((b) => b.label)).toEqual(['0–3 ft', '3–5 ft', '5–10 ft', '10–15 ft', '15–20 ft', '20–25 ft', '25–30 ft', '30–35 ft', '35+ ft']);
    expect(PUTT_BANDS.map((b) => b.label)).toEqual(['0–3 ft', '3–5 ft', '5–10 ft', '10–15 ft', '15–25 ft', '25+ ft']);
    const feet = [0, 0.5, 3, 3.01, 5, 5.01, 10, 10.01, 15, 15.01, 20, 20.01, 25, 25.01, 30, 30.01, 35, 35.01, 120];
    const nine = bandPutts(feet.map((f) => put(f, true)), new Map(), PUTT_BANDS_NINE);
    const six = bandPutts(feet.map((f) => put(f, true)), new Map());
    for (const [i, band] of PUTT_MAKE_BANDS.entries()) expect(nine[i]!.attempts).toBe(feet.filter((f) => puttMakeBandFor(f) === band.id).length);
    for (const b of PUTT_BANDS) expect(six.find((x) => x.label === b.label)!.attempts).toBe(feet.filter((f) => b.fine.includes(puttMakeBandFor(f))).length);
    expect(PUTT_BANDS.flatMap((b) => b.fine).sort()).toEqual(PUTT_MAKE_BANDS.map((b) => b.id).sort());
    expect(PUTT_BANDS.every((b) => b.fine.every((id) => PUTT_REPORT_BAND_OF[id] === PUTT_REPORT_BAND_OF[b.fine[0]!]))).toBe(true);
  });

  it('the nine bands add up to the six, and each carries the Tour value its standard maps to', () => {
    const rows = [0.5, 2, 3, 4, 5, 7, 10, 12, 15, 17, 20, 22, 25, 27, 30, 33, 35, 40, 60].map((f, i) => put(f, i % 3 === 0));
    const bench = new Map([
      ['putts_made_3_5ft_pct', 90.5],
      ['putts_made_15_25ft_pct', 15.4],
      ['putts_made_25_plus_ft_pct', 5.5],
    ]);
    const nine = bandPutts(rows, bench, PUTT_BANDS_NINE);
    const six = bandPutts(rows, bench, PUTT_BANDS);
    expect(nine).toHaveLength(9);
    const sum = (labels: string[], k: 'attempts' | 'made') => nine.filter((b) => labels.includes(b.label)).reduce((a, b) => a + b[k], 0);
    expect(sum(['15–20 ft', '20–25 ft'], 'attempts')).toBe(six.find((b) => b.label === '15–25 ft')!.attempts);
    expect(sum(['25–30 ft', '30–35 ft', '35+ ft'], 'made')).toBe(six.find((b) => b.label === '25+ ft')!.made);
    expect(nine.reduce((a, b) => a + b.attempts, 0)).toBe(rows.length);
    // Each band's Tour rate is weighted by its own putts (SC-08): 3–5 ft holds a 4- and a 5-footer, (91.4 + 80.7) / 2, not the
    // row's plain 3-4-5 mean of 90.5; 15–20 ft reads the Tour's 15-20 ft rate and 20–25 ft its 20-25 ft rate, not 15.4 for both.
    expect(nine.map((b) => b.bench)).toEqual([null, (91.4 + 80.7) / 2, null, null, 18.3, 12.5, 5.5, 5.5, 5.5]);
    expect(six.find((b) => b.label === '15–25 ft')!.bench).toBeCloseTo((2 * 18.3 + 2 * 12.5) / 4, 6);
  });
});

describe('approach proximity against the Tour', () => {
  const shot = (beforeYd: number, afterFt: number, result: string) => ({ distance_to_hole_before: beforeYd, distance_unit_before: 'yards', distance_to_hole_after: afterFt, distance_unit_after: 'feet', result, lie_after: result === 'green' ? 'green' : 'rough', par: 4 });
  const bench = new Map([
    ['approach_proximity_50_125ft', 18],
    ['approach_proximity_125_175ft', 30],
    ['approach_proximity_175_plus_ft', 45],
  ]);
  it('every approach counts, hits and misses alike, so a miss is not flattered; a band needs 10 shots', () => {
    const rows = [...Array.from({ length: 6 }, () => shot(100, 10, 'green')), ...Array.from({ length: 4 }, () => shot(100, 50, 'rough')), ...Array.from({ length: 9 }, () => shot(150, 20, 'green'))];
    const [a, b, c] = approachBands(rows, bench);
    // (6 × 10 + 4 × 50) / 10 = 26 feet in the first band: the four misses count.
    expect(a).toMatchObject({ label: '50-125 yd', value: 26, bench: 18, shots: 10, belowFloor: false, greenHitPct: 60 });
    expect(b).toMatchObject({ label: '125-175 yd', value: null, shots: 9, belowFloor: true, floor: 10 });
    expect(c).toMatchObject({ value: null, shots: 0, belowFloor: false });
  });
});

/* ─── The reads behind them ─── */

const OWN = 'p1';
type Filters = Array<[string, unknown[]]>;
const day = (n: number) => `2026-09-${String(28 - n).padStart(2, '0')}`;
const rRow = (id: string, n: number, over: Record<string, unknown> = {}) => ({ id, player_id: OWN, round_date: day(n), total_score: 74, score_to_par: 2, front_nine: 37, back_nine: 37, holes_played: 18, status: 'completed', round_type: 'tournament', total_putts: 30, total_gir: 9, total_gir_possible: 18, total_fairways_hit: 8, total_fairways: 14, course_name: 'Finley GC', ...over });
const isMembership = (f: Filters) => f.some(([k]) => k === 'in');
function loaderTables(rounds: unknown[], over: import('./supabase-fake').ChFakeTables = {}): import('./supabase-fake').ChFakeTables {
  return {
    golf_teams: { data: { gender: 'men' } },
    golf_players: { data: { id: OWN, first_name: 'Jonah', last_name: 'Okafor', graduation_year: 2029, hometown: 'Charlotte', state: 'NC', handicap: 3.9, handicap_index: null } },
    golf_team_members: (f) => (isMembership(f) ? { data: { status: 'active' } } : { data: [{ player_id: OWN }, { player_id: 'p2' }] }),
    golf_rounds: { data: rounds },
    golf_round_stats_cache: { data: [] },
    golf_pga_standards: {
      data: [
        { metric_id: 'scoring_par_3', pga_tour_value: 3 },
        { metric_id: 'big_number_rate', pga_tour_value: 2 },
        { metric_id: 'putts_made_3_5ft_pct', pga_tour_value: 90.5 },
        { metric_id: 'practice_tournament_delta', pga_tour_value: 0.5 },
      ],
    },
    golf_player_focus_areas: { data: [] },
    golf_goals: { data: [] },
    golf_holes: { data: [] },
    golf_shots: { data: [] },
    ...over,
  };
}
const emptyGroup = (family: 'driving' | 'approach') => ({ family, totalShots: 0, plottedShots: 0, averageForwardDistance: null, averageRemainingDistance: null, playableCount: 0, troubleCount: 0, penaltyCount: 0, dominantSector: null, points: [], summaryBands: [] });
const load = (viewer: 'coach' | 'player' = 'coach', window: 'last10' | 'season' | 'qualifiers' = 'last10') => loadPlayerProfile({ viewer, teamId: 't1', playerId: OWN, window });
const ten = Array.from({ length: 10 }, (_, i) => rRow(`r${i + 1}`, i));

describe('the profile’s extra figures', () => {
  beforeEach(() => {
    detailed.mockResolvedValue({ ...PREVIEW_PLAYER.stats!, roundsPlayed: 10 });
    spray.mockResolvedValue({ driving: emptyGroup('driving'), approach: emptyGroup('approach'), scope: { roundId: 'x', roundsIncluded: 0, filterApplied: false } });
  });

  it('the bests, the series and the comparison come from the window’s own rounds: this window against the 10 before it, and none for the season', async () => {
    // An 80 on its holes too: the season read takes the total from the nines (C-15).
    const older = Array.from({ length: 4 }, (_, i) => rRow(`o${i}`, 10 + i, { total_score: 80, front_nine: 40, back_nine: 40 }));
    tables.current = loaderTables([...ten, ...older]);
    const p = (await load())!;
    expect(p.extra.bests.score!.value).toBe(74);
    expect(p.extra.series.score).toHaveLength(10);
    expect(p.extra.compare).toMatchObject({ lastRounds: 10, previousRounds: 4 });
    expect(p.extra.compare!.rows.find((r) => r.label === 'Scoring avg')).toMatchObject({ last: 74, previous: 80 });
    expect((await load('coach', 'season'))!.extra.compare).toBeNull();
    tables.current = loaderTables(ten);
    expect((await load())!.extra.compare).toBeNull();
    expect(p.extra.truncated).toBe(false);
  });

  it('CH-5209 a hole read that fails is flagged and logged, the toughest holes and the opening hole are not claimed, and nothing else is lost', async () => {
    tables.current = loaderTables(ten, { golf_holes: { error: { message: 'boom' } } });
    const p = (await load())!;
    expect(p.extra.holesError).toBe(true);
    expect(p.extra.toughest).toBeNull();
    expect(p.extra.opening).toBeNull();
    expect(p.comparisons.find((c) => c.label === 'Opening hole')!.you).toBeNull();
    expect(logServer).toHaveBeenCalledWith('stats', 'holes', expect.anything(), 'stats_analytics');
    expect(p.statsError).toBe(false);
    expect(p.extra.approachError).toBe(false);
  });

  it('CH-5210 CH-5211 CH-5212 an approach, putt or spray read that fails is flagged on its own and logged; the others are fine', async () => {
    const byKind = (over: { approach?: boolean; putts?: boolean }) => (f: Filters) => (f.some(([k, a]) => k === 'eq' && a[0] === 'shot_type' && a[1] === 'approach') ? (over.approach ? { error: { message: 'boom' } } : { data: [] }) : over.putts ? { error: { message: 'boom' } } : { data: [] });
    tables.current = loaderTables(ten, { golf_shots: byKind({ approach: true }) });
    let p = (await load())!;
    expect([p.extra.approachError, p.extra.puttsError, p.extra.sprayError]).toEqual([true, false, false]);
    expect(p.extra.approach).toBeNull();
    expect(logServer).toHaveBeenCalledWith('stats', 'approachShots', expect.anything(), 'stats_analytics');
    tables.current = loaderTables(ten, { golf_shots: byKind({ putts: true }) });
    p = (await load())!;
    expect([p.extra.approachError, p.extra.puttsError, p.extra.sprayError]).toEqual([false, true, false]);
    expect(p.extra.puttBandsNine).toBeNull();
    tables.current = loaderTables(ten);
    spray.mockRejectedValue(new Error('boom'));
    p = (await load())!;
    expect([p.extra.approachError, p.extra.puttsError, p.extra.sprayError]).toEqual([false, false, true]);
    expect(p.extra.spray).toBeNull();
    expect(logServer).toHaveBeenCalledWith('stats', 'spray', expect.anything(), 'stats_analytics');
  });

  it('CH-5212 a spray read the action answers as failed (empty groups, flagged) says it didn’t load, never CH-5315 “none logged”; an empty answer still says none', async () => {
    const empty = { driving: emptyGroup('driving'), approach: emptyGroup('approach'), scope: { roundId: 'x', roundsIncluded: 0, filterApplied: false } };
    tables.current = loaderTables(ten);
    spray.mockResolvedValue({ ...empty, failed: true });
    const failed = (await load())!;
    expect(failed.extra.sprayError).toBe(true);
    expect(failed.extra.spray).toBeNull();
    expect(logServer).toHaveBeenCalledWith('stats', 'spray', expect.anything(), 'stats_analytics');
    showPlayer(withExtra({ sprayError: failed.extra.sprayError, spray: failed.extra.spray }));
    await openTab(/Game detail/);
    expect(codes('CH-5212')).toHaveLength(2);
    expect(code('CH-5315')).toBeNull();
    cleanup();

    logServer.mockClear();
    spray.mockResolvedValue(empty);
    const none = (await load())!;
    expect(none.extra.sprayError).toBe(false);
    expect(none.extra.spray!.driving.shots).toBe(0);
    expect(logServer).not.toHaveBeenCalledWith('stats', 'spray', expect.anything(), 'stats_analytics');
    showPlayer(withExtra({ sprayError: none.extra.sprayError, spray: none.extra.spray }));
    await openTab(/Game detail/);
    expect(codes('CH-5315')).toHaveLength(2);
    expect(code('CH-5212')).toBeNull();
  });

  it('CH-5216 a coach whose team list fails is told the rest of the team didn’t load, and it is logged; a list that read is not flagged', async () => {
    tables.current = loaderTables(ten, { golf_team_members: (f) => (isMembership(f) ? { data: { status: 'active' } } : { error: { message: 'boom' } }) });
    const failed = (await load())!;
    expect(failed.teamError).toBe(true);
    expect(failed.teamAvg).toBeNull();
    expect(logServer).toHaveBeenCalledWith('stats', 'teamMembers', expect.anything(), 'teams');
    tables.current = loaderTables(ten);
    expect((await load())!.teamError).toBe(false);
    // A player's own page reads no team list, so it is never flagged.
    expect((await load('player'))!.teamError).toBe(false);
  });

  it('where shots finish is counted, not plotted: the sectors and averages pass on, the dots do not', async () => {
    spray.mockResolvedValue({
      driving: { ...emptyGroup('driving'), plottedShots: 2, averageForwardDistance: 250, playableCount: 1, penaltyCount: 1, dominantSector: 'left', points: [{ id: 'dot' }], summaryBands: [{ sector: 'left', label: 'Left', count: 2, percentage: 100, avgForwardDistance: 250, avgRemainingDistance: 160 }] },
      approach: emptyGroup('approach'),
      scope: { roundId: 'x', roundsIncluded: 1, filterApplied: true },
    });
    tables.current = loaderTables(ten);
    const p = (await load())!;
    expect(p.extra.spray!.driving).toMatchObject({ shots: 2, avgForward: 250, playable: 1, penalty: 1, dominant: 'Left', bands: [{ sector: 'left', count: 2, pct: 100 }] });
    expect(JSON.stringify(p.extra.spray)).not.toContain('dot');
  });

  it('the standing rows: the Tour’s value beside each, a band graded only with 10 putts, big numbers from the round cache; a coach’s team figures pooled, a player’s never', async () => {
    const puttRows = [...Array.from({ length: 10 }, (_, i) => ({ round_id: 'r1', putt_distance_feet: 4, putt_made: i < 7 })), ...Array.from({ length: 9 }, () => ({ round_id: 'r1', putt_distance_feet: 8, putt_made: true }))];
    // A three-putt count stands on a round with its putts recorded (cachedPutts): the cache always writes both.
    const cache = ['r1', 'r2', 'tr1', 'tr2'].map((round_id) => ({ round_id, double_bogeys: 1, triple_plus: 1, penalty_strokes: 1, total_putts: 32, three_putts: 1, sand_attempts: 10, sand_saves: 5, greens_hit: 9, greens_total: 18 }));
    // A teammate's rounds: the team column is the rest of the team (DF-C-17), never the player's own rounds.
    const mate = ten.map((r) => ({ ...r, id: `t${r.id}`, player_id: 'p2' }));
    tables.current = loaderTables([...ten, ...mate], { golf_shots: (f) => (f.some(([k, a]) => k === 'eq' && a[0] === 'shot_type') ? { data: [] } : { data: puttRows }), golf_round_stats_cache: { data: cache } });
    const coach = (await load('coach'))!;
    const row = (p: ChPlayerProfile, l: string) => p.comparisons.find((c) => c.label === l)!;
    // 7 of 10 from 4 feet against the Tour's 4-ft rate, 91.4 (SC-08: weighted by the putts, not the band's plain 90.5);
    // 5–10 feet has 9 putts, under the floor: no value, never a rate of 9.
    expect(row(coach, 'Make 3–5 ft')).toMatchObject({ you: 70, unit: '%' });
    expect(row(coach, 'Make 3–5 ft').bench).toBeCloseTo(91.4, 6);
    expect(row(coach, 'Make 5–10 ft').you).toBeNull();
    // Two doubles or worse in a round of 18 holes: 11.1%, and the same in the team's rounds.
    expect(row(coach, 'Big numbers')).toMatchObject({ you: (2 / 18) * 100, team: (2 / 18) * 100, bench: 2 });
    expect(row(coach, 'Penalty strokes')).toMatchObject({ you: 1, team: 1 });
    expect(row(coach, 'Sand saves')).toMatchObject({ you: 50, team: 50 });
    expect(row(coach, '3-putts per round').team).toBe(1);
    const player = (await load('player'))!;
    expect(player.comparisons.every((c) => c.team == null)).toBe(true);
    expect(row(player, 'Big numbers').you).toBeCloseTo((2 / 18) * 100);
  });
});

/* ─── Game detail: More detail ─── */

describe('Game detail · More detail', () => {
  it('each section has one, closed to start, a native disclosure with its own panels', async () => {
    showPlayer(player());
    await openTab(/Game detail/);
    const more = [...document.querySelectorAll('details.ch-gx-more')] as HTMLDetailsElement[];
    expect(more).toHaveLength(5);
    expect(more.every((d) => !d.open && d.querySelector('summary')!.textContent === 'More detail')).toBe(true);
    expect([...document.querySelectorAll('.ch-gm')].every((s) => s.querySelector('.ch-gx-rule')!.textContent!.includes('18 holes only'))).toBe(true);
  });

  it('every section says which rounds it counts, in the window’s own words', async () => {
    showPlayer(player({ window: 'season' }));
    await openTab(/Game detail/);
    expect(section('scoring').querySelector('.ch-gx-rule')!.textContent).toMatch(/^This season · 10 rounds, 18 holes only \(9-hole rounds are left out\)/);
    cleanup();
    showPlayer(player({ window: 'qualifiers' }));
    await openTab(/Game detail/);
    expect(section('putting').querySelector('.ch-gx-rule')!.textContent).toMatch(/^Qualifier rounds · 10 rounds/);
  });

  it('Scoring: the numbers, outcomes by par, by round type, streaks and the toughest holes', async () => {
    showPlayer(player());
    await openTab(/Game detail/);
    const s = section('scoring');
    const numbers = panel('Scoring numbers');
    expect(tile(numbers, 'Average to par').querySelector('dd')!.textContent).toBe('+1.60');
    expect(tile(numbers, 'Best round').textContent).toContain('72');
    expect(tile(numbers, 'Best round').textContent).toContain('Pinehurst No. 8 · Sep 9');
    expect(tile(numbers, 'Worst round').querySelector('dd')!.textContent).toBe('75');
    // The mix carries the holes behind it: each result's share in the key, and its holes on a tap (stats visuals, piece 6). The
    // shares are whole percents that add up to 100 (largest remainder), so birdie's 10.6% prints as 10%.
    const mix = s.querySelector('.ch-sv-mix')!;
    expect([...mix.querySelectorAll('.ch-sv-mix-key li b')].map((b) => b.textContent)).toEqual(['<1%', '10%', '56%', '27%', '7%']);
    fireEvent.click(mix.querySelector('.ch-sv-mix-seg.is-birdie')!);
    expect(mix.querySelector('.ch-sv-read')!.textContent).toBe('Birdie · 19 of 180 holes · 10% · 1.9 a round');
    fireEvent.click(mix.querySelectorAll('.ch-sv-mix-key li')[4]!);
    expect(mix.querySelector('.ch-sv-read')!.textContent).toBe('Double or worse · 12 of 180 holes · 7% · 1.2 a round · 3 triple or worse');
    const pars = panel('Outcomes by par');
    expect(pars.textContent).toContain('+0.30 / hole · 40 holes');
    expect(pars.querySelectorAll('.ch-gx-pm')).toHaveLength(3);
    const types = panel('By round type');
    expect(tile(types, 'Practice').textContent).toContain('73.4');
    expect(tile(types, 'Practice').textContent).toContain('6 rounds');
    expect(tile(types, 'Tournament').textContent).toContain('1 round');
    const streaks = panel('Streaks and records');
    expect([...streaks.querySelectorAll('dl.ch-gx-tiles > div')].map((d) => d.querySelector('dd')!.textContent)).toEqual(['4', '2', '6', '34', '42 yds']);
    const holes = [...panel('Toughest holes').querySelectorAll('.ch-gx-rank li')];
    expect(holes).toHaveLength(5);
    expect(holes[0]!.textContent).toContain('Hole 7 · Par 4');
    expect(holes[0]!.textContent).toContain('The Cardinal');
    expect(holes[0]!.textContent).toContain('+0.9');
    expect(holes[0]!.querySelector('.ch-loss')).not.toBeNull();
  });

  it('Off the tee: fairways by tee type and club, where tee shots finish, fairways by round, distance for every tee shot', async () => {
    showPlayer(player());
    await openTab(/Game detail/);
    const t = section('tee');
    expect(t.textContent).toContain('74 of 118 attempts');
    // The lead's penalty clause is the tee's own share (par 4s and 5s), never every penalty of the round.
    expect(t.textContent).toContain('0.3 penalty strokes a round come off the tee on par 4s and 5s');
    expect(t.textContent).not.toContain('0.6 penalty strokes a round');
    expect(panel('Distance by club').textContent).toContain('All tee shots');
    expect(panel('Distance by club').textContent).toContain('259');
    expect([...panel('Fairways by tee type').querySelectorAll('.ch-cmp__l')].map((l) => l.firstChild!.textContent)).toEqual(['Par 4', 'Par 5', 'Driver', 'Other clubs']);
    expect(cells(rowOf(panel('Tee miss by club'), 'Driver'))).toEqual(['58%', '42%']);
    const grid = panel('Where tee shots finish').querySelector('.ch-gx-sec')!;
    // One row since 12 Nov (Nick): Left, Center, Right; the fixture's long, short and short-left shots fold into
    // center and left, so center is 71 + 2.
    expect(grid.getAttribute('aria-label')).toContain('118 tee shots by side: Left 25, Center 73, Right 20');
    expect(grid.querySelector('.is-top')!.textContent).toContain('73');
    expect(panel('Where tee shots finish').querySelector('.ch-gm-p__n')!.textContent).toContain('no direction logged count as center');
    expect(panel('Fairways by round').querySelector('svg.ch-gx-line')!.getAttribute('aria-label')).toContain('Aug 30 57%');
  });

  it('Approach: proximity against the Tour on every approach, the green-hit ladder without a Tour tick, and the detail tables', async () => {
    showPlayer(player());
    await openTab(/Game detail/);
    const vs = panel('Proximity against the Tour');
    expect([...vs.querySelectorAll('.ch-lad__b')].map((b) => b.textContent)).toEqual(['50–125', '125–175', '175+']);
    expect(vs.querySelectorAll('.ch-lad__bench')).toHaveLength(3);
    // The green-hit ladder counts greens found only, which is not the Tour's basis: no tick on it.
    expect(panel('Finish when the green is hit').querySelectorAll('.ch-lad__bench')).toHaveLength(0);
    expect(section('approach').querySelector('.ch-gm__t p')!.textContent).toContain('The biggest gap to the Tour is from 125–175 yards, finishing 40 feet away against 30.');
    const nums = panel('Approach numbers');
    expect(tile(nums, 'GIR per round').querySelector('dd')!.textContent).toBe('8.5');
    expect(tile(nums, 'Proximity · green hit').querySelector('dd')!.textContent).toBe('28.0 ft');
    expect(tile(nums, 'GIR · par 5').querySelector('dd')!.textContent).toBe('50%');
    expect(cells(rowOf(panel('Strokes to hole out'), '50–75'))).toEqual(['2.30', '2.60', '—', '19.0 ft']);
    expect(cells(rowOf(panel('Misses by distance'), '150–175'))).toEqual(['22', '41%', '9%', '27%', '23%']);
    expect(panel('Misses by distance').querySelectorAll('tbody tr')).toHaveLength(4);
    expect(panel('Where approaches finish').querySelector('.ch-gx-sec')!.getAttribute('aria-label')).toContain('164 approaches by sector');
    expect(panel('Greens by round').querySelector('svg.ch-gx-line')).not.toBeNull();
  });

  it('Short game: the numbers, strokes to hole out by distance and lie, up and down by where the green was missed, the finish after the chip', async () => {
    showPlayer(player());
    await openTab(/Game detail/);
    const nums = panel('Short-game numbers');
    expect(tile(nums, 'Strokes to hole out').querySelector('dd')!.textContent).toBe('2.40');
    expect(tile(nums, 'Sand saves').querySelector('dd')!.textContent).toBe('4 of 11');
    expect(tile(nums, 'Up and downs').querySelector('dd')!.textContent).toBe('33 of 71');
    const t = panel('Strokes to hole out from around the green');
    expect(cells(rowOf(t, '0–10 yds'))).toEqual(['2.20', '2.10', '2.30', '2.60']);
    expect(cells(rowOf(t, 'All distances'))).toEqual(['2.40', '2.30', '2.60', '2.80']);
    expect(cells(rowOf(panel('Up and down by where the green was missed'), 'Short'))).toEqual(['40%', '30', '42%']);
    expect([...panel('Finish after the chip').querySelectorAll('.ch-cmp__l')].map((l) => l.firstChild!.textContent)).toEqual(['Overall', 'Fairway', 'Rough', 'Sand']);
  });

  it('Putting: nine bands with their counts, the break matrix, misses by break, the practice target, the Tour table and putts by round', async () => {
    showPlayer(player());
    await openTab(/Game detail/);
    const d = panel('Putting by distance');
    expect(d.querySelectorAll('tbody tr')).toHaveLength(9);
    // 57 of 64: from the putts logged with a distance, the count beside it.
    expect(cells(rowOf(d, '0–3 ft')).slice(0, 3)).toEqual(['89%', '64', '10%']);
    expect(cells(rowOf(d, '3–5 ft'))[0]).toBe('63%');
    expect(rowOf(d, '3–5 ft').querySelector('td')!.className).toContain('ch-loss');
    expect(rowOf(d, '0–3 ft').querySelector('td')!.className).not.toMatch(/ch-(gain|loss)/);
    // 35+ ft has 8 putts, under the 10 a band needs to be graded: a rate, but no colour.
    expect(cells(rowOf(d, '35+ ft')).slice(0, 2)).toEqual(['0%', '8']);
    expect(rowOf(d, '35+ ft').querySelector('td')!.className).not.toMatch(/ch-(gain|loss)/);
    const b = panel('Make rate by break and distance');
    expect(b.querySelectorAll('tbody tr')).toHaveLength(10);
    // One figure per cell, the putts behind it on a second line (#2951); the total row sits last, under the firmer rule.
    const c03 = rowOf(b, '0–3 ft').querySelector('td')!;
    expect(c03.querySelector('.ch-gx-v')!.textContent).toBe('90%');
    expect(c03.querySelector('.ch-gx-sub')!.textContent).toBe('20 putts');
    expect([...b.querySelectorAll('tbody tr')].at(-1)!.className).toContain('is-total');
    expect(panel('Practice target').textContent).toContain('20–25 ft putts breaking left to right are converting at 8% (8 putts)');
    expect(cells(rowOf(panel('Short, low and high misses by break'), 'Straight'))).toEqual(['40%', '40%', '20%']);
    const tour = panel('Against the Tour');
    expect(tour.querySelectorAll('tbody tr')).toHaveLength(5);
    expect(cells(rowOf(tour, '3–5 ft'))).toEqual(['63%', '91%', '38', 'Below the Tour']);
    expect(panel('Putts by round').querySelector('svg.ch-gx-line')).not.toBeNull();
  });

  it('every table has a caption and a named scroll region, and every line chart says its values', async () => {
    showPlayer(player());
    await openTab(/Game detail/);
    const tbls = [...document.querySelectorAll('table.ch-gx-tbl')];
    expect(tbls).toHaveLength(9);
    expect(tbls.every((t) => !!t.querySelector('caption')!.textContent && t.closest('[role="region"]')!.getAttribute('aria-label')!.endsWith('scrolls sideways'))).toBe(true);
    expect(tbls.every((t) => [...t.querySelectorAll('tbody th')].every((h) => h.getAttribute('scope') === 'row'))).toBe(true);
    expect([...document.querySelectorAll('svg.ch-gx-line')].every((s) => s.getAttribute('role') === 'img' && s.getAttribute('aria-label')!.length > 20)).toBe(true);
  });

});

/* ─── A panel with nothing behind it says so ─── */

const zero = () => calculateStatsFromShots([], [], []);
/** A window whose rounds have scores and holes but no shots, no spray, no holes ranked and nothing to compare. */
const bare = (over: Partial<ChPlayerProfile['extra']> = {}) =>
  player({
    stats: { ...zero(), roundsPlayed: 3 },
    puttBands: null,
    extra: { ...x, series: { score: [], gir: [], fairway: [], putts: [] }, compare: null, toughest: { holes: [], belowFloor: false, minPlays: 3 }, approach: null, spray: { driving: { shots: 0, avgForward: null, avgRemaining: null, playable: 0, trouble: 0, penalty: 0, dominant: null, bands: [] }, approach: { shots: 0, avgForward: null, avgRemaining: null, playable: 0, trouble: 0, penalty: 0, dominant: null, bands: [] } }, puttBandsNine: null, ...over },
  });

describe('Game detail · states', () => {
  it('CH-5317 every panel with no data behind it says what is missing, in its own words, and is never a zero', async () => {
    showPlayer(bare());
    await openTab(/Game detail/);
    const nothing = codes('CH-5317');
    // Outcomes by par (3), streak hole-out, toughest holes, tee types, tee miss by club, strokes to hole out (approach), misses by distance, sand saves and up and downs, strokes (short), by miss direction, chip finish, putting by distance, break matrix, misses by break, practice target, the Tour table.
    expect(nothing.length).toBeGreaterThanOrEqual(17);
    const words = nothing.map((n) => n.textContent);
    expect(words).toContain('No hole-by-hole scores in this window.');
    expect(words).toContain('No par 4 or par 5 tee shots are logged in this window.');
    expect(words).toContain('No approaches of 50 yards or more are logged in this window.');
    expect(words).toContain('No putts are logged in this window.');
    expect(words.some((w) => /No distance and break has 8 putts yet/.test(w!))).toBe(true);
    expect(panel('Outcomes by par').textContent).toContain('No par 3 holes scored in this window.');
    // A streak that is a count reads as the count; the hole-out with none reads as a dash.
    expect(tile(panel('Streaks and records'), 'Longest hole-out').querySelector('dd')!.textContent).toBe('—');
  });

  it('CH-5311 holes were scored but none has been played three times: toughest holes says how many plays it needs', async () => {
    showPlayer(withExtra({ toughest: { holes: [], belowFloor: true, minPlays: 3 } }));
    await openTab(/Game detail/);
    expect(code('CH-5311')!.textContent).toContain('Need 3+ plays of a hole on one course before it can be ranked.');
    expect(panel('Toughest holes').querySelector('.ch-gx-rank')).toBeNull();
  });

  it('CH-5312 a round type with no rounds in the window reads "No rounds", not an average of nothing', async () => {
    showPlayer(player({ stats: { ...PREVIEW_PLAYER.stats!, tournamentRounds: 0, tournamentScoringAvg: null, qualifyingRounds: 0, qualifyingScoringAvg: null } }));
    await openTab(/Game detail/);
    const types = panel('By round type');
    expect(types.querySelectorAll('[data-ch-code="CH-5312"]')).toHaveLength(2);
    expect(tile(types, 'Tournament').textContent).toContain('No rounds');
    expect(tile(types, 'Tournament').querySelector('dd')!.textContent).toBe('—');
    expect(types.querySelector('dl > div:not(.is-empty)')!.textContent).toContain('Practice');
  });

  it('CH-5314 a line needs two rounds with the figure: each per-round chart says how many it has', async () => {
    showPlayer(bare({ series: { score: [{ label: 'Sep 1', value: 72 }], gir: [], fairway: [{ label: 'Sep 1', value: 60 }], putts: [] } }));
    await openTab(/Game detail/);
    const lines = codes('CH-5314');
    expect(lines).toHaveLength(3);
    expect(lines.map((l) => l.textContent)).toContain('A line needs two rounds with fairway holes; this window has 1.');
    expect(lines.map((l) => l.textContent)).toContain('A line needs two rounds with greens in regulation; this window has 0.');
    expect(document.querySelector('svg.ch-gx-line')).toBeNull();
  });

  it('CH-5315 no tee shots or approaches with a finish logged: where shots finish says so', async () => {
    showPlayer(bare());
    await openTab(/Game detail/);
    const texts = codes('CH-5315').map((c) => c.textContent);
    expect(texts).toEqual(['No tee shots with a finish are logged in this window.', 'No approach shots with a finish are logged in this window.']);
  });

  it('CH-5316 a proximity band under 10 shots says how many it has and is not graded; no approaches at all says so', async () => {
    showPlayer(player());
    await openTab(/Game detail/);
    expect(code('CH-5316')!.textContent).toContain('175+ yards: 7 shots, under 10');
    expect(panel('Proximity against the Tour').querySelectorAll('.ch-lad__fill')).toHaveLength(2);
    cleanup();
    showPlayer(bare());
    await openTab(/Game detail/);
    expect(code('CH-5316')!.textContent).toBe('No approach shots with a finish distance are logged in this window.');
  });

  it('CH-5319 a window with more rounds than the shot-level reads take says the newest 100 are covered', async () => {
    showPlayer(withExtra({ truncated: true }));
    await openTab(/Game detail/);
    expect(code('CH-5319')!.textContent).toContain('cover the newest 100');
    cleanup();
    showPlayer(player());
    await openTab(/Game detail/);
    expect(code('CH-5319')).toBeNull();
  });

  it('without the putt read the chart grades only bands the Tour publishes: 15 to 20 ft is not set against the Tour\'s 15 to 25 ft value', async () => {
    showPlayer(withExtra({ puttsError: true, puttBandsNine: null }, { puttBands: null }));
    await openTab(/Game detail/);
    const marks = [...document.querySelectorAll('.ch-sv-pb__col')].map((el) => [el.querySelector('.ch-sv-pb__lab b')!.textContent, el.querySelector('.ch-sv-pb__dot')!.getAttribute('class')]);
    // 10 to 15 ft (20%, 40 putts) is graded against its own Tour value; 15 to 20 ft (13%, 33 putts) has no mark.
    expect(marks.find(([t]) => t === '20%')![1]).toContain('is-loss');
    expect(marks.find(([t]) => t === '13%')![1]).not.toMatch(/is-(gain|loss)/);
  });

  it('CH-5209 CH-5210 CH-5211 CH-5212 a read that failed says so where its figures would be, and Try again asks the server for the page again; the rest of Game detail is still there', async () => {
    const user = userEvent.setup();
    showPlayer(withExtra({ holesError: true, toughest: null, opening: null, approachError: true, approach: null, sprayError: true, spray: null, puttsError: true }));
    await openTab(/Game detail/);
    expect(code('CH-5209')!.textContent).toContain('Toughest holes didn’t load');
    expect(code('CH-5210')!.textContent).toContain('Proximity against the Tour didn’t load');
    expect(codes('CH-5212')).toHaveLength(2);
    expect(code('CH-5211')!.textContent).toContain('Putts past 20 feet didn’t load');
    // None of them is shown as "none logged".
    expect(code('CH-5311')).toBeNull();
    expect(code('CH-5316')).toBeNull();
    expect(code('CH-5315')).toBeNull();
    // What did load is there.
    expect(panel('Outcomes by par')).toBeTruthy();
    expect(tile(panel('Streaks and records'), 'Most pars in a row').querySelector('dd')!.textContent).toBe('6');
    await user.click(within(code('CH-5209') as HTMLElement).getByRole('button', { name: /Try again/ }));
    expect(router.refresh).toHaveBeenCalled();
  });
});

/* ─── The Rounds tab ─── */

describe('Rounds tab · bests and comparison', () => {
  it('score by round for the whole window, the personal bests with their course and date, and this window against the one before with its change coloured by direction', async () => {
    showPlayer(player());
    await openTab(/Rounds/);
    // The block by its heading's id: Score by round repeats its zone's title, so it names no region of its own (F-0064).
    const card = (id: string) => document.getElementById(id)!.closest('section') as HTMLElement;
    expect(card('rx-score').querySelector('svg.ch-gx-line')!.getAttribute('aria-label')).toContain('Aug 30 73');
    const bests = card('rx-bests');
    expect(tile(bests, 'Best score').textContent).toContain('72');
    expect(tile(bests, 'Best score').textContent).toContain('Pinehurst No. 8 · Sep 9');
    expect(tile(bests, 'Best to par').querySelector('dd')!.textContent).toBe('E');
    expect(tile(bests, 'Best GIR').querySelector('dd')!.textContent).toBe('83%');
    expect(tile(bests, 'Fewest putts').textContent).toContain('Oakmont CC · Oct 12');
    const cmp = card('rx-compare');
    expect(cmp.querySelector('th[scope="col"]:nth-child(2)')!.textContent).toBe('Latest 10');
    // A change is coloured only past two standard errors (A1, the 2 SE rule of the stats and charts audit, CH-05): scoring's +0.7
    // is inside its 1.6, putts 29.8 against 30.6 is just over one of its 0.7, and greens' −5.6 points one of its 5.4, so all three
    // are printed in plain ink.
    expect(cells(rowOf(cmp, 'Scoring avg'))).toEqual(['73.6', '72.9', '+0.7']);
    for (const row of ['Scoring avg', 'Putts per round', 'Greens in regulation']) expect(rowOf(cmp, row).querySelectorAll('td')[2]!.className).not.toMatch(/ch-(gain|loss)/);
    cleanup();
    // Measured at half the error, putts' and greens' changes clear two of them: putts down is better (green), greens down is worse
    // (amber). Scoring's +0.7 against 0.8 still does not.
    const p = player();
    showPlayer({ ...p, extra: { ...p.extra, compare: { ...p.extra.compare!, rows: p.extra.compare!.rows.map((r) => ({ ...r, se: r.se == null ? null : r.se / 2 })) } } });
    await openTab(/Rounds/);
    const sharp = card('rx-compare');
    expect(rowOf(sharp, 'Scoring avg').querySelectorAll('td')[2]!.className).not.toMatch(/ch-(gain|loss)/);
    expect(rowOf(sharp, 'Putts per round').querySelectorAll('td')[2]!.className).toContain('ch-gain');
    expect(rowOf(sharp, 'Greens in regulation').querySelectorAll('td')[2]!.className).toContain('ch-loss');
  });

  it('the comparison says the cut in force: Last 20 is the latest 20 against the 20 before them, never "10"', async () => {
    showPlayer(player({ last: 20, filter: filterFor('last10', 20) }));
    await openTab(/Rounds/);
    expect(document.body.textContent).toContain('Latest 20 rounds and the 20 before them');
    expect(document.body.textContent).not.toMatch(/Latest 10 rounds|the 10 before/);
  });

  it('CH-5313 no earlier window to compare: the season and qualifiers say why, and last 10 says what it needs', async () => {
    showPlayer(withExtra({ compare: null }, { window: 'season' }));
    await openTab(/Rounds/);
    expect(code('CH-5313')!.textContent).toBe('The season has no earlier window to compare with.');
    cleanup();
    showPlayer(withExtra({ compare: null }, { window: 'qualifiers' }));
    await openTab(/Rounds/);
    expect(code('CH-5313')!.textContent).toBe('Qualifier rounds have no earlier window to compare with.');
    cleanup();
    showPlayer(withExtra({ compare: null }));
    await openTab(/Rounds/);
    expect(code('CH-5313')!.textContent).toContain('Comparing starts at 13 rounds');
  });

  it('CH-5314 the score line needs two rounds, and a window with no rounds shows none of it', async () => {
    showPlayer(withExtra({ series: { ...x.series, score: [{ label: 'Sep 1', value: 72 }] } }));
    await openTab(/Rounds/);
    expect(code('CH-5314')!.textContent).toBe('A line needs two rounds; this window has 1.');
    cleanup();
    showPlayer(player({ rounds: [] }));
    await openTab(/Rounds/);
    expect(document.querySelector('[aria-labelledby="rx-bests"]')).toBeNull();
    expect(code('CH-5302')).not.toBeNull();
  });

  it('each round carries its type beside the course', async () => {
    showPlayer(player());
    await openTab(/Rounds/);
    const chips = [...document.querySelectorAll('.ch-gx-type')].map((c) => c.textContent);
    expect(chips).toHaveLength(10);
    expect(chips.slice(0, 4)).toEqual(['Practice', 'Qualifier', 'Practice', 'Tournament']);
    expect(document.querySelector('.ch-gx-type.is-tournament')).not.toBeNull();
  });
});

/* ─── The standing table ─── */

describe('Overview · the zones', () => {
  it('seven zones, one per stat area, each named, with the Tour beside what has one', () => {
    showPlayer(player());
    const zones = [...document.querySelectorAll('.ch-zns .ch-zn__id h2')].map((h) => h.textContent);
    expect(zones).toEqual(['Strokes gained', 'Scoring', 'Off the tee', 'Approach', 'Short game', 'Putting', 'The last rounds']);
    // Each par against the Tour's: the picture names the Tour and a value sits beside every par.
    const pars = document.querySelector('svg[aria-label^="Par 3"]')!;
    expect(pars.getAttribute('aria-label')).toMatch(/Par 3 \+0\.\d+, Par 4 \+\d\.\d+, Par 5/);
    // The approach ranges: 50–125 yd reads 26 ft against the Tour's 18 ft, and amber because it is further.
    const rows = [...document.querySelectorAll('.ch-zrow')];
    const near = rows.find((r) => r.textContent?.startsWith('50–125 yds'))!;
    expect(near.textContent).toContain('26 ft');
    expect(near.querySelector('.ch-ztrack__fill')!.className).toContain('is-loss');
    expect(near.querySelector('.ch-ztrack__tick.is-tour')).not.toBeNull();
  });

  it('CH-5318 a range under its sample floor says what it needs, and only while it has no value', () => {
    showPlayer(player());
    // Proximity 175+ has no value (7 shots): its floor shows; 50–125 has one: none.
    const floors = [...document.querySelectorAll('[data-ch-code="CH-5318"]')].map((f) => f.textContent);
    expect(floors).toEqual(['Needs 10 approaches from the range.']);
  });

  it('a player sees the Tour and no team mark, for every zone too (Q-91)', () => {
    showPlayer(player({ viewer: 'player', comparisons: PREVIEW_PLAYER.comparisons.map((c) => ({ ...c, team: null })) }), null);
    expect(document.querySelector('.ch-zns')!.textContent).not.toMatch(/\bTeam\b/);
    expect(document.querySelector('.ch-lb__team')).toBeNull();
    expect(document.querySelector('.ch-zns')!.textContent).toContain('Tour');
  });

  it('the Tour is the only benchmark in the new panels: no D1, division or college anywhere on a full profile', async () => {
    showPlayer(player());
    const user = userEvent.setup();
    const words = /\bD[123]\b|\bdivision\b|\bcollege\b|\bNCAA\b/i;
    for (const tab of [/Overview/, /Game detail/, /Rounds/, /Development/]) {
      await user.click(screen.getByRole('tab', { name: tab }));
      expect(document.body.textContent).not.toMatch(words);
      expect([...document.querySelectorAll('[aria-label]')].map((e) => e.getAttribute('aria-label')).join(' ')).not.toMatch(words);
    }
  });
});

describe('the early read', () => {
  it('a window with two rounds and no shots shows the new sections as states, not as figures', async () => {
    showPlayer(PREVIEW_PLAYER_EARLY);
    await openTab(/Game detail/);
    expect(code('CH-5301')).not.toBeNull();
    expect(document.querySelector('details.ch-gx-more')).toBeNull();
    await openTab(/Rounds/);
    expect(code('CH-5313')).not.toBeNull();
    expect(tile(document.querySelector('[aria-labelledby="rx-bests"]')!, 'Best score').querySelector('dd')!.textContent).toBe('72');
  });
});

/* ─── Game detail on the phone: the approach section (iPhone brief, 2026-10-01) ─── */

/** A screen, not a phone: nothing matches. */
const wide = () => {
  window.matchMedia = ((q: string) => ({ matches: false, media: q, onchange: null, addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false })) as typeof window.matchMedia;
};

describe('Game detail on the phone · the approach section', () => {
  phoneWidth();

  it('a screen keeps the column chart for the same bands', async () => {
    wide();
    showPlayer(player());
    await openTab(/Game detail/);
    const p = panel('Greens hit by distance');
    expect(p.querySelector('.ch-lad')).not.toBeNull();
    expect(p.querySelector('.ch-brows')).toBeNull();
  });

  it('the type contract in the stylesheet: the value is 28px and 600, its label and scope are 13 to 14px (Dynamic Type steps) in secondary ink, and nothing floors them back to 12px', () => {
    const css = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../styles/stats.css'), 'utf8');
    // The type roles (B1): 28 semibold on one tight line, 14 medium and 13 regular at the steps' own leading.
    expect(css).toMatch(/\.ch-gd\.is-phone \.ch-gm__figs dd:not\(\.ch-gm__sub\) \{\s*font: var\(--ch-type-28-strong\);\s*line-height: var\(--ch-lead-tight\);/);
    expect(css).toMatch(/\.ch-gd\.is-phone \.ch-gm__figs dt \{\s*font: var\(--ch-type-14-medium\);\s*color: var\(--ch-text-secondary\)/);
    expect(css).toMatch(/\.ch-gd\.is-phone \.ch-gm__figs dd\.ch-gm__sub \{\s*font: var\(--ch-type-13\);\s*color: var\(--ch-text-secondary\)/);
    const floor = css.slice(css.indexOf('Phone text floor'));
    expect(floor).not.toMatch(/\.ch-gd\.is-phone \.ch-gm__figs d[td]/);
  });
});
