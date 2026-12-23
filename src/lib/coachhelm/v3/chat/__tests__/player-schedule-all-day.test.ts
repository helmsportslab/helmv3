/**
 * A player's CoachHelm finds an event to reply to through this read, so an all-day event has to stay in it until its day ends in the
 * team's zone. It is stored at 00:00 UTC on its date: a read that looks back 24 hours loses it at 7 PM Eastern on the day itself.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { myUpcomingEvents } from '@/lib/coachhelm/v3/chat/player-reads';
import type { CoachChatContext } from '@/lib/coachhelm/v3/chat/context';

type Row = { id: string; start_time: string; all_day: boolean };

/** A Supabase double that keeps the start-time bounds it is given, as the database does. */
function sbWith(rows: Row[]) {
  const from = () => {
    let kept = rows.map((r) => ({ title: r.id, event_type: 'other', end_time: null, location: null, requires_rsvp: false, rsvp_deadline: null, status: 'confirmed', ...r }));
    const chain = {
      select: () => chain,
      eq: () => chain,
      neq: () => chain,
      gte: (_: string, at: string) => ((kept = kept.filter((r) => Date.parse(r.start_time) >= Date.parse(at))), chain),
      lte: (_: string, at: string) => ((kept = kept.filter((r) => Date.parse(r.start_time) <= Date.parse(at))), chain),
      // The one `or` this read sends: all-day events from a date, timed ones from an instant.
      or: (filter: string) => {
        const [allDayFrom = '', timedFrom = ''] = [...filter.matchAll(/start_time\.gte\.([^)]+)\)/g)].map((m) => m[1]!);
        kept = kept.filter((r) => Date.parse(r.start_time) >= Date.parse(r.all_day ? allDayFrom : timedFrom));
        return chain;
      },
      order: () => ((kept = [...kept].sort((a, b) => Date.parse(a.start_time) - Date.parse(b.start_time))), chain),
      limit: (n: number) => Promise.resolve({ data: kept.slice(0, n), error: null }),
    };
    return chain;
  };
  return { from } as never;
}

const ctx = (timezone: string): CoachChatContext => ({ coach_id: '', user_id: 'u1', team_id: 't1', team_name: 'Finley', timezone, roster: [] });
const rows: Row[] = [
  { id: 'today', start_time: '2026-12-14T00:00:00Z', all_day: true },
  { id: 'yesterday', start_time: '2026-12-13T00:00:00Z', all_day: true },
];

async function idsAt(now: string, timezone: string) {
  vi.setSystemTime(Date.parse(now));
  const res = await myUpcomingEvents(sbWith(rows), ctx(timezone), 'p1', { days_ahead: 7 });
  return (res.detail as { events: { event_id: string }[] }).events.map((e) => e.event_id);
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('a player’s schedule read, all-day events', () => {
  it('keeps today’s at 8:30 PM Eastern, and leaves yesterday’s out', async () => {
    expect(await idsAt('2026-12-15T01:30:00Z', 'America/New_York')).toEqual(['today']);
  });

  it('drops it at midnight in the team’s zone', async () => {
    expect(await idsAt('2026-12-15T05:01:00Z', 'America/New_York')).toEqual([]);
  });

  it('keeps it through a Hawaii evening', async () => {
    expect(await idsAt('2026-12-15T09:30:00Z', 'Pacific/Honolulu')).toEqual(['today']);
  });
});

describe('a player’s schedule read, a full week behind', () => {
  it('keeps the coming event when the 50 rows before it are all over', async () => {
    const over = Array.from({ length: 50 }, (_, n) => ({ id: `over-${n}`, start_time: `2026-12-13T${String(12 + (n % 8)).padStart(2, '0')}:00:00Z`, all_day: false }));
    vi.setSystemTime(Date.parse('2026-12-14T15:00:00Z'));
    const res = await myUpcomingEvents(sbWith([...over, { id: 'next', start_time: '2026-12-15T19:00:00Z', all_day: false }]), ctx('America/New_York'), 'p1', { days_ahead: 7 });
    expect((res.detail as { events: { event_id: string }[] }).events.map((e) => e.event_id)).toEqual(['next']);
  });
});
