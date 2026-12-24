import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The player's CoachHelm views beside the board (P013): the route, who it reads for, the CoachHelm switch, and the sub-navigation.
 * A view reads only for the signed-in player; nothing from the address chooses whose data it is.
 */

const hapticSpy = vi.hoisted(() => vi.fn());
vi.mock('../lib/haptics', () => ({ haptic: hapticSpy }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/golf/dashboard/coachhelm',
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));
const phoneState = vi.hoisted(() => ({ on: false }));
vi.mock('../lib/use-phone', () => ({ useChPhone: () => phoneState.on, CH_PHONE_QUERY: '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' }));
const logServer = vi.hoisted(() => vi.fn());
vi.mock('../lib/track-server', () => ({ chLogServer: logServer }));
const session = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('@/lib/auth/session', () => ({ getGolfSessionProfile: () => Promise.resolve(session.current) }));
const teamOf = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('../routes/team', () => ({ resolveClubhouseTeam: () => Promise.resolve(teamOf.current) }));
vi.mock('@/lib/coachhelm/core/gate', () => ({ isCoachHelmEnabledForPlayer: vi.fn(), isCoachHelmEnabledForCoach: vi.fn() }));
const board = vi.hoisted(() => ({ player: vi.fn(), coach: vi.fn() }));
vi.mock('../data/coachhelm', async (orig) => ({ ...(await orig<typeof import('../data/coachhelm')>()), loadPlayerCoachHelm: board.player, loadCoachCoachHelm: board.coach }));
vi.mock('../data/coachhelm-chat', () => ({ loadAskCoachHelm: vi.fn() }));
const gameRead = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock('../data/coachhelm-profile', () => ({ loadPlayerGame: gameRead.load }));
const standingRead = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock('../data/coachhelm-standing', () => ({ loadPlayerStanding: standingRead.load }));
const diveRead = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock('../data/coachhelm-dive', () => ({ loadPlayerDeepDive: diveRead.load }));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({}) }));
vi.mock('@/app/golf/actions/development', () => ({ createFocusAreaFromInsightV2: vi.fn(), acceptFocusArea: vi.fn(), declineFocusArea: vi.fn() }));
vi.mock('@/app/golf/actions/insights-feed', () => ({ dismissInsight: vi.fn(), reactivateInsight: vi.fn() }));

import { isCoachHelmEnabledForCoach, isCoachHelmEnabledForPlayer } from '@/lib/coachhelm/core/gate';
import { ClubhouseCoachHelmRoute } from '../routes/coachhelm';
import { YourWeek } from '../screens/coachhelm/file/YourWeek';
import { CoachHelmSwitchFrame } from '../screens/coachhelm/SwitchFrame';
import { underSwitch } from '../screens/coachhelm/__tests__/under-switch';
import { previewPlayerWeek } from '../preview/fixtures-coachhelm-player-file';
import { DeepDive } from '../screens/coachhelm/views/DeepDive';
import { DiveSkeleton, StandingSkeleton } from '../screens/coachhelm/views/Skeletons';
import { Standing } from '../screens/coachhelm/views/Standing';
import { diveLoad, gameLoad, PREVIEW_DIVE, PREVIEW_GAME, PREVIEW_STANDING, standingLoad } from '../preview/fixtures-coachhelm-views';
import { ToastProvider } from '../ui/Toast';

const on = { userEnabled: true, teamEnabled: true, effectivelyEnabled: true, disabledReason: null, disabledBy: null } as const;
const off = { userEnabled: true, teamEnabled: false, effectivelyEnabled: false, disabledReason: 'Back after the qualifier', disabledBy: 'coach' } as const;
const jonah = { userId: 'u2', role: 'player', coach: null, player: { id: 'pl-jonah' } };

const code = (c: string) => document.querySelector(`[data-ch-code="${c}"]`);
const wrap = (node: React.ReactNode) => (
  <LazyMotion features={domAnimation}>
    <ToastProvider>
      <div className="ch-root" data-ui="clubhouse">
        {node}
      </div>
    </ToastProvider>
  </LazyMotion>
);
type Gated = ReactElement<{ fallback: ReactElement; children: ReactElement<{ playerId: string; drill: string | null; insight?: string; at?: string }> }>;
/**
 * N13P-18 (production audit 2026-11-15 P1-19): the route mounts the player's switch once, above the view's one Suspense, in the same
 * place for every view; the Suspense is the switch frame's child.
 */
const underFrame = (el: unknown, active?: string) => {
  const frame = el as ReactElement<{ who: string; active: string; children: unknown }>;
  expect(frame.type).toBe(CoachHelmSwitchFrame);
  expect(frame.props.who).toBe('player');
  if (active) expect(frame.props.active).toBe(active);
  return frame.props.children;
};
/** What the route's one Suspense draws once its async child has read: the screen, with the load it was handed. */
const settle = async (el: ReactElement<{ children: ReactElement }>) => (await (el.props.children.type as (p: unknown) => Promise<ReactElement<{ load: unknown; initialId?: string | null; game?: unknown; at?: string }>>)(el.props.children.props)) as ReactElement<{ load: unknown; initialId?: string | null; game?: unknown; at?: string }>;

beforeEach(() => {
  phoneState.on = false;
  hapticSpy.mockClear();
  router.push.mockClear();
  logServer.mockClear();
  gameRead.load.mockReset();
  standingRead.load.mockReset();
  diveRead.load.mockReset();
  board.player.mockReset();
  board.coach.mockReset();
  vi.mocked(isCoachHelmEnabledForPlayer).mockReset();
  vi.mocked(isCoachHelmEnabledForCoach).mockReset();
  vi.mocked(isCoachHelmEnabledForPlayer).mockResolvedValue({ ...on });
  session.current = jonah;
  teamOf.current = { role: 'player', teamId: 't1', playerId: 'pl-jonah' };
});
afterEach(cleanup);

/**
 * Each of the player's views: its address, its screen, its skeleton and the one loader it calls (Standing also reads How you play,
 * `also`). `profile` is Game profile's old address: Standing, opened at How you play (CH-13913).
 */
const VIEWS = [
  { view: 'standing', drill: 'standing', name: 'Standing', Screen: Standing, Skeleton: StandingSkeleton, read: standingRead.load, ready: standingLoad(PREVIEW_STANDING), also: gameRead.load, alsoReady: gameLoad(PREVIEW_GAME), at: undefined },
  { view: 'profile', drill: 'standing', name: 'Game profile’s old address', Screen: Standing, Skeleton: StandingSkeleton, read: standingRead.load, ready: standingLoad(PREVIEW_STANDING), also: gameRead.load, alsoReady: gameLoad(PREVIEW_GAME), at: 'game' },
  { view: 'deep-dive', drill: 'deep-dive', name: 'Deep dive', Screen: DeepDive, Skeleton: DiveSkeleton, read: diveRead.load, ready: diveLoad(PREVIEW_DIVE), also: null, alsoReady: null, at: undefined },
] as const;
const allReads = () => [standingRead.load, gameRead.load, diveRead.load];

describe.each(VIEWS)('?view=$view ($name): the player’s own, behind the same switch as the board', ({ view, drill, Screen, Skeleton, read, ready, also, alsoReady, at }) => {
  it('reads for the session’s player and nobody else, whatever the address says, inside the one Suspense (not keyed by view) that draws the view’s own skeleton', async () => {
    const el = underFrame(await ClubhouseCoachHelmRoute({ view, player: 'pl-someone-else' }), drill) as Gated;
    // The boundary is the same one for every view, so a switch keeps the view on screen (dimmed by the tabs) instead of drawing a skeleton over it;
    // it is the hard load, with nothing to keep, that draws the view's own skeleton. The gate is read inside it, after the page is handed back.
    expect(el.key).toBeNull();
    expect(el.props.fallback.type).toBe(Skeleton);
    expect(el.props.children.props).toEqual({ playerId: 'pl-jonah', drill, at });
    expect(isCoachHelmEnabledForPlayer).not.toHaveBeenCalled();
    read.mockResolvedValue(ready);
    also?.mockResolvedValue(alsoReady);
    const out = await settle(el);
    expect(isCoachHelmEnabledForPlayer).toHaveBeenCalledWith('pl-jonah');
    expect(read).toHaveBeenCalledWith({ playerId: 'pl-jonah' });
    expect(read).toHaveBeenCalledTimes(1);
    if (also) expect(also).toHaveBeenCalledWith({ playerId: 'pl-jonah' });
    expect(allReads().filter((r) => r !== read && r !== also).every((r) => r.mock.calls.length === 0)).toBe(true);
    expect(out.type).toBe(Screen);
    expect(out.props.load).toEqual(ready);
    expect(out.props.game).toEqual(alsoReady ?? undefined);
    expect(out.props.at).toBe(at);
  });

  it('CH-13304 CoachHelm off: the board’s own page, in the coach’s words, and nothing is read', async () => {
    vi.mocked(isCoachHelmEnabledForPlayer).mockResolvedValue({ ...off });
    const el = await settle(underFrame(await ClubhouseCoachHelmRoute({ view })) as Gated);
    expect(el.type).toBe(Screen);
    expect(el.props.load).toEqual({ status: 'off', reason: 'Back after the qualifier' });
    for (const r of allReads()) expect(r).not.toHaveBeenCalled();
  });

  it('a gate lookup that failed is the view’s own did-not-load, never "off", and never a read against a switch that may be off', async () => {
    vi.mocked(isCoachHelmEnabledForPlayer).mockRejectedValue(new Error('down'));
    const el = await settle(underFrame(await ClubhouseCoachHelmRoute({ view })) as Gated);
    expect(el.props.load).toEqual({ status: 'failed' });
    for (const r of allReads()) expect(r).not.toHaveBeenCalled();
    expect(logServer).toHaveBeenCalledWith('coachhelm', 'gate', expect.any(Error), 'coachhelm');

    vi.mocked(isCoachHelmEnabledForPlayer).mockResolvedValue({ ...off, disabledBy: null, disabledReason: 'Lookup failed' });
    const again = await settle(underFrame(await ClubhouseCoachHelmRoute({ view })) as Gated);
    expect(again.props.load).toEqual({ status: 'failed' });
  });

});

describe('CH-13981 ?insight= on the Deep dive', () => {
  type Open = ReactElement<{ fallback: ReactElement; children: ReactElement<{ playerId: string; drill: string | null; insight?: string }> }>;
  const run = async (el: Open) => (await (el.props.children.type as (p: unknown) => Promise<ReactElement<{ load: unknown; initialId: string | null }>>)(el.props.children.props)) as ReactElement<{ load: unknown; initialId: string | null }>;

  it('is carried as a name to open, never as data to read: the loader still gets only the session’s player', async () => {
    diveRead.load.mockResolvedValue(diveLoad(PREVIEW_DIVE));
    const el = underFrame(await ClubhouseCoachHelmRoute({ view: 'deep-dive', insight: 'in-pen', player: 'pl-someone-else' })) as Open;
    expect(el.props.children.props).toEqual({ playerId: 'pl-jonah', drill: 'deep-dive', insight: 'in-pen', at: undefined });
    const out = await run(el);
    expect(diveRead.load).toHaveBeenCalledWith({ playerId: 'pl-jonah' });
    expect(out.props.initialId).toBe('in-pen');
  });

  it('is nothing when absent, and an address that repeats it (an array) names no read', async () => {
    diveRead.load.mockResolvedValue(diveLoad(PREVIEW_DIVE));
    expect((await run(underFrame(await ClubhouseCoachHelmRoute({ view: 'deep-dive' })) as Open)).props.initialId).toBeNull();
    const twice = underFrame(await ClubhouseCoachHelmRoute({ view: 'deep-dive', insight: ['a', 'b'] as unknown as string })) as Open;
    expect((await run(twice)).props.initialId).toBeNull();
  });

  it('is ignored on every other view and on the board', async () => {
    standingRead.load.mockResolvedValue(standingLoad(PREVIEW_STANDING));
    const el = underFrame(await ClubhouseCoachHelmRoute({ view: 'standing', insight: 'in-pen' })) as Open;
    expect(el.props.children.props).toEqual({ playerId: 'pl-jonah', drill: 'standing', at: undefined });
  });
});

describe('CH-13930 the player’s sub-navigation', () => {
  // The player's Board is Your week (the older board is retired, owner 2026-11-11): the strip is the one its page head draws.
  // The switch is the route's, mounted once above the view (N13P-18); the page is composed as the route composes it.
  const week = () => underSwitch('board', <YourWeek load={{ status: 'ready', data: previewPlayerWeek('accepted') }} />);
  const showBoard = () => render(wrap(week()));

  it('Board, Standing and Deep dive are one radiogroup of views of this page (Game profile folded into Standing); Board is the current one', () => {
    showBoard();
    const group = screen.getByRole('radiogroup', { name: 'CoachHelm view' });
    const radios = within(group).getAllByRole('radio');
    expect(radios.map((r) => r.textContent)).toEqual(['Board', 'Standing', 'Deep dive']);
    expect(radios.map((r) => r.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false']);
    expect(code('CH-13930')).not.toBeNull();
  });

  it('choosing a view is a route change to its address, with the select haptic; choosing the current one does nothing', async () => {
    showBoard();
    await userEvent.click(screen.getByRole('radio', { name: 'Standing' }));
    expect(router.push).toHaveBeenCalledWith('/golf/dashboard/coachhelm?view=standing');
    await userEvent.click(screen.getByRole('radio', { name: 'Deep dive' }));
    expect(router.push).toHaveBeenLastCalledWith('/golf/dashboard/coachhelm?view=deep-dive');
    router.push.mockClear();
    await userEvent.click(screen.getByRole('radio', { name: 'Board' }));
    expect(router.push).not.toHaveBeenCalled();
    expect(hapticSpy).toHaveBeenCalledWith('select');
  });

  it('N13P-18 a tap moves the switch at once and draws the next view’s skeleton under it: the old view is not held while the server answers (phone chips too)', async () => {
    for (const where of ['board', 'deep-dive'] as const) {
      router.push.mockImplementationOnce(() => new Promise(() => {}));
      render(wrap(where === 'board' ? week() : underSwitch('deep-dive', <DeepDive load={diveLoad(PREVIEW_DIVE)} />)));
      expect(screen.getByRole('heading', { level: 1, name: where === 'board' ? 'Your reads' : 'Deep dive' })).toBeTruthy();
      const group = screen.getByRole('radiogroup', { name: 'CoachHelm view' });
      await userEvent.click(screen.getByRole('radio', { name: 'Standing' }));
      await waitFor(() => expect(screen.getByRole('main', { name: 'Loading your standing' })).toBeTruthy());
      expect(screen.getByRole('radio', { name: 'Standing' })).toHaveAttribute('aria-checked', 'true');
      expect(screen.getByRole('radio', { name: where === 'board' ? 'Board' : 'Deep dive' })).toHaveAttribute('aria-checked', 'false');
      // The view that was on screen is gone; the switch above it is the same one, in the same place.
      expect(screen.queryByRole('heading', { level: 1, name: where === 'board' ? 'Your reads' : 'Deep dive' })).toBeNull();
      expect(screen.getByRole('radiogroup', { name: 'CoachHelm view' })).toBe(group);
      cleanup();
    }
    router.push.mockReset();
    phoneState.on = true;
    router.push.mockImplementationOnce(() => new Promise(() => {}));
    render(wrap(week()));
    await userEvent.click(within(screen.getByRole('radiogroup', { name: 'CoachHelm view' })).getByRole('radio', { name: 'Deep dive' }));
    await waitFor(() => expect(screen.getByRole('main', { name: 'Loading your deep dive' })).toBeTruthy());
    expect(screen.getByRole('radio', { name: 'Deep dive' }).getAttribute('aria-checked')).toBe('true');
    router.push.mockReset();
  });

  it('CH-13931 Development is a link out, after the group and not a radio: it is Stats’ Development tab', () => {
    showBoard();
    const link = screen.getByRole('link', { name: /Development/ });
    expect(link.getAttribute('href')).toBe('/golf/dashboard/stats?tab=dev');
    expect(within(screen.getByRole('radiogroup')).queryByText('Development')).toBeNull();
  });

  it('131901 on the phone the page is the phone build, and the views are the one Segmented that fills the row (S6, 10 Dec 2026): the current view checked, Development an arrow key at the end', async () => {
    phoneState.on = true;
    showBoard();
    // The phone frame, never a shrunken desktop.
    expect(document.querySelector('main')!.classList.contains('is-phone')).toBe(true);
    expect(document.querySelector('main')!.classList.contains('is-desk')).toBe(false);
    const group = screen.getByRole('radiogroup', { name: 'CoachHelm view' });
    const radios = within(group).getAllByRole('radio');
    expect(radios.map((c) => c.textContent)).toEqual(['Board', 'Standing', 'Deep dive']);
    expect(radios.map((c) => c.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false']);
    expect(document.querySelector('.ch-hv-tabs.is-phone > .ch-seg')).toBe(group);
    // Development is a link out after the group, never one of its radios: an arrow key named for it.
    const dev = screen.getByRole('link', { name: 'Development' });
    expect(dev.getAttribute('href')).toBe('/golf/dashboard/stats?tab=dev');
    expect(group.contains(dev)).toBe(false);
    await userEvent.click(radios[1]!);
    expect(router.push).toHaveBeenCalledWith('/golf/dashboard/coachhelm?view=standing');
  });
});
