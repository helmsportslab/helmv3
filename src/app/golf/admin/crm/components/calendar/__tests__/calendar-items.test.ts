import { describe, expect, it } from 'vitest';
import type { Coach } from '../../../crm-config';
import { columnsOf, dayKey, hoursFor, plansByDay, shortTitle, type CRMEvent } from '../calendar-items';

const at = (h: number, m = 0, day = 21) => new Date(2026, 11, day, h, m).toISOString();
const event = (id: string, from: string, to: string, over: Partial<CRMEvent> = {}) => ({ id, start_time: from, end_time: to, all_day: false, ...over }) as CRMEvent;

describe('calendar', () => {
  it('puts follow-ups on their day, but not for coaches who are closed', () => {
    const coach = (id: string, status: string) => ({ id, status, next_follow_up_at: at(9) }) as Coach;
    const day = plansByDay([event('late', at(15), at(16)), event('early', at(8), at(9))], [coach('open', 'contacted'), coach('won', 'won')]).get(dayKey(new Date(2026, 11, 21)))!;
    expect(day.events.map((e) => e.id)).toEqual(['early', 'late']);
    expect(day.followUps.map((c) => c.id)).toEqual(['open']);
  });
  it('stretches the hours so no event falls outside', () => {
    expect([hoursFor([])[0], hoursFor([]).at(-1)]).toEqual([7, 20]);
    const hours = hoursFor([event('dawn', at(5, 30), at(6)), event('night', at(21), at(22))]);
    expect([hours[0], hours.at(-1)]).toEqual([5, 21]);
    expect(hoursFor([event('past midnight', at(22), at(1, 0, 22))]).at(-1)).toBe(23);
  });
  it('stands overlapping events side by side, and gives the rest the full width', () => {
    const columns = columnsOf([event('a', at(9), at(10)), event('b', at(9, 30), at(11)), event('c', at(10), at(10, 30)), event('d', at(12), at(13))]);
    expect(columns.get('a')).toEqual({ column: 0, of: 2 });
    expect(columns.get('b')).toEqual({ column: 1, of: 2 });
    expect(columns.get('c')).toEqual({ column: 0, of: 2 });
    expect(columns.get('d')).toEqual({ column: 0, of: 1 });
  });
  it('drops from a short title what its colour already says', () => {
    expect(['Demo with Pat Lee', 'Call: Pat Lee', 'Demo — Stanford', 'Democracy panel', 'Meeting'].map(shortTitle)).toEqual(['Pat Lee', 'Pat Lee', 'Stanford', 'Democracy panel', 'Meeting']);
  });
});
