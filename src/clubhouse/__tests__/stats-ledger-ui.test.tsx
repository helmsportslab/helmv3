import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * The Strokes ledger (docs/clubhouse/team-stats-ledger), behind clubhouse_team_stats_ledger. Readiness (BUILD-BRIEF): flag off is
 * today's page exactly; flag on, every figure it shares with today's page matches; an LPGA team reads "LPGA Tour"; and every
 * state of SCREENS.md that the ledger owns.
 */

const reportSpy = vi.hoisted(() => vi.fn());
vi.mock('../lib/haptics', () => ({ haptic: vi.fn(), hapticScrub: vi.fn() }));
vi.mock('../lib/track', () => ({ chReport: reportSpy, chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/golf/dashboard/stats' }));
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

  it('a men’s team reads PGA Tour; an LPGA team reads LPGA Tour, never PGA, never college', () => {
    show(LEDGER, true);
    expect(ledgerText()).toContain('vs PGA Tour');
    cleanup();
    show({ ...LEDGER, tour: 'lpga' }, true);
    expect(ledgerText()).toContain('vs LPGA Tour');
    expect(ledgerText()).not.toMatch(/vs PGA Tour|\bD1\b|college/i);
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
    expect(text()).toContain('Next event didn’t load. Try again.');
    expect(text()).toContain('Tournaments didn’t load, so the chart has no event dots.');
  });

  it('11 and 12: no next event hides Up next; no mover hides Biggest mover', () => {
    show({ ...LEDGER, nextEvent: null, mover: undefined }, true);
    expect(text()).not.toContain('Up next');
    expect(text()).not.toContain('Biggest mover');
    expect(text()).toContain('Best round this season');
  });

  it('13: a leg above the Tour grows right in gain', () => {
    show({ ...LEDGER, legTotals: [0.6, -0.4, -0.1, 0.2] }, true);
    const bars = [...document.querySelectorAll<HTMLElement>('.ch-stl-legs__bar')];
    expect(bars[0]!.className).toContain('is-gain');
    expect(bars[0]!.style.left).toBe('50%');
    expect(bars[1]!.className).toContain('is-loss');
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
    ['CH-4220', { gapClosed: boom }],
    ['CH-4221', { gapShare: boom }],
    ['CH-4222', { fairwaysRate: boom }],
    ['CH-4223', { players: boom }],
    ['CH-4224', { mover: boom }],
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

  it('full motion: cards rise, the line draws, the ring fills, bars grow and rows fade, once; the figure ends on the exact value', () => {
    motion.mode = 'full';
    show(LEDGER, true);
    const of = (attr: string) => calls.filter((c) => c.el.hasAttribute(attr));
    expect(of('data-ch-ledger-card').map((c) => c.opts.delay)).toEqual(of('data-ch-ledger-card').map((_, i) => CH_STATS_LEDGER.cardStartMs + i * CH_STATS_LEDGER.cardStepMs));
    expect(of('data-ch-ledger-line')[0]!.opts).toMatchObject({ delay: 180, duration: 520 });
    expect(of('data-ch-ledger-ring')[0]!.opts).toMatchObject({ delay: 300, duration: 360 });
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
