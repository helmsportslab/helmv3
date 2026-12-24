// @vitest-environment jsdom
import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../__tests__/dialog-polyfill';

/**
 * CB-5 (owner pick, 3 Dec 2026): holding a movable event presses it in, then lifts it, so the hold can be seen before it
 * fires. The press-in is the shared hold-in (lib/hold-in.ts, L4): it shows only where the hold will lift (a coach's
 * movable event, away from the screen's edges, online), waits out a tap or the start of a scroll before it moves, lets go
 * on a move past the 10px slop, a scroll or a let-go, and gives way to the lift at the owner-set 450 ms (CH_PEEK_HOLD_MS).
 */

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn(), hapticScrub: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => '/golf/dashboard/calendar' }));

import type { ChCalendarData } from '../../../data/calendar';
import { CH_PEEK_HOLD_MS } from '../../../lib/gesture-rules';
import { CH_HOLD_IN_DELAY_MS, CH_HOLD_IN_SCALE } from '../../../lib/hold-in';
import { CalendarPhone } from '../CalendarPhone';
import { chLiftAllowed, EDGE_PX } from '../day-timeline';
import type { ChCalEvent } from '../model';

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
    type: 'practice', title: over.id, date: '2026-10-14', start: 15.5, end: 17.5, allDay: false, location: null, notes: null, recurring: null,
    people: [], rsvp: {}, rsvpRequired: false, owner: null, busyOnly: false, instructor: null, pattern: null, canEdit: true, cancelled: false,
    seriesId: null, startIso: '2026-10-14T19:30:00Z', span: null, ...over,
  } as ChCalEvent;
}
const PRACTICE = ev({ id: 'Practice' });
const CANCELLED = ev({ id: 'Rained off', start: 18, end: 19, cancelled: true });

function data(role: 'coach' | 'player', events: ChCalEvent[]): ChCalendarData {
  return {
    role, teamId: 't', viewerPlayerId: role === 'player' ? 'p1' : null, teamName: 'Team', timezone: 'America/New_York', zoneLabel: 'Eastern time',
    today: '2026-10-14', nowHour: 8, view: 'day', anchor: '2026-10-14', range: { from: '2026-10-11', to: '2026-10-24' }, events, people: [],
    eventsError: false, firstRun: false, rsvpError: false, classesError: false, settingsError: false, busyError: false,
  };
}

function phone(role: 'coach' | 'player' = 'coach') {
  const events = [PRACTICE, CANCELLED];
  const view = render(
    <LazyMotion features={domAnimation}>
      <CalendarPhone
        data={data(role, events)} events={events} people={new Map()} now={{ date: '2026-10-14', hour: 8 }} anchor="2026-10-14" view="day"
        flagged={new Set()} selId={null} notices={null} onView={() => {}} onStep={() => false} onOpen={() => {}} onNew={() => {}} onSubscribe={() => {}}
        onMove={role === 'coach' ? vi.fn() : undefined}
      />
    </LazyMotion>,
  );
  const row = (id = 'Practice') => view.container.querySelector<HTMLElement>(`.ch-calm-page:not(.is-side) [data-ev-id="${id}"] .ch-calm-ev`)!;
  return { ...view, row };
}

let rect: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.useFakeTimers();
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
  rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const r = { top: 0, left: 0, width: 0, height: 0, right: 0, bottom: 0, x: 0, y: 0 };
    if ((this as HTMLElement).classList?.contains('ch-calm-ev')) return { ...r, top: 300, bottom: 360, left: 4, width: 382, height: 60 } as DOMRect;
    return r as DOMRect;
  });
  window.scrollBy = vi.fn() as typeof window.scrollBy;
});
afterEach(() => {
  rect.mockRestore();
  cleanup();
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true });
  vi.useRealTimers();
});

const down = (el: HTMLElement, x = 200, y = 320) => {
  fireEvent.touchStart(el, { touches: [{ clientX: x, clientY: y }] });
  fireEvent.pointerDown(el, { pointerType: 'touch', isPrimary: true, pointerId: 1, clientX: x, clientY: y });
};
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

/** The hold-in (lib/hold-in.ts) is a Web Animation on `scale`: recorded here, by the element it ran on. */
type Run = { el: Element; frames: Keyframe[]; opts: KeyframeAnimationOptions; cancel: ReturnType<typeof vi.fn> };
let runs: Run[] = [];
const original = Element.prototype.animate;
beforeEach(() => {
  runs = [];
  Element.prototype.animate = function (this: Element, frames: Keyframe[], opts: KeyframeAnimationOptions) {
    const run: Run = { el: this, frames, opts, cancel: vi.fn() };
    runs.push(run);
    return { cancel: run.cancel, finished: new Promise(() => {}) } as unknown as Animation;
  } as Element['animate'];
});
afterEach(() => {
  Element.prototype.animate = original;
});
/** The press-in on this row: the sink from 1 toward CH_HOLD_IN_SCALE, still running. */
const sinking = (el: HTMLElement) => runs.some((r) => r.el === el && String(r.frames[1]?.scale) === String(CH_HOLD_IN_SCALE) && r.cancel.mock.calls.length === 0);

describe('the press-in before the lift (CB-5, on the shared hold-in, L4)', () => {
  it('a finger on a movable row sinks it toward the hold after the hold-in wait, and the lift takes over at 450 ms', () => {
    const { row } = phone();
    down(row());
    expect(sinking(row())).toBe(true);
    const sink = runs.find((r) => r.el === row())!;
    // It waits out a tap or the start of a scroll before it moves, and reaches its depth at the hold.
    expect(sink.opts.delay).toBe(CH_HOLD_IN_DELAY_MS);
    expect(sink.opts.duration).toBe(CH_PEEK_HOLD_MS - CH_HOLD_IN_DELAY_MS);
    expect(Object.keys(sink.frames[0]!)).toEqual(['scale']);
    wait(CH_PEEK_HOLD_MS - 1);
    expect(row().classList.contains('is-lifted')).toBe(false);
    wait(1);
    expect(row().classList.contains('is-lifted')).toBe(true);
    expect(sinking(row())).toBe(false);
  });

  it('a move past the slop, a scroll, or a let-go short of the hold lets it back out, and nothing lifts', () => {
    const a = phone();
    down(a.row());
    fireEvent.pointerMove(a.row(), { pointerType: 'touch', pointerId: 1, clientX: 200, clientY: 332 });
    expect(sinking(a.row())).toBe(false);
    wait(CH_PEEK_HOLD_MS);
    expect(a.row().classList.contains('is-lifted')).toBe(false);
    cleanup();
    const b = phone();
    down(b.row());
    wait(CH_HOLD_IN_DELAY_MS);
    act(() => void window.dispatchEvent(new Event('scroll')));
    expect(sinking(b.row())).toBe(false);
    cleanup();
    const c = phone();
    down(c.row());
    wait(CH_HOLD_IN_DELAY_MS + 100);
    fireEvent.pointerUp(c.row(), { pointerType: 'touch', pointerId: 1 });
    expect(sinking(c.row())).toBe(false);
  });

  it('never promises a lift that won’t come: the edge zone, offline, a player’s row and a cancelled event keep the plain peek', () => {
    const edge = phone();
    down(edge.row(), EDGE_PX - 4);
    expect(sinking(edge.row())).toBe(false);
    cleanup();

    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false });
    const offline = phone();
    down(offline.row());
    expect(sinking(offline.row())).toBe(false);
    cleanup();
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true });

    const player = phone('player');
    down(player.row());
    expect(sinking(player.row())).toBe(false);
    cleanup();

    const coach = phone();
    down(coach.row('Rained off'));
    expect(sinking(coach.row('Rained off'))).toBe(false);
    // The movable row beside it still sinks: the rule is per hold, not per page.
    down(coach.row());
    expect(sinking(coach.row())).toBe(true);
  });
});

describe('chLiftAllowed (OC-1, OC-11)', () => {
  it.each([
    // x, screen width, offline, lifts
    [200, 390, false, true],
    [EDGE_PX, 390, false, true],
    [EDGE_PX - 1, 390, false, false],
    [390 - EDGE_PX, 390, false, true],
    [390 - EDGE_PX + 1, 390, false, false],
    [200, 390, true, false],
  ])('at x %i of %i, offline %s: lifts %s', (x, width, offline, lifts) => {
    expect(chLiftAllowed(x, width, offline)).toBe(lifts);
  });
});
