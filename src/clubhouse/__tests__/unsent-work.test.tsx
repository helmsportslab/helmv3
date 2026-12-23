import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import './dialog-polyfill';

vi.mock('../lib/haptics', () => ({ haptic: vi.fn() }));
const mock = vi.hoisted(() => ({ drain: vi.fn() }));
vi.mock('@/hooks/golf/use-golf-messages', () => ({ drainMessageOutbox: mock.drain, DRAIN_BACKOFF_MS: [2_000, 5_000] }));

import { addToOutbox } from '@/lib/golf/message-outbox';
import { keepScore, keptKey, readKept, staleScores } from '../lib/kept-scores';
import { chSignOut } from '../lib/sign-out';
import { askBeforeSignOut } from '../lib/unsent-work';
import { UnsentWork } from '../shell/UnsentWork';

const entry = { id: 'm1', conversationId: 'c1', content: 'Bus at 6', replyToId: null, createdAt: '2026-12-03T10:00:00.000Z' };
const online = (on: boolean) => vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(on);

beforeEach(() => {
  window.localStorage.clear();
  mock.drain.mockReset().mockResolvedValue('done');
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('CH-7036 the question before a sign-out that would lose something', () => {
  const ask = (left: { messages: number; scores: number; waiting: number }) => {
    let answer!: Promise<'stay' | 'leave' | null>;
    act(() => {
      answer = askBeforeSignOut(left);
    });
    return answer;
  };

  it('names what has not sent, starts on the safe choice, and each key answers', async () => {
    const user = userEvent.setup();
    render(<UnsentWork userId="u1" />);
    let answer = ask({ messages: 2, scores: 1, waiting: 3 });
    const dialog = await screen.findByRole('alertdialog', { name: '2 messages and 1 practice score haven’t sent' });
    expect(dialog.closest('[data-ch-code="CH-7036"]')).not.toBeNull();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Stay signed in' })).toHaveFocus());
    await user.click(screen.getByRole('button', { name: 'Stay signed in' }));
    expect(await answer).toBe('stay');

    answer = ask({ messages: 1, scores: 0, waiting: 0 });
    await screen.findByRole('alertdialog', { name: '1 message hasn’t sent' });
    await user.click(screen.getByRole('button', { name: 'Sign out and lose it' }));
    expect(await answer).toBe('leave');
  });

  it.each([
    ['waiting', 0, 'Stay signed in and it sends when you’re back online.'],
    ['20 days old', 20 * 24 * 60 * 60 * 1000, 'Stay signed in to try again.'],
  ])('a player with a %s practice score is asked first, and staying keeps the score and the session', async (_what, age, words) => {
    online(false);
    const ended = vi.spyOn(globalThis, 'fetch');
    const key = keptKey('u1', 'plan');
    keepScore(key, { blockId: 'b', drillId: 'd', playerId: 'me', value: 7 }, Date.now() - age);
    render(<UnsentWork userId="u1" />);
    let out!: Promise<boolean>;
    act(() => {
      out = chSignOut();
    });
    const dialog = await screen.findByRole('alertdialog', { name: '1 practice score hasn’t sent' });
    expect(dialog.textContent).toContain(words);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Stay signed in' }));
    expect(await out).toBe(false);
    expect([...readKept(key), ...staleScores(key)].map((k) => k.value)).toEqual([7]);
    expect(ended).not.toHaveBeenCalled();
  });

  it('with no shell on screen there is nobody to ask', async () => {
    expect(await askBeforeSignOut({ messages: 1, scores: 0, waiting: 1 })).toBeNull();
  });
});

describe('CH-7037 a waiting message sends from any page', () => {
  it('goes when the signal returns, with Messages never opened, and only for the person signed in', async () => {
    online(false);
    addToOutbox('u1', entry);
    render(<UnsentWork userId="u1" />);
    await act(async () => {});
    expect(mock.drain).not.toHaveBeenCalled();
    online(true);
    act(() => void window.dispatchEvent(new Event('online')));
    await waitFor(() => expect(mock.drain).toHaveBeenCalledWith('u1'));
  });

  it('nothing waiting, or only another person’s: nothing runs', async () => {
    online(true);
    addToOutbox('u2', entry);
    render(<UnsentWork userId="u1" />);
    act(() => void window.dispatchEvent(new Event('online')));
    await act(async () => {});
    expect(mock.drain).not.toHaveBeenCalled();
  });

  it('a send that stalls on the wire is tried again after a wait', async () => {
    online(true);
    addToOutbox('u1', entry);
    mock.drain.mockResolvedValueOnce('stalled');
    vi.useFakeTimers();
    render(<UnsentWork userId="u1" />);
    await act(async () => void (await vi.advanceTimersByTimeAsync(100)));
    expect(mock.drain).toHaveBeenCalledTimes(1);
    await act(async () => void (await vi.advanceTimersByTimeAsync(2_100)));
    expect(mock.drain).toHaveBeenCalledTimes(2);
  });
});
