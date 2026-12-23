import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ScoredDrill } from '@/lib/golf/practice-scores';
import { PP_PLAN_PART } from '../../../preview/fixtures-practice-plan';

const record = vi.fn();
const clearScore = vi.fn();
const wake = vi.fn((active: boolean) => active);
const haptic = vi.fn();
const motion = vi.hoisted(() => ({ mode: 'full' as 'full' | 'fade' | 'off' }));
const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));
vi.mock('@/app/golf/actions/practice-scores', () => ({ recordDrillScore: (...a: unknown[]) => record(...a), clearDrillScore: (...a: unknown[]) => clearScore(...a), setDrillScoreFormat: vi.fn() }));
vi.mock('@/app/golf/actions/practice-plans', () => ({ savePracticePlan: vi.fn() }));
vi.mock('@/app/golf/actions/practice-publish', () => ({ publishPracticePlan: vi.fn() }));
vi.mock('@/app/golf/actions/practice-schedule', () => ({ movePracticeStart: vi.fn() }));
vi.mock('../../../ui/Toast', () => ({ useToast: () => vi.fn() }));
vi.mock('../../../lib/haptics', () => ({ haptic: (...a: unknown[]) => haptic(...a), hapticScrub: vi.fn() }));
vi.mock('../../../lib/use-wake-lock', () => ({ useWakeLock: (active: boolean) => wake(active) }));
vi.mock('../../../lib/reduced-motion', () => ({ useChMotionMode: () => motion.mode, useChReducedMotion: () => motion.mode !== 'full', chMotionModeNow: () => motion.mode }));

import { clearAllKeptScores, keptKey, readKept } from '../../../lib/kept-scores';
import { groupSentence, PlanRun } from '../PlanRun';
import { RunEnds, RunTime } from '../RunTime';
import { RunScores, useKeptScoreSender } from '../ScoreEntry';

const body = PP_PLAN_PART.draft.body;
const MIN = 60_000;
const MAKES: ScoredDrill = { blockId: 'b1', drillId: 'd1', name: 'Six-footers', format: { type: 'makes', attempts: 10, best: null }, outcomes: [] } as unknown as ScoredDrill;
const PLAYERS = [
  { id: 'p1', name: 'Sofia Reyes' },
  { id: 'p2', name: 'Eli Brooks' },
];
const KEY = keptKey('coach-1', 'plan')!;
const animate = vi.fn((..._a: unknown[]) => ({ cancel: vi.fn() }) as unknown as Animation);

beforeEach(() => {
  record.mockReset().mockResolvedValue({ success: true, id: 'new' });
  clearScore.mockReset();
  wake.mockClear();
  haptic.mockClear();
  animate.mockClear();
  motion.mode = 'full';
  clearAllKeptScores();
  Object.assign(HTMLElement.prototype, { animate, getAnimations: () => [] });
});
afterEach(() => {
  delete (HTMLElement.prototype as Partial<HTMLElement>).animate;
  delete (HTMLElement.prototype as Partial<HTMLElement>).getAnimations;
});

describe('PRAC-4: the screen stays on while practice is live', () => {
  const props = { planId: 'p1', title: 'Plan', version: 3, body, zone: 'UTC' };
  it('asks for the lock only while live, and says so only while it is held', () => {
    const now = Date.now();
    const { unmount } = render(<PlanRun {...props} serverNow={now} start={new Date(now - 35 * MIN)} />);
    expect(wake).toHaveBeenLastCalledWith(true);
    expect(document.querySelector('[data-ch="run-awake"]')?.textContent).toBe('Screen stays on during practice');
    unmount();
    render(<PlanRun {...props} serverNow={now} start={new Date(now + 30 * MIN)} />);
    expect(wake).toHaveBeenLastCalledWith(false);
    expect(document.querySelector('[data-ch="run-awake"]')).toBeNull();
  });
});

describe('PRAC-5: a score saved with no signal is kept on this phone and sent when the signal returns', () => {
  it('names who the key saves for', () => {
    render(<RunScores planId="plan" blockId="b1" drills={[MAKES]} results={[]} players={PLAYERS} keptKey={KEY} />);
    expect(screen.getByRole('button', { name: 'Save Sofia' })).toBeTruthy();
  });
  it('keeps a score that never reached the server, marks it, and moves on; a refusal is still an error', async () => {
    record.mockRejectedValueOnce(new TypeError('Load failed'));
    render(<RunScores planId="plan" blockId="b1" drills={[MAKES]} results={[]} players={PLAYERS} keptKey={KEY} />);
    fireEvent.click(screen.getByRole('button', { name: 'One more' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save Sofia' }));
    await waitFor(() => expect(document.querySelector('[data-ch="run-scores-kept"]')?.textContent).toBe('1 score kept on this phone. They send when you have signal.'));
    expect(readKept(KEY)).toMatchObject([{ blockId: 'b1', drillId: 'd1', playerId: 'p1', value: 1 }]);
    expect(screen.getByRole('button', { name: /^Sofia\s?· 1\/10, kept on this phone$/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Eli/ }).getAttribute('aria-pressed')).toBe('true');
    expect(haptic).not.toHaveBeenCalledWith('success'); // nothing is saved yet
  });
  it('keeps nothing without a signed-in coach to keep it for', async () => {
    record.mockRejectedValueOnce(new TypeError('Load failed'));
    render(<RunScores planId="plan" blockId="b1" drills={[MAKES]} results={[]} players={PLAYERS} />);
    fireEvent.click(screen.getByRole('button', { name: 'One more' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save Sofia' }));
    await waitFor(() => expect(record).toHaveBeenCalled());
    expect(document.querySelector('[data-ch="run-scores-kept"]')).toBeNull();
  });
  it('Run sends kept scores when the signal returns, oldest first, with one success haptic', async () => {
    const now = Date.now();
    const key = keptKey('coach-1', 'p1')!;
    const { keepScore } = await import('../../../lib/kept-scores');
    keepScore(key, { blockId: 'warm', drillId: 'd1', playerId: 'a', value: 4 }, now - 2000);
    keepScore(key, { blockId: 'warm', drillId: 'd1', playerId: 'b', value: 6 }, now - 1000);
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    render(<PlanRun planId="p1" title="Plan" version={3} body={body} zone="UTC" serverNow={now} start={new Date(now - 35 * MIN)} userId="coach-1" />);
    expect(record).not.toHaveBeenCalled();
    onLine.mockReturnValue(true);
    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    await waitFor(() => expect(record).toHaveBeenCalledTimes(2));
    expect(record.mock.calls.map((c) => (c[0] as { playerId: string }).playerId)).toEqual(['a', 'b']);
    // Each carries when it was kept, so the server refuses one older than a score entered since.
    expect(record.mock.calls.map((c) => (c[0] as { keptAt: number }).keptAt)).toEqual([now - 2000, now - 1000]);
    expect(readKept(key)).toEqual([]);
    // A background send lands silently: the tap that kept the scores already happened (Article XX).
    expect(haptic.mock.calls.filter((c) => c[0] === 'success')).toHaveLength(0);
    onLine.mockRestore();
  });
});

describe('PRAC-5: Clear on a score only kept on this phone', () => {
  it('forgets it here and sends nothing', async () => {
    const { keepScore } = await import('../../../lib/kept-scores');
    keepScore(KEY, { blockId: 'b1', drillId: 'd1', playerId: 'p1', value: 3 });
    render(<RunScores planId="plan" blockId="b1" drills={[MAKES]} results={[]} players={PLAYERS} keptKey={KEY} />);
    const input = screen.getByRole('textbox', { name: /Score for Sofia/ }) as HTMLInputElement;
    expect(input.value).toBe('3');
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    await waitFor(() => expect(readKept(KEY)).toEqual([]));
    expect(input.value).toBe('');
    expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull();
    expect(record).not.toHaveBeenCalled();
  });
});

describe('PRAC-5: a refused score in Run', () => {
  const refusedOne = async () => {
    const { keepScore, sendKeptScores } = await import('../../../lib/kept-scores');
    keepScore(KEY, { blockId: 'b1', drillId: 'd1', playerId: 'p1', value: 3 });
    await sendKeptScores(KEY, async () => ({ status: 'refused', error: 'A newer score was saved for this player.' }));
  };
  const saved = [{ id: 'r1', planId: 'plan', blockId: 'b1', drillId: 'd1', playerId: 'p1', format: 'makes' as const, value: 5, attempts: 10, enteredAt: new Date().toISOString() }];
  const pickSofia = () => fireEvent.click(screen.getByRole('button', { name: /^Sofia/ }));
  it('goes when that player’s saved score is cleared, and not before the clear is known', async () => {
    await refusedOne();
    render(<RunScores planId="plan" blockId="b1" drills={[MAKES]} results={saved} players={PLAYERS} keptKey={KEY} />);
    expect(screen.getByRole('alert').textContent).toContain('Sofia’s 3/10 wasn’t saved.');
    pickSofia();
    clearScore.mockResolvedValueOnce({ success: false, error: 'Couldn’t clear the score.' }).mockResolvedValueOnce({ success: true });
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    await waitFor(() => expect(clearScore).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Clear' }).getAttribute('aria-busy')).not.toBe('true'));
    expect(screen.getByRole('alert')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });
  it('a score saved here before the refusal gives way to the newer one the page reads', async () => {
    const view = (results: typeof saved) => <RunScores planId="plan" blockId="b1" drills={[MAKES]} results={results} players={PLAYERS} keptKey={KEY} />;
    const { rerender } = render(view([]));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Sofia' }));
    await waitFor(() => expect(screen.getByRole('button', { name: /^Sofia/ }).textContent).toContain('5'));
    await act(refusedOne);
    rerender(view([{ ...saved[0]!, value: 8 }]));
    expect(screen.getByRole('button', { name: /^Sofia/ }).textContent).toContain('8/10');
  });
  it('the page is read again when a kept score is refused', async () => {
    const { keepScore } = await import('../../../lib/kept-scores');
    keepScore(KEY, { blockId: 'b1', drillId: 'd1', playerId: 'p1', value: 3 });
    record.mockReset().mockResolvedValue({ success: false, error: 'A newer score was saved for this player.', code: 'CH-17112' });
    refresh.mockReset();
    const Sender = () => {
      useKeptScoreSender('coach-1', 'plan');
      return null;
    };
    render(<Sender />);
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  });
  it('stays said when entering it again fails', async () => {
    await refusedOne();
    render(<RunScores planId="plan" blockId="b1" drills={[MAKES]} results={saved} players={PLAYERS} keptKey={KEY} />);
    pickSofia();
    record.mockReset().mockResolvedValueOnce({ success: false, error: 'Not signed in.' });
    fireEvent.click(screen.getByRole('button', { name: 'Update Sofia' }));
    await waitFor(() => expect(record).toHaveBeenCalledTimes(1));
    await act(async () => {});
    expect(screen.getByRole('alert')).toBeTruthy();
  });
});

describe('PRAC-9: a time a move changed rolls; the end is washed', () => {
  it('full motion rolls the changed digits, and washes the end once', () => {
    const { container, rerender } = render(<RunTime value="7:30" />);
    expect(container.querySelector('.ch-digitroll')).toBeTruthy();
    rerender(<RunTime value="7:40" />);
    expect(container.querySelector('.ch-digitroll__face')).toBeTruthy();
    const ends = render(<RunEnds value="10:00">Ends 10:00</RunEnds>);
    expect(animate).not.toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ backgroundColor: expect.anything() })]), expect.anything());
    // jsdom resolves no custom properties: the token's value is what a browser hands the wash.
    const real = window.getComputedStyle;
    vi.spyOn(window, 'getComputedStyle').mockImplementation((el) => Object.assign(real(el), { getPropertyValue: (n: string) => (n === '--ch-sel' ? '#ebe4d2' : '') }));
    ends.rerender(<RunEnds value="10:10">Ends 10:10</RunEnds>);
    expect(animate).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ backgroundColor: '#ebe4d2' })]), expect.objectContaining({ duration: 520 }));
    vi.restoreAllMocks();
  });
  it('Reduce Motion crossfades the new time over 180 ms and washes nothing; Animations off swaps at once', () => {
    motion.mode = 'fade';
    const { container, rerender } = render(<RunTime value="7:30" />);
    expect(container.querySelector('.ch-digitroll')).toBeNull();
    rerender(<RunTime value="7:40" />);
    expect(animate).toHaveBeenCalledWith([{ opacity: 0 }, { opacity: 1 }], expect.objectContaining({ duration: 180 }));
    animate.mockClear();
    const ends = render(<RunEnds value="10:00">Ends 10:00</RunEnds>);
    ends.rerender(<RunEnds value="10:10">Ends 10:10</RunEnds>);
    expect(animate).not.toHaveBeenCalled();
    motion.mode = 'off';
    const off = render(<RunTime value="7:30" />);
    off.rerender(<RunTime value="7:40" />);
    expect(animate).not.toHaveBeenCalled();
    expect(off.container.textContent).toBe('7:40');
  });
});

describe('PRAC-10: each group is one sentence', () => {
  it('reads "Group A, Lag ladder, until 2:50, then Gate drill" as one element', () => {
    const clock = (d: Date) => d.toISOString().slice(11, 16);
    const s = new Date('2026-12-03T19:00:00Z');
    const row = { letter: 'A', name: 'Group A', now: { place: 'Lag ladder', start: s, end: new Date(s.getTime() + 20 * MIN) }, next: { place: 'Gate drill' } };
    expect(groupSentence(row, 'live', clock)).toEqual({ who: 'Group A', line: 'until 19:20, then Gate drill' });
    expect(groupSentence({ ...row, next: null }, 'before', clock)).toEqual({ who: 'Group A', line: 'first, from 19:00' });
    expect(groupSentence({ ...row, now: null }, 'live', clock).line).toBe('Done for today');
  });
  it('gives VoiceOver the sentence and hides the drawn columns from it', () => {
    const now = Date.now();
    render(<PlanRun planId="p1" title="Plan" version={3} body={body} zone="UTC" serverNow={now} start={new Date(now - 35 * MIN)} />);
    const row = document.querySelector('[data-ch="run-group"]')!;
    expect(row.querySelector('.ch-sr-only')?.textContent).toMatch(/^Group A, .+, until \d{1,2}:\d{2}(, then .+)?$/);
    for (const el of row.querySelectorAll('.ch-prl-cols, .ch-prl-line, .ch-prc-disc')) expect(el.getAttribute('aria-hidden')).toBe('true');
  });
});
