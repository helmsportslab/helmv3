import { readFileSync } from 'node:fs';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn(), hapticScrub: vi.fn() }));

import type { ChCalEvent, ChCalType } from '../model';
import { MonthGrid } from '../month';

afterEach(cleanup);

const ev = (type: ChCalType, date: string, i = 0): ChCalEvent =>
  ({ id: `${type}-${date}-${i}`, type, title: type, date, start: 9 + i, end: 10 + i, allDay: false, people: [], rsvp: {}, cancelled: false, span: null }) as unknown as ChCalEvent;
const month = (events: ChCalEvent[]) => render(<MonthGrid anchor="2026-10-14" events={events} now={{ date: '2026-10-14', hour: 9 }} onPick={() => {}} onStep={() => true} onMonth={() => {}} />).container;
const dots = (c: HTMLElement, date: string) => [...c.querySelectorAll(`[data-day="${date}"] button i`)].map((i) => i.className);

describe('CAL-C69 the phone’s month marks a day in the week’s colors', () => {
  it('a practice, a meeting and travel are three dots, each its own', () => {
    const c = month([ev('practice', '2026-10-15'), ev('travel', '2026-10-15', 1), ev('meeting', '2026-10-15', 2), ev('practice', '2026-10-15', 3)]);
    expect(dots(c, '2026-10-15')).toEqual(['ch-dot-practice', 'ch-dot-meeting', 'ch-dot-travel']);
  });

  it('a competition comes first, and never more than three', () => {
    const c = month([ev('practice', '2026-10-16'), ev('travel', '2026-10-16', 1), ev('meeting', '2026-10-16', 2), ev('tournament', '2026-10-16', 3), ev('qualifier', '2026-10-16', 4)]);
    expect(dots(c, '2026-10-16')).toEqual(['ch-dot-tournament is-major', 'ch-dot-practice', 'ch-dot-meeting']);
  });

  it('the key names every dot, travel too', () => {
    expect(month([]).querySelector('.ch-calm-month__lg')!.textContent).toBe('CompetitionPracticeMeetingTravel');
  });

  it('the dots keep their type’s color: the month sets a size, never a fill of its own', () => {
    const css = readFileSync('src/clubhouse/styles/calendar.css', 'utf8');
    const body = css.match(/\.ch-calm-month__c i,\s*\.ch-calm-month__lg i \{([^}]*)\}/)![1]!;
    expect(body).not.toMatch(/background/);
  });
});

describe('the round form (CAL-C68, CAL-C67)', () => {
  const css = readFileSync('src/clubhouse/styles/calendar.css', 'utf8');
  const rule = (sel: string) => css.match(new RegExp(`\\n${sel.replace(/[.>]/g, '\\$&')} \\{([^}]*)\\}`))?.[1] ?? '';
  it('the banner’s button stands under its words at every width', () => {
    expect(rule('.ch-red__banner')).toMatch(/grid-template-columns: 32px minmax\(0, 1fr\);/);
    expect(rule('.ch-red__banner > .ch-btn')).toMatch(/grid-column: 2/);
  });
  it('no field can push its column past the card', () => {
    expect(rule('.ch-red__fields')).toMatch(/grid-template-columns: minmax\(0, 1fr\);/);
  });
});
