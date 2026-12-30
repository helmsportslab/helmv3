import { LazyMotion, domAnimation } from 'motion/react';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Round entry wired to the engine (P011, Q-81): /rounds/continue/[id] in Clubhouse, through the real continue engine
 * (`useContinueRoundSession`) with every server action and browser store stubbed. The shot screen is a stand-in that
 * hands the round its props. The continue engine tells the player about a failed save, discard or change to practice
 * through its toast port rather than by throwing, so these pin that each becomes the state the catalog names, once.
 */

const mocks = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn(), prefetch: vi.fn() },
  savePartialRound: vi.fn(),
  submitGolfRoundComprehensive: vi.fn(),
  deleteInProgressRound: vi.fn(),
  updateRoundType: vi.fn(),
  checkRoundStaleness: vi.fn(),
  connection: { isOnline: true, isConnected: true, quality: 'excellent' },
  tracking: { current: null as null | Record<string, (...args: never[]) => unknown> },
  haptic: vi.fn(),
}));

vi.mock('next/navigation', () => ({ useRouter: () => mocks.router }));
vi.mock('../lib/haptics', () => ({ haptic: mocks.haptic }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('@/app/golf/actions/round-partial', () => ({
  savePartialRound: (...args: unknown[]) => mocks.savePartialRound(...args),
  deleteInProgressRound: (...args: unknown[]) => mocks.deleteInProgressRound(...args),
}));
vi.mock('@/app/golf/actions/round-submit', () => ({
  submitGolfRoundComprehensive: (...args: unknown[]) => mocks.submitGolfRoundComprehensive(...args),
}));
vi.mock('@/app/golf/actions/round-drafts', () => ({ checkRoundStaleness: (...args: unknown[]) => mocks.checkRoundStaleness(...args) }));
vi.mock('@/app/golf/actions/round-type', () => ({ updateRoundType: (...args: unknown[]) => mocks.updateRoundType(...args) }));
vi.mock('@/hooks/golf/use-connection-status', () => ({ useConnectionStatus: () => mocks.connection }));
vi.mock('@/hooks/golf/use-round-status-sync', () => ({ useRoundStatusSync: vi.fn() }));
vi.mock('@/stores/offline-sync-store', () => {
  const status = { isOnline: true, isSyncing: false, pendingCount: { total: 0 }, syncError: null };
  const state = { updatePendingCount: vi.fn(async () => {}) };
  return { useOfflineSyncStatus: () => status, useOfflineSyncStore: { getState: () => state } };
});
vi.mock('@/lib/offline/indexed-db', () => ({ saveOfflineRound: vi.fn(async () => {}), deleteOfflineRound: vi.fn(async () => {}) }));
vi.mock('@/lib/offline/partial-save-beacon', () => ({ beaconPartialSave: vi.fn(() => false) }));
vi.mock('@/lib/offline/shot-storage', () => ({
  getRoundRecoverySnapshot: vi.fn(async () => null),
  getRoundRecoverySnapshots: vi.fn(async () => []),
  saveRoundRecoverySnapshot: vi.fn(async () => {}),
  deleteRoundRecoverySnapshot: vi.fn(async () => {}),
  clearRoundRecoverySnapshotThrough: vi.fn(async () => {}),
}));
vi.mock('@/lib/observability/client-breadcrumbs', () => ({ recordHelmBreadcrumb: vi.fn() }));
vi.mock('@/lib/recovery/use-active-work', () => ({ useActiveWork: vi.fn() }));
vi.mock('../screens/rounds/track/RoundTracking', () => ({
  RoundTracking: (props: Record<string, unknown>) => {
    mocks.tracking.current = props as never;
    return (
      <div data-testid="tracking" data-hole={String(props.currentHoleIndex)}>
        <button type="button" onClick={props.onExit as () => void}>
          Exit
        </button>
        {props.statusSlot as never}
      </div>
    );
  },
}));

import { emergencySave, loadEmergencySave } from '@/lib/utils/emergency-save';
import { ContinueRound, type ContinueRoundProps } from '../screens/rounds/entry/ContinueRound';
import type { ChQualifierOption, ChRoundTypeOptions } from '../screens/rounds/entry/round-type';
import { ToastProvider } from '../ui/Toast';
import './dialog-polyfill';

const NOW = '2026-10-14T12:00:00.000Z';
const saved = { success: true, data: { roundId: 'round-9', updatedAt: NOW } };
const code = (c: string) => document.querySelector(`[data-ch-code="${c}"]`) as HTMLElement | null;
const toasts = () => [...document.querySelectorAll('.ch-toast')];
const toastAction = (c: string, name: string | RegExp) => within(code(c)!).queryByRole('button', { name });
const tracking = () => mocks.tracking.current as unknown as { onHoleComplete: (index: number, stats: unknown) => Promise<boolean> };

const stats = (i: number) => ({ holeNumber: i + 1, par: 4, yardage: 380, score: 4, putts: 2, fairwayHit: true, greenInRegulation: true, penaltyStrokes: 0, shots: [] });
const setupData: ContinueRoundProps['setupData'] = {
  courseName: 'Finley GC',
  courseCity: '',
  courseState: '',
  courseRating: '',
  courseSlope: '',
  teesPlayed: 'Blue',
  roundType: 'practice',
  roundDate: '2026-10-14',
};
const holes = Array.from({ length: 9 }, (_, i) => ({ number: i + 1, par: 4, yardage: 380, score: null }));

function renderContinue(over: Partial<ContinueRoundProps> = {}) {
  const user = userEvent.setup();
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <ContinueRound roundId="round-9" playerId="player-1" setupData={setupData} holes={holes} completedHoleStats={[]} startHoleIndex={0} serverDataTimestamp="2020-01-01T00:00:00.000Z" {...over} />
      </ToastProvider>
    </LazyMotion>,
  );
  return user;
}
async function openExit(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Exit' }));
  await waitFor(() => expect(code('CH-11506')).toHaveAttribute('open'));
}
async function finishRound() {
  await act(async () => {
    for (let i = 0; i < 9; i++) await tracking().onHoleComplete(i, stats(i));
  });
  await waitFor(() => expect(code('CH-11508')).toHaveAttribute('open'));
  mocks.savePartialRound.mockClear();
}

beforeEach(() => {
  vi.clearAllMocks();
  window.scrollTo = vi.fn();
  localStorage.clear();
  mocks.connection.isConnected = true;
  mocks.savePartialRound.mockResolvedValue(saved);
  mocks.deleteInProgressRound.mockResolvedValue({ success: true });
  mocks.updateRoundType.mockResolvedValue({ success: true });
  mocks.submitGolfRoundComprehensive.mockResolvedValue({ success: true, data: { roundId: 'round-9' } });
  mocks.checkRoundStaleness.mockResolvedValue({ success: true, data: { status: 'in_progress', isStale: false, currentUpdatedAt: NOW } });
});
afterEach(() => vi.restoreAllMocks());

describe('112401 Continue round: a round saved on this device (CH-11512, CH-11513)', () => {
  function seed() {
    emergencySave({
      playerId: 'player-1',
      roundId: 'round-9',
      timestamp: Date.now(),
      setupData,
      holes: holes.map((h, i) => ({ ...h, score: i < 3 ? 4 : null })),
      completedHoleStats: [stats(0), stats(1), stats(2)] as never,
      inProgressShotsByHole: {},
      currentHoleIndex: 3,
    });
  }

  it('CH-11512 a device copy newer than the server’s is offered, and Restore puts the round back where it was', async () => {
    seed();
    const user = renderContinue();
    await waitFor(() => expect(code('CH-11512')).toHaveAttribute('open'));
    expect(code('CH-11512')).toHaveTextContent('Finley GC');
    // R-11: this engine restores on the device; the round's next save sends it. It doesn't claim "Saves it".
    expect(code('CH-11512')).toHaveTextContent('It saves with your next shot.');
    expect(code('CH-11512')).not.toHaveTextContent('Saves it, then');
    expect(screen.getByTestId('tracking')).toHaveAttribute('data-hole', '0');
    await user.click(within(code('CH-11512')!).getByRole('button', { name: /^Restore round/ }));
    await waitFor(() => expect(code('CH-11512')).not.toHaveAttribute('open'));
    expect(screen.getByTestId('tracking')).toHaveAttribute('data-hole', '3');
  });

  it('R-2 Restore on the SAME hole remounts the tracker with the restored shots (it re-reads shots only on a hole change)', async () => {
    const shot = (n: number) => ({ shotNumber: n, shotType: n === 1 ? 'tee' : 'approach', result: 'fairway' }) as never;
    emergencySave({
      playerId: 'player-1',
      roundId: 'round-9',
      timestamp: Date.now(),
      setupData,
      holes,
      completedHoleStats: [],
      inProgressShotsByHole: { 0: [shot(1), shot(2)] },
      currentHoleIndex: 0,
    });
    const user = renderContinue({ initialShots: [shot(1)], initialShotNumber: 2 });
    await waitFor(() => expect(code('CH-11512')).toHaveAttribute('open'));
    const before = screen.getByTestId('tracking');
    await user.click(within(code('CH-11512')!).getByRole('button', { name: /^Restore round/ }));
    await waitFor(() => expect(code('CH-11512')).not.toHaveAttribute('open'));

    expect(screen.getByTestId('tracking')).toHaveAttribute('data-hole', '0');
    expect(screen.getByTestId('tracking')).not.toBe(before);
    expect((mocks.tracking.current as unknown as { initialShots: unknown[] }).initialShots).toHaveLength(2);
  });

  it('CH-11513 Discard saved shots asks first, and removes the device copy', async () => {
    seed();
    const user = renderContinue();
    await waitFor(() => expect(code('CH-11512')).toHaveAttribute('open'));
    await user.click(within(code('CH-11512')!).getByRole('button', { name: /^Discard saved shots/ }));
    await user.click(within(code('CH-11513')!).getByRole('button', { name: 'Discard shots' }));
    await waitFor(() => expect(loadEmergencySave('round-9', 'player-1')).toBeNull());
    expect(code('CH-11512')).not.toHaveAttribute('open');
  });
});

describe('Continue round: Save for later and Discard (CH-11010, CH-11006, CH-11902)', () => {
  it('CH-11010 a save that fails is one toast with Retry, not the engine’s own toast as well, and Retry saves this round', async () => {
    const user = renderContinue();
    await openExit(user);
    mocks.savePartialRound.mockResolvedValueOnce({ success: false, error: 'Something failed for real' });
    await user.click(within(code('CH-11506')!).getByRole('button', { name: /Save for later/ }));
    await waitFor(() => expect(code('CH-11010')).toHaveTextContent('Couldn’t save your round at Finley GC'));
    expect(code('CH-11010')).toHaveTextContent('Something failed for real.');
    expect(toasts()).toHaveLength(1);
    await user.click(toastAction('CH-11010', 'Try again')!);
    await waitFor(() => expect(mocks.router.push).toHaveBeenCalledWith('/golf/dashboard/rounds'));
    expect(mocks.savePartialRound).toHaveBeenLastCalledWith(expect.anything(), 'round-9');
  });

  // L-036 (owner-approved, 18 Nov 2026): the banner and the toast said the same thing at once; once the banner is up it is the one.
  it('CH-11902 a save refused for a round changed elsewhere is the Reload banner, once, with no Retry', async () => {
    const user = renderContinue();
    await openExit(user);
    mocks.savePartialRound.mockResolvedValue({ success: false, error: 'conflict' });
    mocks.checkRoundStaleness.mockResolvedValue({ success: true, data: { status: 'in_progress', isStale: true, currentUpdatedAt: '2026-10-14T13:00:00.000Z' } });
    await user.click(within(code('CH-11506')!).getByRole('button', { name: /Save for later/ }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument());
    await waitFor(() => expect(document.querySelectorAll('[data-ch-code="CH-11902"]')).toHaveLength(1));
    expect(code('CH-11010')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('CH-11006 a Discard that fails stays in the Exit sheet’s question with the reason, once, and can be tried again', async () => {
    const user = renderContinue();
    await openExit(user);
    mocks.deleteInProgressRound.mockResolvedValueOnce({ success: false, error: 'This round can no longer be discarded.' });
    await user.click(within(code('CH-11506')!).getByRole('button', { name: /^Discard round/ }));
    await user.click(within(code('CH-11507')!).getByRole('button', { name: 'Discard round' }));
    await waitFor(() => expect(code('CH-11006')).toHaveTextContent('Couldn’t discard the round. This round can no longer be discarded.'));
    expect(toasts()).toHaveLength(0);
    await user.click(within(code('CH-11507')!).getByRole('button', { name: 'Discard round' }));
    await waitFor(() => expect(mocks.router.push).toHaveBeenCalledWith('/golf/dashboard/rounds'));
    expect(mocks.deleteInProgressRound).toHaveBeenCalledTimes(2);
    expect(mocks.deleteInProgressRound).toHaveBeenLastCalledWith('round-9');
  });
});

describe('Continue round: submitting a saved qualifier round (CH-11518, CH-11519, CH-11516, CH-11012)', () => {
  const qualifierSetup = { ...setupData, roundType: 'qualifier' as const, qualifierId: 'q1' };

  it('CH-11518 a legacy qualifier round with no number asks which round it is; Submit waits for a choice and posts that round', async () => {
    const user = renderContinue({ setupData: qualifierSetup, qualifierRoundNumberOptions: [2, 3] });
    await finishRound();
    await user.click(within(code('CH-11508')!).getByRole('button', { name: /Post round/ }));
    await waitFor(() => expect(code('CH-11518')).toHaveAttribute('open'));
    expect(mocks.submitGolfRoundComprehensive).not.toHaveBeenCalled();
    const submit = within(code('CH-11518')!).getByRole('button', { name: 'Post round' });
    expect(submit).toBeDisabled();
    await user.click(within(code('CH-11518')!).getByRole('button', { name: /Qualifier round 3/ }));
    expect(submit).toBeEnabled();
    await user.click(submit);
    await waitFor(() => expect(mocks.submitGolfRoundComprehensive).toHaveBeenCalled());
    expect(mocks.submitGolfRoundComprehensive.mock.calls[0]![0]).toMatchObject({ qualifierId: 'q1', qualifierRoundNumber: 3 });
  });

  it('CH-11519 with no round left to choose, the server’s reason takes the rows’ place and Back returns to the finish sheet', async () => {
    const user = renderContinue({ setupData: qualifierSetup, qualifierRoundNumberOptions: [], qualifierRoundNumberUnavailableReason: 'Every configured qualifier round is already saved for you.' });
    await finishRound();
    await user.click(within(code('CH-11508')!).getByRole('button', { name: /Post round/ }));
    await waitFor(() => expect(code('CH-11518')).toHaveAttribute('open'));
    expect(code('CH-11519')).toHaveTextContent('Every configured qualifier round is already saved for you.');
    expect(within(code('CH-11518')!).queryByRole('button', { name: 'Post round' })).toBeNull();
    await user.click(within(code('CH-11518')!).getByRole('button', { name: 'Back' }));
    await waitFor(() => expect(code('CH-11508')).toHaveAttribute('open'));
  });

  it('CH-11516 a closed qualifier opens Save as practice; a change to practice that fails is a line on the sheet (CH-11012), once', async () => {
    const closed = 'This qualifier has already been completed. Rounds can no longer be submitted.';
    const user = renderContinue();
    await finishRound();
    mocks.submitGolfRoundComprehensive.mockResolvedValue({ success: false, error: closed });
    await user.click(within(code('CH-11508')!).getByRole('button', { name: /Post round/ }));
    await waitFor(() => expect(code('CH-11516')).toHaveAttribute('open'));
    expect(code('CH-11005')).toBeNull();
    mocks.updateRoundType.mockResolvedValueOnce({ success: false, error: 'This round is locked.' });
    await user.click(within(code('CH-11516')!).getByRole('button', { name: /Save as practice round/ }));
    await waitFor(() => expect(code('CH-11012')).toHaveTextContent('This round is locked.'));
    expect(toasts().filter((t) => t.textContent?.includes('practice'))).toHaveLength(0);
    expect(mocks.updateRoundType).toHaveBeenCalledWith({ roundId: 'round-9', roundType: 'practice' });
  });
});

describe('Continue round: changing the round type mid-round (CH-11521, CH-11411, CH-11020, CH-11218, CH-11316, CH-11110)', () => {
  const q = (over: Partial<ChQualifierOption> = {}): ChQualifierOption => ({ id: 'q1', name: 'Fall Qualifier', numRounds: 3, takenRoundNumbers: [], isCompleted: false, ...over });
  const options = (qualifiers: ChQualifierOption[], readFailed = false): ChRoundTypeOptions => ({ qualifiers, readFailed });

  function mount(props: Partial<ContinueRoundProps> = {}) {
    const user = userEvent.setup();
    const tree = (over: Partial<ContinueRoundProps>) => (
      <LazyMotion features={domAnimation}>
        <ToastProvider>
          <ContinueRound roundId="round-9" playerId="player-1" setupData={setupData} holes={holes} completedHoleStats={[]} startHoleIndex={0} serverDataTimestamp="2020-01-01T00:00:00.000Z" {...over} />
        </ToastProvider>
      </LazyMotion>
    );
    const view = render(tree(props));
    return { user, rerender: (over: Partial<ContinueRoundProps>) => view.rerender(tree({ ...props, ...over })) };
  }
  async function openTypeSheet(user: ReturnType<typeof userEvent.setup>) {
    await openExit(user);
    expect(code('CH-11506')).toHaveTextContent('Practice now.');
    await user.click(within(code('CH-11506')!).getByRole('button', { name: /Change round type/ }));
    await waitFor(() => expect(code('CH-11521')).toHaveAttribute('open'));
    expect(code('CH-11506')).not.toHaveAttribute('open');
  }
  const sheet = () => within(code('CH-11521')!);
  const autoSaveDisabled = () => (mocks.tracking.current as unknown as { autoSaveDisabled: boolean }).autoSaveDisabled;

  afterEach(() => {
    delete (window.navigator as unknown as Record<string, unknown>).onLine;
  });

  it('CH-11521 CH-11411 Exit opens Change round type; Save waits for a change, reads Saving… while it saves, then says what the round counts as and refreshes the page', async () => {
    let settle!: (v: { success: boolean }) => void;
    mocks.updateRoundType.mockImplementation(() => new Promise((r) => (settle = r)));
    const { user } = mount({ roundTypeOptions: options([q()]) });
    await openTypeSheet(user);
    const save = sheet().getByRole('button', { name: 'Save' });
    expect(save).toBeDisabled();
    await user.click(sheet().getByRole('radio', { name: 'Tournament' }));
    expect(save).toBeEnabled();
    await user.click(save);
    expect(mocks.updateRoundType).toHaveBeenCalledWith({ roundId: 'round-9', roundType: 'tournament', qualifierId: null, qualifierRoundNumber: null });
    await waitFor(() => expect(code('CH-11411')).toHaveTextContent('Saving…'));
    // A busy key stays focusable: aria-disabled, not the disabled attribute (component behaviour audit 2026-12-03, B1).
    expect(code('CH-11411')!.closest('button')).toHaveAttribute('aria-disabled', 'true');
    await act(async () => settle({ success: true }));
    await waitFor(() => expect(screen.getByText('This round now counts as a tournament round')).toBeTruthy());
    expect(mocks.router.refresh).toHaveBeenCalled();
    await waitFor(() => expect(code('CH-11521')).not.toHaveAttribute('open'));
  });

  it('CH-11521 a qualifier choice skips the slots the player’s other rounds hold and posts the qualifier and its open round', async () => {
    const { user } = mount({ roundTypeOptions: options([q({ takenRoundNumbers: [1] })]) });
    await openTypeSheet(user);
    await user.click(sheet().getByRole('radio', { name: 'Qualifier' }));
    // One entered qualifier is picked for the player; round 1 is held by another round, so round 2 is chosen.
    expect(sheet().getByRole('button', { name: /Round 1/ })).toBeDisabled();
    expect(sheet().getByRole('button', { name: /Round 1/ })).toHaveTextContent('Already recorded');
    expect(sheet().getByRole('button', { name: /Round 2/ })).toHaveTextContent('Chosen');
    await user.click(sheet().getByRole('button', { name: /Round 3/ }));
    await user.click(sheet().getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mocks.updateRoundType).toHaveBeenCalledWith({ roundId: 'round-9', roundType: 'qualifier', qualifierId: 'q1', qualifierRoundNumber: 3 }));
    await waitFor(() => expect(screen.getByText('This round now counts as round 3 of Fall Qualifier')).toBeTruthy());
  });

  it('CH-11020 a refusal for a player who isn’t an active member is said in words they can act on; the sheet stays open', async () => {
    mocks.updateRoundType.mockResolvedValueOnce({ success: false, error: "You don't have permission to change this round." });
    const { user } = mount({ roundTypeOptions: options([q()]) });
    await openTypeSheet(user);
    await user.click(sheet().getByRole('radio', { name: 'Qualifier' }));
    await user.click(sheet().getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(code('CH-11020')).toHaveTextContent('Couldn’t change the round type'));
    expect(code('CH-11020')).toHaveTextContent('You need to be entered in it and an active member of the team. Ask your coach');
    expect(code('CH-11521')).toHaveAttribute('open');
    expect(mocks.router.refresh).not.toHaveBeenCalled();
  });

  it('CH-11020 a refusal the server words for a person passes through', async () => {
    mocks.updateRoundType.mockResolvedValueOnce({ success: false, error: 'Round 2 of that qualifier is already taken by another round.' });
    const { user } = mount({ roundTypeOptions: options([q()]) });
    await openTypeSheet(user);
    await user.click(sheet().getByRole('radio', { name: 'Qualifier' }));
    await user.click(sheet().getByRole('button', { name: /Round 2/ }));
    await user.click(sheet().getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(code('CH-11020')).toHaveTextContent('Round 2 of that qualifier is already taken by another round.'));
  });

  it('CH-11521 CH-1903 offline, nothing is sent and the player is told', async () => {
    // The round screen's own reading of offline: the browser and the connection check both say so.
    mocks.connection.isConnected = false;
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => false });
    const { user } = mount({ roundTypeOptions: options([q()]) });
    await openTypeSheet(user);
    await user.click(sheet().getByRole('radio', { name: 'Tournament' }));
    await user.click(sheet().getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(code('CH-1903')).toHaveTextContent('Couldn’t change the round type: you’re offline'));
    expect(mocks.updateRoundType).not.toHaveBeenCalled();
  });

  it('CH-11218 qualifiers that didn’t load are said as such, never as none; CH-11316 no entries says who can add them', async () => {
    const first = mount({ roundTypeOptions: options([], true) });
    await openTypeSheet(first.user);
    await first.user.click(sheet().getByRole('radio', { name: 'Qualifier' }));
    expect(code('CH-11218')).toHaveTextContent('Your qualifiers didn’t load');
    expect(code('CH-11316')).toBeNull();
    expect(sheet().getByRole('button', { name: 'Save' })).toBeDisabled();
    first.rerender({ roundTypeOptions: options([]) });
    expect(code('CH-11316')).toHaveTextContent('You aren’t in any qualifier yet');
    expect(code('CH-11218')).toBeNull();
    expect(sheet().getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('CH-11110 a qualifier with every round already held cannot be saved, and says why', async () => {
    const { user } = mount({ roundTypeOptions: options([q({ numRounds: 2, takenRoundNumbers: [1, 2] })]) });
    await openTypeSheet(user);
    await user.click(sheet().getByRole('radio', { name: 'Qualifier' }));
    expect(code('CH-11110')).toHaveTextContent('Every round of Fall Qualifier already has one of your rounds in it');
    expect(sheet().getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('CH-11521 auto-save is held while the sheet is open; once the refreshed setup arrives it runs again and the next submit carries the new qualifier round', async () => {
    const { user, rerender } = mount({ roundTypeOptions: options([q()]) });
    expect(autoSaveDisabled()).toBe(false);
    await openTypeSheet(user);
    expect(autoSaveDisabled()).toBe(true);
    await user.click(sheet().getByRole('radio', { name: 'Qualifier' }));
    await user.click(sheet().getByRole('button', { name: /Round 2/ }));
    await user.click(sheet().getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mocks.router.refresh).toHaveBeenCalled());
    await waitFor(() => expect(code('CH-11521')).not.toHaveAttribute('open'));
    // In the app the refresh's transition stays pending until the refreshed setup commits, so the hold lasts until
    // then; this router stub settles at once, so the hold is only asserted while the sheet is open (above).
    rerender({ setupData: { ...setupData, roundType: 'qualifier', qualifierId: 'q1', qualifierRoundNumber: 2 } });
    await waitFor(() => expect(autoSaveDisabled()).toBe(false));
    await finishRound();
    await user.click(within(code('CH-11508')!).getByRole('button', { name: /Post round/ }));
    await waitFor(() => expect(mocks.submitGolfRoundComprehensive).toHaveBeenCalled());
    expect(mocks.submitGolfRoundComprehensive.mock.calls[0]![0]).toMatchObject({ qualifierId: 'q1', qualifierRoundNumber: 2 });
  });
});

describe('RND-C17 Exit: finish an 18-hole round as the nine that was played (CH-11524)', () => {
  const eighteen = Array.from({ length: 18 }, (_, i) => ({ number: i + 1, par: 4, yardage: 380, score: null }));
  const scored = (from: number, to: number) => {
    const out: ContinueRoundProps['completedHoleStats'] = [];
    for (let i = from - 1; i < to; i++) out[i] = { ...stats(i), score: 5 } as never;
    return out;
  };
  const offer = () => screen.queryByRole('button', { name: /Finish as nine holes/ });

  it('nine of 18 scored in a practice round: Exit offers it with the score, asks, and it posts as nine', async () => {
    const user = renderContinue({ holes: eighteen, completedHoleStats: scored(1, 10), startHoleIndex: 10 });
    await openExit(user);
    expect(offer()).toHaveTextContent('Finish as nine holesPosts holes 1 to 9: 45 (+9).');
    await user.click(offer()!);
    const ask = within(code('CH-11524')!);
    expect(code('CH-11524')).toHaveTextContent('Post holes 1 to 9 as a nine-hole round?');
    expect(code('CH-11524')).toHaveTextContent('Your score is 45 (+9). Hole 10 won’t be posted. You can’t add holes after it posts.');
    expect(mocks.submitGolfRoundComprehensive).not.toHaveBeenCalled();
    await user.click(ask.getByRole('button', { name: 'Post nine holes' }));
    await waitFor(() => expect(mocks.submitGolfRoundComprehensive).toHaveBeenCalledTimes(1));
    const sent = mocks.submitGolfRoundComprehensive.mock.calls[0]![0] as { holes: unknown[]; finishAsNine?: boolean };
    expect([sent.finishAsNine, sent.holes.length]).toEqual([true, 9]);
    // The posted round's own score, not an 18-hole card's.
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Your 45 (+9) at Finley GC is posted.'));
  });

  it('Not yet goes back to the choices, and nothing is sent', async () => {
    const user = renderContinue({ holes: eighteen, completedHoleStats: scored(10, 18), startHoleIndex: 0 });
    await openExit(user);
    expect(offer()).toHaveTextContent('Posts holes 10 to 18: 45 (+9).');
    await user.click(offer()!);
    expect(code('CH-11524')).toHaveTextContent('Your score is 45 (+9). You can’t add holes after it posts.');
    await user.click(screen.getByRole('button', { name: 'Not yet' }));
    expect(code('CH-11524')).toBeNull();
    expect(offer()).toBeEnabled();
    expect(mocks.submitGolfRoundComprehensive).not.toHaveBeenCalled();
  });

  it.each([
    ['a qualifier round', { completedHoleStats: scored(1, 9), startHoleIndex: 9, setupData: { ...setupData, roundType: 'qualifier' as const, qualifierId: 'q1', qualifierRoundNumber: 1 } }],
    ['a round linked to a tournament', { completedHoleStats: scored(1, 9), startHoleIndex: 9, inTournament: true }],
    ['a round with eight holes scored', { completedHoleStats: scored(1, 8), startHoleIndex: 8 }],
  ])('%s is not offered it', async (_name, over) => {
    await openExit(renderContinue({ holes: eighteen, ...over }));
    expect(offer()).toBeNull();
  });
});
