/**
 * What the pulse hands CoachHelm Ask's home (Nick, 1 Jan 2027: more widgets, real data only): who moved, with the rounds the move was
 * worked out from, and the next team event with its replies. An event or a reply that did not read stays absent, never empty.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getProgramPulse } from '@/lib/coachhelm/v3/chat/program-pulse';
import type { CoachChatContext } from '@/lib/coachhelm/v3/chat/context';

type Answer = { data?: unknown; error?: unknown };
function sbWith(tables: Record<string, Answer>) {
  const from = (table: string) => {
    const chain: object = new Proxy({}, {
      get(_, key: string) {
        if (key === 'then') return (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null, count: null, ...tables[table] }).then(ok);
        return () => chain;
      },
    });
    return chain;
  };
  return { from } as never;
}

const player = (id: string, name: string) => ({ id, name, first_name: name.split(' ')[0]!, last_name: name.split(' ')[1]!, graduation_year: 2027 });
const ctx: CoachChatContext = { coach_id: 'c1', user_id: 'u1', team_id: 't1', team_name: 'Finley', timezone: 'America/New_York', roster: [player('p1', 'Jonah Okafor'), player('p2', 'Eli Brandt')] };

const six = (id: string, toPars: number[]) => toPars.map((toPar, i) => ({ player_id: id, round_date: `2026-09-${28 - i}`, score_to_par: toPar, holes_played: 18, total_score: 72 + toPar, front_nine: 36, back_nine: 36 + toPar, total_putts: 31 }));
const event = (id: string, over: Record<string, unknown> = {}) => ({ id, title: id, start_time: '2026-10-07T22:30:00Z', all_day: false, location: null, event_type: 'meeting', requires_rsvp: false, status: 'confirmed', ...over });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-05T15:00:00Z'));
});
afterEach(() => vi.useRealTimers());

describe('the movers', () => {
  it('are the biggest move first, with their six rounds oldest first', async () => {
    const { movers } = await getProgramPulse(sbWith({ golf_rounds: { data: [...six('p1', [5, 5, 5, 4, 4, 4]), ...six('p2', [0, 1, 2, 4, 5, 6])] } }), ctx);
    expect(movers!.map((m) => [m.name, m.delta, m.rounds])).toEqual([
      ['Eli Brandt', -4, [6, 5, 4, 2, 1, 0]],
      ['Jonah Okafor', 1, [4, 4, 4, 5, 5, 5]],
    ]);
  });
  it('are absent, not empty, when the rounds did not read', async () => {
    expect(await getProgramPulse(sbWith({ golf_rounds: { data: null, error: { message: 'down' } } }), ctx)).not.toHaveProperty('movers');
  });
});

describe('the next event', () => {
  it('skips a cancelled one and counts its own replies only', async () => {
    const p = await getProgramPulse(
      sbWith({
        golf_events: { data: [event('off', { status: 'cancelled' }), event('dinner', { requires_rsvp: true, location: 'Clubhouse' }), event('film', { requires_rsvp: true })] },
        golf_event_attendance: { data: [{ event_id: 'dinner', player_id: 'p1', status: 'accepted' }, { event_id: 'dinner', player_id: 'p2', status: 'pending' }, { event_id: 'film', player_id: 'p1', status: 'accepted' }] },
      }),
      ctx,
    );
    expect(p.next_event).toMatchObject({ id: 'dinner', location: 'Clubhouse', replies: { asked: 2, replied: 1, going: 1 } });
  });
  it('says nothing of replies when they did not read, and nothing of events when those did not', async () => {
    const noReplies = await getProgramPulse(sbWith({ golf_events: { data: [event('dinner', { requires_rsvp: true })] }, golf_event_attendance: { data: null, error: { message: 'down' } } }), ctx);
    expect(noReplies.next_event).not.toHaveProperty('replies');
    expect(await getProgramPulse(sbWith({ golf_events: { data: null, error: { message: 'down' } } }), ctx)).not.toHaveProperty('next_event');
  });
  it('is null, not absent, with nothing on the calendar', async () => {
    expect((await getProgramPulse(sbWith({}), ctx)).next_event).toBeNull();
  });
});
