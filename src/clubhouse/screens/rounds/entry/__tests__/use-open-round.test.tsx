import { readFileSync } from 'node:fs';
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ remember: vi.fn(), forget: vi.fn() }));
vi.mock('@/lib/native/open-round', () => ({ rememberOpenRound: api.remember, forgetOpenRound: api.forget }));

import { useOpenRound, type OpenRoundState } from '../use-open-round';

const PLAYING: OpenRoundState = { playing: true, roundId: 'r1', course: 'Pine Hollow', hole: 1 };

beforeEach(() => {
  api.remember.mockReset();
  api.forget.mockReset();
});

describe('useOpenRound (APP-C04)', () => {
  it('remembers the round and follows the hole', () => {
    const view = renderHook((p: OpenRoundState) => useOpenRound(p), { initialProps: PLAYING });
    view.rerender(PLAYING);
    expect(api.remember).toHaveBeenCalledTimes(1);
    view.rerender({ ...PLAYING, hole: 2 });
    expect(api.remember).toHaveBeenLastCalledWith({ roundId: 'r1', course: 'Pine Hollow', hole: 2 });
    expect(api.forget).not.toHaveBeenCalled();
  });

  it('remembers nothing during setup', () => {
    renderHook(() => useOpenRound({ ...PLAYING, playing: false }));
    expect(api.remember).not.toHaveBeenCalled();
  });

  it('forgets it once the round is posted, and when the player leaves the round', () => {
    const view = renderHook((p: OpenRoundState) => useOpenRound(p), { initialProps: PLAYING });
    view.rerender({ ...PLAYING, playing: false });
    expect(api.forget).toHaveBeenCalledTimes(1);
    view.rerender(PLAYING);
    view.unmount();
    expect(api.forget).toHaveBeenCalledTimes(2);
  });

  it('both round screens hold it', () => {
    for (const name of ['NewRound', 'ContinueRound']) {
      expect(readFileSync(`src/clubhouse/screens/rounds/entry/${name}.tsx`, 'utf8')).toContain('useOpenRound({');
    }
  });
});
