// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LazyMotion, domMax } from 'motion/react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));

import { AgendaView } from '../agenda';
import type { ChCalEvent } from '../model';

/** Calendar stage 2, Part 6 (approved design, 30 Dec 2026): what a List row says. */
const ev = (over: Partial<ChCalEvent> & { id: string }): ChCalEvent =>
  ({ title: over.id, type: 'practice', date: '2026-10-14', start: 15.5, end: 17, allDay: false, location: 'Practice green', notes: null, recurring: null, people: [], rsvp: {}, rsvpRequired: false, owner: null, busyOnly: false, instructor: null, pattern: null, canEdit: true, cancelled: false, seriesId: null, startIso: '2026-10-14T19:30:00Z', span: null, ...over }) as ChCalEvent;
const two = [ev({ id: 'Short-game block' }), ev({ id: '1:1 with Jonah', type: 'meeting', start: 16.75, end: 17.5 })];
const flagged = new Set(two.map((e) => e.id));
const list = (props: Partial<Parameters<typeof AgendaView>[0]> = {}) =>
  render(<AgendaView events={two} people={new Map()} now={{ date: '2026-10-14', hour: 12 }} selId={null} flagged={flagged} onSelect={() => {}} {...props} />).container;
const rows = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>('.ch-ag__row')];
afterEach(cleanup);

describe('an overlap in the List', () => {
  it('has its own line that names the other event, and no tag beside it', () => {
    const c = list({ clashOf: new Map([['Short-game block', 'Overlaps 1:1 with Jonah'], ['1:1 with Jonah', 'Overlaps Short-game block']]) });
    expect(rows(c).map((r) => r.querySelector('.ch-ag__clash')!.textContent)).toEqual(['Overlaps 1:1 with Jonah', 'Overlaps Short-game block']);
    expect(rows(c)[0]!.querySelector('.ch-ag__clash svg')!.getAttribute('width')).toBe('13');
    expect(c.querySelector('.ch-badge')).toBeNull();
  });

  it('says another event when the other one isn’t known', () => {
    expect(list({ clashOf: new Map() }).querySelector('.ch-ag__clash')!.textContent).toBe('Overlaps another event');
  });

  it('keeps today’s tag where the page doesn’t say what overlaps', () => {
    const c = list();
    expect(c.querySelector('.ch-ag__clash')).toBeNull();
    expect(rows(c)[0]!.querySelector('.ch-badge')!.textContent).toBe('Overlap');
  });

  it('leaves the tag’s place to a cancelled event', () => {
    const c = list({ events: [ev({ id: 'Short-game block', cancelled: true })], clashOf: new Map() });
    expect(c.querySelector('.ch-badge')!.textContent).toBe('Cancelled');
  });
});

describe('a List row’s words', () => {
  it('the dot between two facts never starts a line', () => {
    const c = list({ events: [ev({ id: 'Course prep · 9 holes' })], flagged: new Set() });
    expect(c.querySelector('.ch-ag__a')!.textContent).toBe('Course prep\u00a0· 9 holes');
    expect(c.querySelector('.ch-ag__b')!.textContent).toBe('In 3 hr 30 minPractice\u00a0· 1\u00a0hr\u00a030\u00a0min\u00a0· Practice green');
  });

  it('with its earlier days folded and nothing ahead, says no events are coming up', () => {
    const c = list({ events: [ev({ id: 'gone', date: '2026-10-10' }), ev({ id: 'gone2', date: '2026-10-11' })], flagged: new Set() });
    fireEvent.click(c.querySelector('.ch-ag__earlier button')!);
    expect(c.textContent).toContain('No events coming up');
    expect(c.textContent).toContain('New events show here as they’re scheduled.');
  });
});

describe('the List’s weeks and days (1 Jan 2027)', () => {
  const asked = { rsvpRequired: true, people: ['a', 'b', 'c'] };
  const people = new Map([['a', { id: 'a', name: 'Ann Lee' }], ['b', { id: 'b', name: 'Bo Ray' }], ['c', { id: 'c', name: 'Cy Fox' }]]) as unknown as Parameters<typeof AgendaView>[0]['people'];
  const events = [
    ev({ id: 'early', date: '2026-10-12', start: 8, end: 10 }),
    ev({ id: 'now', ...asked, rsvp: { a: 'accepted' } }),
    ev({ id: 'class', type: 'class', start: 9, end: 10 }),
    ev({ id: 'off', start: 18, end: 19, cancelled: true }),
    ev({ id: 'in', date: '2026-10-16', startIso: '2026-10-16T19:30:00Z', ...asked, rsvp: { a: 'accepted', b: 'accepted', c: 'accepted' } }),
    ev({ id: 'later', type: 'tournament', date: '2026-10-20', start: 8, end: 12 }),
  ];
  const heads = (c: HTMLElement) => [...c.querySelectorAll('.ch-ag__wk')].map((w) => [w.querySelector('h3')!.textContent, ...[...w.querySelectorAll('p > *')].map((x) => x.textContent)]);

  it('each week is headed with the events listed under it, never a class or a cancelled one', () => {
    const c = list({ events, flagged: new Set(), people, countReplies: true });
    expect(heads(c)).toEqual([['This week', '2 events from today', '3 hr', '2 not accepted'], ['Next week', '1 event', '4 hr']]);
    fireEvent.click(c.querySelector('.ch-ag__earlier button')!);
    expect(heads(c)[0]).toEqual(['This week', '3 events', '5 hr', '2 not accepted']);
  });

  it('a day says its count and its first start to last finish', () => {
    const c = list({ events: [...events, ev({ id: 'eve', start: 18, end: 19.5 })], flagged: new Set(), people });
    expect(c.querySelector('.ch-ag__day.is-today .ch-ag__sum')!.textContent).toBe('2 events3:30 PM to 7:30 PM');
    // One event says its own times.
    expect([...c.querySelectorAll('.ch-ag__sum')]).toHaveLength(1);
    expect(c.querySelector('.ch-ag__day.is-today .ch-ag__leaf')!.textContent).toBe('Oct14');
  });

  it('an event over several days is one event with one set of replies, and only its first day is what comes next', () => {
    const span = { from: '2026-10-14', to: '2026-10-16', start: 15, end: 16 };
    const run = ['2026-10-14', '2026-10-15', '2026-10-16'].map((date, i) => ev({ id: 'cup', type: 'tournament', date, span, start: i ? 0 : 15, end: i === 2 ? 16 : 24, startIso: '2026-10-14T19:00:00Z', ...asked, rsvp: { a: 'accepted' } }));
    const c = list({ events: run, flagged: new Set(), people, countReplies: true });
    expect(heads(c)).toEqual([['This week', '1 event', '2 not accepted']]);
    expect(c.querySelectorAll('.ch-ag__dot.is-next')).toHaveLength(1);
    expect([...c.querySelectorAll('.ch-ag__next')].map((n) => n.textContent)).toEqual(['In 3 hr']);
  });

  it('with nothing more today, what comes next is the next day’s first event', () => {
    const c = list({ events: [ev({ id: 'done', start: 9, end: 10 }), ev({ id: 'am', date: '2026-10-15', start: 8, end: 9 })], flagged: new Set(), people });
    expect([...c.querySelectorAll('.ch-ag__next')].map((n) => n.textContent)).toEqual(['In 20 hr']);
    expect(c.querySelector('.ch-ag__row.is-over .ch-ag__a')).toBeTruthy();
  });

  it('a coach sees the faces of who hasn’t accepted, and that everyone has; a failed replies read says neither', () => {
    const c = list({ events, flagged: new Set(), people, countReplies: true });
    expect([...c.querySelectorAll('.ch-ag__out')].map((o) => o.textContent)).toEqual(['2 not accepted', 'All accepted']);
    expect(c.querySelectorAll('.ch-ag__faces > *')).toHaveLength(2);
    cleanup();
    expect(list({ events, flagged: new Set(), people }).querySelector('.ch-ag__rsvp')).toBeNull();
  });
});

describe('the earlier days', () => {
  const past = ev({ id: 'gone', date: '2026-10-10' });
  const day = (c: HTMLElement, name: string) => [...c.querySelectorAll<HTMLElement>('.ch-ag__day')].find((d) => d.getAttribute('aria-label') === name);
  it('leave in place when they are hidden, out of reach at once, while today’s stay', () => {
    const { container: c } = render(
      <LazyMotion features={domMax}>
        <AgendaView events={[past, ...two]} people={new Map()} now={{ date: '2026-10-14', hour: 12 }} selId={null} flagged={flagged} onSelect={() => {}} />
      </LazyMotion>,
    );
    const key = c.querySelector<HTMLButtonElement>('.ch-ag__earlier button')!;
    fireEvent.click(key);
    expect(key.getAttribute('aria-expanded')).toBe('true');
    expect(day(c, 'Sat 10')!.hasAttribute('data-leaving')).toBe(false);
    fireEvent.click(key);
    expect(day(c, 'Sat 10')!.hasAttribute('data-leaving')).toBe(true);
    expect(day(c, 'Sat 10')!.getAttribute('aria-hidden')).toBe('true');
    expect(day(c, 'Today')!.hasAttribute('data-leaving')).toBe(false);
  });

  it('a change to what the List shows is not a leaving: the day goes at once', () => {
    const props = { people: new Map(), now: { date: '2026-10-14', hour: 12 }, selId: null, flagged: new Set<string>(), onSelect: () => {} };
    const tomorrow = ev({ id: 'next', date: '2026-10-15' });
    const shown = (events: ChCalEvent[]) => (
      <LazyMotion features={domMax}>
        <AgendaView events={events} {...props} />
      </LazyMotion>
    );
    const { container, rerender } = render(shown([...two, tomorrow]));
    rerender(shown(two));
    const gone = day(container, 'Tomorrow');
    expect(!gone || gone.style.display === 'none').toBe(true);
  });
});

describe('the Now tag', () => {
  it('opening a day on the iPhone, stands clear of the date at any text size', () => {
    const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/calendar.css'), 'utf8');
    expect(css).toMatch(/\.ch-calm \.ch-ag__now:first-child \{ margin-top: calc\(var\(--ch-space-1_5\) \+ 7 \* var\(--ch-type-k\)\); \}/);
  });

  it('opening a day on the desktop, stands whole inside the day’s card, which clips what leaves it', () => {
    const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/calendar.css'), 'utf8');
    expect(css).toMatch(/\.ch-cal\[data-canopy\] \.ch-ag__now:first-child \{ margin-top: calc\(var\(--ch-space-1_5\) \+ 10 \* var\(--ch-type-k\)\); \}/);
  });
});
