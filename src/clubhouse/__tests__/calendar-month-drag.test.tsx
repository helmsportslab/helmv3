// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/haptics', () => ({ haptic: vi.fn(), hapticScrub: vi.fn() }));

import type { ChCalEvent } from '../screens/calendar/model';
import { DndMonth, monthAnnouncements } from '../screens/calendar/month-dnd';
import { accessibleName } from './label-in-name';

/** P-4 4.4: the desktop Month as gridcells, with ribbons, roving focus and drag to another day. */

afterEach(cleanup);
function ev(over: Partial<ChCalEvent> & { id: string }): ChCalEvent {
  return {
    type: 'qualifier',
    title: over.id,
    date: '2026-10-15',
    start: 8.7,
    end: 13,
    allDay: false,
    location: null,
    notes: null,
    recurring: null,
    people: [],
    rsvp: {},
    rsvpRequired: false,
    owner: null,
    busyOnly: false,
    instructor: null,
    pattern: null,
    canEdit: true,
    cancelled: false,
    seriesId: null,
    startIso: '2026-10-15T12:42:00Z',
    span: null,
    ...over,
  } as ChCalEvent;
}
const Q = ev({ id: 'Fall qualifier R2' });
const TRIP = ['2026-10-16', '2026-10-17', '2026-10-18'].map((d) => ev({ id: 'trip', title: 'Pinehurst trip', type: 'travel', date: d, allDay: true, start: null, end: null, span: { from: '2026-10-16', to: '2026-10-18' } }));

function month(onMove = vi.fn(), onBarMove = vi.fn(), coach = true) {
  const view = render(<DndMonth anchor="2026-10-14" events={[Q, ...TRIP]} now={{ date: '2026-10-14' }} selDate="2026-10-14" onPick={() => {}} onMove={onMove} onBarMove={onBarMove} coach={coach} />);
  return { ...view, onMove, onBarMove };
}

describe('the month grid', () => {
  it('is a grid of rows and gridcells; each day is a button and each chip its own button; one tab stop', () => {
    const { container } = month();
    expect(container.querySelector('[role="grid"]')).not.toBeNull();
    expect(container.querySelectorAll('[role="row"]').length).toBeGreaterThanOrEqual(5);
    expect(container.querySelectorAll('[role="gridcell"]').length % 7).toBe(0);
    const days = [...container.querySelectorAll<HTMLButtonElement>('button.ch-mo__n')];
    expect(days.filter((b) => b.tabIndex === 0)).toHaveLength(1);
    expect(container.querySelector('button.ch-mo__ev.is-qualifier')).not.toBeNull();
    // No button inside a button.
    expect(container.querySelector('button button')).toBeNull();
  });

  // Every load of the month logged a hydration mismatch: dnd-kit numbers its contexts as they mount, and the server's
  // count and the browser's differ. The context takes React's id, which the server and the browser agree on.
  it('the draggables’ description id is the same on every server render, not dnd-kit’s running count', () => {
    const described = () => {
      const html = renderToString(<DndMonth anchor="2026-10-14" events={[Q, ...TRIP]} now={{ date: '2026-10-14' }} selDate="2026-10-14" onPick={() => {}} onMove={() => {}} onBarMove={() => {}} coach />);
      return [...new Set([...html.matchAll(/aria-describedby="([^"]+)"/g)].map((m) => m[1]))];
    };
    const first = described();
    expect(first).toHaveLength(1);
    expect(first[0]).not.toMatch(/^DndDescribedBy-\d+$/);
    expect(described()).toEqual(first);
  });

  it('a run draws once per week row as a ribbon, cut with a chevron where the week breaks', () => {
    const { container } = month();
    // Fri 16 to Sun 18: Friday and Saturday in one week, Sunday starts the next.
    const ribbons = [...container.querySelectorAll<HTMLElement>('.ch-mo__ribbon')];
    expect(ribbons.map((r) => r.style.getPropertyValue('--ch-mo-span'))).toEqual(['2', '1']);
    expect(ribbons[0]!.classList.contains('is-clip-end')).toBe(true);
    expect(ribbons[1]!.classList.contains('is-clip-start')).toBe(true);
    expect(accessibleName(ribbons[0]!)).toBe('Pinehurst trip, Fri 16 to Sun 18');
    // The run's days show no chip of their own.
    expect(container.querySelectorAll('[data-date="2026-10-17"] .ch-mo__ev')).toHaveLength(0);
  });

  it('arrows move between days; the focused day’s chips take Tab', () => {
    const { container } = month();
    const day = container.querySelector<HTMLButtonElement>('[data-date="2026-10-14"] .ch-mo__n')!;
    day.focus();
    fireEvent.keyDown(day, { key: 'ArrowRight' });
    const next = container.querySelector<HTMLButtonElement>('[data-date="2026-10-15"] .ch-mo__n')!;
    expect(next.tabIndex).toBe(0);
    expect(container.querySelector<HTMLButtonElement>('[data-date="2026-10-15"] .ch-mo__ev')!.tabIndex).toBe(0);
  });

  it('Alt+Right moves a chip a day and keeps its time; a player gets no drag', () => {
    const { container, onMove } = month();
    fireEvent.keyDown(container.querySelector('.ch-mo__ev.is-qualifier')!, { key: 'ArrowRight', altKey: true });
    expect(onMove).toHaveBeenCalledWith(Q, { date: '2026-10-16', start: 8.7, end: 13 }, 'move');
    cleanup();
    const p = month(vi.fn(), vi.fn(), false);
    expect(p.container.querySelector('.is-draggable')).toBeNull();
  });

  it('CH-6806 says what is picked up, where it is over, where it lands, and a cancel', () => {
    const a = monthAnnouncements('12');
    const active = { id: 'chip', data: { current: { e: Q } } } as never;
    expect(a.onDragStart({ active })).toBe('Picked up Fall qualifier R2, Thursday, October 15. Arrow keys choose a day, Space drops, Escape cancels.');
    expect(a.onDragOver({ active, over: { id: '2026-10-16' } } as never)).toBe('Over Friday, October 16.');
    expect(a.onDragEnd({ active, over: { id: '2026-10-16' } } as never)).toBe('Fall qualifier R2 moved to Friday, October 16 at 8:42 AM.');
    expect(a.onDragCancel({ active, over: null } as never)).toBe('Move cancelled. Fall qualifier R2 stays on Thursday, October 15.');
  });

  it('today is said on its own day', () => {
    const { container } = month();
    expect(container.querySelector('[data-date="2026-10-14"] .ch-mo__n')!.getAttribute('aria-label')).toBe('Wed, October 14, today: no events');
    expect(container.querySelector('[data-date="2026-10-15"] .ch-mo__n')!.getAttribute('aria-label')).not.toContain('today');
  });

  // The card in hand was drawn about 216 too far right and 203 too low: the view's own slide is a transform, and a fixed
  // box inside one is placed from it, not from the window. S2-17.
  it('the card in hand is drawn in the page root, outside anything that moves', async () => {
    const { container } = render(
      <div className="ch-root">
        <div data-moves="" style={{ transform: 'translateX(12px)' }}>
          <DndMonth anchor="2026-10-14" events={[Q]} now={{ date: '2026-10-14' }} selDate="2026-10-14" onPick={() => {}} onMove={vi.fn()} coach />
        </div>
      </div>,
    );
    const chip = container.querySelector('.ch-mo__ev.is-qualifier')!;
    await act(async () => {
      fireEvent.pointerDown(chip, { clientX: 10, clientY: 10, button: 0, isPrimary: true });
      fireEvent.pointerMove(document, { clientX: 40, clientY: 10, isPrimary: true });
    });
    const card = container.querySelector('.ch-mo__lift')!;
    expect(card).not.toBeNull();
    expect(card.closest('[data-moves]')).toBeNull();
    expect(card.closest('.ch-root')).not.toBeNull();
    fireEvent.pointerUp(document);
  });

  // S2-18.
  describe('focus follows an event moved from the keyboard', () => {
    const at = (date: string) => <DndMonth anchor="2026-10-14" events={[{ ...Q, date }]} now={{ date: '2026-10-14' }} selDate="2026-10-14" onPick={() => {}} onMove={vi.fn()} coach />;
    const chip = (c: HTMLElement) => c.querySelector<HTMLElement>('.ch-mo__ev.is-qualifier')!;
    const wait = (ms: number) => act(() => new Promise((r) => setTimeout(r, ms)));

    it('to its new day', async () => {
      const { container, rerender } = render(at('2026-10-15'));
      chip(container).focus();
      fireEvent.keyDown(chip(container), { key: 'ArrowRight', altKey: true });
      rerender(at('2026-10-16'));
      await wait(200);
      expect(document.activeElement).toBe(chip(container));
      expect(chip(container).closest('[data-date]')!.getAttribute('data-date')).toBe('2026-10-16');
      expect(container.querySelector<HTMLElement>('[data-date="2026-10-16"] .ch-mo__n')!.tabIndex).toBe(0);
    });

    it('and is left where the person took it meanwhile', async () => {
      const { container, rerender } = render(at('2026-10-15'));
      chip(container).focus();
      fireEvent.keyDown(chip(container), { key: 'ArrowRight', altKey: true });
      rerender(at('2026-10-16'));
      const other = container.querySelector<HTMLElement>('[data-date="2026-10-20"] .ch-mo__n')!;
      other.focus();
      await wait(200);
      expect(document.activeElement).toBe(other);
    });
  });
});
