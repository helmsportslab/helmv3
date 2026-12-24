import { describe, expect, it } from 'vitest';
import { openEvents } from '../event-order';

const ev = (id: string, startDate: string, endDate: string, show = 'upcoming', status = 'upcoming') => ({ id, startDate, endDate, show, status });
const ids = (l: Array<{ id: string }>) => l.map((e) => e.id);

describe('openEvents (TRN-C36)', () => {
  it('makes next week’s event the next one when last month’s was never closed', () => {
    const o = openEvents([ev('old', '2026-09-20', '2026-09-22', 'needs_closing', 'live'), ev('next', '2026-10-28', '2026-10-30')], '2026-10-21');
    expect(ids(o.coming)).toEqual(['next']);
    expect(ids(o.toClose)).toEqual(['old']);
  });

  it('puts the one being played or on today before the rest, whatever its date', () => {
    const o = openEvents([ev('soon', '2026-10-21', '2026-10-23'), ev('live', '2026-10-21', '2026-10-22', 'live', 'live')], '2026-10-21');
    expect(ids(o.coming)).toEqual(['live', 'soon']);
  });

  it('keeps an event with a day still to play, even when an earlier round is left open', () => {
    const o = openEvents([ev('mid', '2026-10-20', '2026-10-21', 'needs_closing', 'live')], '2026-10-21');
    expect(ids(o.coming)).toEqual(['mid']);
    expect(o.toClose).toEqual([]);
  });

  it('leaves completed events out of both, and lists the newest to close first', () => {
    const o = openEvents([ev('a', '2026-09-01', '2026-09-02'), ev('b', '2026-10-01', '2026-10-02'), ev('done', '2026-10-05', '2026-10-06', 'final', 'complete')], '2026-10-21');
    expect(ids(o.toClose)).toEqual(['b', 'a']);
  });
});
