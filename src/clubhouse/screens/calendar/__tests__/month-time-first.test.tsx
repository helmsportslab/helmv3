import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

// W44 (preview walk, 11 Nov): month events read as grey lines cut after a few words, so their names are in primary ink.
// Approved design (Calendar, 30 Dec 2026): the name has the whole space, on two lines when it needs them; the time is in
// the card a rest of the pointer or keyboard focus opens, and in the spoken name.

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn(), hapticScrub: vi.fn() }));

import { accessibleName } from '../../../__tests__/label-in-name';
import type { ChCalEvent } from '../model';
import { DndMonth } from '../month-dnd';

afterEach(cleanup);

const ev = (over: Partial<ChCalEvent> & { id: string }): ChCalEvent =>
  ({
    type: 'practice', title: over.id, date: '2026-10-15', start: 15.5, end: 17, allDay: false, location: null, notes: null,
    recurring: null, people: [], rsvp: {}, rsvpRequired: false, owner: null, busyOnly: false, instructor: null, pattern: null,
    canEdit: true, cancelled: false, seriesId: null, startIso: '2026-10-15T19:30:00Z', span: null, ...over,
  }) as ChCalEvent;

const month = (events: ChCalEvent[]) =>
  render(<DndMonth anchor="2026-10-14" events={events} now={{ date: '2026-10-14' }} selDate="2026-10-14" onPick={() => {}} coach={false} />).container;

describe('month rows lead with the name', () => {
  it('a timed practice draws its name alone and says its time', () => {
    const chip = month([ev({ id: 'Range and wedges' })]).querySelector<HTMLElement>('button.ch-mo__ev')!;
    expect(chip.querySelector('.ch-mo__at, time')).toBeNull();
    expect(chip.querySelector(':scope > span:not(.ch-sr-only)')!.textContent).toBe('Range and wedges');
    expect(accessibleName(chip)).toBe('Range and wedges, 3:30 PM');
  });

  it('a qualifier’s place leads, and its type is still said', () => {
    const chip = month([ev({ id: 'Qualifier · Pinehurst No. 2', type: 'qualifier' })]).querySelector<HTMLElement>('button.ch-mo__ev')!;
    expect(chip.querySelector(':scope > span:not(.ch-sr-only)')!.textContent).toBe('Pinehurst No. 2');
    expect(accessibleName(chip)).toBe('Pinehurst No. 2, Qualifier, 3:30 PM');
  });

  it('a line never starts with the dot between two facts, and a round keeps its number', () => {
    const c = month([ev({ id: 'Course prep · 9 holes' }), ev({ id: 'Tar Heel · R1', type: 'tournament', date: '2026-10-16', round: { tournamentId: 't', name: 'Tar Heel', roundNo: 1, roundsCount: 3 } as never })]);
    const [prep, round] = [...c.querySelectorAll('button.ch-mo__ev')];
    expect(prep!.querySelector(':scope > span')!.textContent).toBe('Course prep\u00a0· 9 holes');
    expect(round!.querySelector('.ch-rn')!.textContent).toBe('R1');
    expect(round!.querySelector(':scope > span')!.textContent).toBe('Tar Heel');
  });

  it('the name is primary ink', () => {
    const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/calendar.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const body = (sel: string) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find((m) => m[1]!.trim() === sel)?.[2] ?? '';
    expect(body('button.ch-mo__ev:not(.is-major)')).toMatch(/color:\s*var\(--ch-text-primary\)/);
  });
});

describe('the card with the time', () => {
  const people = new Map([['p1', { id: 'p1', name: 'Ava Lindqvist' }]]) as never;
  const open = async (props = {}) => {
    vi.useFakeTimers();
    // A mouse that can hover, on the desktop layout.
    vi.mocked(window.matchMedia).mockImplementation((q: string) => ({ matches: q.includes('hover: hover'), media: q, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn() }) as never);
    const c = render(<DndMonth anchor="2026-10-14" events={[ev({ id: 'Range and wedges' })]} now={{ date: '2026-10-14' }} selDate="2026-10-14" onPick={() => {}} people={people} coach {...props} />).container;
    const chip = c.querySelector('button.ch-mo__ev')!;
    fireEvent.pointerEnter(chip.parentElement!, { pointerType: 'mouse', clientX: 5, clientY: 5 });
    act(() => void vi.advanceTimersByTime(400));
    vi.useRealTimers();
    return document.body.textContent ?? '';
  };
  it('a rest of the pointer opens the event’s card, with its time', async () => {
    expect(await open()).toContain('Thu, October 15 · 3:30 – 5:00 PM');
  });

  // Found on the signed-in walk: picked up, the event lost its own pointer-leave, so its card stayed over the month.
  it('goes away once the event is dragged off its day', async () => {
    await open({ onMove: vi.fn() });
    const chip = document.querySelector('button.ch-mo__ev')!;
    const card = () => document.querySelector('.ch-hovercard:not([inert])');
    expect(card()).not.toBeNull();
    await act(async () => {
      fireEvent.pointerDown(chip, { clientX: 10, clientY: 10, button: 0, isPrimary: true, pointerType: 'mouse' });
      fireEvent.pointerMove(document, { clientX: 60, clientY: 10, isPrimary: true, pointerType: 'mouse' });
    });
    expect(document.querySelector('.ch-mo__lift')).not.toBeNull();
    fireEvent.pointerLeave(chip.parentElement!, { pointerType: 'mouse' });
    await act(() => new Promise((r) => setTimeout(r, 500)));
    expect(card()).toBeNull();
    fireEvent.pointerUp(document);
    // dnd-kit swallows clicks for a moment after a drop.
    await act(() => new Promise((r) => setTimeout(r, 80)));
  });
});

describe('the room in a day', () => {
  const RUN = ['2026-10-12', '2026-10-13', '2026-10-14'].map((d) => ev({ id: 'trip', title: 'Pinehurst trip', type: 'travel', date: d, allDay: true, start: null, end: null, span: { from: '2026-10-12', to: '2026-10-14' } }));
  const day = (c: HTMLElement, d: string) => c.querySelector<HTMLElement>(`[data-date="${d}"]`)!;
  const three = (date: string) => ['a', 'b', 'c'].map((x, i) => ev({ id: `${x}-${date}`, title: x, date, start: 9 + i, end: 10 + i }));

  it('a run takes room only on the days it crosses', () => {
    const c = month(RUN);
    expect(day(c, '2026-10-13').querySelector<HTMLElement>('.ch-mo__cell')!.style.getPropertyValue('--ch-mo-lanes')).toBe('1');
    expect(day(c, '2026-10-15').querySelector<HTMLElement>('.ch-mo__cell')!.style.getPropertyValue('--ch-mo-lanes')).toBe('');
  });

  // In the browser only the run's first day took a press: each day is a layer, and the next one lay over it.
  it('an earlier day stands above the next, so a run can be pressed along its whole length', () => {
    const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/calendar.css'), 'utf8');
    // The first is a step of the stacking ladder (raised, 10) less four.
    const z = [1, 2, 3, 4, 5, 6].map((n) => css.match(new RegExp(`\\.ch-mo__gc:nth-child\\(${n}\\) \\{\\s*z-index: ([^;]+);`))?.[1]);
    expect(z).toEqual(['calc(var(--ch-z-raised) - 4)', '5', '4', '3', '2', '1']);
  });

  it('a day shows three rows less its own runs, then how many more', () => {
    const c = month([...RUN, ...three('2026-10-13'), ...three('2026-10-15'), ...three('2026-10-16'), ev({ id: 'd', date: '2026-10-16', start: 18, end: 19 })]);
    const rows = (d: string) => [day(c, d).querySelectorAll('.ch-mo__ev').length, day(c, d).querySelector('.ch-mo__more')?.firstChild?.textContent ?? ''];
    expect(rows('2026-10-15')).toEqual([3, '']);
    expect(rows('2026-10-16')).toEqual([2, '2 more']);
    expect(rows('2026-10-13')).toEqual([1, '2 more']);
  });

  // W12: it was plain words, and a click on it did nothing.
  it('“N more” opens its day, and says which', () => {
    const onPick = vi.fn();
    const evs = [...three('2026-10-16'), ev({ id: 'd', date: '2026-10-16', start: 18, end: 19 })];
    const c = render(<DndMonth anchor="2026-10-14" events={evs} now={{ date: '2026-10-14' }} selDate="2026-10-14" onPick={onPick} />).container;
    const more = day(c, '2026-10-16').querySelector<HTMLButtonElement>('button.ch-mo__more')!;
    expect(more.textContent).toBe('2 more on Friday, October 16');
    fireEvent.click(more);
    expect(onPick).toHaveBeenCalledWith('2026-10-16');
  });

  // W11: a click on any event in a day opened the day's first one.
  it('an event opens itself, not the first one of its day', () => {
    const [onPick, onOpen] = [vi.fn(), vi.fn()];
    const c = render(<DndMonth anchor="2026-10-14" events={[...RUN, ...three('2026-10-16')]} now={{ date: '2026-10-14' }} selDate="2026-10-14" onPick={onPick} onOpen={onOpen} />).container;
    fireEvent.click(day(c, '2026-10-16').querySelectorAll('.ch-mo__ev')[1]!);
    expect(onOpen).toHaveBeenLastCalledWith('b-2026-10-16', '2026-10-16');
    fireEvent.click(c.querySelector('.ch-mo__ribbon')!);
    expect(onOpen).toHaveBeenLastCalledWith('trip', '2026-10-12');
    expect(onPick).not.toHaveBeenCalled();
  });

  it('a one-day ribbon with a long name gives its week a taller row', () => {
    const one = (title: string) => month([ev({ id: 'q', title, type: 'qualifier', date: '2026-10-16', allDay: true, start: null, end: null })]);
    expect(one('Qualifier · Pinehurst No. 2').querySelectorAll('.ch-mo__week.is-tall')).toHaveLength(1);
    cleanup();
    expect(one('Qualifier · Finley').querySelectorAll('.ch-mo__week.is-tall')).toHaveLength(0);
  });
});
