// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { accessibleName } from '../../../__tests__/label-in-name';

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn(), hapticScrub: vi.fn() }));

import type { ChCalEvent, ChCalType } from '../model';
import { TimeGrid } from '../views';

/** Calendar stage 2, Part 6 (approved design, 30 Dec 2026): what a week or a day draws in its blocks. */

const WEEK = ['2026-10-18', '2026-10-19', '2026-10-20', '2026-10-21', '2026-10-22', '2026-10-23', '2026-10-24'];
const DAY = '2026-10-21';
const ev = (over: Partial<ChCalEvent> & { id: string; type: ChCalType }): ChCalEvent =>
  ({ title: over.id, date: DAY, start: 9, end: 10, allDay: false, location: null, notes: null, recurring: null, people: [], rsvp: {}, rsvpRequired: false, owner: null, busyOnly: false, instructor: null, pattern: null, canEdit: true, cancelled: false, seriesId: null, startIso: `${DAY}T13:00:00Z`, span: null, ...over }) as ChCalEvent;

/** A grid drawn `width` px wide, as the page's own layout would give it. */
let resized: (() => void) | null = null;
let width = 0;
function wide(px: number) {
  width = px;
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return this.classList.contains('ch-wk__grid') ? width : 0;
  });
  vi.stubGlobal('ResizeObserver', class {
    constructor(cb: () => void) { resized = cb; }
    observe() {}
    disconnect() {}
  });
}
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  resized = null;
});

const grid = (events: ChCalEvent[], props: Partial<Parameters<typeof TimeGrid>[0]> = {}) =>
  render(<TimeGrid pack dates={WEEK} events={events} people={new Map()} now={{ date: '2026-10-17', hour: 12 }} selId={null} flagged={new Set()} onSelect={() => {}} onDay={() => {}} {...props} />).container;
const block = (c: HTMLElement, id: string) => c.querySelector<HTMLElement>(`[data-ev-id="${id}"]`)!;
const pair = [ev({ id: 'a', type: 'practice' }), ev({ id: 'b', type: 'meeting', start: 9.5 })];

describe('overlapping events follow the day’s real width', () => {
  it('a day of 140 or more sets them side by side', () => {
    wide(52 + 140 * 7);
    const c = grid(pair);
    expect([block(c, 'a').style.left, block(c, 'b').style.left].sort()).toEqual(['calc(0% + 3px)', 'calc(50% + 3px)']);
  });

  it('a narrower day lets them lean over each other', () => {
    wide(52 + 139 * 7);
    const c = grid(pair);
    expect(block(c, 'b').style.left).toContain('clamp(');
  });

  // S2-20, seen on the signed-in walk at 1280: the one beneath read "P6 Sunc", and nothing showed the rest.
  it('two that start together stay side by side in a narrow day, since one would lie over the other’s name', () => {
    wide(52 + 98 * 7);
    const c = grid([ev({ id: 'a', type: 'practice' }), ev({ id: 'b', type: 'meeting' }), ev({ id: 'c', type: 'meeting', start: 14, end: 15 }), ev({ id: 'd', type: 'meeting', start: 14.5, end: 16 })]);
    expect([block(c, 'a').style.left, block(c, 'b').style.left].sort()).toEqual(['calc(0% + 3px)', 'calc(50% + 3px)']);
    expect(block(c, 'd').style.left).toContain('clamp(');
  });

  it('follows the column as the page gives it more or less room', () => {
    wide(52 + 153 * 7);
    const c = grid(pair);
    expect(block(c, 'b').style.left).toBe('calc(50% + 3px)');
    width = 52 + 100 * 7;
    act(() => resized?.());
    expect(block(c, 'b').style.left).toContain('clamp(');
  });

  it('one day is always side by side, however narrow', () => {
    wide(52 + 120);
    expect(block(grid(pair, { dates: [DAY] }), 'b').style.left).toBe('calc(50% + 3px)');
  });

  it('in a narrow day a class under one team event still shows its edge', () => {
    wide(52 + 100 * 7);
    const c = grid([ev({ id: 'CHEM 102', type: 'class', start: 9, end: 11 }), ev({ id: 'a', type: 'practice', start: 9, end: 11 })], { classesUnder: true });
    expect(block(c, 'a').style.left).toBe('calc(0% + 11px)');
  });
});

describe('what a block says', () => {
  it('busy time says its name alone at any height; its hours are in the tooltip and both are spoken', () => {
    const c = grid([ev({ id: 'Recruiting call', type: 'busy' })]);
    const b = block(c, 'Recruiting call');
    expect(b.querySelector('.ch-ev__t')!.textContent).toBe('Recruiting call');
    expect(b.title).toBe('Recruiting call, 9:00 – 10:00 AM');
    expect(accessibleName(b)).toMatch(/^Recruiting call, busy, 9:00 – 10:00 AM/);
  });

  it('a class keeps its hours in the tooltip; an event has its peek card, so it has none', () => {
    const c = grid([ev({ id: 'ECON 101', type: 'class' }), ev({ id: 'Strength', type: 'practice', start: 13, end: 14 })]);
    expect(block(c, 'ECON 101').title).toBe('ECON 101, 9:00 – 10:00 AM');
    expect(block(c, 'Strength').hasAttribute('title')).toBe(false);
  });

  it('a one-day bar for a qualifier drops the type from what it draws and still says it', () => {
    const c = grid([ev({ id: 'q', type: 'qualifier', title: 'Qualifier · Pinehurst No. 2', allDay: true, start: null, end: null })]);
    const b = block(c, 'q');
    expect(b.querySelector(':scope > span')!.textContent).toBe('Pinehurst No. 2');
    expect(accessibleName(b)).toBe('Pinehurst No. 2, Qualifier, Wed 21');
  });

  it('a bar with room keeps the whole name', () => {
    const run = ['2026-10-20', '2026-10-21', '2026-10-22'].map((date) => ev({ id: 'q', type: 'qualifier', title: 'Qualifier · Pinehurst No. 2', date, allDay: true, start: null, end: null, span: { from: '2026-10-20', to: '2026-10-22' } }));
    expect(block(grid(run), 'q').querySelector(':scope > span')!.textContent).toBe('Qualifier · Pinehurst No. 2');
  });
});

describe('the time line and the hour labels', () => {
  it('at no minute of the day do the two overlap', () => {
    // Drawn at 64 an hour: an hour's label is 12 high and the time's plate 20, so 16 between centers keeps them apart.
    for (let m = 6 * 60; m <= 21 * 60; m += 1) {
      const hour = m / 60;
      const c = grid([], { now: { date: DAY, hour } });
      const at = parseFloat(c.querySelector<HTMLElement>('.ch-wk__nowlbl')!.style.top);
      for (const s of c.querySelectorAll<HTMLElement>('.ch-wk__rail > span:not([data-near])')) expect(Math.abs(parseFloat(s.style.top) - at), `${hour}`).toBeGreaterThanOrEqual(16);
      cleanup();
    }
  }, 60_000);
});

describe('an hour that takes a new event', () => {
  it('is marked for a coach only', () => {
    expect(grid([]).querySelector('.is-drawable')).toBeNull();
    cleanup();
    expect(grid([], { onDraw: () => {} }).querySelectorAll('.ch-wk__col.is-drawable')).toHaveLength(7);
  });
});

describe('a block that arrives or is dropped', () => {
  it('a new event lands from nearly its own size, and one that moved glides from where it was', () => {
    const runs: { el: Element; frames: Keyframe[]; opts: KeyframeAnimationOptions }[] = [];
    Element.prototype.animate = function (this: Element, frames: unknown, opts: unknown) {
      runs.push({ el: this, frames: frames as Keyframe[], opts: opts as KeyframeAnimationOptions });
      return { cancel() {}, id: '' } as unknown as Animation;
    } as typeof Element.prototype.animate;
    Element.prototype.getAnimations = () => [];
    const at = (events: ChCalEvent[]) => <TimeGrid pack dates={WEEK} events={events} people={new Map()} now={{ date: '2026-10-17', hour: 12 }} selId={null} flagged={new Set()} onSelect={() => {}} onDay={() => {}} />;
    const { rerender, container } = render(at([pair[0]!]));
    expect(runs).toHaveLength(0);
    rerender(at([pair[0]!, ev({ id: 'new', type: 'practice', start: 14, end: 15 })]));
    const land = runs.find((r) => r.el === block(container, 'new'))!;
    expect(land.frames[0]).toMatchObject({ opacity: 0 });
    expect(land.opts.duration).toBe(240);
    Reflect.deleteProperty(Element.prototype, 'animate');
    Reflect.deleteProperty(Element.prototype, 'getAnimations');
  });
});

describe('the stylesheet', () => {
  const css = readFileSync(join(import.meta.dirname, '../../../styles/calendar.css'), 'utf8');
  it('the time line passes behind the blocks, so it never crosses a name', () => {
    expect(css).toMatch(/\.ch-wk__col\.is-today \{[^}]*isolation: isolate;/);
    expect(css).toMatch(/\.ch-wk__col > \.ch-wk__now \{[^}]*z-index: -1;/);
  });
});
