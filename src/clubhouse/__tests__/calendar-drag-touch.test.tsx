// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import './dialog-polyfill';

const hapticSpy = vi.hoisted(() => vi.fn());
const scrubSpy = vi.hoisted(() => vi.fn());
vi.mock('../lib/haptics', () => ({ haptic: hapticSpy, hapticScrub: scrubSpy }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => '/golf/dashboard/calendar' }));

import type { ChCalendarData } from '../data/calendar';
import { touchClaim } from '../lib/touch-claim';
import { PEEK_HOLD_MS } from '../ui/Peek';
import { CalendarPhone } from '../screens/calendar/CalendarPhone';
import { dayBounds, FOLD_MS, PHONE_HH } from '../screens/calendar/day-timeline';
import type { ChMoveTarget } from '../screens/calendar/drag-model';
import type { ChCalEvent } from '../screens/calendar/model';

/** P-4 4.7: the phone Day's hold, lift, unfold, drag, drop and fold; Adjust time; the hint; pull to refresh's yield. */

beforeAll(() => {
  if (typeof window.PointerEvent === 'undefined') {
    class FakePointer extends MouseEvent {
      pointerType: string;
      isPrimary: boolean;
      pointerId: number;
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        this.pointerType = init.pointerType ?? 'mouse';
        this.isPrimary = init.isPrimary ?? true;
        this.pointerId = init.pointerId ?? 1;
      }
    }
    (window as unknown as { PointerEvent: typeof FakePointer }).PointerEvent = FakePointer;
  }
  if (typeof CSS === 'undefined' || !CSS.escape) (globalThis as unknown as { CSS: { escape: (s: string) => string } }).CSS = { escape: (s: string) => s };
});

function ev(over: Partial<ChCalEvent> & { id: string }): ChCalEvent {
  return {
    type: 'practice',
    title: over.id,
    date: '2026-10-14',
    start: 15.5,
    end: 17.5,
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
    startIso: '2026-10-14T19:30:00Z',
    span: null,
    ...over,
  } as ChCalEvent;
}
const PRACTICE = ev({ id: 'Practice' });
const CLASS = ev({ id: 'ECON 101', type: 'class', start: 9, end: 10 });

function data(role: 'coach' | 'player', events: ChCalEvent[]): ChCalendarData {
  return {
    role,
    teamId: 't',
    viewerPlayerId: role === 'player' ? 'p1' : null,
    teamName: 'Team',
    timezone: 'America/New_York',
    zoneLabel: 'Eastern time',
    today: '2026-10-14',
    nowHour: 8,
    view: 'day',
    anchor: '2026-10-14',
    range: { from: '2026-10-11', to: '2026-10-24' },
    events,
    people: [],
    eventsError: false,
    firstRun: false,
    rsvpError: false,
    classesError: false,
    settingsError: false,
    busyError: false,
  };
}

type MoveFn = Mock<(e: ChCalEvent, to: ChMoveTarget, kind: 'move' | 'resize') => void>;
function phone({ role = 'coach', onMove = vi.fn() as MoveFn, onDay = vi.fn() as Mock<(d: string) => void>, events = [PRACTICE, CLASS], anchored = false }: { /** The page's day follows `onDay`, as in the app. */ anchored?: boolean; role?: 'coach' | 'player'; onMove?: MoveFn; onDay?: Mock<(d: string) => void>; events?: ChCalEvent[] } = {}) {
  let shown = events;
  const page = (events: ChCalEvent[], day = '2026-10-14') => (
    <LazyMotion features={domAnimation}>
      <CalendarPhone
        data={data(role, events)}
        events={events}
        people={new Map()}
        now={{ date: '2026-10-14', hour: 8 }}
        anchor={day}
        view="day"
        flagged={new Set()}
        selId={null}
        notices={null}
        onView={(_, d) => (onDay(d), anchored && view.rerender(page(shown, d)))}
        onStep={() => false}
        onOpen={() => {}}
        onNew={() => {}}
        onMove={role === 'coach' ? onMove : undefined}
      />
    </LazyMotion>
  );
  const view = render(page(events));
  const again = (next: ChCalEvent[]) => view.rerender(page((shown = next)));
  const row = () => view.container.querySelector<HTMLElement>('.ch-calm-page:not(.is-side) [data-ev-id="Practice"] .ch-calm-ev')!;
  return { ...view, onMove, onDay, row, again };
}

let rect: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.useFakeTimers();
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
  // The timeline's grid starts at the top of the page; everything else draws at the origin.
  rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const r = { top: 0, left: 0, width: 0, height: 0, right: 0, bottom: 0, x: 0, y: 0 };
    if ((this as HTMLElement).classList?.contains('ch-calm-ev')) return { ...r, top: 300, bottom: 360, left: 4, width: 382, height: 60 } as DOMRect;
    return r as DOMRect;
  });
  window.scrollBy = vi.fn() as typeof window.scrollBy;
  try {
    window.localStorage.clear();
  } catch {
    // no storage
  }
});
afterEach(() => {
  rect.mockRestore();
  cleanup();
  vi.useRealTimers();
  hapticSpy.mockReset();
  scrubSpy.mockReset();
});

const down = (el: HTMLElement, x = 200, y = 320) => {
  fireEvent.touchStart(el, { touches: [{ clientX: x, clientY: y }] });
  fireEvent.pointerDown(el, { pointerType: 'touch', isPrimary: true, pointerId: 1, clientX: x, clientY: y });
};
const touchMove = (el: HTMLElement, x: number, y: number) => {
  fireEvent.pointerMove(el, { pointerType: 'touch', pointerId: 1, clientX: x, clientY: y });
  fireEvent.touchMove(el, { touches: [{ clientX: x, clientY: y }] });
};
const hold = (ms = PEEK_HOLD_MS) => act(() => vi.advanceTimersByTime(ms));

describe('the hold', () => {
  // The pick-up is one `lift` (haptics v2; it was the light `press`, motion audit 2026-12-03, L4), from the peek's hold
  // only: never a second one from the drag, never a press or a selection tick too.
  it('449ms does nothing; 450ms lifts with the peek’s one lift tick and never press or select', () => {
    const { row } = phone();
    down(row());
    hold(PEEK_HOLD_MS - 1);
    expect(row().classList.contains('is-lifted')).toBe(false);
    expect(hapticSpy).not.toHaveBeenCalled();
    hold(1);
    expect(row().classList.contains('is-lifted')).toBe(true);
    expect(hapticSpy.mock.calls.map(([k]) => k)).toEqual(['lift']);
    expect(touchClaim()).toBe('lifted');
    // No peek opened: the row is in hand.
    expect(document.querySelector('dialog.ch-peek[open]')).toBeNull();
  });

  it('a 10px move before 450ms cancels; so does a scroll', () => {
    const a = phone();
    down(a.row());
    touchMove(a.row(), 200, 332);
    hold(PEEK_HOLD_MS + 10);
    expect(a.row().classList.contains('is-lifted')).toBe(false);
    cleanup();
    const b = phone();
    down(b.row());
    act(() => {
      window.dispatchEvent(new Event('scroll'));
    });
    hold(PEEK_HOLD_MS + 10);
    expect(b.row().classList.contains('is-lifted')).toBe(false);
  });

  it('let go without moving: it settles and the peek opens', () => {
    const { row } = phone();
    down(row());
    hold();
    fireEvent.pointerUp(row(), { pointerType: 'touch', pointerId: 1 });
    expect(row().classList.contains('is-lifted')).toBe(false);
    expect(document.querySelector('dialog.ch-peek')?.hasAttribute('open')).toBe(true);
  });

  it('a hold within 24px of the edge is the edge swipe’s; a player row and a class never lift', () => {
    const a = phone();
    down(a.row(), 10, 320);
    hold();
    expect(a.row().classList.contains('is-lifted')).toBe(false);
    cleanup();
    const p = phone({ role: 'player' });
    down(p.row());
    hold();
    expect(p.row().classList.contains('is-lifted')).toBe(false);
    expect(p.container.querySelector('[data-ev-id="ECON 101"] .ch-calm-ev.is-movable')).toBeNull();
  });
});

describe('the drag', () => {
  it('a move after the lift unfolds the day into hours under the finger, the row staying in the document', () => {
    const { row, container } = phone();
    const touched = row();
    down(touched);
    hold();
    touchMove(touched, 200, 332);
    expect(container.querySelector('.ch-tl')).not.toBeNull();
    expect(container.querySelector('.ch-calm-dayv.is-unfolded')).not.toBeNull();
    // The row the finger is on is still mounted (WebKit sends a detached node's touchmoves nowhere).
    expect(touched.isConnected).toBe(true);
    expect(container.querySelector('[data-frozen]')).not.toBeNull();
  });

  it('the blocks spring from where the list stood before the page scrolled, and the footprint does not travel', () => {
    let scrolled = 0;
    const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(((_x: number, y: number) => void (scrolled += y)) as typeof window.scrollBy);
    // Rows stand at 300 in the page and blocks at 700; both ride the scroll.
    const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return new DOMRect(0, (this.tagName === 'LI' ? 300 : 700) - scrolled, 100, 40);
    });
    const flown: { el: Element; from: string }[] = [];
    const had = Object.getOwnPropertyDescriptor(Element.prototype, 'animate');
    Object.defineProperty(Element.prototype, 'animate', {
      configurable: true,
      value(this: Element, frames: Keyframe[]) {
        if (frames[0]?.transformOrigin) flown.push({ el: this, from: String(frames[0].transform) });
        return { cancel: () => {}, finished: Promise.resolve(), addEventListener: () => {} };
      },
    });
    try {
      const { row, container } = phone();
      const touched = row();
      down(touched);
      hold();
      touchMove(touched, 200, 332);
      expect(scrolled).not.toBe(0);
      const other = flown.find((f) => f.el === container.querySelector('.ch-tl__day .ch-ev:not(.is-held)'));
      // 300 as seen before the scroll, against the block's 700 less the scroll.
      expect(other?.from).toContain(`${300 - (700 - scrolled)}px`);
      expect(container.querySelector('.ch-ev.is-held')).not.toBeNull();
      expect(flown.some((f) => f.el.classList.contains('is-held'))).toBe(false);
    } finally {
      scrollBy.mockRestore();
      rect.mockRestore();
      if (had) Object.defineProperty(Element.prototype, 'animate', had);
      else delete (Element.prototype as { animate?: unknown }).animate;
    }
  });

  it('a row taller than its own hours (large text) keeps the card under the finger and over its slot', () => {
    const { row, container } = phone({ events: [ev({ id: 'Practice', end: 16 }), CLASS] });
    const touched = row();
    // 50px down a 60px row; half an hour is 32px tall.
    down(touched, 200, 350);
    hold();
    touchMove(touched, 200, 362);
    const y = Number(container.querySelector<HTMLElement>('.ch-tl__card')!.style.transform.split(',')[1]!.replace('px', ''));
    expect(362 - y).toBeCloseTo((50 / 60) * 32, 1);
  });

  it('after the drop the moved event’s row springs from the card, not from the footprint it left', () => {
    rect.mockImplementation(function (this: Element) {
      const top = this.classList.contains('ch-tl__card') ? 500 : this.classList.contains('is-held') ? 100 : 0;
      return new DOMRect(0, top, 100, this.classList.contains('ch-calm-ev') ? 60 : 40);
    });
    const flown: { el: Element; from: string }[] = [];
    const had = Object.getOwnPropertyDescriptor(Element.prototype, 'animate');
    Object.defineProperty(Element.prototype, 'animate', {
      configurable: true,
      value(this: Element, frames: Keyframe[]) {
        if (frames[0]?.transformOrigin) flown.push({ el: this, from: String(frames[0].transform) });
        return { cancel: () => {}, finished: Promise.resolve(), addEventListener: () => {} };
      },
    });
    try {
      const { row, container } = phone();
      const touched = row();
      down(touched, 200, 20);
      hold();
      touchMove(touched, 200, 400);
      fireEvent.touchEnd(touched);
      flown.length = 0;
      act(() => vi.advanceTimersByTime(FOLD_MS));
      const li = container.querySelector('.ch-calm-page:not(.is-side) li[data-ev-id="Practice"]');
      expect(flown.find((x) => x.el === li)?.from).toContain('500px');
    } finally {
      if (had) Object.defineProperty(Element.prototype, 'animate', had);
      else delete (Element.prototype as { animate?: unknown }).animate;
    }
  });

  it('each quarter ticks hapticScrub step at most once per 80ms; the drop is held and the day folds after 600ms', () => {
    const { row, container, onMove } = phone();
    const touched = row();
    down(touched);
    hold();
    touchMove(touched, 200, 332);
    const b = dayBounds([PRACTICE, CLASS], '2026-10-14');
    // The grid's top is 0 and the grab 20px into the row: a finger at y puts the start at from + (y - 20) / 64.
    const at = (h: number) => 20 + (h - b.from) * PHONE_HH;
    // The unfold placed the card (one tick); quarters crossed in the same 80ms give no more.
    touchMove(touched, 200, at(15.75));
    touchMove(touched, 200, at(16));
    touchMove(touched, 200, at(16.25));
    const steps = () => scrubSpy.mock.calls.filter(([k]) => k === 'step').length;
    expect(steps()).toBe(1);
    act(() => vi.advanceTimersByTime(100));
    touchMove(touched, 200, at(16.5));
    expect(steps()).toBe(2);
    fireEvent.touchEnd(touched);
    expect(onMove).toHaveBeenCalledWith(PRACTICE, { date: '2026-10-14', start: 16.5, end: 18.5 }, 'move');
    expect(scrubSpy).toHaveBeenCalledWith('end');
    // Haptics v2: one `lift` for the pick-up (the hold's), one `snap` as it drops into the new slot.
    expect(hapticSpy.mock.calls.map(([k]) => k)).toEqual(['lift', 'snap']);
    expect(container.querySelector('.ch-tl')).not.toBeNull();
    act(() => vi.advanceTimersByTime(FOLD_MS));
    expect(container.querySelector('.ch-tl')).toBeNull();
    // The hint goes after the first successful drag.
    expect(window.localStorage.getItem('ch-cal-drag-hint')).toBe('done');
  });

  // CAL-C24: a second finger used to end the drag wherever the card was, and steer it while it was down.
  const finger = (identifier: number, y: number) => ({ identifier, clientX: 200, clientY: y });
  const at16 = () => 20 + (16.5 - dayBounds([PRACTICE, CLASS], '2026-10-14').from) * PHONE_HH;
  const inHand = () => {
    const p = phone();
    const touched = p.row();
    fireEvent.touchStart(touched, { touches: [finger(7, 320)] });
    fireEvent.pointerDown(touched, { pointerType: 'touch', isPrimary: true, pointerId: 1, clientX: 200, clientY: 320 });
    hold();
    fireEvent.pointerMove(touched, { pointerType: 'touch', pointerId: 1, clientX: 200, clientY: 332 });
    fireEvent.touchMove(touched, { touches: [finger(7, at16())] });
    return { ...p, touched };
  };

  it('a second finger that lands cancels the drag: the event stays where it was', () => {
    const { touched, onMove, container } = inHand();
    fireEvent.touchStart(document.body, { touches: [finger(7, at16()), finger(8, 100)] });
    fireEvent.touchEnd(touched, { touches: [finger(7, at16())], changedTouches: [finger(8, 100)] });
    fireEvent.touchEnd(touched, { touches: [], changedTouches: [finger(7, at16())] });
    expect(onMove).not.toHaveBeenCalled();
    // The card eases back to its slot, then the day folds (CAL-C42).
    act(() => void vi.advanceTimersByTime(FOLD_MS));
    expect(container.querySelector('.ch-tl')).toBeNull();
  });

  it('only the finger that picked it up moves it, and only that finger’s lift drops it', () => {
    const { touched, onMove } = inHand();
    // Another finger's own events, listed first: neither moves nor drops the card.
    fireEvent.touchMove(touched, { touches: [finger(8, 90), finger(7, at16())] });
    fireEvent.touchEnd(touched, { touches: [finger(7, at16())], changedTouches: [finger(8, 90)] });
    expect(onMove).not.toHaveBeenCalled();
    fireEvent.touchEnd(touched, { touches: [], changedTouches: [finger(7, at16())] });
    expect(onMove).toHaveBeenCalledWith(PRACTICE, { date: '2026-10-14', start: 16.5, end: 18.5 }, 'move');
  });

  it('dropped back on its own slot: nothing is written and the day folds once the card is home', () => {
    const { row, container, onMove } = phone();
    const touched = row();
    down(touched);
    hold();
    touchMove(touched, 200, 332);
    const b = dayBounds([PRACTICE, CLASS], '2026-10-14');
    touchMove(touched, 200, 20 + (15.5 - b.from) * PHONE_HH);
    fireEvent.touchEnd(touched);
    expect(onMove).not.toHaveBeenCalled();
    // The card eases back to its slot, then the day folds (CAL-C42).
    act(() => void vi.advanceTimersByTime(FOLD_MS));
    expect(container.querySelector('.ch-tl')).toBeNull();
  });
});

describe('Adjust time and the hint', () => {
  it('the peek offers Adjust time to a coach; Done holds a resize', () => {
    const { row, container, onMove } = phone();
    down(row());
    hold();
    fireEvent.pointerUp(row(), { pointerType: 'touch', pointerId: 1 });
    // The finger is already up: the peek's keys answer the very next tap.
    const adjust = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((m) => m.textContent?.includes('Adjust time'))!;
    expect(adjust).toBeTruthy();
    // The click the letting go makes lands on whatever came up under the finger: it picks nothing (the next tap does).
    fireEvent.click(adjust);
    act(() => void vi.advanceTimersByTime(600));
    expect(container.querySelector('.ch-tl.is-adjust')).toBeNull();
    fireEvent.pointerDown(adjust, { pointerType: 'touch', pointerId: 3 });
    fireEvent.click(adjust);
    // The hours open once the peek has left and let the page go.
    act(() => void vi.advanceTimersByTime(600));
    expect(container.querySelector('.ch-tl.is-adjust')).not.toBeNull();
    const b = dayBounds([PRACTICE, CLASS], '2026-10-14');
    const grip = container.querySelector<HTMLElement>('.ch-tl__grip.is-bottom')!;
    fireEvent.pointerDown(grip, { pointerType: 'touch', pointerId: 2, clientX: 200, clientY: (17.5 - b.from) * PHONE_HH });
    act(() => {
      window.dispatchEvent(new MouseEvent('pointermove', { clientX: 200, clientY: (18 - b.from) * PHONE_HH }));
      window.dispatchEvent(new MouseEvent('pointerup'));
    });
    fireEvent.click([...container.querySelectorAll('button')].find((x) => x.textContent === 'Done')!);
    expect(onMove).toHaveBeenCalledWith(PRACTICE, { date: '2026-10-14', start: 15.5, end: 18 }, 'resize');
  });

  it('Adjust time brings the event into view, between the week and the bar, and Cancel puts the page back', () => {
    const late = ev({ id: 'Practice', start: 18, end: 19.5 });
    const { row, container, onMove } = phone({ events: [late, CLASS] });
    const back = vi.fn();
    window.scrollTo = back as unknown as typeof window.scrollTo;
    down(row());
    hold();
    fireEvent.pointerUp(row(), { pointerType: 'touch', pointerId: 1 });
    const pick = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((m) => m.textContent?.includes('Adjust time'))!;
    fireEvent.pointerDown(pick, { pointerType: 'touch', pointerId: 3 });
    fireEvent.click(pick);
    act(() => void vi.advanceTimersByTime(600));
    // Nothing else on the page answers until Cancel or Done: another day would leave the time in hand behind.
    const others = () => [...container.querySelectorAll<HTMLElement>('.ch-calm-mast, .ch-calm-needs, .ch-calm-pager')].map((x) => x.inert);
    expect(others()).toEqual([true, true, true]);
    expect((document.activeElement as HTMLElement).textContent).toBe('Done');
    const slot = (18 - dayBounds([late, CLASS], '2026-10-14').from) * PHONE_HH;
    const by = (window.scrollBy as Mock).mock.calls.reduce((n, c) => n + (c[1] as number), 0);
    // Where the event stands once the page has scrolled, from the top of the screen.
    expect(slot - by).toBeGreaterThanOrEqual(0);
    expect(slot - by + 1.5 * PHONE_HH).toBeLessThan(window.innerHeight - 68);
    back.mockClear();
    fireEvent.click([...container.querySelectorAll('button')].find((x) => x.textContent === 'Cancel')!);
    expect(container.querySelector('.ch-tl')).toBeNull();
    expect(back).toHaveBeenCalledWith(0, window.scrollY);
    expect(others()).toEqual([false, false, false]);
    expect(document.activeElement).toBe(row());
    expect(onMove).not.toHaveBeenCalled();
  });

  it('leaving the page with Adjust time open moves nothing on the next one', () => {
    const { row, unmount } = phone();
    const back = vi.fn();
    window.scrollTo = back as unknown as typeof window.scrollTo;
    down(row());
    hold();
    fireEvent.pointerUp(row(), { pointerType: 'touch', pointerId: 1 });
    const pick = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((m) => m.textContent?.includes('Adjust time'))!;
    fireEvent.pointerDown(pick, { pointerType: 'touch', pointerId: 3 });
    fireEvent.click(pick);
    act(() => void vi.advanceTimersByTime(600));
    back.mockClear();
    unmount();
    expect(back).not.toHaveBeenCalled();
  });

  it('Done writes from the event as last saved, not as it was picked up', () => {
    const { row, container, onMove, again } = phone();
    down(row());
    hold();
    fireEvent.pointerUp(row(), { pointerType: 'touch', pointerId: 1 });
    const pick = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((m) => m.textContent?.includes('Adjust time'))!;
    fireEvent.pointerDown(pick, { pointerType: 'touch', pointerId: 3 });
    fireEvent.click(pick);
    act(() => void vi.advanceTimersByTime(600));
    const saved = { ...PRACTICE, startIso: 'saved again' };
    again([saved, CLASS]);
    const b = dayBounds([PRACTICE, CLASS], '2026-10-14');
    fireEvent.pointerDown(container.querySelector<HTMLElement>('.ch-tl__grip.is-bottom')!, { pointerType: 'touch', pointerId: 2, clientX: 200, clientY: (17.5 - b.from) * PHONE_HH });
    act(() => {
      window.dispatchEvent(new MouseEvent('pointermove', { clientX: 200, clientY: (18 - b.from) * PHONE_HH }));
      window.dispatchEvent(new MouseEvent('pointerup'));
    });
    fireEvent.click([...container.querySelectorAll('button')].find((x) => x.textContent === 'Done')!);
    expect(onMove).toHaveBeenCalledWith(saved, { date: '2026-10-14', start: 15.5, end: 18 }, 'resize');
  });

  it('the two grips stand above the chosen event’s own block, so a finger on one takes it', () => {
    const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/calendar.css'), 'utf8');
    const z = (rule: string) => {
      const value = new RegExp(`\\n\\s*${rule.replace(/\./g, '\\.')} \\{[^}]*?z-index: ([^;]+);`).exec(css)?.[1] ?? '';
      const step = /^calc\(var\(--ch-z-raised\) ([+-]) (\d)\)$/.exec(value);
      return step ? 10 + Number(`${step[1]}${step[2]}`) : Number(value);
    };
    expect(z('.ch-tl__grip')).toBeGreaterThan(z('.ch-ev.is-sel'));
  });

  it('“Hold an event to move it.” shows once for a coach with a movable event, and its close remembers', () => {
    const a = phone();
    expect(a.container.textContent).toContain('Hold an event to move it.');
    fireEvent.click(a.getByRole('button', { name: 'Dismiss' }));
    expect(a.container.textContent).not.toContain('Hold an event to move it.');
    cleanup();
    expect(phone().container.textContent).not.toContain('Hold an event to move it.');
    cleanup();
    window.localStorage.clear();
    expect(phone({ role: 'player' }).container.textContent).not.toContain('Hold an event to move it.');
  });
});

describe('another day', () => {
  it('a card held 500ms over a strip day goes there; the page’s day follows after the fold', () => {
    const { row, container, onMove, onDay } = phone();
    const touched = row();
    down(touched);
    hold();
    touchMove(touched, 200, 332);
    const fri = container.querySelector<HTMLElement>('.ch-wks [data-date="2026-10-16"]')!;
    const spot = vi.fn(() => fri);
    (document as unknown as { elementFromPoint: typeof spot }).elementFromPoint = spot;
    touchMove(touched, 200, 40);
    expect(fri.classList.contains('is-drop')).toBe(true);
    act(() => vi.advanceTimersByTime(500));
    expect(container.querySelector('.ch-tl h3')!.textContent).toMatch(/16/);
    spot.mockReturnValue(null as never);
    fireEvent.touchEnd(touched);
    expect(onMove).toHaveBeenCalledWith(PRACTICE, expect.objectContaining({ date: '2026-10-16' }), 'move');
    expect(onDay).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(FOLD_MS));
    expect(onDay).toHaveBeenCalledWith('2026-10-16');
  });

  it('a day the coach turns to while the drop is still folding stays: the fold does not turn it back', () => {
    const { row, container, onDay } = phone({ anchored: true });
    const touched = row();
    down(touched);
    hold();
    touchMove(touched, 200, 332);
    touchMove(touched, 200, 400);
    fireEvent.touchEnd(touched);
    fireEvent.click(container.querySelector<HTMLElement>('.ch-wks [data-date="2026-10-16"]')!);
    act(() => vi.advanceTimersByTime(FOLD_MS));
    expect(onDay).toHaveBeenCalledTimes(1);
    expect(onDay).toHaveBeenCalledWith('2026-10-16');
  });

  it('the finger at the screen’s edge for 600ms turns the day, and again every 600ms', () => {
    const { row, container } = phone();
    const touched = row();
    down(touched);
    hold();
    touchMove(touched, 200, 332);
    touchMove(touched, 380, 332);
    act(() => vi.advanceTimersByTime(600));
    expect(container.querySelector('.ch-tl h3')!.textContent).toMatch(/15/);
    act(() => vi.advanceTimersByTime(600));
    expect(container.querySelector('.ch-tl h3')!.textContent).toMatch(/16/);
  });
});

describe('scrolls never wait on the drag (MOT-02, MOT-19)', () => {
  it('the only blocking touchmove is on the movable rows, and it cancels nothing until the card is in hand', () => {
    const add = vi.spyOn(EventTarget.prototype, 'addEventListener');
    const { row } = phone();
    const blocking = add.mock.contexts.filter((_, i) => {
      const [type, , opts] = add.mock.calls[i]!;
      return type === 'touchmove' && typeof opts === 'object' && opts?.passive === false;
    });
    add.mockRestore();
    expect(blocking.length).toBeGreaterThan(0);
    for (const el of blocking) expect((el as Element).matches('.ch-calm-ev.is-movable')).toBe(true);
    const touched = row();
    down(touched);
    // Before the lift the move is the page's: a scroll that starts on a movable row is never cancelled.
    expect(fireEvent.touchMove(touched, { touches: [{ clientX: 200, clientY: 324 }] })).toBe(true);
    hold();
    expect(fireEvent.touchMove(touched, { touches: [{ clientX: 200, clientY: 328 }] })).toBe(false);
    fireEvent.touchEnd(touched);
    expect(touchClaim()).toBe('idle');
  });

  it('the card is composited only while the finger holds it', () => {
    const { row, container } = phone();
    const touched = row();
    down(touched);
    hold();
    touchMove(touched, 200, 332);
    const card = container.querySelector<HTMLElement>('.ch-tl__card')!;
    expect(card.style.willChange).toBe('transform');
    fireEvent.touchEnd(touched);
    expect(card.style.willChange).toBe('');
  });
});
