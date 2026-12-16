import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/** Settings › This device › Keep screen on while scoring (native premium pass, 2026-12-16): the setting lives in the app. */
const shell = vi.hoisted(() => ({ caps: new Set<string>(), keepAwakeWhileScoring: vi.fn() }));
vi.mock('@/lib/native/helm-shell', () => ({
  hasShellCapability: (c: string) => shell.caps.has(c),
  keepAwakeWhileScoring: shell.keepAwakeWhileScoring,
}));
const hapticSpy = vi.hoisted(() => vi.fn());
vi.mock('../../../lib/haptics', () => ({ haptic: hapticSpy }));

import { useKeepAwakeSetting } from '../keep-awake';

beforeEach(() => {
  shell.caps = new Set(['keepAwakeV1']);
  shell.keepAwakeWhileScoring.mockReset();
  hapticSpy.mockClear();
});

describe('useKeepAwakeSetting', () => {
  it('hidden on the web and on a build without it; asks nothing', () => {
    shell.caps = new Set();
    const { result } = renderHook(() => useKeepAwakeSetting());
    expect(result.current.shown).toBe(false);
    expect(shell.keepAwakeWhileScoring).not.toHaveBeenCalled();
  });

  it('reads the app’s setting after mount (server and first client render agree); null until the app answers', async () => {
    let answer!: (v: boolean) => void;
    shell.keepAwakeWhileScoring.mockReturnValueOnce(new Promise((r) => (answer = r)));
    const { result } = renderHook(() => useKeepAwakeSetting());
    await waitFor(() => expect(result.current.shown).toBe(true));
    expect(result.current.on).toBeNull();
    expect(shell.keepAwakeWhileScoring).toHaveBeenCalledWith();
    await act(async () => answer(false));
    expect(result.current.on).toBe(false);
  });

  it('a change shows at once and keeps what the app answers', async () => {
    shell.keepAwakeWhileScoring.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    const { result } = renderHook(() => useKeepAwakeSetting());
    await waitFor(() => expect(result.current.on).toBe(true));
    act(() => result.current.set(false));
    expect(result.current.on).toBe(false);
    expect(shell.keepAwakeWhileScoring).toHaveBeenLastCalledWith(false);
    await waitFor(() => expect(result.current.on).toBe(false));
    expect(hapticSpy).not.toHaveBeenCalled();
  });

  it('a change the app didn’t take goes back, with an error haptic', async () => {
    shell.keepAwakeWhileScoring.mockResolvedValueOnce(true).mockResolvedValueOnce(null);
    const { result } = renderHook(() => useKeepAwakeSetting());
    await waitFor(() => expect(result.current.on).toBe(true));
    act(() => result.current.set(false));
    await waitFor(() => expect(result.current.on).toBe(true));
    expect(hapticSpy).toHaveBeenCalledWith('error');
  });
});
