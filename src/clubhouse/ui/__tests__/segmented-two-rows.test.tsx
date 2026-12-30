import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { chSegFollow, Segmented } from '../Segmented';

vi.mock('../../lib/haptics', () => ({ haptic: vi.fn() }));

/** A switch whose options wrap (large text on a small phone): All and Reads on the first row, Goals and Notes under them. */
const OPTIONS = [{ value: 'all', label: 'All' }, { value: 'reads', label: 'Reads' }, { value: 'goals', label: 'Goals' }, { value: 'notes', label: 'Notes' }] as const;
type V = (typeof OPTIONS)[number]['value'];
const PLACE: Record<V, [x: number, y: number]> = { all: [0, 0], reads: [100, 0], goals: [0, 40], notes: [100, 40] };

function Two({ guard = false }: { guard?: boolean }) {
  const [v, set] = useState<V>('goals');
  return (
    <div onPointerMoveCapture={guard ? (e) => e.stopPropagation() : undefined}>
      <Segmented label="Show" value={v} options={OPTIONS} onChange={set} />
    </div>
  );
}
const laidOut = (guard = false) => {
  render(<Two guard={guard} />);
  for (const o of OPTIONS) {
    const [x, y] = PLACE[o.value];
    const el = screen.getByRole('radio', { name: o.label });
    el.getBoundingClientRect = () => new DOMRect(x, y, 100, 40);
    Object.defineProperties(el, { offsetLeft: { value: x }, offsetTop: { value: y } });
  }
  return screen.getByRole('radiogroup');
};
const chosen = () => screen.getByRole('radio', { checked: true }).textContent;
const slide = (well: HTMLElement, to: [number, number]) => fireEvent.pointerMove(well, { pointerId: 1, clientX: to[0], clientY: to[1] });
const land = (name: string) => fireEvent.pointerDown(screen.getByRole('radio', { name }), { pointerId: 1, button: 0 });

afterEach(cleanup);

describe('a segmented switch on two rows', () => {
  it('a slide picks the option under the finger, on the finger’s own row', () => {
    const well = laidOut();
    land('Goals');
    slide(well, [60, 60]);
    expect(chosen()).toBe('Goals');
    slide(well, [150, 60]);
    expect(chosen()).toBe('Notes');
    slide(well, [150, 20]);
    expect(chosen()).toBe('Reads');
  });

  it('a finger that drifts off the control keeps the nearest row, as on one row', () => {
    const well = laidOut();
    land('Goals');
    slide(well, [150, 140]);
    expect(chosen()).toBe('Notes');
  });

  it('a page that holds slides itself keeps its taps, and the switch is not left dragging', () => {
    const well = laidOut(true);
    land('Goals');
    slide(well, [150, 60]);
    expect(chosen()).toBe('Goals');
    fireEvent.pointerUp(well, { pointerId: 1 });
    fireEvent.click(screen.getByRole('radio', { name: 'Notes' }));
    expect(chosen()).toBe('Notes');
  });

  it('a page swipe never carries the chip sideways toward an option on the other row', () => {
    const well = laidOut();
    fireEvent.click(screen.getByRole('radio', { name: 'Reads' }));
    chSegFollow(well, 1, 0.5);
    expect(well.querySelector<HTMLElement>('.ch-seg__pill')!.style.translate).toBe('');
    chSegFollow(well, -1, 0.5);
    expect(well.querySelector<HTMLElement>('.ch-seg__pill')!.style.translate).toBe('-50px');
  });
});
