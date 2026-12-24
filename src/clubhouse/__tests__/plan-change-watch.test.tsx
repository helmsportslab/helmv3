import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * practice-56: a player's plan left open during practice kept the stations it opened with. During practice it now asks once a minute
 * which version players have, and says once that the coach changed it. Outside practice it asks nothing.
 */

const refresh = vi.fn();
const toast = vi.fn();
const live = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
vi.mock('../ui/Toast', () => ({ useToast: () => toast }));
vi.mock('@/app/golf/actions/practice-plans', () => ({ livePlanVersion: (input: unknown) => live(input) }));

import { PLAN_CHECK_MS, PlanChangeWatch } from '../screens/coachhelm/plan/player/PlanChangeWatch';

const at = (h: number, m = 0) => Date.UTC(2026, 9, 6, h, m);
const stops = [
  { time: '3:00', place: 'Range', line: '', startsAt: at(19), endsAt: at(20) },
  { time: '4:00', place: 'Green', line: '', startsAt: at(20), endsAt: at(21) },
];
const minutes = (n: number) => act(() => vi.advanceTimersByTimeAsync(n * PLAN_CHECK_MS));
const watch = (version: number) => <PlanChangeWatch planId="plan-1" version={version} stops={stops} />;

beforeEach(() => {
  vi.useFakeTimers();
  for (const f of [refresh, toast, live]) f.mockReset();
  live.mockResolvedValue({ ok: true, version: 3 });
});
afterEach(() => vi.useRealTimers());

describe('A plan left open during practice', () => {
  it('a new version refreshes the page once and is said once, when it is on screen', async () => {
    vi.setSystemTime(at(19, 10));
    const { rerender } = render(watch(3));
    await minutes(2);
    expect(live).toHaveBeenCalledTimes(2);
    expect(refresh).not.toHaveBeenCalled();

    live.mockResolvedValue({ ok: true, version: 4 });
    await minutes(1);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(toast).not.toHaveBeenCalled();

    rerender(watch(4));
    await minutes(3);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(toast.mock.calls).toEqual([[{ title: 'Your coach changed the plan', code: 'CH-17123' }]]);
  });

  it('asks nothing before practice or after it', async () => {
    vi.setSystemTime(at(18, 50));
    render(watch(3));
    await minutes(9);
    expect(live).not.toHaveBeenCalled();
    await minutes(2);
    expect(live).toHaveBeenCalled();
    live.mockClear();
    vi.setSystemTime(at(21));
    await minutes(5);
    expect(live).not.toHaveBeenCalled();
  });

  it('never refreshes under a score being typed; the next minute does', async () => {
    vi.setSystemTime(at(19, 10));
    live.mockResolvedValue({ ok: true, version: 4 });
    render(<>{watch(3)}<input aria-label="Score" /></>);
    const field = document.querySelector('input')!;
    field.focus();
    await minutes(2);
    expect(refresh).not.toHaveBeenCalled();
    field.blur();
    await minutes(1);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('a check that failed changes nothing', async () => {
    vi.setSystemTime(at(19, 10));
    live.mockResolvedValueOnce({ ok: false }).mockRejectedValueOnce(new Error('down'));
    render(watch(3));
    await minutes(2);
    expect(refresh).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });
});
