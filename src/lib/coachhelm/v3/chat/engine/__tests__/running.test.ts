import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { holdTurn, stopTurn, STOP_LOOK_MS } from '../running';

/** How Stop finds the answer it is for: in this process, a moment before it begins, or by the word another process left. */

let n = 0;
/** A key no other test uses: the register outlives a test. */
const key = () => `turn-${(n += 1)}`;
const turn = () => ({ conversationId: 'c1', stop: vi.fn() });

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('a turn running in this process', () => {
  it('is stopped by the person it is for, and by nobody else under the same key', () => {
    const clientTurnId = key();
    const mine = turn();
    const letGo = holdTurn({ userId: 'u1', clientTurnId, arrivedAt: Date.now() }, mine);
    expect(stopTurn('u2', clientTurnId)).toBeNull();
    expect(mine.stop).not.toHaveBeenCalled();
    expect(stopTurn('u1', clientTurnId)).toBe(mine);
    expect(mine.stop).toHaveBeenCalledTimes(1);
    letGo();
  });

  it('cannot be found once it has ended, and an old try that ends late does not take the retry’s place', () => {
    const clientTurnId = key();
    const first = turn();
    const second = turn();
    const letFirstGo = holdTurn({ userId: 'u1', clientTurnId, arrivedAt: Date.now() }, first);
    const letSecondGo = holdTurn({ userId: 'u1', clientTurnId, arrivedAt: Date.now() }, second);
    letFirstGo();
    expect(stopTurn('u1', clientTurnId)).toBe(second);
    letSecondGo();
    expect(stopTurn('u1', clientTurnId)).toBeNull();
  });
});

describe('a Stop that comes before its turn', () => {
  it('ends the turn as it begins, once', () => {
    const clientTurnId = key();
    const arrivedAt = Date.now();
    vi.advanceTimersByTime(300);
    expect(stopTurn('u1', clientTurnId)).toBeNull();
    vi.advanceTimersByTime(300);
    const first = turn();
    holdTurn({ userId: 'u1', clientTurnId, arrivedAt }, first)();
    expect(first.stop).toHaveBeenCalledTimes(1);
    const again = turn();
    holdTurn({ userId: 'u1', clientTurnId, arrivedAt }, again)();
    expect(again.stop).not.toHaveBeenCalled();
  });

  it('does not end a try that was asked for after it', () => {
    const clientTurnId = key();
    stopTurn('u1', clientTurnId);
    vi.advanceTimersByTime(1);
    const retry = turn();
    holdTurn({ userId: 'u1', clientTurnId, arrivedAt: Date.now() }, retry)();
    expect(retry.stop).not.toHaveBeenCalled();
  });

  it('is forgotten after half a minute, whoever presses Stop next', () => {
    const clientTurnId = key();
    const arrivedAt = Date.now();
    stopTurn('u1', clientTurnId);
    vi.advanceTimersByTime(31_000);
    stopTurn('u1', key());
    const late = turn();
    holdTurn({ userId: 'u1', clientTurnId, arrivedAt }, late)();
    expect(late.stop).not.toHaveBeenCalled();
  });
});

describe('a Stop that another process answered', () => {
  it('is found within one look, and nothing looks once the turn has ended', async () => {
    const mine = turn();
    let word = false;
    const askedToStop = vi.fn(async () => word);
    const letGo = holdTurn({ userId: 'u1', clientTurnId: key(), arrivedAt: Date.now(), askedToStop }, mine);
    await vi.advanceTimersByTimeAsync(STOP_LOOK_MS);
    expect(mine.stop).not.toHaveBeenCalled();
    word = true;
    await vi.advanceTimersByTimeAsync(STOP_LOOK_MS);
    expect(mine.stop).toHaveBeenCalled();
    letGo();
    const looks = askedToStop.mock.calls.length;
    await vi.advanceTimersByTimeAsync(10 * STOP_LOOK_MS);
    expect(askedToStop).toHaveBeenCalledTimes(looks);
  });

  it('a look that fails stops nothing, and the next one is still made', async () => {
    const mine = turn();
    const askedToStop = vi.fn<() => Promise<boolean>>().mockRejectedValueOnce(new Error('down')).mockResolvedValue(true);
    const letGo = holdTurn({ userId: 'u1', clientTurnId: key(), arrivedAt: Date.now(), askedToStop }, mine);
    await vi.advanceTimersByTimeAsync(STOP_LOOK_MS);
    expect(mine.stop).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(STOP_LOOK_MS);
    expect(mine.stop).toHaveBeenCalled();
    letGo();
  });
});
