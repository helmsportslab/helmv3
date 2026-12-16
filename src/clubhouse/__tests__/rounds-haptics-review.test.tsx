import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RoundHole, ShotRecord } from '@/lib/types/golf';
import './dialog-polyfill';

const hapticSpy = vi.hoisted(() => vi.fn());
const prep = vi.hoisted(() => vi.fn());
vi.mock('../lib/haptics', () => ({ haptic: hapticSpy, hapticScrub: vi.fn() }));
vi.mock('../lib/haptic-prepare', () => ({ hapticPrepare: prep }));

import { HoleReview } from '../screens/rounds/track/HoleReview';
import { RoundCompleteSheet } from '../screens/rounds/track/round-sheets';

/** Haptics review (Dec 2026), the round's two pieces: Post round's signature is prepared, and an offline retry says so. */
const online = (on: boolean) => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => on });

beforeEach(() => {
  hapticSpy.mockClear();
  prep.mockClear();
  online(true);
});
afterEach(() => {
  cleanup();
  online(true);
});

describe('Post round wakes its signature as the finger lands', () => {
  it('pointer down on Post round prepares `posted`; the tap still submits', () => {
    const onSubmit = vi.fn();
    const holes = [{ number: 1, par: 4, score: 4, putts: 2, fairwayHit: true, gir: true }];
    render(<RoundCompleteSheet open heading="Finley GC · Blue · Oct 14" holes={holes} onBack={vi.fn()} onSubmit={onSubmit} />);
    const post = screen.getByRole('button', { name: 'Post round' });
    fireEvent.pointerDown(post);
    expect(prep.mock.calls).toEqual([['posted']]);
    fireEvent.click(post);
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });
});

describe('CH-1905 a hole retry tapped while offline', () => {
  const hole = { number: 7, par: 4 } as unknown as RoundHole;
  const mount = (onRetry = vi.fn()) => {
    render(
      <HoleReview
        hole={hole}
        shots={[] as ShotRecord[]}
        pref={'yards' as never}
        checkpointStatus="failed"
        showUndoConfirm={false}
        undoSaving={false}
        undoError={null}
        dispatch={vi.fn()}
        onEditShot={vi.fn()}
        onRetryCheckpoint={onRetry}
        onUndoLastShot={vi.fn()}
      />,
    );
    return onRetry;
  };
  const region = () => screen.getAllByRole('status').find((el) => el.getAttribute('aria-live') === 'polite')!;

  it('says "Still offline" in a polite region, besides the warning, and sends nothing; each tap says it again', () => {
    online(false);
    const onRetry = mount();
    expect(region()).toBeInTheDocument();
    expect(region().textContent).toBe('');
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Try again' })));
    expect(hapticSpy).toHaveBeenCalledWith('warning');
    expect(onRetry).not.toHaveBeenCalled();
    expect(region().textContent).toBe('Still offline.');
    const first = within(region()).getByText('Still offline.');
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Try again' })));
    // A new node, so a screen reader reads the line again.
    expect(within(region()).getByText('Still offline.')).not.toBe(first);
  });

  it('online, the retry runs and the region stays empty', () => {
    const onRetry = mount();
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Try again' })));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(hapticSpy).not.toHaveBeenCalled();
    expect(region().textContent).toBe('');
  });
});
