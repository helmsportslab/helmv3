import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * The Strokes ledger (docs/clubhouse/team-stats-ledger), behind clubhouse_team_stats_ledger. Readiness (BUILD-BRIEF): flag off is
 * today's page exactly; flag on, every figure it shares with today's page matches; a women's team reads its own Tour baseline; and every
 * state of SCREENS.md that the ledger owns.
 */

const reportSpy = vi.hoisted(() => vi.fn());
vi.mock('../lib/haptics', () => ({ haptic: vi.fn(), hapticScrub: vi.fn() }));
vi.mock('../lib/track', () => ({ chReport: reportSpy, chTrail: vi.fn(), chTagSession: vi.fn() }));
const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh, replace: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/golf/dashboard/stats' }));
vi.mock('@/app/golf/actions/development', () => ({ createFocusArea: vi.fn() }));
// The motion mode the ledger reads: Animations off by default (the final frame), set per test below.
const motion = vi.hoisted(() => ({ mode: 'off' as 'full' | 'fade' | 'off' }));
vi.mock('../lib/reduced-motion', async (orig) => ({ ...(await orig<typeof import('../lib/reduced-motion')>()), useChMotionMode: () => motion.mode }));

import type { ChTeamStats } from '../data/stats-team';
import { formatFixed, formatSigned } from '../lib/format';
import { PREVIEW_TEAM_LEDGER as LEDGER, PREVIEW_TEAM_STATS as TEAM } from '../preview/fixtures-stats';
import { StatsTeam } from '../screens/stats/StatsTeam';
import { ShsTeamSkeleton } from '../screens/stats/ShsSkeleton';
import { StatsTeamBentoSkeleton } from '../screens/stats/StatsBentoSkeleton';
import { LEDGER_PILLARS } from '../screens/stats/ledger/ledger-pillars';
import { partsSentence, pillarChange, pillarsAgainst, playedWeeks, weakestPart } from '../screens/stats/ledger/ledger-model';
import { computeAccessibleName } from 'dom-accessibility-api';
import { expectLabelInName } from './label-in-name';
import { resetLedgerMotion } from '../screens/stats/ledger/ledger-motion';
import { CH_STATS_LEDGER } from '../lib/motion';
import { asDesktop, asPhone, painted, resetAddress, tree } from '../screens/stats/__tests__/_shs-harness';

const show = (data: ChTeamStats, ledger?: boolean) => render(tree(ledger === undefined ? <StatsTeam data={data} /> : <StatsTeam data={data} ledger={ledger} />));
const code = (c: string) => document.querySelector<HTMLElement>(`[data-ch-code="${c}"]`);
const text = () => document.body.textContent ?? '';
const ledgerText = () => document.querySelector('[data-ch-ledger]')?.textContent ?? '';
/** React's generated ids (useId) differ between two renders in one test; the markup is otherwise compared as is. */
const stable = (html: string) => html.replace(/_r_[a-z0-9]+_/gi, '_r_');

beforeEach(() => {
  resetAddress();
  resetLedgerMotion();
  motion.mode = 'off';
});
afterEach(() => {
  cleanup();
  asDesktop();
});

describe('flag off: today’s page, exactly', () => {
  it.each([
    ['desktop', asDesktop],
    ['phone', asPhone],
  ])('%s: the same markup with the flag off as with no flag, even when the ledger’s fields are present', async (_name, as) => {
    as();
    const today = show(TEAM);
    await painted('tplayers');
    const before = stable(today.container.innerHTML);
    cleanup();
    resetAddress();
    const off = show(LEDGER, false);
    await painted('tplayers');
    expect(stable(off.container.innerHTML)).toBe(before);
    expect(document.querySelector('[data-ch-ledger]')).toBeNull();
  });
});

describe('flag on: the ledger', () => {
  it('desktop draws the desk body, and keeps Team putting then Season bests under it', () => {
    show(LEDGER, true);
    expect(document.querySelector('[data-ch-ledger="desk"]')).not.toBeNull();
    expect(document.querySelector('[data-ch="stats-card"]')).toBeNull();
    const keep = document.querySelector('.ch-stl-keep')!;
    expect(keep.textContent).toMatch(/Team putting[\s\S]*Season bests/);
    expect(screen.getAllByRole('table').length).toBeGreaterThan(0);
  });

  it('the phone draws its own body, not the desk', () => {
    asPhone();
    show(LEDGER, true);
    expect(document.querySelector('[data-ch-ledger="phone"]')).not.toBeNull();
    expect(document.querySelector('[data-ch-ledger="desk"]')).toBeNull();
    expect(screen.queryByRole('table')).toBeNull();
    expect(text()).toContain('Five pillars');
  });

  it('the phone shows Where the strokes go, and the weakest leg keeps its key figure beside its tag', () => {
    asPhone();
    show(LEDGER, true);
    expect(document.querySelector('[data-ch-ledger="phone"] .ch-stl-legs')!.textContent).toContain('Where the strokes go');
    const weakest = document.querySelector('.ch-stl-prow.is-weakest .ch-stl-prow__id')!;
    expect(weakest.querySelector('.ch-stl-badge')!.textContent).toBe('Biggest gap');
    // The name, the tag and the key figure: the tag never takes the figure's place.
    expect(weakest.children).toHaveLength(3);
    expect(weakest.lastElementChild!.textContent).toMatch(/\d/);
  });

  it.each([['desk', asDesktop], ['phone', asPhone]] as const)('Best round opens the round itself: %s', (_kind, as) => {
    as();
    show(LEDGER, true);
    const tile = document.querySelector('[data-ctl="CTL-P004-035"]')!;
    expect(tile.getAttribute('href')).toBe('/golf/dashboard/rounds/round-low');
    expect(tile.getAttribute('aria-label')).toMatch(/Open the round$/);
  });

  it('Up next opens the tournament, or the calendar entry when it is only on the calendar', () => {
    show(LEDGER, true);
    const next = () => document.querySelector('[data-ctl="CTL-P004-036"]')!.getAttribute('href');
    expect(next()).toBe('/golf/dashboard/tournaments/ev-3');
    cleanup();
    show({ ...LEDGER, nextEvent: { ...LEDGER.nextEvent!, source: 'calendar' } }, true);
    expect(next()).toBe('/golf/dashboard/calendar?date=2027-02-09&event=ev-3');
  });

  it('the phone keeps Season bests, inside Team scoring', async () => {
    asPhone();
    show(LEDGER, true);
    fireEvent.click(screen.getByRole('button', { name: /^Scoring:/ }));
    await waitFor(() => expect(text()).toContain('Season bests'));
    expect(text()).toContain('Longest putt made');
  });

  it('every figure it shares with today’s page matches', async () => {
    show(TEAM);
    await painted('tgame');
    const todaySg = document.querySelector('.ch-shs-bigv')!.textContent!;
    cleanup();
    resetAddress();
    show(LEDGER, true);
    const hero = document.querySelector('.ch-stl-hero__v')!.textContent!;
    expect(hero).toContain(formatSigned(TEAM.team.sgMean));
    expect(todaySg).toContain(formatSigned(TEAM.team.sgMean));
    // The legs, the scoring average and each player's total are the page's own figures.
    const legs = [...document.querySelectorAll('.ch-stl-legs__v')].map((n) => n.textContent);
    expect(legs).toEqual([...TEAM.legTotals.map((v) => formatSigned(v)), formatSigned(TEAM.team.sgMean)]);
    expect(text()).toContain(formatFixed(TEAM.figures.find((f) => f.key === 'score')!.value));
    for (const g of TEAM.grid.filter((r) => r.total != null)) expect(text()).toContain(formatSigned(g.total));
  });

  it('a men’s team reads vs Tour; a women’s team reads its own baseline and never claims LPGA figures, PGA or college', () => {
    show(LEDGER, true);
    expect(ledgerText()).toContain('vs Tour');
    cleanup();
    show({ ...LEDGER, tour: 'lpga' }, true);
    expect(ledgerText()).toContain("vs the women's Tour baseline");
    expect(ledgerText()).not.toMatch(/\bL?PGA\b|\bD1\b|college/i);
  });

  it('a pillar opens the team game at its leg (OPEN-DECISIONS 6)', async () => {
    asPhone();
    show(LEDGER, true);
    fireEvent.click(screen.getByRole('button', { name: /^Approach:/ }));
    await waitFor(() => expect(document.querySelector('[data-ch-shs-detail]')?.getAttribute('data-ch-shs-detail')).toBe('sd-team-game'));
    expect(screen.getByRole('button', { name: /^Approach: .* a round/, pressed: true })).toBeTruthy();
  });
});

describe('the ledger’s states (SCREENS.md)', () => {
  it('10: tournaments that didn’t load: no pins, the quiet Up next line, the footnote says so', () => {
    show({ ...LEDGER, events: [], nextEvent: null, eventsError: true }, true);
    expect(document.querySelector('[data-ch-ledger-pin]')).toBeNull();
    expect(text()).toContain('Next event didn’t load.');
    // The words had no control under them (stats root cause STAT-C38).
    fireEvent.click(document.querySelector('[data-ctl="CTL-P004-042"]')!);
    expect(refresh).toHaveBeenCalled();
    expect(text()).toContain('Tournaments didn’t load, so the chart has no event dots.');
  });

  it('11 and 12: no next event hides Up next; no player measured hides Biggest movers', () => {
    show({ ...LEDGER, nextEvent: null, movers: undefined }, true);
    expect(text()).not.toContain('Up next');
    expect(text()).not.toContain('Biggest mover');
    expect(text()).toContain('Best round this season');
  });

  // Stats root cause STAT-C3 (stats-03): the largest change either way was drawn under a fixed green rising arrow.
  it('a player who slipped falls in loss, a player who climbed rises in gain, and each opens their own detail', () => {
    show({ ...LEDGER, movers: [{ playerId: 'ada', name: 'Ada Lin', leg: 3, delta: -1.4 }, { playerId: 'bo', name: 'Bo Fox', leg: 1, delta: 0.9 }] }, true);
    const rows = [...document.querySelectorAll<HTMLElement>('[data-ch-ledger-mover]')];
    expect(rows.map((r) => r.getAttribute('data-ch-ledger-mover'))).toEqual(['down', 'up']);
    expect(rows[0]!.querySelector('.lucide-arrow-down')).toBeTruthy();
    expect(rows[0]!.querySelector('.ch-stl-mrow__v')!.className).toContain('is-loss');
    expect(rows[1]!.querySelector('.lucide-arrow-up')).toBeTruthy();
    expect(rows[1]!.querySelector('.ch-stl-mrow__v')!.className).toContain('is-gain');
    expect(rows[0]!.getAttribute('aria-label')).toMatch(/^Ada Lin, putting, worse by 1\.4 a round/i);
    expect(rows[0]!.getAttribute('href')).toContain('ada');
  });
  it('nobody past their normal swing: one plain line, no name', () => {
    show({ ...LEDGER, movers: [] }, true);
    expect(text()).toContain('No one has moved past their normal swing.');
    expect(document.querySelector('[data-ch-ledger-mover]')).toBeNull();
  });

  // Stats root cause STAT-C2 (stats-02): the ring set the first week with rounds against the last, whatever lay between.
  const sgWith = (delta: number | null, se: number | null) => LEDGER.figures.map((f) => (f.key === 'sg' ? { ...f, delta, se } : f));
  it.each([true, false])('weeks −6, −3, −3, −3, −5 claim no progress (desktop %s)', (desk) => {
    if (!desk) asPhone();
    show({ ...LEDGER, team: { ...LEDGER.team, sg: [-6, -3, -3, -3, -5], sgHalves: { delta: 0.5, se: 0.9 } }, weeks: LEDGER.weeks.slice(0, 5), weekStarts: LEDGER.weekStarts!.slice(0, 5), sgWeekRounds: [1, 8, 8, 8, 2], figures: sgWith(null, null) }, true);
    expect(text()).not.toMatch(/gap closed|is closed/i);
    expect(document.querySelector('.ch-stl-ring')).toBeNull();
    expect(text()).toContain('No clear change, newer weeks against older. Up 0.5, and 1.8 either way is a normal swing.');
    // The two weeks on under three rounds are open dots.
    expect(document.querySelectorAll('[data-ch-ledger-thin]')).toHaveLength(2);
  });
  it('a change past its normal swing says which way; inside it, no clear change; unmeasured says so', () => {
    show({ ...LEDGER, figures: sgWith(-1.6, 0.6) }, true);
    expect(text()).toContain('Worse than the window before. Down 1.6, and 1.2 either way is a normal swing.');
    cleanup();
    show({ ...LEDGER, figures: sgWith(-0.8, 0.6) }, true);
    expect(text()).toContain('No clear change from the window before. Down 0.8, and 1.2 either way is a normal swing.');
    cleanup();
    show({ ...LEDGER, figures: sgWith(-0.8, null) }, true);
    expect(text()).toContain('Down 0.8 from the window before, on too few rounds to call it a change.');
  });
  it('the usual week is drawn behind the trend and named', () => {
    show({ ...LEDGER, sgUsual: { lo: -3, hi: -2 } }, true);
    expect(document.querySelector('[data-ch-ledger-usual]')).toBeTruthy();
    expect(text()).toContain('The band is the team’s usual week.');
  });

  it('13: a leg above the Tour grows right in gain', () => {
    show({ ...LEDGER, legTotals: [0.6, -0.4, -0.1, 0.2] }, true);
    const bars = [...document.querySelectorAll<HTMLElement>('.ch-stl-legs__bar')];
    expect(bars[0]!.className).toContain('is-gain');
    expect(bars[0]!.style.left).toBe('50%');
    expect(bars[1]!.className).toContain('is-loss');
  });

  // Stats root cause STAT-C36 (stats-30): four legs read weeks against weeks beside a Scoring that read the ten rounds before.
  it('all five pillars change against the same thing, said once above the list', () => {
    asPhone();
    show(LEDGER, true);
    expect(document.querySelector('.ch-stl-sech .ch-stl-key')!.textContent).toBe('change vs previous 10');
    expect(LEDGER_PILLARS.map((p) => pillarChange(p, LEDGER)?.words.includes('vs previous 10'))).toEqual(Array(5).fill(true));
    const first = { ...LEDGER, legChanges: undefined, figures: LEDGER.figures.map((f) => ({ ...f, delta: null })) };
    expect(pillarsAgainst(first)?.words).toBe('vs the earlier weeks');
    expect(LEDGER_PILLARS.map((p) => pillarChange(p, first)?.words).filter((w) => w && !w.includes('vs the earlier weeks'))).toEqual([]);
    // No leg change read against the window before: the leg has no chip, never the other comparison's.
    expect(pillarChange(LEDGER_PILLARS[0]!, { ...LEDGER, legChanges: undefined })).toBeNull();
  });

  // STAT-C31's sibling (stats-31, EAR-C68): four coloured squares a coach had to decode, and a name that hid the words on the row.
  it('a phone row writes the weakest part, reads all four aloud, and is named by its own words', () => {
    asPhone();
    show(LEDGER, true);
    const rows = [...document.querySelectorAll<HTMLElement>('[data-ctl="CTL-P004-041"]')];
    const g = LEDGER.grid.find((r) => r.total != null && r.legs.every((v) => v != null))!;
    const row = rows.find((r) => r.textContent!.includes(g.name))!;
    expect(row.textContent).toContain(`Weakest: ${weakestPart(g.legs)}`);
    expect(computeAccessibleName(row)).toContain(partsSentence(g.legs));
    for (const r of rows) expectLabelInName(r, r.querySelector('b')!.textContent!);
    expect(rows.some((r) => r.hasAttribute('aria-label') || r.querySelector('.ch-stl-plist__id[aria-hidden]'))).toBe(false);
  });
  it('a desk row’s name holds the words on its face', () => {
    show(LEDGER, true);
    for (const r of document.querySelectorAll<HTMLElement>('[data-ctl="CTL-P004-040"]')) expectLabelInName(r);
  });

  // STAT-C37 (stats-32): March and October weeks joined into one line under "Last 8 weeks".
  it('the weeks trend holds weeks played, breaks over missing weeks and opens the dot of a thin one', () => {
    const at = ['2026-03-02', '2026-03-09', '2026-10-05', '2026-10-12'];
    expect(playedWeeks([-1, -2, -3, -4], at, 8, [9, 1, 9, 9])).toEqual({ values: [-1, -2, null, -3, -4], thin: [false, true, false, false, false] });
    expect(playedWeeks([-1, null, -3, -4], at, 2)).toEqual({ values: [-3, -4], thin: [false, false] });
    show(LEDGER, true);
    expect(text()).toContain('Last 8 weeks played');
  });

  it('15: estimated strokes gained is said in the footnote; nothing estimated, no footnote', () => {
    show({ ...LEDGER, sgMix: { measured: 40, estimated: 10, estimatedCounted: true } }, true);
    expect(text()).toContain('Some rounds are estimated from scorecards.');
    cleanup();
    show({ ...LEDGER, sgMix: { measured: 50, estimated: 0, estimatedCounted: true } }, true);
    expect(document.querySelector('.ch-stl-foot')).toBeNull();
  });

  it('8: a player with no strokes gained yet is an early read, last, on one line', () => {
    show(LEDGER, true);
    const rows = [...document.querySelectorAll('.ch-stl-heat__t tbody tr')];
    expect(rows.at(-1)!.className).toContain('is-early');
    expect(rows.at(-1)!.textContent).toMatch(/Early read/);
  });

  it('no sample figure ships: the prototype’s footnote is never drawn', () => {
    show(LEDGER, true);
    expect(text()).not.toMatch(/Sample figures/i);
  });

  const boom = new Proxy([], { get: () => { throw new Error('boom'); } }) as never;
  it.each([
    ['CH-4220', { sgWeekRounds: boom }],
    ['CH-4221', { gapShare: boom }],
    ['CH-4222', { fairwaysRate: boom }],
    ['CH-4223', { players: boom }],
    ['CH-4224', { movers: boom }],
  ] as const)('CH-4220 CH-4221 CH-4222 CH-4223 CH-4224, %s: a section that crashes stays in its section; the page stands', async (c, bad) => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    show({ ...LEDGER, ...(bad as object) }, true);
    await waitFor(() => expect(code(c)?.textContent ?? '').toMatch(/couldn’t be shown/));
    expect(screen.getByRole('heading', { name: 'Team stats' })).toBeTruthy();
    await act(async () => {});
    expect(reportSpy).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ severity: 'high' }));
    quiet.mockRestore();
  });

});

describe('loading: the ledger’s own shape, only with the flag on', () => {
  it('the skeleton brings its own styles, so it is never drawn bare before the page arrives', async () => {
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const src = readFileSync(join(process.cwd(), 'src/clubhouse/screens/stats/ledger/LedgerSkeleton.tsx'), 'utf8');
    expect(src).toContain("import '../../../styles/stats-ledger.css'");
  });

  it.each([
    ['desk', () => <StatsTeamBentoSkeleton ledger />],
    ['phone', () => <ShsTeamSkeleton ledger />],
  ] as const)('%s: one busy page that says Loading, the ledger’s cards with titles, static bars', (kind, skel) => {
    render(tree(skel()));
    const main = document.querySelector('main')!;
    expect(main.getAttribute('aria-busy')).toBe('true');
    expect(main.getAttribute('aria-label')).toMatch(/^Loading /);
    expect(document.querySelector(`[data-ch-ledger-skel="${kind}"]`)).not.toBeNull();
    expect(text()).toContain('Team strokes gained a round');
    expect(document.querySelectorAll('[data-ch-ledger-skel] .ch-skel').length).toBeGreaterThan(3);
    // Nothing to press while it loads.
    expect(document.querySelector('[data-ch-ledger-skel] a, [data-ch-ledger-skel] button')).toBeNull();
  });

  it('flag off: today’s skeletons, no ledger shape', () => {
    render(tree(<StatsTeamBentoSkeleton />));
    render(tree(<ShsTeamSkeleton />));
    expect(document.querySelector('[data-ch-ledger-skel]')).toBeNull();
  });
});

describe('the first view’s motion (owner’s choice 2026-12-13, signed off 2026-12-14; MOTION.md)', () => {
  const calls: Array<{ el: Element; keyframes: Keyframe[]; opts: KeyframeAnimationOptions }> = [];
  const proto = Element.prototype as Element & { animate?: unknown };
  const had = proto.animate;
  let frames: FrameRequestCallback[] = [];
  beforeEach(() => {
    calls.length = 0;
    frames = [];
    proto.animate = function (this: Element, keyframes: Keyframe[], opts: KeyframeAnimationOptions) {
      calls.push({ el: this, keyframes, opts });
      return {} as Animation;
    };
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      frames.push(cb);
      return frames.length;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
  });
  afterEach(() => {
    proto.animate = had;
    vi.restoreAllMocks();
  });
  const flush = (now: number) =>
    act(() => {
      const run = frames;
      frames = [];
      for (const cb of run) cb(now);
    });
  const hero = () => document.querySelector('.ch-stl-hero__v .ch-num')!;

  it('Animations off: the final frame on the first render, and nothing runs', () => {
    motion.mode = 'off';
    show(LEDGER, true);
    expect(hero().textContent).toBe(formatSigned(LEDGER.team.sgMean));
    expect(calls).toEqual([]);
    // Other parts of the page may ask for a frame; the figure never runs, so it stays final after them.
    flush(5000);
    expect(hero().textContent).toBe(formatSigned(LEDGER.team.sgMean));
    expect(hero().getAttribute('aria-label')).toBeNull();
  });

  it('Reduce Motion: one 180 ms fade of the body, figures at once, no rise, draw, fill or grow', () => {
    motion.mode = 'fade';
    show(LEDGER, true);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.el.getAttribute('data-ch-ledger')).toBe('desk');
    expect(calls[0]!.keyframes).toEqual([{ opacity: 0 }, { opacity: 1 }]);
    expect(calls[0]!.opts.duration).toBe(CH_STATS_LEDGER.fadeMs);
    expect(hero().textContent).toBe(formatSigned(LEDGER.team.sgMean));
  });

  it('full motion: cards rise, the line draws, bars grow and rows fade, once; the figure ends on the exact value', () => {
    motion.mode = 'full';
    show(LEDGER, true);
    const of = (attr: string) => calls.filter((c) => c.el.hasAttribute(attr));
    expect(of('data-ch-ledger-card').map((c) => c.opts.delay)).toEqual(of('data-ch-ledger-card').map((_, i) => CH_STATS_LEDGER.cardStartMs + i * CH_STATS_LEDGER.cardStepMs));
    expect(of('data-ch-ledger-line')[0]!.opts).toMatchObject({ delay: 180, duration: 520 });
    expect(of('data-ch-ledger-bar').length).toBe(5);
    expect(of('data-ch-ledger-heat-row')[0]!.opts).toMatchObject({ delay: 380, duration: 180 });
    expect(calls.every((c) => c.opts.fill === 'backwards')).toBe(true);
    // The figure counts from 0 and names its final value throughout.
    expect(hero().getAttribute('aria-label')).toBe(formatSigned(LEDGER.team.sgMean));
    flush(1000);
    flush(1000 + CH_STATS_LEDGER.figureStartMs + CH_STATS_LEDGER.figureMs / 2);
    expect(hero().textContent).not.toBe('');
    flush(1000 + CH_STATS_LEDGER.figureStartMs + CH_STATS_LEDGER.figureMs + 1);
    expect(hero().textContent).toBe(formatSigned(LEDGER.team.sgMean));
    expect(hero().getAttribute('aria-label')).toBeNull();
    // Once per session: the next view draws the final frame.
    cleanup();
    calls.length = 0;
    show(LEDGER, true);
    expect(calls).toEqual([]);
    expect(hero().textContent).toBe(formatSigned(LEDGER.team.sgMean));
  });
});
