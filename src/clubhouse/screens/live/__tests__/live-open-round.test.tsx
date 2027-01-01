// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }), usePathname: () => '/golf/dashboard/live' }));
vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('../../../lib/use-phone', () => ({ useChPhone: () => true }));
vi.mock('../../../shell/phone-chrome', () => ({ PhoneTop: ({ title }: { title: React.ReactNode }) => <header>{title}</header> }));
// The feed runs as it does; `waiting` is what a held update leaves behind while the sheet is open.
const held = vi.hoisted(() => ({ waiting: null as unknown, holding: false as boolean | undefined }));
vi.mock('../../../live/use-live-rounds', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../../live/use-live-rounds')>();
  return { ...real, useLiveRounds: (opts: Parameters<typeof real.useLiveRounds>[0]) => {
    held.holding = opts.hold;
    return { ...real.useLiveRounds(opts), waiting: held.waiting };
  } };
});

import '../../../__tests__/dialog-polyfill';
import type { LiveLane } from '../../../live/model';
import { PREVIEW_LIVE, PREVIEW_LIVE_NOW } from '../../../preview/fixtures-live';
import { LiveView } from '../LiveView';

const SOFIA = PREVIEW_LIVE.lanes[0]!;
/** The same round one birdie further on. */
const further = (lane: LiveLane): LiveLane => {
  const next = lane.holes.find((h) => h.score == null)!;
  return { ...lane, thru: lane.thru + 1, toPar: (lane.toPar ?? 0) - 1, holes: lane.holes.map((h) => (h.n === next.n ? { ...h, score: h.par! - 1 } : h)) };
};

beforeEach(() => {
  held.waiting = null;
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {} })) as never;
});
afterEach(cleanup);

describe('a round that is open', () => {
  it('keeps up with the player while the list behind it holds still', () => {
    const ui = () => <LiveView initial={PREVIEW_LIVE} frozen now={PREVIEW_LIVE_NOW} />;
    const { container, rerender } = render(ui());
    fireEvent.click(container.querySelector<HTMLElement>(`[data-round="${SOFIA.roundId}"] .ch-lv-hit`)!);
    const sheet = screen.getByRole('dialog', { name: SOFIA.name });
    expect(within(sheet).getByText(`thru ${SOFIA.thru}`, { exact: false })).toBeTruthy();
    held.waiting = { ...PREVIEW_LIVE, lanes: [further(SOFIA), ...PREVIEW_LIVE.lanes.slice(1)] };
    rerender(ui());
    expect(within(sheet).getByText(`thru ${SOFIA.thru + 1}`, { exact: false })).toBeTruthy();
    // The new score is in the round's own news too.
    expect(within(sheet).getByRole('region', { name: 'Moments' }).textContent).toMatch(/birdie/i);
    expect(container.querySelector(`[data-round="${SOFIA.roundId}"] .ch-lv-thru`)!.textContent).toMatch(new RegExp(`${SOFIA.thru}$`));
  });

  it('lets go of the list when the open round leaves it', () => {
    const { container, rerender } = render(<LiveView initial={PREVIEW_LIVE} frozen now={PREVIEW_LIVE_NOW} />);
    fireEvent.click(container.querySelector<HTMLElement>(`[data-round="${SOFIA.roundId}"] .ch-lv-hit`)!);
    expect(held.holding).toBe(true);
    rerender(<LiveView initial={{ ...PREVIEW_LIVE, lanes: PREVIEW_LIVE.lanes.slice(1) }} frozen now={PREVIEW_LIVE_NOW} />);
    expect(held.holding).toBe(false);
  });
});
