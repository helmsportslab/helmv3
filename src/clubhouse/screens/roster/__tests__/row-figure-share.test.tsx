import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../__tests__/dialog-polyfill';

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), prefetch: vi.fn(), refresh: vi.fn(), back: vi.fn() }), usePathname: () => '/golf/dashboard/roster' }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: true }) }));
vi.mock('@/app/golf/actions/team-management', () => ({ updatePlayerStatus: vi.fn(), setPlayerAvailability: vi.fn(), setPlayerAvailabilityCoachNote: vi.fn() }));
vi.mock('@/app/golf/actions/v3/intent', () => ({ setIntent: vi.fn() }));

import type { ChRosterPlayer } from '../../../data/roster';
import { forgetShare, shareHeld } from '../../../lib/share-morph';
import { PREVIEW_ROSTER } from '../../../preview/fixtures-roster';
import { ToastProvider } from '../../../ui/Toast';
import { RosterRowCrh } from '../RosterPhoneCrh';
import { RosterProfileCrh } from '../RosterProfileCrh';

/**
 * MO-11 (owner pick, 2026-12-03): the figure a phone roster row shows, the average or the strokes gained by the sort,
 * travels into the same figure in the profile's This season over the push. The row marks it and takes it as it is
 * tapped; the profile marks the end it lands on. A row with no figure (no rounds yet) carries no figure.
 * Continuity pass (2026-12-16): the row's coin rides the same push into the profile's coin, so every row carries it.
 */
const CLOCK = { tz: 'America/New_York', day: '2026-12-03' };
const sofia: ChRosterPlayer = { ...PREVIEW_ROSTER.players[0]!, avg: 71.6, sgPerRound: 1.2, sgWindow: null };

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => ({ left: 320, top: 500, width: 40, height: 22, right: 360, bottom: 522, x: 320, y: 500, toJSON: () => ({}) }) as DOMRect);
});
afterEach(() => {
  forgetShare();
  cleanup();
  vi.restoreAllMocks();
});

describe('a roster row’s figure rides the profile’s push (MO-11)', () => {
  it.each([
    ['avg', 'roster-avg', '71.6'],
    ['sg', 'roster-sg', '+1.2'],
  ] as const)('sorted by %s, the row marks its figure %s and takes it as it opens the profile', (sort, key, text) => {
    const onOpen = vi.fn();
    const { container } = render(<RosterRowCrh p={sofia} statsError={false} sort={sort} mean={74} clock={CLOCK} onOpen={onOpen} />);
    const fig = container.querySelector<HTMLElement>(`[data-ch-share="${key}"]`)!;
    expect(fig.textContent).toBe(text);
    // One figure (the sort's) and the coin.
    expect(container.querySelectorAll('[data-ch-share^="roster-"]')).toHaveLength(1);
    expect(container.querySelectorAll('[data-ch-share]')).toHaveLength(2);
    const coin = container.querySelector<HTMLElement>(`[data-ch-share="avatar:${sofia.id}"]`)!;
    fireEvent.click(screen.getByRole('button'));
    expect(onOpen).toHaveBeenCalledWith(sofia.id);
    expect(shareHeld()).toBe(true);
    expect(fig.hasAttribute('data-ch-share-from')).toBe(true);
    expect(coin.hasAttribute('data-ch-share-from')).toBe(true);
  });

  it('a row with no figure carries only its coin, its initials as the ghost’s text', () => {
    const { container } = render(<RosterRowCrh p={{ ...sofia, avg: null, sgPerRound: null }} statsError={false} sort="avg" mean={74} clock={CLOCK} onOpen={vi.fn()} />);
    expect(container.querySelector('[data-ch-share^="roster-"]')).toBeNull();
    const coin = container.querySelector<HTMLElement>(`[data-ch-share="avatar:${sofia.id}"]`)!;
    expect(coin.dataset.chShareText).toBe(coin.dataset.mark);
    fireEvent.click(screen.getByRole('button'));
    expect(shareHeld()).toBe(true);
    expect(container.querySelectorAll('[data-ch-share-from]')).toHaveLength(1);
  });

  it('the profile marks where each lands in This season, with the same figure the row showed', () => {
    const props = { p: sofia, notesLocked: false, statsError: false, onRetry: vi.fn(), onNoteSaved: vi.fn(), availability: { set: vi.fn(), pending: false }, helm: { status: 'off' as const }, clock: CLOCK, sgVs: 'vs Tour', onNoteDirty: vi.fn() };
    const { container } = render(
      <LazyMotion features={domAnimation}>
        <ToastProvider>
          <div className="ch-root" data-ui="clubhouse">
            <RosterProfileCrh {...props} />
          </div>
        </ToastProvider>
      </LazyMotion>,
    );
    expect(container.querySelector('[data-ch-share="roster-avg"]')?.textContent).toBe('71.6');
    expect(container.querySelector('[data-ch-share="roster-sg"]')?.textContent).toBe('+1.2');
    expect(container.querySelector(`[data-ch-share="avatar:${sofia.id}"]`)).not.toBeNull();
  });
});
