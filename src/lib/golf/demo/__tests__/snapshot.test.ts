import { describe, expect, it } from 'vitest';

import { visibleToCoach } from '../snapshot';

type Tables = Parameters<typeof visibleToCoach>[0];

const tables = (over: Partial<Tables>): Tables =>
  new Proxy(over as Tables, { get: (t, k: keyof Tables) => t[k] ?? [] });

describe('visibleToCoach', () => {
  it('leaves out what was set aside, and keeps the rest', () => {
    const seen = visibleToCoach({
      ...tables({}),
      golf_team_members: [
        { player_id: 'here', status: 'active' },
        { player_id: 'gone', status: 'inactive' },
      ],
      golf_players: [{ id: 'here' }, { id: 'gone' }],
      golf_rounds: [
        { id: 'r1', player_id: 'here', is_test: false },
        { id: 'r2', player_id: 'gone', is_test: false },
        { id: 'r3', player_id: 'here', is_test: true },
      ],
      golf_holes: [{ round_id: 'r1' }, { round_id: 'r2' }],
      golf_shots: [{ round_id: 'r1' }, { round_id: 'r3' }],
      golf_events: [{ id: 'e1' }, { id: 'e2', is_test: true }],
      golf_qualifiers: [{ id: 'q1', is_test: true }],
      golf_tasks: [{ id: 't1', is_test: true }],
      golf_announcements: [{ id: 'a1' }],
      golf_messages: [{ id: 'm1' }, { id: 'm2', is_deleted: true }, { id: 'm3', is_test: true }],
    });
    expect(seen.golf_players).toEqual([{ id: 'here' }]);
    expect(seen.golf_rounds.map((r) => r.id)).toEqual(['r1']);
    expect(seen.golf_holes).toEqual([{ round_id: 'r1' }]);
    expect(seen.golf_shots).toEqual([{ round_id: 'r1' }]);
    // Screens show `is_test` events and messages, so the check still sees them.
    expect(seen.golf_events).toEqual([{ id: 'e1' }, { id: 'e2', is_test: true }]);
    expect(seen.golf_qualifiers).toEqual([]);
    expect(seen.golf_tasks).toEqual([]);
    expect(seen.golf_announcements).toEqual([{ id: 'a1' }]);
    expect(seen.golf_messages).toEqual([{ id: 'm1' }, { id: 'm3', is_test: true }]);
  });
});
