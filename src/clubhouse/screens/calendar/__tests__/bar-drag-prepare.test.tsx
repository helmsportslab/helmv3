// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import type { PointerEvent } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn(), hapticScrub: vi.fn() }));
const prep = vi.hoisted(() => vi.fn());
vi.mock('../../../lib/haptic-prepare', () => ({ hapticPrepare: prep }));

import type { ChCalEvent } from '../model';
import { useBarDrag } from '../use-bar-drag';

/** Haptics review (Dec 2026): a bar's pick-up plays `lift` past the drag slop; its generator wakes as the pointer lands. */
const BAR = {
  id: 'trip',
  type: 'travel',
  title: 'Pinehurst trip',
  date: '2026-10-16',
  allDay: true,
  start: null,
  end: null,
  canEdit: true,
  cancelled: false,
  span: { from: '2026-10-16', to: '2026-10-18' },
} as unknown as ChCalEvent;

function down(button = 0, pointerType = 'mouse') {
  return { button, pointerType, clientX: 10, clientY: 10, stopPropagation: () => {} } as unknown as PointerEvent<HTMLElement>;
}

describe('useBarDrag prepares its lift', () => {
  it('a mouse landing on a bar the coach can move wakes `lift`; a right click and a touch do not', () => {
    const lane = { current: Object.assign(document.createElement('div'), { getBoundingClientRect: () => ({ left: 0, width: 700, top: 0, height: 40 }) }) };
    const { result } = renderHook(() => useBarDrag({ lane: lane as never, dates: ['2026-10-14', '2026-10-15', '2026-10-16', '2026-10-17', '2026-10-18'], rail: 0, coach: true, onDrop: () => {} }));
    const bind = result.current.bind(BAR)!;
    bind.onPointerDown(down(2));
    bind.onPointerDown(down(0, 'touch'));
    expect(prep).not.toHaveBeenCalled();
    bind.onPointerDown(down());
    expect(prep.mock.calls).toEqual([['lift']]);
    window.dispatchEvent(new Event('pointerup'));
  });
});
