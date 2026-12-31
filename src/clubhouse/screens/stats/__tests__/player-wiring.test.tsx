import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../__tests__/dialog-polyfill';

const nav = vi.hoisted(() => ({ query: '', push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
const goals = vi.hoisted(() => ({
  createGoal: vi.fn(),
  suggestGoalTarget: vi.fn(),
  pauseGoal: vi.fn(),
  resumeGoal: vi.fn(),
  abandonGoal: vi.fn(),
  acceptGoalSuggestion: vi.fn(),
  dismissGoalSuggestion: vi.fn(),
}));
vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn(), hapticScrub: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: nav.replace }),
  useSearchParams: () => new URLSearchParams(nav.query),
  usePathname: () => '/golf/dashboard/stats',
}));
vi.mock('@/app/golf/actions/development', () => ({ createFocusArea: vi.fn(), acceptFocusArea: vi.fn(), declineFocusArea: vi.fn() }));
vi.mock('@/app/golf/actions/v3/goals', () => goals);

import type { ChPlayerProfile } from '../../../data/stats-player';
import { filterFor } from '../../../data/stats-filter';
import { chTrailLeft, chTrailShown } from '../../../lib/back-to';
import { PREVIEW_PLAYER, PREVIEW_PLAYER_SUGGESTED } from '../../../preview/fixtures-stats';
import { PhoneChromeProvider, usePhoneChromeState } from '../../../shell/phone-chrome';
import { StatsPlayer } from '../StatsPlayer';
import { asDesktop, asPhone, card, detailShown, painted, resetAddress, tree } from './_shs-harness';

/** What the player statistics screens must do that nothing else pinned (the wiring audit of 31 Dec 2026). */
const goal = (over: Partial<ChPlayerProfile['goals'][number]>): ChPlayerProfile['goals'][number] => ({ id: 'g1', title: 'Break 70', metric: null, state: 'active', current: 72, target: 69, baseline: 74, ...over });
const area = (over: Partial<ChPlayerProfile['focusAreas'][number]>): ChPlayerProfile['focusAreas'][number] => ({ id: 'f1', title: 'Short putts', baseline: null, current: null, target: null, metric: null, status: 'proposed', ...over });
const coachView = (over: Partial<ChPlayerProfile> = {}): ChPlayerProfile => ({ ...PREVIEW_PLAYER, viewer: 'coach', ...over });
const self = (over: Partial<ChPlayerProfile> = {}): ChPlayerProfile => ({ ...PREVIEW_PLAYER_SUGGESTED, viewer: 'player', ...over });
const page = (data: ChPlayerProfile) => tree(<StatsPlayer data={data} coachId={data.viewer === 'coach' ? 'c1' : null} />);
/** Where the shell draws the page's phone bar. */
const Bar = () => <div ref={usePhoneChromeState().setSlot} />;
/** Rounds at addresses as the app has them (the fixtures' short ids open nowhere). */
const linked = (): ChPlayerProfile => self({ rounds: PREVIEW_PLAYER_SUGGESTED.rounds.map((r, i) => ({ ...r, id: `0000000${i % 10}-0000-4000-8000-00000000000${i % 10}` })).slice(0, 5) });
const openGoals = async () => fireEvent.click((await painted('goals')).querySelector('button') ?? (await painted('goals')));

beforeEach(() => {
  asDesktop();
  nav.query = '';
  resetAddress();
  goals.suggestGoalTarget.mockResolvedValue({ ok: true, hasStanding: false, baseline: null, suggested_target: null, unit: 'strokes' });
});
afterEach(() => {
  cleanup();
  chTrailLeft();
  vi.clearAllMocks();
});

describe('Goals', () => {
  it('offers each goal’s Pause and Abandon once, and leads with a goal still running', async () => {
    render(page(coachView({ goals: [goal({ id: 'old', title: 'Finished goal', state: 'achieved' }), goal({ id: 'g2', title: 'Running goal' })] })));
    await openGoals();
    expect(document.querySelector('.ch-shs-d-hero')?.textContent).toContain('Running goal');
    expect(screen.getAllByRole('button', { name: 'Pause' })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'Abandon' })).toHaveLength(1);
  });

  it('a reached goal says Achieved where it can be seen', async () => {
    render(page(self({ goals: [goal({ state: 'achieved' })] })));
    await openGoals();
    const said = within(document.querySelector<HTMLElement>('.ch-shs-goal1')!).getByText('Achieved');
    expect(said.className).not.toContain('ch-sr-only');
  });

  it('the summary card says a proposal is waiting, never "no focus areas yet"', async () => {
    const { unmount } = render(page(self({ goals: [], focusAreas: [area({})] })));
    expect((await painted('goals')).textContent).toContain('1 waiting on you');
    unmount();
    const data = coachView({ goals: [], focusAreas: [area({})] });
    render(page(data));
    const text = (await painted('goals')).textContent;
    expect(text).toContain(`1 waiting on ${data.firstName}`);
    expect(text).not.toContain('no goals or focus areas yet');
  });

  it('a card with only finished goals does not say there are none', async () => {
    render(page(coachView({ goals: [goal({ state: 'achieved' })], focusAreas: [] })));
    expect((await painted('goals')).textContent).not.toContain('no goals or focus areas yet');
  });

  it('a list cut at its limit says so', async () => {
    render(page(self({ goalsCapped: true, focusAreasCapped: true })));
    await openGoals();
    expect(screen.getByText(/The newest goals/)).toBeTruthy();
    expect(screen.getByText(/The newest focus areas/)).toBeTruthy();
  });

  it('a second press after a failure sends the same request, so one goal is made; a changed goal is a new one', async () => {
    goals.createGoal.mockResolvedValue({ ok: false, error: 'Lost connection' });
    render(page(self()));
    await openGoals();
    fireEvent.click(screen.getByRole('button', { name: 'Set a goal' }));
    const target = screen.getByLabelText('Target');
    const start = () => screen.getByRole('button', { name: 'Start goal' });
    await act(async () => {});
    fireEvent.change(target, { target: { value: '1' } });
    for (const n of [1, 2]) {
      fireEvent.click(start());
      await waitFor(() => expect(goals.createGoal).toHaveBeenCalledTimes(n));
      await waitFor(() => expect(start()).toBeTruthy());
    }
    fireEvent.change(target, { target: { value: '2' } });
    fireEvent.click(start());
    await waitFor(() => expect(goals.createGoal).toHaveBeenCalledTimes(3));
    const ids = goals.createGoal.mock.calls.map((c) => c[0].requestId as string);
    expect(ids[0]).toMatch(/^[0-9a-f-]{36}$/);
    expect(ids[1]).toBe(ids[0]);
    expect(ids[2]).not.toBe(ids[0]);
  });

  it('Set a goal opens again without the last visit’s error', async () => {
    render(page(self()));
    await openGoals();
    fireEvent.click(screen.getByRole('button', { name: 'Set a goal' }));
    await act(async () => {});
    fireEvent.blur(screen.getByLabelText('Target'));
    expect(screen.getByText('Enter a target number to aim for.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Set a goal' }));
    await act(async () => {});
    expect(screen.queryByText('Enter a target number to aim for.')).toBeNull();
  });
});

describe('Add focus area', () => {
  const add = async () => {
    await painted('goals');
    fireEvent.click(screen.getByRole('button', { name: 'Add focus area' }));
  };
  it('a draft written for one player never opens on the next', async () => {
    const { rerender } = render(page(coachView()));
    await add();
    fireEvent.change(screen.getByLabelText('What to work on'), { target: { value: 'Only for the first player' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    rerender(page(coachView({ id: 'eli', name: 'Eli Brooks', firstName: 'Eli' })));
    await add();
    expect((screen.getByLabelText('What to work on') as HTMLInputElement).value).toBe('');
  });

  it('keeps the draft but drops the error when it opens again', async () => {
    render(page(coachView()));
    await add();
    const field = () => screen.getByLabelText('What to work on') as HTMLInputElement;
    fireEvent.change(field(), { target: { value: 'ab' } });
    fireEvent.blur(field());
    expect(field().getAttribute('aria-invalid')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await add();
    expect(field().value).toBe('ab');
    expect(field().getAttribute('aria-invalid')).not.toBe('true');
  });

  it('never points at a button that is not there', async () => {
    render(tree(<StatsPlayer data={coachView({ focusAreas: [], goals: [] })} coachId={null} />));
    await openGoals();
    expect(screen.queryByText('Add one with the button below.')).toBeNull();
  });
});

describe('the way back', () => {
  it('desktop: a player opened from Roster stays Roster’s through a window change and the next player', async () => {
    nav.query = 'player=theo&from=roster';
    render(page(coachView()));
    await painted('goals');
    expect(screen.getByRole('link', { name: 'Next player' }).getAttribute('href')).toContain('from=roster');
    fireEvent.click(screen.getByRole('radio', { name: 'Season' }));
    await waitFor(() => expect(nav.push).toHaveBeenCalled());
    expect(nav.push.mock.calls[0]![0]).toContain('from=roster');
  });

  it('desktop: from Team stats nothing is added, and a date filter’s own `from` is never replaced', async () => {
    nav.query = 'player=theo&from=2026-09-01';
    render(page(coachView({ filter: { ...filterFor('season'), from: '2026-09-01', to: '2026-09-29' } })));
    await painted('goals');
    const href = screen.getByRole('link', { name: 'Next player' }).getAttribute('href')!;
    expect(new URLSearchParams(href.split('?')[1]).getAll('from')).toEqual(['2026-09-01']);
  });

  it('desktop: Back from a round opened in a drill shows that drill again', async () => {
    const first = render(page(linked()));
    await painted('rounds');
    fireEvent.click(screen.getByRole('button', { name: 'Round history' }));
    expect(detailShown()).toBe('sd-rounds');
    const round = document.querySelector<HTMLAnchorElement>('a.ch-shs-rrow')!;
    round.addEventListener('click', (e) => e.preventDefault());
    fireEvent.click(round);
    expect(window.location.hash).toBe('');
    first.unmount();
    render(page(linked()));
    expect(detailShown()).toBe('sd-rounds');
    fireEvent.click(screen.getByRole('button', { name: /Overview/ }));
    expect(detailShown()).toBeNull();
    cleanup();
    // Back to the overview was the last word: a refresh doesn't open the drill again.
    render(page(linked()));
    expect(detailShown()).toBeNull();
  });

  it('phone: the bar’s Back goes to the page it names, not to the last window', async () => {
    asPhone();
    const go = vi.spyOn(window.history, 'go').mockImplementation(() => {});
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => {});
    nav.query = 'player=theo&from=roster';
    window.history.pushState({}, '', '/golf/dashboard/stats?player=theo&from=roster');
    chTrailShown('/golf/dashboard/stats?player', false);
    render(
      <PhoneChromeProvider>
        <Bar />
        {page(coachView())}
      </PhoneChromeProvider>,
    );
    await painted('goals');
    expect(screen.queryByRole('button', { name: /Team/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Roster/ }));
    expect(back).not.toHaveBeenCalled();
    expect(go).not.toHaveBeenCalled();
    expect(nav.replace).toHaveBeenCalledWith('/golf/dashboard/roster');
    go.mockRestore();
    back.mockRestore();
  });
});

describe('Against the window before', () => {
  it('says why there is nothing to compare instead of offering the window already on', async () => {
    const base = self();
    render(page(self({ filter: { ...filterFor('last10'), last: 5 }, extra: { ...base.extra, compare: null } })));
    fireEvent.click(card('rounds')?.querySelector('button') ?? (await painted('rounds')).querySelector('button')!);
    const block = document.querySelector<HTMLElement>('[data-ch-anchor="against"]')!;
    expect(block.textContent).not.toContain('Pick one');
    expect(block.textContent).toContain('earlier rounds');
  });
});
