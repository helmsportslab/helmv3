import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LazyMotion, domAnimation } from 'motion/react';
import { useAppearancePreferences } from '@/hooks/golf/use-appearance-preferences';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Stats (player): every numbered state in docs/clubhouse/catalog/stats-player.md, found by its number. */

const hapticSpy = vi.hoisted(() => vi.fn());
vi.mock('../lib/haptics', () => ({ haptic: hapticSpy }));
const reportSpy = vi.hoisted(() => vi.fn());
const trailSpy = vi.hoisted(() => vi.fn());
vi.mock('../lib/track', () => ({ chReport: reportSpy, chTrail: trailSpy, chTagSession: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
const search = vi.hoisted(() => ({ current: new URLSearchParams() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, useSearchParams: () => search.current }));
const createFocusArea = vi.hoisted(() => vi.fn());
const answer = vi.hoisted(() => ({ accept: vi.fn(), decline: vi.fn() }));
vi.mock('@/app/golf/actions/development', () => ({ createFocusArea, acceptFocusArea: answer.accept, declineFocusArea: answer.decline }));
vi.mock('@/lib/auth/session', () => ({ getGolfSessionProfile: vi.fn() }));
vi.mock('../routes/team', () => ({ resolveClubhouseTeam: vi.fn(), resolveOwnStatsTeam: vi.fn(async () => null) }));
vi.mock('../data/stats-team', () => ({ loadTeamStats: vi.fn() }));
vi.mock('../data/stats-player', () => ({ loadPlayerProfile: vi.fn() }));
// The loader tests below run the real loader (vi.importActual) on a fake Supabase and a fake shot-level read.
const logServer = vi.hoisted(() => vi.fn());
vi.mock('../lib/track-server', () => ({ chLogServer: logServer }));
const tables = vi.hoisted(() => ({ current: {} as import('./supabase-fake').ChFakeTables }));
vi.mock('@/lib/supabase/server', async () => (await import('./supabase-fake')).fakeServer(tables));
const detailed = vi.hoisted(() => vi.fn());
const getSpray = vi.hoisted(() => vi.fn());
vi.mock('@/app/golf/actions/stats-data', () => ({ getDetailedStats: detailed, getSprayChartData: getSpray }));
const emptyGroup = (family: 'driving' | 'approach') => ({ family, totalShots: 0, plottedShots: 0, averageForwardDistance: null, averageRemainingDistance: null, playableCount: 0, troubleCount: 0, penaltyCount: 0, dominantSector: null, points: [], summaryBands: [] });
const emptySpray = () => ({ driving: emptyGroup('driving'), approach: emptyGroup('approach'), scope: { roundId: 'overall', roundsIncluded: 0, filterApplied: false } });

import { getGolfSessionProfile } from '@/lib/auth/session';
import type { ChPlayerProfile } from '../data/stats-player';
import { loadPlayerProfile } from '../data/stats-player';
import { calculateStatsFromShots } from '@/lib/utils/golf-stats-calculator-shots';
import { loadTeamStats } from '../data/stats-team';
import { resolveClubhouseTeam } from '../routes/team';
import { StatsPlayer } from '../screens/stats/StatsPlayer';
import { ClubhouseStatsRoute, NotOnTeam, StatsNoTeam } from '../routes/stats';
import { ToastProvider } from '../ui/Toast';
import { unsignedTones } from './_tone-sign';
import { CrumbProvider, useCrumbTrail } from '../shell/crumbs';
import { PhoneChromeProvider, usePhoneChromeState } from '../shell/phone-chrome';
import { PREVIEW_PLAYER, PREVIEW_PLAYER_EARLY, PREVIEW_READS_FAILED } from '../preview/fixtures-stats';
import { GameDetail } from '../screens/stats/GameDetail';
import { filterFor } from '../data/stats-filter';
import { ClubhouseMarker } from '../shell/context';
import StatsLoading from '@/app/golf/(dashboard)/dashboard/stats/loading';
import './dialog-polyfill';

// A swap's leaving copy (ui/Swap.tsx) is hidden from assistive tech while it fades; read the live one.
const code = (c: string) => [...document.querySelectorAll(`[data-ch-code="${c}"]`)].find((e) => !e.closest('.ch-swap__body[aria-hidden]')) ?? null;
const livePanel = () => [...document.querySelectorAll('.ch-st-panel')].find((e) => !e.closest('.ch-swap__body[aria-hidden]')) ?? null;
async function expectCode(c: string, text?: RegExp) {
  await waitFor(() => expect(code(c)).not.toBeNull());
  if (text) expect(code(c)!.textContent).toMatch(text);
}
function Trail() {
  return <p data-testid="trail">{useCrumbTrail()?.join(' › ') ?? 'nav'}</p>;
}
function shell(node: React.ReactNode) {
  return (
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <CrumbProvider>
          <div className="ch-root" data-ui="clubhouse">
            <Trail />
            {node}
          </div>
        </CrumbProvider>
      </ToastProvider>
    </LazyMotion>
  );
}
/** A page as a first visit sees it: no tab kept from an earlier test, no address naming one, no detail open. */
function fresh() {
  window.sessionStorage.clear();
  search.current = new URLSearchParams();
  window.history.replaceState(null, '', window.location.pathname);
}

function wrap(node: React.ReactNode) {
  return render(shell(node));
}
// A test that chooses a window chooses it for the filter too (the screens read the filter, whose window is the window).
const player = (over: Partial<ChPlayerProfile> = {}): ChPlayerProfile => ({ ...PREVIEW_PLAYER, ...(over.window ? { filter: filterFor(over.window) } : {}), ...over });
const show = (data: ChPlayerProfile, coachId: string | null = 'c1') => wrap(<StatsPlayer layout="tabs" data={data} coachId={coachId} />);
const openTab = (user: ReturnType<typeof userEvent.setup>, name: RegExp) => user.click(screen.getByRole('tab', { name }));

beforeEach(() => {
  hapticSpy.mockClear();
  reportSpy.mockClear();
  trailSpy.mockClear();
  logServer.mockClear();
  router.refresh.mockClear();
  router.push.mockClear();
  createFocusArea.mockReset();
});

describe('Stats player · saves', () => {
  it('CH-5101 CH-5001 51201 a focus area needs a name; a failed save keeps the text, the sheet stays open, and the failure is reported low', async () => {
    const user = userEvent.setup();
    createFocusArea.mockResolvedValue({ success: false, error: 'nope' });
    show(player());
    await user.click(screen.getByRole('button', { name: 'Add focus area' }));
    await user.click(screen.getByRole('button', { name: 'Propose focus area' }));
    await expectCode('CH-5101', /at least three characters/);
    expect(hapticSpy).not.toHaveBeenCalledWith('warning');
    expect(createFocusArea).not.toHaveBeenCalled();
    await user.type(screen.getByRole('textbox', { name: 'What to work on' }), 'Lag putting');
    await user.click(screen.getByRole('button', { name: 'Propose focus area' }));
    await expectCode('CH-5001', /Couldn’t add the focus area for/);
    expect((screen.getByRole('textbox', { name: 'What to work on' }) as HTMLInputElement).value).toBe('Lag putting');
    expect(screen.getByRole('dialog', { name: 'Add a focus area for Jonah' })).toBeTruthy();
    expect(reportSpy).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ surface: 'stats', action: 'stats.addFocusArea', severity: 'low' }));
  });

  it('CH-5401 adding shows its progress and cannot be pressed twice', async () => {
    const user = userEvent.setup();
    createFocusArea.mockImplementation(() => new Promise(() => {}));
    show(player());
    await user.click(screen.getByRole('button', { name: 'Add focus area' }));
    await user.type(screen.getByRole('textbox', { name: 'What to work on' }), 'Lag putting');
    await user.click(screen.getByRole('button', { name: 'Propose focus area' }));
    await expectCode('CH-5401', /Adding…/);
    // A busy key stays focusable: aria-disabled, not the disabled attribute (component behaviour audit 2026-12-03, B1).
    expect((code('CH-5401')!.closest('button') as HTMLButtonElement).getAttribute('aria-disabled')).toBe('true');
  });
});

describe('Stats player · reads that fail', () => {
  it('CH-5201 51401 rounds do not load; Try again asks the server for the whole page again', async () => {
    const user = userEvent.setup();
    show(player({ roundsError: true }));
    await expectCode('CH-5201', /Rounds didn’t load/);
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(router.refresh).toHaveBeenCalled();
  });

  it('CH-5202 shot-level detail does not load: Game detail says so instead of zeros', async () => {
    const user = userEvent.setup();
    show(player({ statsError: true }));
    await openTab(user, /Game detail/);
    await expectCode('CH-5202', /Shot-level detail didn’t load/);
  });

  it('CH-5203 development items do not load', async () => {
    const user = userEvent.setup();
    show(player({ devError: true }));
    await openTab(user, /Development/);
    await expectCode('CH-5203', /Some development items didn’t load/);
  });

  it('CH-5204 CH-5206 CH-5207 52301 a crash stays inside its tab, and is reported high with its section', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const user = userEvent.setup();
    show(player({ comparisons: null as never, focusAreas: null as never, rounds: [{ ...PREVIEW_PLAYER.rounds[0]!, course: {} as never }] }));
    await expectCode('CH-5204', /The overview couldn’t be shown/);
    expect(screen.getByRole('tablist')).toBeTruthy();
    await openTab(user, /Rounds/);
    await expectCode('CH-5206', /The rounds table couldn’t be shown/);
    await openTab(user, /Development/);
    await expectCode('CH-5207', /Development couldn’t be shown/);
    for (const surface of ['stats.player.overview', 'stats.player.rounds', 'stats.player.development'])
      expect(reportSpy).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ surface, severity: 'high' }));
    quiet.mockRestore();
  });

  it('CH-5003 CH-5004 CH-5404 a player answers a proposed focus area: Accept starts it, Decline sets it aside; a coach only sees it waiting', async () => {
    const user = userEvent.setup();
    router.refresh.mockClear();
    const proposed = { id: 'f9', title: 'Lag putting', baseline: 40, current: 40, target: 60, metric: 'lag', status: 'proposed' };
    const mine = player({ viewer: 'player', focusAreas: [...PREVIEW_PLAYER.focusAreas, proposed] });
    let release: (v: { success: boolean; error?: string }) => void = () => {};
    answer.accept.mockImplementation(() => new Promise((r) => (release = r)));
    show(mine, null);
    await openTab(user, /Development/);
    const group = screen.getByRole('group', { name: 'Answer Lag putting' });
    // Only the proposed one takes an answer.
    expect(screen.getAllByRole('group', { name: /^Answer / })).toHaveLength(1);
    await user.click(within(group).getByRole('button', { name: 'Accept' }));
    await expectCode('CH-5404', /Accepting…/);
    expect(within(group).getByRole('button', { name: 'Decline' })).toHaveProperty('disabled', true);
    expect(answer.accept).toHaveBeenCalledWith('f9');
    release({ success: false, error: 'nope' });
    await expectCode('CH-5003', /Couldn’t accept Lag putting/);
    expect(router.refresh).not.toHaveBeenCalled();
    answer.accept.mockResolvedValue({ success: true });
    await user.click(within(group).getByRole('button', { name: 'Accept' }));
    await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1));
    answer.decline.mockResolvedValue({ success: false, error: 'nope' });
    await user.click(within(group).getByRole('button', { name: 'Decline' }));
    expect(answer.decline).toHaveBeenCalledWith('f9');
    await expectCode('CH-5004', /Couldn’t decline Lag putting/);
    answer.decline.mockResolvedValue({ success: true });
    await user.click(within(group).getByRole('button', { name: 'Decline' }));
    await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(2));
    cleanup();
    show(player({ focusAreas: [proposed] }));
    await openTab(user, /Development/);
    expect(screen.getByText('Proposed, waiting to be accepted')).toBeTruthy();
    expect(screen.queryByRole('group', { name: /^Answer / })).toBeNull();
  });

  it('CH-5205 game detail that crashes is contained', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const user = userEvent.setup();
    show(player({ stats: { ...PREVIEW_PLAYER.stats!, roundsPlayed: 3, approachByDistance: null } as never, bench: null as never }));
    await openTab(user, /Game detail/);
    await expectCode('CH-5205', /Game detail couldn’t be shown/);
    quiet.mockRestore();
  });
});

describe('Stats player · empty', () => {
  it('CH-5301 no shot-by-shot rounds', async () => {
    const user = userEvent.setup();
    show(player({ stats: null }));
    await openTab(user, /Game detail/);
    await expectCode('CH-5301', /No shot-by-shot rounds in this window/);
  });

  it('CH-5302 is the filtered empty with its body wherever a tab has no rounds, and once per tab (Overview’s scoring form drew a bare one)', async () => {
    const user = userEvent.setup();
    show(player({ rounds: [] }));
    for (const tab of [/^Rounds/, /^Overview/]) {
      await openTab(user, tab);
      await waitFor(() => expect(document.querySelectorAll('[data-ch-code="CH-5302"]')).toHaveLength(1));
      const only = document.querySelector('[data-ch-code="CH-5302"]')!;
      expect(only.getAttribute('data-ch-state')).toBe('filtered');
      expect(only.textContent).toMatch(/Try This season to see every round posted since August\./);
    }
  });

  it('CH-5303 CH-5304 no focus areas, no goals', async () => {
    const user = userEvent.setup();
    show(player({ focusAreas: [], goals: [] }));
    await openTab(user, /Development/);
    await expectCode('CH-5303', /No focus areas yet/);
    await expectCode('CH-5304', /No goals set/);
  });

  it('CH-5305 an early read says what will move', () => {
    show(PREVIEW_PLAYER_EARLY);
    expect(code('CH-5305')!.textContent).toMatch(/Early read\. .+ Strokes gained shows once there are three/);
  });

  it('CH-5309 an early read with no strokes gained: the desktop says it in one line, as the phone does, not a chart of dashes', () => {
    show(PREVIEW_PLAYER_EARLY);
    expect(code('CH-5309')!.textContent).toMatch(/No strokes gained in this window.*after three rounds with shots/);
    expect(screen.queryByRole('heading', { name: 'Where the strokes go' })).toBeNull();
    cleanup();
    show(PREVIEW_PLAYER);
    expect(code('CH-5309')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Where the strokes go' })).toBeTruthy();
  });

  it('CH-5306 CH-5307 a player not on the team, for a coach and for a player', () => {
    wrap(<NotOnTeam coach />);
    expect(code('CH-5306')!.textContent).toMatch(/That player isn’t on your team/);
    expect(screen.getByRole('link', { name: 'Back to roster' }).getAttribute('href')).toBe('/golf/dashboard/roster');
    wrap(<NotOnTeam coach={false} />);
    expect(code('CH-5307')!.textContent).toMatch(/Your stats aren’t available/);
  });

  it('CH-4309 no team yet', () => {
    wrap(<StatsNoTeam coach />);
    expect(code('CH-4309')!.textContent).toMatch(/You aren’t on a team yet/);
  });
});

describe('Stats player · opened from a link', () => {
  const selected = () => screen.getByRole('tab', { selected: true }).textContent;

  it('52001 the profile tabs are one stop: arrows, Home and End move and select', async () => {
    const user = userEvent.setup();
    wrap(<StatsPlayer layout="tabs" data={player()} coachId="c1" />);
    const tabs = screen.getAllByRole('tab');
    expect(tabs.filter((t) => t.tabIndex === 0)).toEqual([tabs[0]]);
    tabs[0]!.focus();
    await user.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(tabs[1]);
    expect(tabs[1]!.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tabpanel').getAttribute('aria-labelledby')).toBe(tabs[1]!.id);
    await user.keyboard('{ArrowLeft}{ArrowLeft}');
    expect(document.activeElement).toBe(tabs[tabs.length - 1]);
    await user.keyboard('{Home}');
    expect(selected()).toBe(tabs[0]!.textContent);
    await user.keyboard('{End}');
    expect(document.activeElement).toBe(tabs[tabs.length - 1]);
  });

  it("50102 ?tab=rounds opens the Rounds tab (Roster's All N, D-53)", () => {
    wrap(<StatsPlayer layout="tabs" data={player()} coachId="c1" initialTab="rounds" />);
    expect(selected()).toMatch(/Rounds/);
    expect(screen.getByRole('tabpanel').getAttribute('aria-labelledby')).toBe('tab-rounds');
  });

  it('CH-5808 a round in the table opens its review; a round the review can\'t open stays text', () => {
    const id = '5b0c6a1e-2f4d-4c8e-9a7b-1d2e3f4a5b6c';
    const [first, second] = PREVIEW_PLAYER.rounds;
    wrap(<StatsPlayer layout="tabs" data={player({ rounds: [{ ...first!, id }, { ...second!, id: 'not-a-uuid' }] })} coachId="c1" initialTab="rounds" />);
    const link = screen.getByRole('link', { name: `${first!.course}, ${first!.date}: open the round` });
    expect(link).toHaveAttribute('href', `/golf/dashboard/rounds/${id}`);
    expect(screen.queryByRole('link', { name: `${second!.course}, ${second!.date}: open the round` })).toBeNull();
  });

  it('50102 no tab, or one that does not exist, opens Overview', () => {
    const { unmount } = wrap(<StatsPlayer layout="tabs" data={player()} coachId="c1" initialTab="sg" />);
    expect(selected()).toMatch(/Overview/);
    unmount();
    show(player());
    expect(selected()).toMatch(/Overview/);
  });
});

describe('Stats player · haptics and accessibility', () => {
  it('CH-5701 52301 changing tabs ticks and leaves a breadcrumb; the current tab does neither', async () => {
    const user = userEvent.setup();
    show(player());
    await openTab(user, /Overview/);
    expect(hapticSpy).not.toHaveBeenCalled();
    expect(trailSpy).not.toHaveBeenCalled();
    await openTab(user, /Rounds/);
    expect(hapticSpy).toHaveBeenCalledWith('select');
    expect(trailSpy).toHaveBeenCalledWith('stats tab rounds');
  });

  it('CH-5801 tabs are real tabs: selected state, controlled panel', async () => {
    const user = userEvent.setup();
    show(player());
    await openTab(user, /Rounds/);
    const tab = screen.getByRole('tab', { name: /Rounds/ });
    expect(tab.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tabpanel').getAttribute('aria-labelledby')).toBe(tab.id);
  });

  it('CH-5802 a coach reads "Stats › name" in the top bar; a player keeps the navigation trail', () => {
    show(player());
    expect(screen.getByTestId('trail').textContent).toBe(`Stats › ${PREVIEW_PLAYER.name}`);
  });

  it('CH-5803 the strokes gained route and hero figures read as text', () => {
    show(player());
    // A focusable group now (the arrow keys read each leg), no longer a flat image.
    const route = screen.getAllByRole('group').find((i) => /Strokes gained per round by leg/.test(i.getAttribute('aria-label') ?? ''))!;
    expect(route.getAttribute('aria-label')).toMatch(/Off the tee .+, Approach .+, Around green .+, Putting .+/);
    const figs = document.querySelector('.ch-pf-hero__figs')!;
    for (const child of figs.children) for (const el of child.children) expect(['DT', 'DD']).toContain(el.tagName);
  });
});

describe('Stats player · phone (v2, Coach - Stats - Mobile.html)', () => {
  const real = window.matchMedia;
  beforeEach(() => {
    window.matchMedia = ((q: string) => ({ ...real(q), matches: q === '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' })) as typeof window.matchMedia;
    router.push.mockClear();
  });
  afterEach(() => {
    window.matchMedia = real;
  });
  /** The shell's phone top bar, where the page's PhoneTop renders. */
  function SlotHost() {
    const { setSlot } = usePhoneChromeState();
    return <div ref={setSlot} data-testid="phone-top" />;
  }
  const phone = (data: ChPlayerProfile, initialTab?: string, coachId: string | null = 'c1') =>
    wrap(
      <PhoneChromeProvider>
        <SlotHost />
        <StatsPlayer layout="tabs" data={data} coachId={coachId} initialTab={initialTab} />
      </PhoneChromeProvider>,
    );
  const top = () => screen.getByTestId('phone-top');

  it('CH-5003 on the phone a player answers a proposed focus area too; a coach does not', async () => {
    const user = userEvent.setup();
    const proposed = { id: 'f9', title: 'Lag putting', baseline: 40, current: 40, target: 60, metric: 'lag', status: 'proposed' };
    answer.accept.mockResolvedValue({ success: true });
    phone(player({ viewer: 'player', focusAreas: [proposed] }), 'dev', null);
    await user.click(within(screen.getByRole('group', { name: 'Answer Lag putting' })).getByRole('button', { name: 'Accept' }));
    expect(answer.accept).toHaveBeenCalledWith('f9');
    cleanup();
    phone(player({ focusAreas: [proposed] }), 'dev');
    expect(screen.getByText('Proposed, waiting to be accepted')).toBeTruthy();
    expect(screen.queryByRole('group', { name: /^Answer / })).toBeNull();
  });

  it('Share copies the player’s link; a blocked clipboard says so (CH-5002)', async () => {
    const user = userEvent.setup();
    phone(player());
    const copy = vi.spyOn(navigator.clipboard, 'writeText');
    await user.click(within(top()).getByRole('button', { name: 'Share Jonah’s stats' }));
    await waitFor(() => expect(copy).toHaveBeenCalledWith(`${window.location.origin}/golf/dashboard/stats?player=jonah`));
    expect(await screen.findByText('Link copied')).toBeTruthy();
    copy.mockRejectedValueOnce(new Error('blocked'));
    await user.click(within(top()).getByRole('button', { name: 'Share Jonah’s stats' }));
    await expectCode('CH-5002', /Couldn.t share the link/);
    expect(hapticSpy).toHaveBeenCalledWith('error');
  });

  it('a player: My stats as a section root (no back link), no Share, no Message, no Add', () => {
    phone(player({ viewer: 'player' }), undefined, null);
    expect(top().textContent).toContain('My stats');
    expect(within(top()).queryByRole('heading')).toBeNull();
    expect(within(top()).queryByRole('button', { name: 'Back to More' })).toBeNull();
    expect(within(top()).queryByRole('button', { name: /Share/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /Message/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add focus area' })).toBeNull();
  });

  it('Add focus area opens the same sheet as desktop', async () => {
    const user = userEvent.setup();
    phone(player());
    await user.click(screen.getByRole('button', { name: 'Add focus area' }));
    expect(await screen.findByRole('dialog', { name: 'Add a focus area for Jonah' })).toBeTruthy();
  });

  it('CH-5305 CH-5301 CH-5303 CH-5304 an early read: the note, and each empty section says so', () => {
    phone(PREVIEW_PLAYER_EARLY);
    for (const c of ['CH-5305', 'CH-5301', 'CH-5303', 'CH-5304']) expect(code(c)).not.toBeNull();
  });

  it('CH-5201 CH-5202 CH-5203 failed reads: notices, never zeros', () => {
    // Rounds that did not load hide every section that reads them (the game section included), so shot-level detail that failed
    // beside them has no section to say so in: its own notice shows when the rounds did load.
    phone(player({ roundsError: true, statsError: true, stats: null, devError: true }));
    for (const c of ['CH-5201', 'CH-5203']) expect(code(c)).not.toBeNull();
    expect(code('CH-5301')).toBeNull();
    expect(code('CH-5202')).toBeNull();
    cleanup();
    phone(player({ statsError: true, stats: null }));
    expect(code('CH-5202')).not.toBeNull();
    expect(code('CH-5301')).toBeNull();
  });

  it('C-24 CH-5213 the round cache does not load: the phone says so above the figures', () => {
    phone(player({ cacheError: true }));
    expect(code('CH-5213')!.textContent).toMatch(/fairways, greens, putts and scrambling are missing/);
  });
});

/* ── The route: who may open what (category 08) ── */

const OWN = '9c1d5e7a-2b3f-4a6c-8d0e-1f2a3b4c5d6e';
const OTHER = '3f8e2a4c-1b7d-4c1e-9a5b-6d2f7e8a9b01';
type RouteEl = React.ReactElement<{ data: ChPlayerProfile; coachId: string | null; initialTab?: string; coach?: boolean }>;
const asCoach = () => {
  vi.mocked(getGolfSessionProfile).mockResolvedValue({ coach: { id: 'c1' }, player: null } as never);
  vi.mocked(resolveClubhouseTeam).mockResolvedValue({ role: 'coach', teamId: 't1', coachId: 'c1' });
};
const asPlayer = () => {
  vi.mocked(getGolfSessionProfile).mockResolvedValue({ coach: null, player: { id: OWN } } as never);
  vi.mocked(resolveClubhouseTeam).mockResolvedValue({ role: 'player', teamId: 't1', playerId: OWN });
};

describe('Stats player · who may open what', () => {
  beforeEach(() => {
    vi.mocked(getGolfSessionProfile).mockReset();
    vi.mocked(resolveClubhouseTeam).mockReset();
    vi.mocked(loadPlayerProfile).mockReset();
    vi.mocked(loadTeamStats).mockReset();
  });

  it('50803 a player gets their own profile whatever the address says: ?player= is never read, and no team figure is loaded', async () => {
    asPlayer();
    vi.mocked(loadPlayerProfile).mockResolvedValue(player({ viewer: 'player', id: OWN }));
    for (const query of [{}, { player: OTHER }, { player: 'not-an-id' }, { player: OWN, window: 'season' }]) {
      vi.mocked(loadPlayerProfile).mockClear();
      const el = (await ClubhouseStatsRoute(query)) as RouteEl;
      expect(el.type).toBe(StatsPlayer);
      // No coach id: the profile has no focus-area editor, and the server is told this is the player's own view.
      expect(el.props.coachId).toBeNull();
      expect(loadPlayerProfile).toHaveBeenCalledTimes(1);
      expect(loadPlayerProfile).toHaveBeenCalledWith({ viewer: 'player', teamId: 't1', playerId: OWN, window: 'window' in query ? 'season' : 'last10', filter: filterFor('window' in query ? 'season' : 'last10') });
    }
    expect(loadTeamStats).not.toHaveBeenCalled();
  });

  it('CH-4309 CH-5307 50803 a player with no active team sees the no-team state; one the profile cannot find on the roster sees "not available"; a signed-out request renders nothing', async () => {
    asPlayer();
    vi.mocked(resolveClubhouseTeam).mockResolvedValue(null);
    const none = (await ClubhouseStatsRoute({ player: OTHER })) as RouteEl;
    expect(none.type).toBe(StatsNoTeam);
    expect(none.props.coach).toBe(false);
    expect(loadPlayerProfile).not.toHaveBeenCalled();
    wrap(none);
    expect(code('CH-4309')!.textContent).toMatch(/Your stats show here once a coach adds you to a team roster/);
    // The team resolved, but the roster has no row for this player when the profile is read (removed in between).
    asPlayer();
    vi.mocked(loadPlayerProfile).mockResolvedValue(null);
    const gone = (await ClubhouseStatsRoute({})) as RouteEl;
    expect(gone.type).toBe(NotOnTeam);
    expect(gone.props.coach).toBe(false);
    vi.mocked(getGolfSessionProfile).mockResolvedValue(null);
    expect(await ClubhouseStatsRoute({})).toBeNull();
  });

  it('50804 CH-5306 a coach opens ?player= against their own team only: the team comes from the session, and a player the loader cannot find, or an id that is not an id, is "not on your team"', async () => {
    asCoach();
    vi.mocked(loadPlayerProfile).mockResolvedValue(player());
    const ok = (await ClubhouseStatsRoute({ player: OTHER, window: 'qualifiers', tab: 'rounds' })) as RouteEl;
    expect(ok.type).toBe(StatsPlayer);
    expect(ok.props.coachId).toBe('c1');
    expect(ok.props.initialTab).toBe('rounds');
    // C2: CoachHelm's reads are handed over as a promise that streams in behind the profile, never awaited first.
    expect(typeof (ok.props as { reads?: PromiseLike<unknown> }).reads?.then).toBe('function');
    expect(loadPlayerProfile).toHaveBeenCalledWith({ viewer: 'coach', teamId: 't1', playerId: OTHER, window: 'qualifiers', filter: filterFor('qualifiers') });
    // Another team's player, or a removed one: the loader answers null.
    vi.mocked(loadPlayerProfile).mockResolvedValue(null);
    const off = (await ClubhouseStatsRoute({ player: OTHER })) as RouteEl;
    expect(off.type).toBe(NotOnTeam);
    expect(off.props.coach).toBe(true);
    // Not shaped like an id: the same answer, and no read is made (the database would answer 22P02).
    vi.mocked(loadPlayerProfile).mockClear();
    for (const junk of ['not-an-id', "1' or '1'='1", '../../x']) {
      const bad = (await ClubhouseStatsRoute({ player: junk })) as RouteEl;
      expect(bad.type).toBe(NotOnTeam);
    }
    expect(loadPlayerProfile).not.toHaveBeenCalled();
    // A coach with no team gets the no-team state, whatever the address says.
    vi.mocked(resolveClubhouseTeam).mockResolvedValue(null);
    const none = (await ClubhouseStatsRoute({ player: OTHER })) as RouteEl;
    expect(none.type).toBe(StatsNoTeam);
    expect(none.props.coach).toBe(true);
    expect(loadPlayerProfile).not.toHaveBeenCalled();
  });

  it('CH-5306 an old player page or genome link (the players/[playerId] layout sends a coach to ?player=<id>&tab=game) for an id on no roster draws "not on your team", never an error', async () => {
    asCoach();
    vi.mocked(loadPlayerProfile).mockResolvedValue(null);
    // The same id and address as the e2e smoke in e2e/golf-critical-paths.spec.ts; the redirect itself is pinned in alias.test.ts.
    const el = (await ClubhouseStatsRoute({ player: '00000000-0000-4000-8000-000000000000', tab: 'game' })) as RouteEl;
    expect(el.type).toBe(NotOnTeam);
    expect(el.props.coach).toBe(true);
    wrap(el);
    expect(screen.getByRole('heading', { name: 'That player isn’t on your team' })).toBeTruthy();
    expect(code('CH-5306')).not.toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('50102 the address picks the window: last10 unless it says season or qualifiers', async () => {
    asCoach();
    vi.mocked(loadPlayerProfile).mockResolvedValue(player());
    for (const [given, want] of [
      [undefined, 'last10'],
      ['season', 'season'],
      ['qualifiers', 'qualifiers'],
      ['everything', 'last10'],
    ] as const) {
      vi.mocked(loadPlayerProfile).mockClear();
      await ClubhouseStatsRoute({ player: OTHER, window: given });
      expect(loadPlayerProfile).toHaveBeenCalledWith(expect.objectContaining({ window: want }));
    }
  });

  it("50803 50806 a player's own profile is theirs alone: Your stats, no Message, no Add focus area, no way back to the team, no pager, no team column", () => {
    show(player({ viewer: 'player', teamAvg: null, nav: null, comparisons: PREVIEW_PLAYER.comparisons.map((c) => ({ ...c, team: null })) }), null);
    expect(screen.getByRole('heading', { level: 1, name: 'Your stats' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Message/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /focus area/i })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add' })).toBeNull();
    expect(screen.queryByRole('link', { name: /Team stats/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /player$/ })).toBeNull();
    // The crumb trail is the navigation's, not "Stats › name".
    expect(screen.getByTestId('trail').textContent).toBe('nav');
    expect(document.querySelector('.ch-zns')!.textContent).toContain('Tour');
    expect(document.querySelector('.ch-lb__team')).toBeNull();
  });
});

/* ── The loader on a fake Supabase ── */

const DAY = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
type Filters = Array<[string, unknown[]]>;
const isMembership = (f: Filters) => f.some(([k]) => k === 'in');
function profileTables(over: import('./supabase-fake').ChFakeTables = {}): import('./supabase-fake').ChFakeTables {
  return {
    golf_teams: { data: { gender: 'men' } },
    golf_players: { data: { id: OTHER, first_name: 'Jonah', last_name: 'Okafor', graduation_year: 2029, hometown: 'Charlotte', state: 'NC', handicap: 3.9, handicap_index: null } },
    golf_team_members: (f) => (isMembership(f) ? { data: { status: 'active' } } : { data: [{ player_id: OTHER }, { player_id: 'p2' }] }),
    golf_rounds: { data: [{ id: 'r1', player_id: OTHER, round_date: DAY, total_score: 74, score_to_par: 2, front_nine: 37, back_nine: 37, holes_played: 18, status: 'completed', round_type: 'tournament' }] },
    golf_round_stats_cache: { data: [{ round_id: 'r1', greens_hit: 12, greens_total: 18, total_putts: 30, scramble_attempts: 4, scrambles_converted: 2 }] },
    golf_pga_standards: { data: [{ metric_id: 'gir_pct', pga_tour_value: 67 }] },
    golf_player_focus_areas: { data: [] },
    golf_goals: { data: [] },
    ...over,
  };
}
const realLoader = async () => (await vi.importActual<typeof import('../data/stats-player')>('../data/stats-player')).loadPlayerProfile;
const loadAs = async (viewer: 'coach' | 'player' = 'coach', playerId = OTHER, window: 'last10' | 'season' | 'qualifiers' = 'season') =>
  (await realLoader())({ viewer, teamId: 't1', playerId, window });

describe('Stats player · the loader', () => {
  beforeEach(() => {
    tables.current = profileTables();
    detailed.mockReset();
    detailed.mockResolvedValue({ ...PREVIEW_PLAYER.stats!, roundsPlayed: 1 });
    getSpray.mockReset();
    getSpray.mockResolvedValue(emptySpray());
  });

  it('50611 CH-5306 a player or membership read that fails raises the route error view; it is never shown as "not on your team"', async () => {
    tables.current = profileTables({ golf_team_members: (f) => (isMembership(f) ? { error: { message: 'boom' } } : { data: [] }) });
    await expect(loadAs()).rejects.toThrow(/player profile read failed/);
    expect(logServer).toHaveBeenCalledWith('stats', 'membership', expect.anything(), 'teams');
    logServer.mockClear();
    tables.current = profileTables({ golf_players: { error: { message: 'boom' } } });
    await expect(loadAs()).rejects.toThrow(/player profile read failed/);
    expect(logServer).toHaveBeenCalledWith('stats', 'player', expect.anything());
    // A read that worked and found nobody is the other answer: null, which the route shows as "not on your team".
    tables.current = profileTables({ golf_team_members: (f) => (isMembership(f) ? { data: null } : { data: [] }) });
    expect(await loadAs()).toBeNull();
    tables.current = profileTables({ golf_players: { data: null } });
    expect(await loadAs()).toBeNull();
  });

  it('50804 the roster check is this team, this player, active or inactive only: a pending or removed member is not on the team; an inactive one opens as Inactive', async () => {
    let seen: Filters = [];
    tables.current = profileTables({
      golf_team_members: (f) => {
        if (!isMembership(f)) return { data: [{ player_id: OTHER }] };
        seen = f;
        return { data: { status: 'inactive' } };
      },
    });
    const profile = await loadAs();
    expect(seen).toContainEqual(['eq', ['team_id', 't1']]);
    expect(seen).toContainEqual(['eq', ['player_id', OTHER]]);
    expect(seen).toContainEqual(['in', ['status', ['active', 'inactive']]]);
    expect(profile!.status).toBe('inactive');
  });

  it('50803 a player is compared with the Tour only: their own rounds are the only ones read, there is no team average or pager, and shot detail is asked for their own id', async () => {
    const roundReads: Filters[] = [];
    tables.current = profileTables({
      golf_team_members: (f) => (isMembership(f) ? { data: { status: 'active' } } : { data: [{ player_id: 'someone-else' }] }),
      golf_rounds: (f) => {
        roundReads.push(f);
        return { data: [{ id: 'r1', player_id: OWN, round_date: DAY, total_score: 74, score_to_par: 2, front_nine: 37, back_nine: 37, holes_played: 18, status: 'completed', round_type: 'tournament' }] };
      },
    });
    const profile = await loadAs('player', OWN);
    expect(profile!.viewer).toBe('player');
    expect(profile!.teamAvg).toBeNull();
    expect(profile!.nav).toBeNull();
    expect(profile!.comparisons.every((c) => c.team == null)).toBe(true);
    expect(roundReads.flat()).toContainEqual(['in', ['player_id', [OWN]]]);
    expect(JSON.stringify(roundReads)).not.toContain('someone-else');
    // The detail is asked for exactly the window's own rounds (their ids), not a date preset.
    expect(detailed).toHaveBeenCalledWith(OWN, ['r1']);
  });

  it('50805 CH-5202 shot detail the server refuses (it answers empty for a caller who is not the player or their coach) shows as "didn\'t load", never as zeros', async () => {
    detailed.mockResolvedValue({ ...PREVIEW_PLAYER.stats!, roundsPlayed: 0 });
    const denied = await loadAs();
    expect(denied!.statsError).toBe(true);
    expect(denied!.stats).toBeNull();
    expect(logServer).toHaveBeenCalledWith('stats', 'detailedStatsEmpty', expect.any(String), 'stats_analytics');
    logServer.mockClear();
    detailed.mockRejectedValue(new Error('boom'));
    const thrown = await loadAs();
    expect(thrown!.statsError).toBe(true);
    expect(logServer).toHaveBeenCalledWith('stats', 'detailedStats', expect.anything(), 'stats_analytics');
    // The id the server is asked about is the profile's, and the window travels as its round ids.
    detailed.mockResolvedValue({ ...PREVIEW_PLAYER.stats!, roundsPlayed: 1 });
    await loadAs('coach', OTHER, 'last10');
    expect(detailed).toHaveBeenLastCalledWith(OTHER, ['r1']);
    // A window with no rounds asks for nothing: no detail, and no "didn't load" for a read that was never made.
    detailed.mockClear();
    const none = await loadAs('coach', OTHER, 'qualifiers');
    expect(detailed).not.toHaveBeenCalled();
    expect(none!.stats).toBeNull();
    expect(none!.statsError).toBe(false);
  });

  // Swap audit C-14: a timed-out shot read comes back as getDetailedStats' round-level fallback, which counts the rounds but
  // scores no hole. Game detail showed its zero birdies, pars and scrambling as the player's figures.
  it('C-14 the detail’s round-level fallback (rounds counted, no hole scored) shows as "didn\'t load", never as zeros', async () => {
    const fallback = calculateStatsFromShots([], [], []);
    detailed.mockResolvedValue({ ...fallback, roundsPlayed: 1, holesPlayed: 18, scoringAverage: 72 });
    const profile = await loadAs();
    expect(profile!.statsError).toBe(true);
    expect(profile!.stats).toBeNull();
    expect(logServer).toHaveBeenCalledWith('stats', 'detailedStatsFallback', expect.any(String), 'stats_analytics');
    // A real answer scores its holes, and stands.
    const { isRoundLevelFallback } = await vi.importActual<typeof import('../data/stats-player')>('../data/stats-player');
    expect(isRoundLevelFallback({ ...fallback, roundsPlayed: 1, totalPars: 14, totalBogeys: 4 }, 1)).toBe(false);
    expect(isRoundLevelFallback({ ...fallback, roundsPlayed: 1 }, 0)).toBe(false);
  });

  it("CH-5208 the Tour column: read from the team's tour; without the benchmarks, or without the team's own row, nothing is compared with a benchmark it does not have", async () => {
    const ok = await loadAs('player', OTHER);
    expect(ok!.bench).toEqual({ gir_pct: 67 });
    expect(ok!.comparisons.find((c) => c.label === 'Greens in regulation')!.bench).toBe(67);
    // The benchmark read fails: logged, empty, and the profile shows no Tour column at all.
    tables.current = profileTables({ golf_pga_standards: { error: { message: 'boom' } } });
    const noBench = await loadAs('player', OTHER);
    expect(logServer).toHaveBeenCalledWith('stats', 'tourBenchmarks', expect.anything());
    expect(noBench!.bench).toEqual({});
    expect(noBench!.comparisons.every((c) => c.bench == null)).toBe(true);
    wrap(<StatsPlayer layout="tabs" data={noBench!} coachId={null} />);
    expect(screen.queryByRole('columnheader', { name: 'Tour' })).toBeNull();
    // The team's own row fails: its tour is unknown, so the benchmarks are not even read (a women's team is never graded against the men's).
    const bench = vi.fn(() => ({ data: [{ metric_id: 'gir_pct', pga_tour_value: 67 }] }));
    tables.current = profileTables({ golf_teams: { error: { message: 'boom' } }, golf_pga_standards: bench });
    const unknown = await loadAs('player', OTHER);
    expect(logServer).toHaveBeenCalledWith('stats', 'team', expect.anything(), 'teams');
    expect(bench).not.toHaveBeenCalled();
    expect(unknown!.bench).toEqual({});
  });

  it('50103 a coach pages through the team by scoring average, and past the last player comes the first', async () => {
    const round = (id: string, player_id: string, score: number) => ({ id, player_id, round_date: DAY, total_score: score, score_to_par: score - 72, front_nine: 37, back_nine: score - 37, holes_played: 18, status: 'completed', round_type: 'tournament' });
    tables.current = profileTables({
      golf_team_members: (f) => (isMembership(f) ? { data: { status: 'active' } } : { data: [{ player_id: 'a' }, { player_id: 'b' }, { player_id: 'c' }] }),
      golf_rounds: { data: [round('r1', 'a', 70), round('r2', 'b', 72), round('r3', 'c', 74)] },
    });
    const first = await loadAs('coach', 'a');
    expect(first!.nav).toEqual({ index: 1, total: 3, prev: 'c', next: 'b' });
    const last = await loadAs('coach', 'c');
    expect(last!.nav).toEqual({ index: 3, total: 3, prev: 'b', next: 'a' });
    // The links carry the player and keep the window.
    wrap(<StatsPlayer layout="tabs" data={player({ nav: first!.nav, window: 'season' })} coachId="c1" />);
    expect(screen.getByRole('link', { name: 'Next player' }).getAttribute('href')).toBe('/golf/dashboard/stats?player=b&window=season');
    expect(screen.getByRole('link', { name: 'Previous player' }).getAttribute('href')).toBe('/golf/dashboard/stats?player=c&window=season');
    expect(screen.getByRole('link', { name: 'Team stats' }).getAttribute('href')).toBe('/golf/dashboard/stats?window=season');
  });

  it('52101 the loader reads each source once: the team, the player, the membership and the player’s own rounds together, a coach’s teammates’ rounds on their own, and no round twice', async () => {
    const reads: Record<string, number> = {};
    const roundReads: string[][] = [];
    const playerIds = (f: Filters) => f.find(([k, a]) => k === 'in' && a[0] === 'player_id')?.[1][1] as string[] | undefined;
    const count = (table: string, answer: import('./supabase-fake').ChFakeTables[string]) => (f: Filters) => {
      reads[table] = (reads[table] ?? 0) + 1;
      if (table === 'golf_rounds') roundReads.push(playerIds(f) ?? []);
      return typeof answer === 'function' ? answer(f) : answer;
    };
    const observed = () => Object.fromEntries(Object.entries({ ...profileTables(), golf_holes: { data: [] }, golf_shots: { data: [] } }).map(([table, answer]) => [table, count(table, answer)]));
    tables.current = observed();
    await loadAs('coach', OTHER, 'last10');
    expect(reads).toEqual({
      golf_teams: 1,
      golf_players: 1,
      golf_team_members: 2,
      // The player's own rounds, and the teammates' (the comparisons' team column): two reads that share no player, so no round is read twice.
      golf_rounds: 2,
      // The teammates have no round here, so only the player's own round figures are read.
      golf_round_stats_cache: 1,
      golf_pga_standards: 1,
      golf_player_focus_areas: 1,
      golf_goals: 1,
      // The window's own rounds: every hole once, and the shots twice (the putts, and the approaches).
      golf_holes: 1,
      golf_shots: 2,
    });
    expect(roundReads.map((ids) => ids.join()).sort()).toEqual(['p2', OTHER].sort());
    expect(detailed).toHaveBeenCalledTimes(1);
    expect(getSpray).toHaveBeenCalledTimes(1);

    // A player sees only themselves: no team list, and one read of rounds.
    for (const k of Object.keys(reads)) delete reads[k];
    roundReads.length = 0;
    tables.current = observed();
    await loadAs('player', OTHER, 'last10');
    expect(reads.golf_team_members).toBe(1);
    expect(reads.golf_rounds).toBe(1);
    expect(roundReads).toEqual([[OTHER]]);

    // A failed rounds read is flagged, never thrown, and the rest of the page loads.
    tables.current = profileTables({ golf_rounds: { error: { message: 'boom' } } });
    const partial = await loadAs();
    expect(partial!.roundsError).toBe(true);
    expect(logServer).toHaveBeenCalledWith('stats', 'rounds', expect.anything());
  });

  it('a goal carries its metric_id from golf_goals into the profile, so a human-titled goal still formats by its metric', async () => {
    tables.current = profileTables({
      golf_goals: { data: [{ id: 'g1', title: 'Greens in regulation, 30-day goal', metric_id: 'gir_pct', state: 'active', current_value: 62, target_value: 70, baseline_value: 55 }] },
    });
    const profile = await loadAs();
    expect(profile!.goals).toEqual([{ id: 'g1', title: 'Greens in regulation, 30-day goal', metric: 'gir_pct', state: 'active', current: 62, target: 70, baseline: 55 }]);
  });

  it('52301 CH-5203 focus areas and goals that fail to read are logged and flagged, never thrown', async () => {
    tables.current = profileTables({ golf_player_focus_areas: { error: { message: 'boom' } }, golf_goals: { error: { message: 'boom' } } });
    const profile = await loadAs();
    expect(profile!.devError).toBe(true);
    expect(logServer).toHaveBeenCalledWith('stats', 'focusAreas', expect.anything(), 'development');
    expect(logServer).toHaveBeenCalledWith('stats', 'goals', expect.anything(), 'development');
  });
});

/* ── The page ── */

describe('Stats player · the page', () => {

  it('50101 a coach opens a profile on Overview: who it is, the four sections, the one row for which rounds, and the ways on (Team stats, Add focus area)', () => {
    fresh();
    show(player());
    expect(screen.getByRole('heading', { level: 1, name: 'Jonah Okafor' })).toBeTruthy();
    expect(screen.getAllByRole('tab').map((t) => t.textContent!.replace(/\d+$/, ''))).toEqual(['Overview', 'Game detail', 'Rounds', 'Development']);
    expect(screen.getByRole('tab', { selected: true }).textContent).toBe('Overview');
    // One control answers "which rounds", ending in All time: no second switch beside it.
    expect(screen.getAllByRole('radiogroup', { name: 'Rounds shown' })).toHaveLength(1);
    expect(screen.getByRole('radio', { name: 'All time' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Team stats' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add focus area' })).toBeTruthy();
  });

  it("50104 a coach's Message opens the direct thread with this player, on desktop and on the phone; a player's profile has none", () => {
    fresh();
    const { unmount } = show(player());
    expect(screen.getByRole('link', { name: 'Message' }).getAttribute('href')).toBe('/golf/dashboard/messages?player=jonah');
    unmount();
    const real = window.matchMedia;
    window.matchMedia = ((q: string) => ({ ...real(q), matches: q === '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' })) as typeof window.matchMedia;
    try {
      const phoneView = wrap(
        <PhoneChromeProvider>
          <StatsPlayer layout="tabs" data={player()} coachId="c1" />
        </PhoneChromeProvider>,
      );
      expect(screen.getByRole('link', { name: 'Message Jonah' }).getAttribute('href')).toBe('/golf/dashboard/messages?player=jonah');
      phoneView.unmount();
      wrap(
        <PhoneChromeProvider>
          <StatsPlayer layout="tabs" data={player({ viewer: 'player' })} coachId={null} />
        </PhoneChromeProvider>,
      );
      expect(screen.queryByRole('link', { name: /Message/ })).toBeNull();
    } finally {
      window.matchMedia = real;
    }
  });

  it('51901 at 820 and below the profile is the phone page, never a shrunken desktop: one row for which rounds, then Overview, Your game, Rounds and Development', () => {
    fresh();
    const real = window.matchMedia;
    window.matchMedia = ((q: string) => ({ ...real(q), matches: q === '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' })) as typeof window.matchMedia;
    try {
      wrap(
        <PhoneChromeProvider>
          <StatsPlayer layout="tabs" data={player({ viewer: 'player' })} coachId={null} />
        </PhoneChromeProvider>,
      );
      expect(document.querySelector('.ch-shs')).not.toBeNull();
      expect(document.querySelector('.ch-pf-hero')).toBeNull();
      expect(screen.queryAllByRole('tab')).toHaveLength(0);
      const rows = document.querySelectorAll('.ch-shs-ctl .ch-shs-ctl__row');
      expect(rows).toHaveLength(1);
      expect([...rows[0]!.querySelectorAll('[role="radio"]')].map((r) => r.getAttribute('aria-label') ?? r.textContent)).toEqual(['Last 5', 'Last 10', 'Last 20', 'Season', 'Qualifiers', 'All time']);
      expect([...document.querySelectorAll('.ch-shs-sech')].map((h) => h.textContent)).toEqual(['Overview', 'Your game', 'Rounds', 'Development']);
      // What changed draws one measure and names it above its two bars.
      const changed = document.querySelector('[data-ch-stats-changed]');
      expect(changed).not.toBeNull();
      expect(changed!.querySelector('.ch-shs-cmp-h')!.textContent!.length).toBeGreaterThan(3);
      expect(changed!.querySelectorAll('.ch-shs-cmp-row')).toHaveLength(2);
    } finally {
      window.matchMedia = real;
    }
  });

  it('50901 51501 a proposal lands: a proposal for this player from this coach is sent, the toast and the success tick say so, the sheet closes and empties, and the page is read again with no reload', async () => {
    fresh();
    const user = userEvent.setup();
    createFocusArea.mockResolvedValue({ success: true });
    show(player());
    await user.click(screen.getByRole('button', { name: 'Add focus area' }));
    await user.type(screen.getByRole('textbox', { name: 'What to work on' }), '  Lag putting  ');
    await user.click(screen.getByRole('button', { name: 'Propose focus area' }));
    expect(await screen.findByText('Focus area proposed to Jonah. It starts when Jonah accepts.')).toBeTruthy();
    expect(createFocusArea).toHaveBeenCalledWith(expect.objectContaining({ player_id: 'jonah', coach_id: 'c1', title: 'Lag putting', status: 'proposed' }));
    expect(hapticSpy).toHaveBeenCalledWith('success');
    expect(router.refresh).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add a focus area for Jonah' })).toBeNull());
    await user.click(screen.getByRole('button', { name: 'Add focus area' }));
    expect((screen.getByRole('textbox', { name: 'What to work on' }) as HTMLInputElement).value).toBe('');
  });

  it("a coach's Schedule 1:1 opens Calendar's editor with only this player invited (D-52); a player's profile has none", () => {
    const { unmount } = show(player());
    expect(screen.getByRole('link', { name: 'Schedule 1:1' }).getAttribute('href')).toBe('/golf/dashboard/calendar?new=1&with=jonah');
    unmount();
    show(player({ viewer: 'player' }));
    expect(screen.queryByRole('link', { name: 'Schedule 1:1' })).toBeNull();
  });

  it('51202 the tab stays when the window changes or the coach pages to another player', async () => {
    const user = userEvent.setup();
    const view = show(player());
    await openTab(user, /Rounds/);
    view.rerender(shell(<StatsPlayer layout="tabs" data={player({ window: 'season' })} coachId="c1" />));
    expect(screen.getByRole('tab', { selected: true }).textContent).toMatch(/Rounds/);
    view.rerender(shell(<StatsPlayer layout="tabs" data={player({ window: 'season', id: 'ava', name: 'Ava Lindqvist', firstName: 'Ava' })} coachId="c1" />));
    expect(screen.getByRole('heading', { level: 1, name: 'Ava Lindqvist' })).toBeTruthy();
    expect(screen.getByRole('tab', { selected: true }).textContent).toMatch(/Rounds/);
  });

  it('CH-5403 /stats loads in the profile\'s shape for a player or a coach with ?player=, and the team page\'s for a coach without', () => {
    const at = (role: 'coach' | 'player', query: string) => {
      cleanup();
      search.current = new URLSearchParams(query);
      render(
        <ClubhouseMarker role={role}>
          <StatsLoading />
        </ClubhouseMarker>,
      );
      return [code('CH-5403') != null, code('CH-4401') != null];
    };
    expect(at('player', '')).toEqual([true, false]);
    expect(at('coach', 'player=p1')).toEqual([true, false]);
    expect(at('coach', '')).toEqual([false, true]);
    expect(code('CH-4401')!.getAttribute('aria-busy')).toBe('true');
    expect(at('player', 'window=last10')).toEqual([true, false]);
    expect(code('CH-5403')!.getAttribute('aria-busy')).toBe('true');
    search.current = new URLSearchParams();
  });

  it('CH-5403 CH-4401 on a desk the route waits in the bento the page lands on, never the retired profile or board', () => {
    const at = (role: 'coach' | 'player', query: string) => {
      cleanup();
      search.current = new URLSearchParams(query);
      render(
        <ClubhouseMarker role={role}>
          <StatsLoading />
        </ClubhouseMarker>,
      );
    };
    at('player', '');
    expect(code('CH-5403')!.querySelector('.ch-shs--desk .ch-shs-desk__sum')).not.toBeNull();
    expect(document.querySelector('.ch-pf-hero, .ch-pf-tabs, .ch-zns')).toBeNull();
    at('coach', 'player=p1');
    expect(code('CH-5403')!.querySelector('.ch-shs-dhead > .ch-st-back')).not.toBeNull();
    at('coach', 'window=season');
    // clubhouse_team_stats_ledger is on everywhere (owner, 14 Dec 2026): the team page waits in the ledger's shape.
    expect(code('CH-4401')!.querySelector('.ch-shs--desk-team .ch-stl-keep')).not.toBeNull();
    expect(document.querySelector('.ch-sgt, .ch-tp')).toBeNull();
    // The address names the window, so the switch waits on it.
    expect(within(document.querySelector('.ch-shs-dctl') as HTMLElement).getByRole('radio', { name: 'Season' }).getAttribute('aria-checked')).toBe('true');
    search.current = new URLSearchParams();
  });

  it('52001 the section tabs are one Tab stop; a click, Enter or Space on a tab still chooses it', async () => {
    const user = userEvent.setup();
    show(player());
    const rounds = screen.getByRole('tab', { name: /Rounds/ });
    rounds.focus();
    await user.keyboard('{Enter}');
    expect(rounds.getAttribute('aria-selected')).toBe('true');
    const dev = screen.getByRole('tab', { name: /Development/ });
    dev.focus();
    await user.keyboard(' ');
    expect(dev.getAttribute('aria-selected')).toBe('true');
    // A roving group: only the chosen tab is in the Tab order (the arrows are the test above).
    expect(screen.getAllByRole('tab').filter((t) => t.tabIndex === 0)).toEqual([dev]);
  });
});

describe('Stats player · network', () => {
  it('CH-5901 changing the window offline requests nothing and says so', async () => {
    const user = userEvent.setup();
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    show(player());
    await user.click(screen.getByRole('radio', { name: 'Season' }));
    await expectCode('CH-5901', /Couldn’t open the season: you’re offline/);
    expect(code('CH-5901')!.textContent).toMatch(/still the last 10 rounds/);
    expect(router.push).not.toHaveBeenCalled();
    expect(hapticSpy).toHaveBeenCalledWith('warning');
    expect(screen.getByRole('radio', { name: 'Last 10' }).getAttribute('aria-checked')).toBe('true');
    online.mockRestore();
  });

  it('CH-5902 shown slow feedback ends on settlement, replacement and profile unmount', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      const view = show(player({ window: 'last10' }));
      await user.click(screen.getByRole('radio', { name: 'Season' }));
      act(() => vi.advanceTimersByTime(5001));
      await expectCode('CH-5902', /Still loading the season/);
      view.rerender(shell(<StatsPlayer layout="tabs" data={player({ window: 'season' })} coachId="c1" />));
      await waitFor(() => expect(code('CH-5902')).toBeNull());
      await user.click(screen.getByRole('radio', { name: 'Qualifiers' }));
      act(() => vi.advanceTimersByTime(5001));
      await expectCode('CH-5902', /Still loading qualifier rounds/);
      await user.click(screen.getByRole('radio', { name: 'Last 10' }));
      await waitFor(() => expect(code('CH-5902')).toBeNull());
      act(() => vi.advanceTimersByTime(5001));
      await expectCode('CH-5902', /Still loading the last 10 rounds/);
      expect(document.querySelectorAll('[data-ch-code="CH-5902"]')).toHaveLength(1);
      // Provider remains mounted, so only the request owner's cleanup can remove this notice.
      view.rerender(shell(null));
      await waitFor(() => expect(code('CH-5902')).toBeNull());
    } finally {
      vi.useRealTimers();
    }
  });

  it('CH-5902 a slow window change says so once; a quick one says nothing', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      const view = show(player());
      await user.click(screen.getByRole('radio', { name: 'Season' }));
      expect(router.push).toHaveBeenCalledWith('/golf/dashboard/stats?player=jonah&window=season', { scroll: false });
      expect(trailSpy).toHaveBeenCalledWith('stats window season');
      // The server answers inside five seconds: no notice.
      view.rerender(shell(<StatsPlayer layout="tabs" data={player({ window: 'season' })} coachId="c1" />));
      vi.advanceTimersByTime(6000);
      expect(code('CH-5902')).toBeNull();
      // It doesn't: the notice names both windows.
      await user.click(screen.getByRole('radio', { name: 'Qualifiers' }));
      vi.advanceTimersByTime(4900);
      expect(code('CH-5902')).toBeNull();
      vi.advanceTimersByTime(200);
      await expectCode('CH-5902', /Still loading qualifier rounds…/);
      expect(code('CH-5902')!.textContent).toMatch(/still the season/);
    } finally {
      vi.useRealTimers();
    }
  });

  it('CH-5402 while the new window loads the page is marked busy: the switch moves on the tap, the figures stay the last 10 rounds until the server answers', async () => {
    const user = userEvent.setup();
    router.push.mockImplementation(() => new Promise(() => {}));
    try {
      show(player());
      expect(document.querySelector('.ch-st')!.getAttribute('aria-busy')).toBe('false');
      await user.click(screen.getByRole('radio', { name: 'Season' }));
      await waitFor(() => expect(document.querySelector('.ch-st')!.getAttribute('aria-busy')).toBe('true'));
      expect(code('CH-5402')).not.toBeNull();
      // F-55: the switch answers the tap at once; what is still the last 10 rounds is the figures, dimmed under it.
      expect(screen.getByRole('radio', { name: 'Season' }).getAttribute('aria-checked')).toBe('true');
      expect(screen.getByRole('radio', { name: 'Last 10' }).getAttribute('aria-checked')).toBe('false');
    } finally {
      router.push.mockReset();
    }
  });

  it('CH-5903 the note names the figures still shown while a window loads (the last 10 rounds), outside the dimmed page; a quick Season, Qualifiers, Season ends with the last tap (the last choice wins)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      router.push.mockImplementation(() => new Promise(() => {}));
      show(player({ window: 'last10' }));
      const checked = () =>
        within(screen.getByRole('radiogroup', { name: 'Rounds shown' }))
          .getAllByRole('radio')
          .filter((r) => r.getAttribute('aria-checked') === 'true')
          .map((r) => r.textContent);
      expect(code('CH-5903')).toBeNull();
      await user.click(screen.getByRole('radio', { name: 'Season' }));
      expect(code('CH-5903')!.textContent).toBe('Showing the last 10 rounds, loading the season');
      expect(document.querySelector('.ch-st')!.contains(code('CH-5903'))).toBe(false);
      await user.click(screen.getByRole('radio', { name: 'Qualifiers' }));
      expect(code('CH-5903')!.textContent).toBe('Showing the last 10 rounds, loading qualifier rounds');
      // Back to what is on screen: the switch, the note and the slow notice all end with the last tap.
      await user.click(screen.getByRole('radio', { name: 'Last 10' }));
      expect(code('CH-5903')).toBeNull();
      expect(checked()).toEqual(['Last 10']);
      vi.advanceTimersByTime(7000);
      expect(code('CH-5902')).toBeNull();
    } finally {
      router.push.mockReset();
      vi.useRealTimers();
    }
  });
});

/** What a failed read must never look like: a count, an average, an early-read note or an empty state made of the rounds that did not load. */
const FALSE_ZEROS = /\b0 (countable )?rounds?\b|Last 0|No rounds|No shot-by-shot|Early read|Nothing to break down/;

describe('Stats player · a failed read is never drawn as zero', () => {
  beforeEach(async () => {
    detailed.mockReset();
    detailed.mockResolvedValue({ ...PREVIEW_PLAYER.stats!, roundsPlayed: 0 });
    getSpray.mockReset();
    getSpray.mockResolvedValue(emptySpray());
    // The real loader on a rounds read that fails: what the page is handed is what production hands it.
    tables.current = profileTables({ golf_rounds: { error: { message: 'boom' } } });
  });

  it('CH-5201 51402 the desktop profile: dashes in the hero, no count, no early-read note, and each tab that reads rounds is empty of figures, with the one notice and Try again', async () => {
    const user = userEvent.setup();
    const profile = await loadAs('coach', OTHER, 'season');
    expect(profile!.roundsError).toBe(true);
    show(profile!);
    const figs = [...document.querySelectorAll('.ch-pf-hero__figs > div')].map((d) => [d.querySelector('dt')!.textContent, d.querySelector('dd')!.textContent]);
    expect(figs).toEqual([
      ['Scoring avg', '—'],
      ['Handicap', '3.9'],
      ['Strokes gained', '—'],
      ['Rounds', '—'],
    ]);
    // A handicap is what the player typed, never an official index (REC-C25).
    expect(document.querySelectorAll('.ch-pf-hero__figs > div')[1]!.querySelector('.ch-pf-hero__sub')!.textContent).toBe('Self-reported');
    expect(document.querySelector('.ch-pf-hero__figs')!.textContent).not.toMatch(FALSE_ZEROS);
    // The Rounds tab carries no count (a "0" there would say the player has none).
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Overview', 'Game detail', 'Rounds', 'Development']);
    expect(code('CH-5305')).toBeNull();
    expect(code('CH-5308')).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Try again' })).toHaveLength(1);
    for (const tab of [/Overview/, /Game detail/, /Rounds/]) {
      await openTab(user, tab);
      expect(document.querySelector('main')!.textContent).not.toMatch(FALSE_ZEROS);
      expect(livePanel()!.textContent).toBe('');
    }
    // What does not read the rounds still shows.
    await openTab(user, /Development/);
    expect(livePanel()!.textContent).not.toBe('');
  });

  it('CH-5201 51402 the phone profile: no round count under the name, no early-read note, no figure or empty section made of nothing', async () => {
    const real = window.matchMedia;
    window.matchMedia = ((q: string) => ({ ...real(q), matches: q === '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' })) as typeof window.matchMedia;
    try {
      const profile = await loadAs('coach', OTHER, 'season');
      function Slot() {
        const { setSlot } = usePhoneChromeState();
        return <div ref={setSlot} />;
      }
      wrap(
        <PhoneChromeProvider>
          <Slot />
          <StatsPlayer layout="tabs" data={profile!} coachId="c1" />
        </PhoneChromeProvider>,
      );
      expect(document.querySelector('.ch-spm-head p')!.textContent).toBe('Sophomore · 3.9 Handicap');
      expect(code('CH-5201')).not.toBeNull();
      expect(code('CH-5305')).toBeNull();
      expect(code('CH-5308')).toBeNull();
      expect(document.querySelector('main')!.textContent).not.toMatch(FALSE_ZEROS);
      expect(document.querySelector('.ch-stm-figs')).toBeNull();
    } finally {
      window.matchMedia = real;
    }
  });

  it('a read that worked and found no round is still an empty answer: zero rounds, the early read and the empty sections are drawn', async () => {
    tables.current = profileTables({ golf_rounds: { data: [] } });
    const profile = await loadAs('coach', OTHER, 'season');
    expect(profile!.roundsError).toBe(false);
    show(profile!);
    expect(document.querySelector('.ch-pf-hero__figs')!.textContent).toMatch(/0 rounds/);
    expect(code('CH-5305')).not.toBeNull();
    expect(code('CH-5201')).toBeNull();
  });
});

describe('Stats player · what the coach chose comes back (PAGE_PERFORMANCE.md rule 1)', () => {
  beforeEach(() => sessionStorage.clear());

  it('desktop game-section jumps respond to Animations off and on without remounting', async () => {
    function AnimationPreference() {
      const { showAnimations, updatePreferences } = useAppearancePreferences();
      return <button type="button" onClick={() => updatePreferences({ showAnimations: !showAnimations })}>
        {showAnimations ? 'Switch animations off' : 'Switch animations on'}
      </button>;
    }
    const user = userEvent.setup();
    render(<AnimationPreference />);
    show(player());
    await openTab(user, /Game detail/);
    const section = document.getElementById('gm-putting')!;
    const previousScroll = section.scrollIntoView;
    const scroll = vi.fn();
    section.scrollIntoView = scroll;
    try {
      await user.click(screen.getByRole('button', { name: 'Putting' }));
      expect(scroll).toHaveBeenLastCalledWith({ block: 'start', behavior: 'smooth' });
      await user.click(screen.getByRole('button', { name: 'Switch animations off' }));
      await user.click(screen.getByRole('button', { name: 'Putting' }));
      expect(scroll).toHaveBeenLastCalledWith({ block: 'start', behavior: 'instant' });
      await user.click(screen.getByRole('button', { name: 'Switch animations on' }));
      await user.click(screen.getByRole('button', { name: 'Putting' }));
      expect(scroll).toHaveBeenLastCalledWith({ block: 'start', behavior: 'smooth' });
    } finally {
      section.scrollIntoView = previousScroll;
      const restore = screen.queryByRole('button', { name: 'Switch animations on' });
      if (restore) await user.click(restore);
    }
  });
});

describe('Stats player · tests', () => {
  it('52401 this file names every Stats player catalog code it forces, in a test title', () => {
    const self = fileURLToPath(import.meta.url);
    const read = (path: string) => readFileSync(resolve(dirname(self), path), 'utf8');
    const titles = (src: string) =>
      src
        .split('\n')
        .filter((line) => /^\s*(it|describe)\(/.test(line))
        .join('\n');
    const mine = titles(read('./stats-player.test.tsx'));
    // A row's test cell may name another code ("stats-player.test › CH-5101"): that code is the one the title carries.
    const forced = (catalog: string, code: RegExp, file: string) =>
      catalog
        .split('\n')
        .filter((line) => code.test(line) && !/retired/i.test(line) && line.includes(file))
        .map((line) => /›\s*(CH-\d{4})/.exec(line)?.[1] ?? /^\| (CH-\d{4}) \|/.exec(line)![1]!);
    // Rows whose test is in this file: the profile's own block, and the no-team row that Team stats catalogues.
    const codes = [
      ...forced(read('../../../docs/clubhouse/catalog/stats-player.md'), /^\| CH-5\d{3} \|/, 'stats-player.test'),
      ...forced(read('../../../docs/clubhouse/catalog/stats-team.md'), /^\| CH-4\d{3} \|/, 'stats-player.test'),
    ];
    // A floor, so an unreadable catalog can't pass by finding nothing.
    expect(codes.length).toBeGreaterThanOrEqual(24);
    expect(codes.filter((c) => !mine.includes(c))).toEqual([]);
    // The hand contracts: each one this file claims is named in a test title.
    const ids = ['50101', '50102', '50103', '50104', '50611', '50803', '50804', '50805', '50806', '50901', '51201', '51202', '51401', '51501', '51901', '52001', '52101', '52301', '52401'];
    expect(ids.filter((id) => !mine.includes(id))).toEqual([]);
  });
});

/**
 * Row 48 (CONS-20): a toned figure carries a sign or a word. The profile still paints some rates against the Tour in colour alone
 * (Game detail's figures and table, Overview's zone reads); these counts may only fall, toward none.
 */
describe('toned figures say which way (row 48)', () => {
  // Measured on this base (the form line's chips toned against the player's average count on Overview): only ever lower.
  const ALLOWED: Record<string, number> = { overview: 10, game: 24, rounds: 1, dev: 0 };
  for (const [tab, most] of Object.entries(ALLOWED)) {
    it(`${tab}: at most ${most} figures in colour alone`, async () => {
      wrap(<StatsPlayer layout="tabs" data={player()} coachId="c1" initialTab={tab} />);
      await act(async () => {});
      expect(unsignedTones().length).toBeLessThanOrEqual(most);
    });
  }
});

/** Row 70: the insight-first card at the top of a player's Stats, desktop and phone. */
describe('Stats player · what changed (row 70)', () => {
  const real = window.matchMedia;
  afterEach(() => {
    window.matchMedia = real;
  });
  const card = () => screen.queryByRole('region', { name: /^(What changed|No clear change)$/ });
  /** Each line the card states is toned the same way where the page draws that change: the same signed figure in the same ink. */
  const agreesWithPage = (box: HTMLElement) => {
    for (const b of box.querySelectorAll('b')) {
      const ink = b.classList.contains('ch-gain') ? /\b(ch-gain|is-gain)\b/ : /\b(ch-loss|is-loss)\b/;
      // The page prints a rate's change bare beside its rate ("+3"); the card says the unit ("+3 pts").
      const signed = b.textContent!.replace(/ pts$/, '');
      const twins = [...document.querySelectorAll('.ch-gain, .ch-loss, .is-gain, .is-loss')].filter((el) => !box.contains(el) && el.textContent?.includes(signed));
      expect(twins.some((el) => ink.test(el.getAttribute('class') ?? '')), `${b.textContent} toned alike below`).toBe(true);
    }
  };
  const LINES = ['−0.8 Putts per round, better than previous 10', '−5.6 pts Greens in regulation, worse than previous 10'];
  /**
   * The preview player with each change's error halved: a change is called at two standard errors since the stats and charts audit
   * (CH-05), and the preview's putts (−0.8 on 0.7) and greens (−5.6 on 5.4) clear one, not two. Halved, they clear two and scoring
   * (+0.7 on 0.8) and fairways (+1.6 on 3.0) still do not.
   */
  const sharp = () => {
    const p = player();
    return { ...p, extra: { ...p.extra, compare: { ...p.extra.compare!, rows: p.extra.compare!.rows.map((r) => ({ ...r, se: r.se == null ? null : r.se / 2 })) } } };
  };

  it('desktop: the window against the one before, only past each change’s error, and the Rounds tab tones them alike', async () => {
    const user = userEvent.setup();
    show(sharp());
    const box = card()!;
    expect(within(box).getByRole('heading').textContent).toBe('What changed');
    expect([...box.querySelectorAll('p')].map((p) => p.textContent)).toEqual(LINES);
    expect(unsignedTones(box)).toEqual([]);
    await openTab(user, /^Rounds/);
    // The card stays on every tab; the comparison it reads is on Rounds.
    agreesWithPage(card()!);
  });

  it('nothing past its error is "No clear change"; nothing to compare draws no card', () => {
    const p = player();
    const quiet = { ...p, sgChange: { ...p.sgChange, se: 9 }, extra: { ...p.extra, compare: { ...p.extra.compare!, rows: p.extra.compare!.rows.map((r) => ({ ...r, se: 9 })) } } };
    const view = show(quiet);
    expect(within(card()!).getByRole('heading').textContent).toBe('No clear change');
    view.unmount();
    show({ ...p, sgChange: { delta: null, context: '' }, extra: { ...p.extra, compare: null } });
    expect(card()).toBeNull();
  });
});

describe('My stats · landmark names (F-0064)', () => {
  const names = () => screen.queryAllByRole('region').map((r) => r.getAttribute('aria-label') ?? document.getElementById(r.getAttribute('aria-labelledby') ?? '')?.textContent ?? '');
  it('every region on every tab has its own name', async () => {
    const user = userEvent.setup();
    show(player(), null);
    for (const t of screen.getAllByRole('tab').map((x) => x.textContent ?? '')) {
      await openTab(user, new RegExp(`^${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
      const all = names();
      expect(all.filter((n, i) => all.indexOf(n) !== i), t).toEqual([]);
    }
  });
});

describe('Stats player · Game detail on the redesign', () => {
  const draw = (reads: Parameters<typeof GameDetail>[0]['reads'], phone = false) =>
    render(
      <div className="ch-root" data-ui="clubhouse">
        <GameDetail s={PREVIEW_PLAYER.stats!} x={PREVIEW_PLAYER.extra} bench={PREVIEW_PLAYER.bench} first="Jonah" rounds={PREVIEW_PLAYER.win.rounds} window={PREVIEW_PLAYER.window} reads={reads} phone={phone} />
      </div>,
    );
  it('CH-5215 CoachHelm’s reads that do not load: one notice under the section chips with Try again, and no section line', () => {
    draw(PREVIEW_READS_FAILED);
    const failed = document.querySelectorAll('[data-ch-code="CH-5215"]');
    expect(failed).toHaveLength(1);
    expect(failed[0]!.querySelector('.ch-notice__title')!.textContent).toBe('CoachHelm’s reads didn’t load');
    expect(within(failed[0] as HTMLElement).getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(document.querySelectorAll('.ch-gm__reads')).toHaveLength(0);
  });
  it('CH-5807 Game detail’s section chips say which one is showing', () => {
    draw(undefined);
    const chips = Array.from(document.querySelectorAll<HTMLElement>('.ch-pill[aria-pressed]'));
    expect(chips.length).toBeGreaterThan(1);
    expect(chips.filter((c) => c.getAttribute('aria-pressed') === 'true')).toHaveLength(1);
  });
});
