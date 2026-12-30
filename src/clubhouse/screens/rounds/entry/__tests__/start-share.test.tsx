// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const toast = vi.hoisted(() => vi.fn());
vi.mock('../../../../ui/Toast', () => ({ useToast: () => toast }));
vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));

import type { LiveShare } from '../../../../live/model';
import type { LiveSharePorts } from '../../../../live/share-ports';
import { START_SHARE_WAIT_MS, useStartShare } from '../start-share';

const okay = (share: LiveShare) => ({ success: true as const, data: { share, seq: 1, clamped: false } });
const refused = (over = {}) => ({ success: false as const, error: 'Couldn’t change sharing. Try again.', code: 'CH-16664' as const, retryable: false, ...over });

function setup(setShare: LiveSharePorts['setShare']) {
  const ports: LiveSharePorts = { loadPrefs: vi.fn(), setNext: vi.fn(), loadRoundShare: vi.fn(), setShare, setPrefs: vi.fn() };
  const hook = renderHook(() => useStartShare(ports));
  hook.result.current.choose('off');
  return { hook, settle: (id = 'r1') => hook.result.current.settle(id) };
}
const notice = () => toast.mock.calls.at(-1)![0] as { title: string; body: string; code: string; action?: { run: () => void }; signal: AbortSignal };

beforeEach(() => toast.mockReset());
afterEach(() => vi.useRealTimers());

describe('CH-16689 the level setup showed, set on the round Start opens', () => {
  it('says nothing when it lands, nor when the round is on nobody’s live view', async () => {
    const setShare = vi.fn().mockResolvedValueOnce(okay('off')).mockResolvedValueOnce(refused({ unseen: true }));
    const { settle } = setup(setShare);
    await settle();
    await settle();
    expect(setShare).toHaveBeenCalledTimes(2);
    expect(toast).not.toHaveBeenCalled();
  });

  it('a lost request says so; Try again that works reads the level again', async () => {
    const setShare = vi.fn().mockRejectedValueOnce(new Error('dropped')).mockResolvedValueOnce(okay('off'));
    const { hook, settle } = setup(setShare);
    await act(() => settle());
    expect(notice().code).toBe('CH-16689');
    const before = hook.result.current.ports;
    await act(async () => notice().action!.run());
    expect(setShare).toHaveBeenCalledTimes(2);
    expect(toast).toHaveBeenCalledTimes(1);
    // New ports are what makes the Sharing row read the round's level again.
    expect(hook.result.current.ports).not.toBe(before);
  });

  it('a round changed too many times offers no Try again', async () => {
    const { settle } = setup(vi.fn().mockResolvedValue(refused({ code: 'CH-16665', error: 'Sharing was changed too many times on this round.' })));
    await act(() => settle());
    expect(notice().body).toBe('Sharing was changed too many times on this round.');
    expect(notice().action).toBeUndefined();
  });

  it('no answer does not hold the round: it opens after the wait with the notice, which leaves if the change lands late', async () => {
    vi.useFakeTimers();
    let land: (v: ReturnType<typeof okay>) => void = () => {};
    const { settle } = setup(vi.fn(() => new Promise<ReturnType<typeof okay>>((r) => (land = r))));
    let opened = false;
    void settle().then(() => (opened = true));
    await act(() => vi.advanceTimersByTimeAsync(START_SHARE_WAIT_MS - 1));
    expect(opened).toBe(false);
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(opened).toBe(true);
    expect(notice().signal.aborted).toBe(false);
    await act(async () => land(okay('off')));
    expect(notice().signal.aborted).toBe(true);
  });

  it('a level picked in the Sharing sheet wins: the notice and its Try again are gone', async () => {
    const setShare = vi.fn().mockResolvedValueOnce(refused()).mockResolvedValue(okay('coaches'));
    const { hook, settle } = setup(setShare);
    await act(() => settle());
    const old = notice();
    await act(() => hook.result.current.ports.setShare('r1', 'coaches', false));
    expect(old.signal.aborted).toBe(true);
    await act(async () => old.action!.run());
    expect(setShare).toHaveBeenCalledTimes(2);
    expect(setShare).toHaveBeenLastCalledWith('r1', 'coaches', false);
  });

  it('a change from the sheet waits for one still on its way, so the newer choice lands last', async () => {
    vi.useFakeTimers();
    let land: (v: ReturnType<typeof okay>) => void = () => {};
    const setShare = vi.fn<LiveSharePorts['setShare']>().mockImplementationOnce(() => new Promise((r) => (land = r))).mockResolvedValue(okay('coaches'));
    const { hook, settle } = setup(setShare);
    void settle();
    await act(() => vi.advanceTimersByTimeAsync(START_SHARE_WAIT_MS));
    const picked = hook.result.current.ports.setShare('r1', 'coaches', false);
    await act(async () => {});
    expect(setShare).toHaveBeenCalledTimes(1);
    await act(async () => land(okay('off')));
    await picked;
    expect(setShare).toHaveBeenLastCalledWith('r1', 'coaches', false);
  });
});
