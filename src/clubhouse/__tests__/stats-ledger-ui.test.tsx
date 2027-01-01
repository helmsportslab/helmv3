import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * The Strokes ledger (docs/clubhouse/team-stats-ledger), behind clubhouse_team_stats_ledger. Readiness (BUILD-BRIEF): flag off is
 * today's page exactly; flag on, every figure it shares with today's page matches; a women's team reads its own Tour baseline; and every
 * state of SCREENS.md that the ledger owns.
 */

const reportSpy = vi.hoisted(() => vi.fn());
const refreshSpy = vi.hoisted(() => vi.fn());
vi.mock('../lib/haptics', () => ({ haptic: vi.fn(), hapticScrub: vi.fn() }));
vi.mock('../lib/track', () => ({ chReport: reportSpy, chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: refreshSpy, replace: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/golf/dashboard/stats' }));
vi.mock('@/app/golf/actions/development', () => ({ createFocusArea: vi.fn() }));
// The motion mode the ledger reads: Animations off by default (the final frame), set per test below.
// Both readers, or today's page still counts its hero figure up, and a slow run compares one page mid-count with one that has ended.
const motion = vi.hoisted(() => ({ mode: 'off' as 'full' | 'fade' | 'off', asHydrating: null as 'full' | null }));
vi.mock('../lib/reduced-motion', async (orig) => ({ ...(await orig<typeof import('../lib/reduced-motion')>()), useChMotionMode: () => motion.asHydrating ?? motion.mode, chMotionModeNow: () => motion.mode }));

import type { ChTeamStats } from '../data/stats-team';
import { formatFixed, formatSigned } from '../lib/format';
import { PREVIEW_TEAM_LEDGER as LEDGER, PREVIEW_TEAM_LEDGER_NO_SHOTS as NO_SHOTS, PREVIEW_TEAM_STATS as TEAM } from '../preview/fixtures-stats';
import { StatsTeam } from '../screens/stats/StatsTeam';
import { ShsTeamSkeleton } from '../screens/stats/ShsSkeleton';
import { StatsTeamBentoSkeleton } from '../screens/stats/StatsBentoSkeleton';
import { resetLedgerMotion } from '../screens/stats/ledger/ledger-motion';
import { CH_STATS_LEDGER } from '../lib/motion';
import { asDesktop, asPhone, browserBack, detailShown, painted, resetAddress, tree } from '../screens/stats/__tests__/_shs-harness';

const show = (data: ChTeamStats, ledger?: boolean) => render(tree(ledger === undefined ? <StatsTeam data={data} /> : <StatsTeam data={data} ledger={ledger} />));
const code = (c: string) => document.querySelector<HTMLElement>(`[data-ch-code="${c}"]`);
const text = () => document.body.textContent ?? '';
const ledgerText = () => document.querySelector('[data-ch-ledger]')?.textContent ?? '';
/** React's generated ids (useId) differ between two renders in one test; the markup is otherwise compared as is. */
const stable = (html: string) => html.replace(/_r_[a-z0-9]+_/gi, '_r_');

beforeEach(() => {
  resetAddress();
  resetLedgerMotion();
  refreshSpy.mockClear();
  motion.mode = 'off';
  motion.asHydrating = null;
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

describe('the phone’s note on a thin window', () => {
  it.each([
    [1, 'From 1 round day.'],
    [2, 'From 2 round days.'],
  ])('%i with a score: %s', (n, says) => {
    asPhone();
    show({ ...LEDGER, days: LEDGER.days!.filter((d) => d.score != null).slice(-n) }, true);
    expect(text()).toContain(says);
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
    // The only tables a phone draws are a chart's exact values, behind their disclosure.
    expect(screen.queryAllByRole('table').filter((t) => !t.closest('.ch-values'))).toHaveLength(0);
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
    expect(text()).toContain('Next event didn’t load');
    expect(text()).toContain('Tournaments didn’t load, so the chart has no flags.');
  });

  it.each([
    ['desktop', asDesktop],
    ['phone', asPhone],
  ])('10, %s: Up next that didn’t load can be tried again, and trying asks for the page again', (_name, as) => {
    as();
    show({ ...LEDGER, events: [], nextEvent: null, eventsError: true }, true);
    const tile = screen.getByText('Next event didn’t load').closest<HTMLElement>('.ch-stl-tile')!;
    fireEvent.click(within(tile).getByRole('button', { name: /Try again/ }));
    expect(refreshSpy).toHaveBeenCalledTimes(1);
  });

  it('a heat row opens its player wherever it is clicked, as its arrow says; the name’s own link is not opened twice', () => {
    show(LEDGER, true);
    const row = document.querySelector<HTMLTableRowElement>('.ch-stl-heat__t tr[data-ch-ledger-open]')!;
    const link = row.querySelector('a')!;
    const opened = vi.fn((e: Event) => e.preventDefault());
    link.addEventListener('click', opened);
    fireEvent.click(row.cells[row.cells.length - 1]!);
    expect(opened).toHaveBeenCalledTimes(1);
    fireEvent.click(link);
    expect(opened).toHaveBeenCalledTimes(2);
    // The team's row opens nothing, so it never says it does.
    expect(document.querySelector('.ch-stl-heat__t tr.is-team')!.hasAttribute('data-ch-ledger-open')).toBe(false);
  });

  it('a row’s click reaches its link as it was made: where it landed (lib/nav-once.ts tells a double tap by that) and with its keys', () => {
    show(LEDGER, true);
    const row = document.querySelector<HTMLTableRowElement>('.ch-stl-heat__t tr[data-ch-ledger-open]')!;
    const seen: MouseEvent[] = [];
    row.querySelector('a')!.addEventListener('click', (e) => {
      e.preventDefault();
      seen.push(e as MouseEvent);
    });
    fireEvent.click(row.cells[5]!, { clientX: 640, clientY: 480, detail: 1, metaKey: true, altKey: true });
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ clientX: 640, clientY: 480, detail: 1, metaKey: true, altKey: true, ctrlKey: false, shiftKey: false });
  });

  it('dragging across a row to copy its figures opens nothing', () => {
    show(LEDGER, true);
    const row = document.querySelector<HTMLTableRowElement>('.ch-stl-heat__t tr[data-ch-ledger-open]')!;
    const opened = vi.fn((e: Event) => e.preventDefault());
    row.querySelector('a')!.addEventListener('click', opened);
    window.getSelection()!.selectAllChildren(row.cells[5]!);
    fireEvent.click(row.cells[5]!);
    window.getSelection()!.removeAllRanges();
    expect(opened).not.toHaveBeenCalled();
  });

  // Each failed part says so; two or more share the page's one Try again, and one alone has its own. Never none.
  it.each([
    ['desktop', asDesktop, { puttsError: true, longestError: true }],
    ['desktop', asDesktop, { longestError: true }],
    ['desktop', asDesktop, { eventsError: true, nextEvent: null, events: [], puttsError: true }],
    ['desktop', asDesktop, { eventsError: true, nextEvent: null, events: [], cacheError: true, puttsError: true, longestError: true }],
    ['phone', asPhone, { eventsError: true, nextEvent: null, events: [], cacheError: true }],
    ['phone', asPhone, { eventsError: true, nextEvent: null, events: [] }],
    ['phone', asPhone, { cacheError: true }],
  ])('%s: one Try again for what failed (%#)', async (_name, as, bad) => {
    as();
    show({ ...LEDGER, ...bad }, true);
    if (as === asDesktop) await screen.findByText('Season bests');
    expect(screen.getAllByRole('button', { name: /Try again/ })).toHaveLength(1);
  });

  // --ch-focus-halo is a colour: `box-shadow: var(--ch-focus-halo)` is not a shadow, so it is dropped and the focus is not drawn at all.
  it('keyboard focus is always drawn: no rule takes the outline away, or sets a bare colour as a shadow', async () => {
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/stats-ledger.css'), 'utf8');
    expect(css).not.toMatch(/outline:\s*(none|0)\b/);
    expect(css).not.toMatch(/box-shadow:\s*var\(--ch-focus-halo\)/);
    for (const part of ['pillar', 'tile', 'mrow', 'prow', 'plist__row']) expect(css, part).toMatch(new RegExp(`\\.ch-stl-${part}[^{}]*:focus-visible[^{}]*\\{[^}]*outline: 2px solid var\\(--ch-border-focus\\)`));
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
    ['CH-4225', { detail: boom }],
  ] as const)('CH-4220 CH-4221 CH-4222 CH-4223 CH-4224 CH-4225, %s: a section that crashes stays in its section; the page stands', async (c, bad) => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    show({ ...LEDGER, ...(bad as object) }, true);
    await waitFor(() => expect(code(c)?.textContent ?? '').toMatch(/couldn’t be shown/));
    expect(screen.getByRole('heading', { name: 'Team stats' })).toBeTruthy();
    await act(async () => {});
    expect(reportSpy).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ severity: 'high' }));
    quiet.mockRestore();
  });

});

describe('more detail (packages/more-detail): what to work on, who with, and how the team scores', () => {
  const both = [['desktop', asDesktop], ['phone', asPhone]] as const;

  it.each(both)('%s: one plaque says where to start and opens that part', async (kind, as) => {
    as();
    show(LEDGER, true);
    const plaque = document.querySelectorAll<HTMLElement>('[data-ch-ledger-start]');
    expect(plaque).toHaveLength(1);
    expect(plaque[0]!.getAttribute('aria-label')).toMatch(/^Start with Approach: it costs \d\.\d strokes a round, 55% of the gap\. Losing most: /);
    fireEvent.click(plaque[0]!);
    if (kind === 'desktop') await waitFor(() => expect(document.querySelector('[data-ch-ledger="desk"]')).toBeNull());
    else await detailShown();
  });

  it('a team losing nowhere is not told to start anywhere', () => {
    show({ ...LEDGER, biggestGap: undefined, gapShare: undefined, legTotals: [0.2, 0.4, 0.1, 0.2] }, true);
    expect(document.querySelector('[data-ch-ledger-start]')).toBeNull();
  });

  it.each(both)('%s: scoring by round type narrows the page; the most three-putts opens that player', (_k, as) => {
    as();
    show(LEDGER, true);
    const q = new URL(screen.getByRole('link', { name: /^Qualifying: \+2\.2 a round against par, 12 rounds/ }).getAttribute('href')!, 'http://x').searchParams;
    expect(q.get('type')).toBe('qualifier');
    const c = new URL(screen.getByRole('link', { name: /^Old Town Club: / }).getAttribute('href')!, 'http://x').searchParams;
    expect(c.get('course')).toBe('Old Town Club');
    expect(screen.getByRole('link', { name: /^Jonah Okafor has the most three-putts, 2\.1 a round/ }).getAttribute('href')).toContain('player=jonah');
    expect(screen.getByRole('button', { name: 'Open team scoring' })).toBeTruthy();
  });

  it('with no detail read there is no scoring row, never an empty card', () => {
    show({ ...LEDGER, detail: {} }, true);
    expect(document.querySelector('[data-ch-ledger-scoring]')).toBeNull();
    cleanup();
    show({ ...LEDGER, detail: { kinds: [{ kind: 'practice', toPar: -1, rounds: 4 }] } }, true);
    expect(document.querySelector('[data-ch-ledger-scoring="1"]')).not.toBeNull();
    // The only round type on the page has nowhere narrower to go.
    expect(screen.queryByRole('link', { name: /^Practice:/ })).toBeNull();
  });

  it.each(both)('%s: rounds without shots lead with scoring, say who needs shots, and never draw a card that only waits', (_k, as) => {
    as();
    show(NO_SHOTS, true);
    expect(screen.getByRole('heading', { name: 'Team scoring average' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Rounds with shots' })).toBeTruthy();
    expect(screen.getAllByRole('link', { name: /of 3 rounds with shots\. Open their stats/ }).length).toBeGreaterThan(0);
    expect(ledgerText()).not.toMatch(/Fills in/);
    // The players are listed by what they have, their scoring, lowest first; not as a table of dashes.
    const avgs = [...document.querySelectorAll('[data-ch-ledger-avg]')].map((e) => Number(e.textContent));
    expect(avgs).toHaveLength(NO_SHOTS.grid.length);
    expect(avgs).toEqual([...avgs].sort((a, b) => a - b));
    expect(ledgerText()).not.toMatch(/Early read/);
    expect(document.querySelector('[data-ch-ledger-line]')).not.toBeNull();
    // A part with no strokes gained still shows what its holes say.
    expect(document.querySelector('[data-ch-pillar="putting"]')!.textContent).toMatch(/Putts a round/);
  });

  it('the best on the team in each part is named on its pillar and ringed in the table', () => {
    show(LEDGER, true);
    expect(document.querySelectorAll('.ch-stl-heat__t .is-best').length).toBeGreaterThanOrEqual(4);
    expect(document.querySelector('.ch-stl-legend')!.textContent).toContain('Best');
    expect(document.querySelector('[data-ch-pillar="approach"] .ch-stl-pillar__best')!.textContent).toMatch(/^Best/);
  });

  it.each(both)('%s: the team game names who loses most in each part, and each opens that part of their game', async (_k, as) => {
    as();
    show(LEDGER, true);
    fireEvent.click(document.querySelector<HTMLElement>('[data-ch-pillar="approach"]')!);
    const card = await screen.findByRole('region', { name: 'Who to work with' });
    expect(card.querySelectorAll('[data-ch-legwork]')).toHaveLength(4);
    expect(card.querySelector('[data-ch-legwork].is-on')!.textContent).toContain('Approach');
    const worst = LEDGER.grid.filter((g) => g.legs[1] != null).sort((a, b) => a.legs[1]! - b.legs[1]!)[0]!;
    const link = card.querySelector('[data-ch-legwork].is-on a')!;
    expect(link.getAttribute('aria-label')).toContain(worst.name);
    expect(link.getAttribute('href')).toMatch(/tab=game#gm-approach$/);
  });

  it('the team game opens on the costliest part when none is picked, and a part nobody is measured in says so', async () => {
    show({ ...LEDGER, grid: LEDGER.grid.map((g) => ({ ...g, legs: [null, ...g.legs.slice(1)] })) }, true);
    fireEvent.click(document.querySelector<HTMLElement>('[data-ch-pillar="scoring"]')!);
    cleanup();
    const { LegWork } = await import('../screens/stats/ledger/LegWork');
    render(<LegWork data={{ ...LEDGER, grid: LEDGER.grid.map((g) => ({ ...g, legs: [null, ...g.legs.slice(1)] })) }} leg={null} />);
    expect(document.querySelector('[data-ch-legwork].is-on')!.textContent).toContain('Approach');
    expect(document.querySelector('[data-ch-legwork="tee"]')!.textContent).toContain('No player is measured here yet.');
  });

  it('phone: each player’s four parts are figures with signs, not shades alone, and the best is marked', () => {
    asPhone();
    show(LEDGER, true);
    const first = document.querySelector('.ch-stl-plist__row[data-ch-ledger-player]')!;
    const cells = [...first.querySelectorAll('.ch-stl-plist__leg')].map((e) => e.textContent);
    expect(cells).toHaveLength(4);
    expect(cells.every((t) => /^([+−]\d+\.\d|0\.0|—)$/.test(t!))).toBe(true);
    expect(document.querySelectorAll('.ch-stl-plist__leg.is-best').length).toBeGreaterThanOrEqual(3);
  });

  it('phone: with no strokes gained, a part’s own figure keeps its name beside the Tour’s', () => {
    asPhone();
    show({ ...NO_SHOTS, fairwaysRate: 58, fairwaysTour: 62 }, true);
    expect(document.querySelector('[data-ch-pillar="tee"]')!.textContent).toMatch(/Fairways.*Tour 62%/);
  });

  it('when and where sets each row against the team’s average, under par or over it, always on its rail', () => {
    show({ ...LEDGER, team: { ...LEDGER.team, toParMean: -1.5 }, detail: { kinds: [{ kind: 'tournament', toPar: -2, rounds: 4 }, { kind: 'practice', toPar: -1.5, rounds: 4 }] } }, true);
    const bars = [...document.querySelectorAll<HTMLElement>('.ch-stl-when__rail > span')];
    expect(bars.length).toBeGreaterThan(0);
    for (const b of bars) {
      expect(parseFloat(b.style.left)).toBeGreaterThanOrEqual(0);
      expect(parseFloat(b.style.left) + parseFloat(b.style.width)).toBeLessThanOrEqual(100);
    }
    expect(document.querySelector('.ch-stl-when')!.textContent).toMatch(/0\.5 better.*level/i);
  });

  it('the trend names its first and last week, and marks the best one', () => {
    show(LEDGER, true);
    expect(document.querySelectorAll('.ch-stl-trend__week')).toHaveLength(2);
    expect(document.querySelectorAll('[data-ch-ledger-best]')).toHaveLength(1);
  });

  it('desktop: Team putting lists every distance beside the rings, made, tried and against the Tour', () => {
    show(LEDGER, true);
    const rows = document.querySelectorAll('.ch-stl-putt tbody tr');
    expect(rows).toHaveLength(LEDGER.putting!.bands.length);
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
    // The loaded tile's own title, so the word doesn't change as the page lands.
    expect(text()).toContain('Biggest movers');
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

  // A page opened directly hydrates with the server's answer (full) before React reads the device's; the view that plays is decided then.
  it.each([
    ['fade', 1],
    ['off', 0],
  ] as const)('opened directly with the device on %s: the device’s setting decides, not the server’s', (mode, runs) => {
    motion.mode = mode;
    motion.asHydrating = 'full';
    show(LEDGER, true);
    expect(calls).toHaveLength(runs);
    expect(calls.every((c) => c.el.hasAttribute('data-ch-ledger'))).toBe(true);
    expect(hero().textContent).toBe(formatSigned(LEDGER.team.sgMean));
  });

  // The server's page is already on the screen by then: fading it in from nothing would blank it first.
  it('opened directly under Reduce Motion, the page already drawn stays drawn', async () => {
    const { renderToString } = await import('react-dom/server');
    motion.mode = 'fade';
    const page = tree(<StatsTeam data={LEDGER} ledger />);
    const container = document.body.appendChild(document.createElement('div'));
    container.innerHTML = renderToString(page);
    render(page, { container, hydrate: true });
    await act(() => new Promise<void>((done) => setTimeout(done, 20)));
    expect(calls).toHaveLength(0);
    container.remove();
  });

  it('full motion: the line draws, bars grow and rows fade, once; the figure ends on the exact value', () => {
    motion.mode = 'full';
    show(LEDGER, true);
    const of = (attr: string) => calls.filter((c) => c.el.hasAttribute(attr));
    // The cards' rise is the page's shared cascade (lib/cascade.ts, RD-011).
    expect(of('data-ch-ledger-card')).toEqual([]);
    expect(of('data-ch-ledger-line')[0]!.opts).toMatchObject({ delay: 60, duration: 525 });
    // Only the bars in the first view grow; the rows further down are drawn, since nobody would see them move.
    const bars = document.querySelectorAll('[data-ch-ledger-bar]').length;
    expect(bars).toBeGreaterThan(0);
    expect(document.querySelectorAll('[data-ch-ledger-scoring] [data-ch-ledger-bar]')).toHaveLength(0);
    expect(of('data-ch-ledger-bar').length).toBe(bars);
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

describe('opening and closing a pillar’s detail', () => {
  const pillar = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}: .*Open details$`) });
  /** The leg read in the newest detail: one still sliding away stays in the page beside it. */
  const leg = () => [...document.querySelectorAll('.ch-pscreen')].at(-1)?.querySelector('.ch-shs-drow.is-pinned')?.getAttribute('aria-label') ?? null;

  it('desktop: Overview gives the keyboard back to the pillar that was opened, not the page', async () => {
    show(LEDGER, true);
    fireEvent.click(pillar('Around the green'));
    fireEvent.click(screen.getByRole('button', { name: /Overview/ }));
    await waitFor(() => expect(document.activeElement).toBe(pillar('Around the green')));
  });

  it.each([['the plaque', '[data-ch-ledger-start]'], ['Open team scoring', '[data-ctl="CTL-P004-046"]']])('desktop: %s gets the keyboard back too, not the pillar it shares a detail with', async (_n, sel) => {
    show(LEDGER, true);
    fireEvent.click(document.querySelector<HTMLElement>(sel)!);
    fireEvent.click(await screen.findByRole('button', { name: /Overview/ }));
    await waitFor(() => expect(document.activeElement).toBe(document.querySelector(sel)));
  });

  it('desktop: so does Escape', async () => {
    show(LEDGER, true);
    fireEvent.click(pillar('Scoring'));
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    await waitFor(() => expect(document.activeElement).toBe(pillar('Scoring')));
  });

  it('the phone: Back gives the keyboard back to the pillar that was opened', async () => {
    asPhone();
    show(LEDGER, true);
    fireEvent.click(pillar('Putting'));
    await waitFor(() => expect(detailShown()).toBe('sd-team-game'));
    await browserBack();
    await waitFor(() => expect(document.activeElement).toBe(pillar('Putting')));
  });

  it('the phone: a second pillar opened while the first is still sliding away shows its own leg', async () => {
    asPhone();
    motion.mode = 'full';
    show(LEDGER, true);
    fireEvent.click(pillar('Approach'));
    await waitFor(() => expect(leg()).toMatch(/^Approach/));
    // Slid all the way in, so leaving has somewhere to go.
    await waitFor(() => expect(document.querySelector<HTMLElement>('.ch-pscreen')!.style.transform).not.toContain('100%'), { timeout: 3000 });
    await act(async () => {
      fireEvent.click(document.querySelector('.ch-pbar__back')!);
      await new Promise<void>((done) => window.addEventListener('popstate', () => done(), { once: true }));
    });
    expect(detailShown(), 'still leaving').toBe('sd-team-game');
    fireEvent.click(document.querySelector('[data-ch-ledger="phone"] .ch-stl-prow[aria-label^="Putting"]')!);
    expect(leg()).toMatch(/^Putting/);
  });

  it.each(['Overview', 'Escape'])('desktop: a detail opened from a link stays closed after %s, and its name leaves the address', async (by) => {
    window.history.replaceState(null, '', '/golf/dashboard/stats#sd-team-score');
    show(LEDGER, true);
    await waitFor(() => expect(detailShown()).toBe('sd-team-score'));
    if (by === 'Escape') fireEvent.keyDown(document.body, { key: 'Escape' });
    else fireEvent.click(screen.getByRole('button', { name: /Overview/ }));
    await waitFor(() => expect(detailShown()).toBeNull());
    await waitFor(() => expect(window.location.hash).toBe(''));
    expect(window.location.pathname).toBe('/golf/dashboard/stats');
    await waitFor(() => expect(document.activeElement).toBe(pillar('Scoring')));
  });

  it.each(['Overview', 'Escape'])('desktop: a new window chosen in a linked detail is kept when %s closes it', async (by) => {
    window.history.replaceState(null, '', '/golf/dashboard/stats#sd-team-score');
    show(LEDGER, true);
    await waitFor(() => expect(detailShown()).toBe('sd-team-score'));
    // What the window switch does: the router pushes the new window's address, which names no detail.
    act(() => window.history.pushState(null, '', '/golf/dashboard/stats?window=season'));
    if (by === 'Escape') fireEvent.keyDown(document.body, { key: 'Escape' });
    else fireEvent.click(screen.getByRole('button', { name: /Overview/ }));
    await waitFor(() => expect(detailShown()).toBeNull());
    await act(() => new Promise<void>((done) => setTimeout(done, 50)));
    expect(window.location.search).toBe('?window=season');
    expect(detailShown()).toBeNull();
  });

  // WindowCrossfade's fading copy of the overview is a clone, so it wears .ch-shs-desk too: with this motion it would fade in.
  it('the overview’s return never plays on the copy a new window fades out', async () => {
    const { readFileSync } = await import('node:fs');
    const css = readFileSync('src/clubhouse/styles/stats-ledger.css', 'utf8');
    const rules = css.match(/[^{}]*data-ch-stl-move[^{}]*\{/g)!.join('');
    expect(rules).toContain('.ch-shs-desk');
    expect(rules).not.toMatch(/\.ch-shs-desk(?!:not\(\.ch-shs-xfade-ghost\))/);
  });

  it('desktop says Select, the phone says Tap', () => {
    show(LEDGER, true);
    fireEvent.click(pillar('Putting'));
    fireEvent.click(screen.getByRole('button', { name: /^Putting: .* a round/ }));
    expect(text()).toContain('Select a leg to read it.');
    expect(text()).not.toContain('Tap a');
  });

  it('Team putting explains the Tour’s mark only when one is drawn', () => {
    const bands = LEDGER.putting!.bands;
    const open = (bench: number | null) => {
      cleanup();
      resetAddress();
      show({ ...LEDGER, putting: { ...LEDGER.putting!, bands: bands.map((b) => ({ ...b, bench })) } } as ChTeamStats, true);
      fireEvent.click(pillar('Scoring'));
      return document.querySelector('.ch-shs-dfull .ch-stm-note')!.textContent;
    };
    expect(open(50)).toContain('The mark is the Tour make rate.');
    expect(open(null)).not.toContain('The mark');
  });
});
