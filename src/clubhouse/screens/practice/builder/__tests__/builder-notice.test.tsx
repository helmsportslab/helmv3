import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { LazyMotion, domMax } from 'motion/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * RD-001, the one notice slot: it draws whichever notice `pickNotice` returns, with its tone, role, keys, the Sending ring or its Reduce Motion
 * count, the "Tell players what changed" switch, the warning haptic for the two notices that mean trouble, and the swap between notices.
 */

const haptics = vi.hoisted(() => ({ haptic: vi.fn() }));
vi.mock('../../../../lib/haptics', () => ({ haptic: haptics.haptic, hapticScrub: vi.fn() }));
const motion = vi.hoisted(() => ({ reduced: false }));
vi.mock('../../../../lib/reduced-motion', async (orig) => ({ ...(await orig<object>()), useChReducedMotion: () => motion.reduced }));
vi.mock('../../../../lib/use-phone', () => ({ useChPhone: () => true }));
vi.mock('../../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn() }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: true, updatePreferences: vi.fn() }) }));

import { PUBLISH_HOLD_MS } from '../call-sheet-model';
import { BuilderNotice, splitLead, type BuilderNoticeProps } from '../BuilderNotice';
import { pickNotice, type Notice, type NoticeInput } from '../call-sheet-model';

type Run = { keyframes: Keyframe[]; options: KeyframeAnimationOptions; cancel: ReturnType<typeof vi.fn> };
let runs: Run[] = [];

beforeEach(() => {
  motion.reduced = false;
  haptics.haptic.mockClear();
  runs = [];
});
afterEach(() => {
  cleanup();
  delete (Element.prototype as unknown as { animate?: unknown }).animate;
  // Run what a fake-timer test left queued before the real clock comes back. On Motion 15, without this, the exits in
  // "swapping and leaving" never finish when any fake-timer test ran before them (each passes on its own).
  if (vi.isFakeTimers()) vi.runOnlyPendingTimers();
  vi.useRealTimers();
});

/** jsdom has no Web Animations: record what the ring asks for. Not installed for the swap tests, where Motion's own fades must run. */
const recordAnimations = () => {
  (Element.prototype as unknown as { animate: unknown }).animate = function (keyframes: Keyframe[], options: KeyframeAnimationOptions) {
    const run = { keyframes, options, cancel: vi.fn() };
    runs.push(run);
    return run as unknown as Animation;
  };
};

const notice = (input: Partial<NoticeInput> & Pick<NoticeInput, 'status'>): Notice => {
  const n = pickNotice(input);
  if (!n) throw new Error('no notice');
  return n;
};
const SAVED = { status: 'saved' } as const;
const draw = (props: Partial<BuilderNoticeProps> & { notice: Notice | null }) => (
  <LazyMotion features={domMax}>
    <BuilderNotice onAction={vi.fn()} {...props} />
  </LazyMotion>
);
const show = (props: Partial<BuilderNoticeProps> & { notice: Notice | null }) => render(draw(props));

describe('what each notice looks like', () => {
  it.each([
    ['stale', { status: 'stale', staleBy: 'Eli' }, 'warning', 'alert', 'Eli saved changes.'],
    ['failed', { status: 'failed' }, 'danger', 'alert', 'Didn’t save.'],
    ['offline', { status: 'offline' }, 'neutral', 'status', 'You’re offline.'],
    ['fix', { ...SAVED, fix: { count: 1, rain: 0, first: { problem: { code: 'CH-17102', message: 'Eli Brooks is at two places at 2:30 PM.', blockId: 'b1' }, layout: 'main' } } }, 'danger', 'alert', 'Fix 1 thing before publishing.'],
    ['edited', { ...SAVED, edited: { lines: ['Wrap moved to 5:00 PM'], wordingOnly: false } }, 'neutral', 'status', 'Edited since you published.'],
    ['drills', { ...SAVED, drillsFailed: true }, 'neutral', 'status', 'Part of your drill bank didn’t load.'],
    ['drift', { ...SAVED, drift: 'Clock drill changed in your bank' }, 'neutral', 'status', 'Clock drill changed in your bank.'],
    ['sending', { ...SAVED, sending: { first: true, players: 11, notify: null, wordingOnly: false } }, 'success', 'status', 'Sending to 11 players.'],
  ] as const)('%s: tone %s, role %s, the first sentence in the strong weight', (kind, input, tone, role, leadWords) => {
    show({ notice: notice(input as NoticeInput) });
    const card = screen.getByRole(role);
    expect(card).toHaveAttribute('data-kind', kind);
    expect(card).toHaveAttribute('data-tone', tone);
    expect(within(card).getByText(leadWords).tagName).toBe('B');
  });

  it.each([
    ['restored', { ...SAVED, restored: true }, 'Restored your changes'],
    ['keptMine', { ...SAVED, keptMine: true }, 'Your changes from before the other coach’s save are kept.'],
  ] as const)('%s is one sentence: it reads plain, with no lead', (kind, input, words) => {
    show({ notice: notice(input) });
    const card = screen.getByRole('status');
    expect(card).toHaveAttribute('data-kind', kind);
    expect(card).toHaveAttribute('data-tone', 'neutral');
    expect(card).toHaveTextContent(words);
    expect(card.querySelector('b')).toBeNull();
  });

  it('draws nothing, and no height, when no notice holds the slot', () => {
    const { container } = show({ notice: null });
    expect(container.querySelector('[data-ch="builder-notice"]')!.children).toHaveLength(0);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('shows the glyph the picture shows: a wifi-off for offline, a triangle for stale and for didn’t save (A_p_error)', () => {
    const { rerender } = show({ notice: notice({ status: 'offline' }) });
    expect(document.querySelector('.lucide-wifi-off')).not.toBeNull();
    rerender(draw({ notice: notice({ status: 'stale' }) }));
    expect(document.querySelector('.lucide-triangle-alert')).not.toBeNull();
    rerender(draw({ notice: notice({ status: 'failed' }) }));
    expect(document.querySelector('.lucide-triangle-alert')).not.toBeNull();
  });
});

describe('splitLead', () => {
  it('ends the lead at a full stop before a capital, and keeps an initial inside it', () => {
    expect(splitLead('Didn’t save. Your changes are kept here.')).toEqual({ lead: 'Didn’t save.', rest: 'Your changes are kept here.' });
    expect(splitLead('Eli B. saved changes. Yours are kept.')).toEqual({ lead: 'Eli B. saved changes.', rest: 'Yours are kept.' });
    expect(splitLead('Restored your changes')).toEqual({ lead: '', rest: 'Restored your changes' });
  });
});

describe('the keys', () => {
  it.each([
    ['stale', { status: 'stale' }, ['Load latest'], ['loadLatest']],
    ['failed', { status: 'failed' }, ['Try again'], ['tryAgain']],
    ['keptMine', { ...SAVED, keptMine: true }, ['Re-apply my changes', 'Discard them'], ['reapply', 'discard']],
    ['sending', { ...SAVED, sending: { first: true, players: 3, notify: null, wordingOnly: false } }, ['Undo'], ['undo']],
    ['fix', { ...SAVED, fix: { count: 1, rain: 0, first: { problem: { code: 'CH-17102', message: 'A coach is at two places.', blockId: 'b1' }, layout: 'main' } } }, ['Show'], ['show']],
  ] as const)('%s offers its keys and reports each press by id', (_k, input, labels, ids) => {
    const onAction = vi.fn();
    show({ notice: notice(input as NoticeInput), onAction });
    labels.forEach((label, i) => {
      fireEvent.click(screen.getByRole('button', { name: label }));
      expect(onAction).toHaveBeenLastCalledWith(ids[i]);
    });
    expect(onAction).toHaveBeenCalledTimes(labels.length);
  });

  it('a notice with no way out (offline, restored) has no keys', () => {
    show({ notice: notice({ status: 'offline' }) });
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('the Sending notice (the publish hold)', () => {
  const sending = notice({ ...SAVED, sending: { first: true, players: 11, notify: null, wordingOnly: false } });

  beforeEach(recordAnimations);

  it('draws a ring that drains over the time left, with the seconds inside it, and keeps the key’s name "Undo"', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-17T12:00:00Z'));
    show({ notice: sending, holdStartedAt: Date.now() - 2000 });
    const ring = document.querySelector('[data-ch-ring]')!;
    expect(ring).not.toBeNull();
    expect(ring.getAttribute('aria-hidden')).toBe('true');
    expect(ring.textContent).toBe('3');
    const drain = runs[runs.length - 1]!;
    expect(drain.options.easing).toBe('linear');
    expect(PUBLISH_HOLD_MS).toBe(5_000);
    expect(drain.options.duration).toBe(PUBLISH_HOLD_MS - 2000);
    expect(drain.keyframes[1]).toMatchObject({ strokeDashoffset: '100' });
    expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument();
    act(() => void vi.advanceTimersByTime(2000));
    expect(ring.textContent).toBe('1');
  });

  it('starts the ring full when the hold has just begun, and a re-render does not restart it', () => {
    vi.useFakeTimers();
    const at = Date.now();
    const { rerender } = show({ notice: sending, holdStartedAt: at });
    const fg = document.querySelector<SVGCircleElement>('.ch-prb-note-ring-fg')!;
    expect(fg.style.strokeDashoffset).toBe('0');
    const before = runs.length;
    rerender(draw({ notice: sending, holdStartedAt: at }));
    expect(runs.length).toBe(before);
  });

  it('under Reduce Motion there is no ring: the key reads "Undo (5)" and counts down each second', () => {
    vi.useFakeTimers();
    motion.reduced = true;
    show({ notice: sending, holdStartedAt: Date.now() });
    expect(document.querySelector('[data-ch-ring]')).toBeNull();
    expect(screen.getByRole('button', { name: 'Undo (5)' })).toBeInTheDocument();
    act(() => void vi.advanceTimersByTime(1000));
    expect(screen.getByRole('button', { name: 'Undo (4)' })).toBeInTheDocument();
    act(() => void vi.advanceTimersByTime(3000));
    expect(screen.getByRole('button', { name: 'Undo (1)' })).toBeInTheDocument();
  });

  it('Undo reports itself, and the count never goes below zero', () => {
    vi.useFakeTimers();
    motion.reduced = true;
    const onAction = vi.fn();
    show({ notice: sending, holdStartedAt: Date.now(), onAction });
    act(() => void vi.advanceTimersByTime(15_000));
    fireEvent.click(screen.getByRole('button', { name: 'Undo (0)' }));
    expect(onAction).toHaveBeenCalledWith('undo');
  });
});

describe('Tell players what changed', () => {
  const edited = notice({ ...SAVED, edited: { lines: ['Scoring holes is now 55 min', 'Pressure finish is now 20 min'], wordingOnly: false } });

  it('is on by default, and reports each change', () => {
    const onTellChange = vi.fn();
    show({ notice: edited, onTellChange });
    const sw = screen.getByRole('switch', { name: 'Tell players what changed' });
    expect(sw).toBeChecked();
    fireEvent.click(sw);
    expect(onTellChange).toHaveBeenLastCalledWith(false);
    expect(sw).not.toBeChecked();
  });

  it('follows the caller when it holds the value', () => {
    show({ notice: edited, tell: false });
    expect(screen.getByRole('switch', { name: 'Tell players what changed' })).not.toBeChecked();
  });

  it('is not offered when only wording changed', () => {
    show({ notice: notice({ ...SAVED, edited: { lines: [], wordingOnly: true } }) });
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('Only wording changed. No one will be notified.');
  });

  it('lists the first two changes and offers Show for the rest', () => {
    const onAction = vi.fn();
    show({ notice: notice({ ...SAVED, edited: { lines: ['A is now 20 min', 'B is now 10 min', 'C moved', 'D moved', 'E moved'], wordingOnly: false } }), onAction });
    expect(screen.getByRole('status')).toHaveTextContent('And 3 more.');
    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    expect(onAction).toHaveBeenCalledWith('show');
  });
});

describe('the warning haptic', () => {
  it('ticks as Didn’t save or stale arrives, once, and for no other notice', () => {
    const { rerender } = show({ notice: null });
    rerender(draw({ notice: notice({ status: 'stale' }) }));
    expect(haptics.haptic).toHaveBeenCalledTimes(1);
    expect(haptics.haptic).toHaveBeenLastCalledWith('warning');
    rerender(draw({ notice: notice({ status: 'stale', staleBy: 'Eli' }) }));
    expect(haptics.haptic).toHaveBeenCalledTimes(1);
    rerender(draw({ notice: notice({ status: 'failed' }) }));
    expect(haptics.haptic).toHaveBeenCalledTimes(2);
    haptics.haptic.mockClear();
    rerender(draw({ notice: notice({ status: 'offline' }) }));
    rerender(draw({ notice: notice({ ...SAVED, drillsFailed: true }) }));
    rerender(draw({ notice: notice({ ...SAVED, sending: { first: true, players: 1, notify: null, wordingOnly: false } }) }));
    expect(haptics.haptic).not.toHaveBeenCalled();
  });
});

describe('swapping and leaving', () => {
  it('a higher notice replaces a lower one: the old one stops taking input at once and is gone once it has faded', async () => {
    const { rerender } = show({ notice: notice({ ...SAVED, drillsFailed: true }) });
    expect(screen.getByRole('status')).toHaveTextContent('drill bank');
    rerender(draw({ notice: notice({ status: 'failed' }) }));
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Didn’t save.');
    // The one on its way out is hidden from assistive tech and inert, so a second tap on its key does nothing.
    const leaving = document.querySelector('[data-kind="drills"]');
    expect(leaving).not.toBeNull();
    expect(leaving!.getAttribute('aria-hidden')).toBe('true');
    expect(leaving!.hasAttribute('inert')).toBe(true);
    await waitFor(() => expect(document.querySelector('[data-kind="drills"]')).toBeNull(), { timeout: 3000 });
    expect(document.querySelectorAll('.ch-prb-note-card')).toHaveLength(1);
  });

  it('clears when its cause clears', async () => {
    const { rerender } = show({ notice: notice({ status: 'offline' }) });
    rerender(draw({ notice: null }));
    await waitFor(() => expect(document.querySelector('.ch-prb-note-card')).toBeNull(), { timeout: 3000 });
  });

  it('a notice that is already there at first paint does not animate in (it is simply there)', () => {
    show({ notice: notice({ status: 'offline' }) });
    const card = document.querySelector<HTMLElement>('.ch-prb-note-card')!;
    expect(card.style.opacity).not.toBe('0');
  });
});
