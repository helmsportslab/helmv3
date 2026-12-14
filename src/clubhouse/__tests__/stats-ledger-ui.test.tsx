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

import type { ChTeamStats } from '../data/stats-team';
import { formatFixed, formatSigned } from '../lib/format';
import { PREVIEW_TEAM_LEDGER as LEDGER, PREVIEW_TEAM_STATS as TEAM } from '../preview/fixtures-stats';
import { StatsTeam } from '../screens/stats/StatsTeam';
import { ShsTeamSkeleton } from '../screens/stats/ShsSkeleton';
import { StatsTeamBentoSkeleton } from '../screens/stats/StatsBentoSkeleton';
import { asDesktop, asPhone, painted, resetAddress, tree } from '../screens/stats/__tests__/_shs-harness';

const show = (data: ChTeamStats, ledger?: boolean) => render(tree(ledger === undefined ? <StatsTeam data={data} /> : <StatsTeam data={data} ledger={ledger} />));
const code = (c: string) => document.querySelector<HTMLElement>(`[data-ch-code="${c}"]`);
const text = () => document.body.textContent ?? '';
const ledgerText = () => document.querySelector('[data-ch-ledger]')?.textContent ?? '';
/** React's generated ids (useId) differ between two renders in one test; the markup is otherwise compared as is. */
const stable = (html: string) => html.replace(/_r_[a-z0-9]+_/gi, '_r_');

beforeEach(() => resetAddress());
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
