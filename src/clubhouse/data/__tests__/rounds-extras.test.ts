import { beforeEach, describe, expect, it, vi } from 'vitest';

type Answer = { data: unknown[] | null; error: { message: string } | null };
const answers: Record<string, Answer> = {};
const calls: Array<{ table: string; eq: unknown[][] }> = [];
const logged: string[] = [];

vi.mock('server-only', () => ({}));
vi.mock('../../lib/track-server', () => ({ chLogServer: (_: string, what: string) => void logged.push(what) }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from(table: string) {
      const call = { table, eq: [] as unknown[][] };
      calls.push(call);
      const q: Record<string, unknown> = {};
      for (const k of ['select', 'not', 'order']) q[k] = () => q;
      q.eq = (...a: unknown[]) => (call.eq.push(a), q);
      q.range = async () => answers[table];
      return q;
    },
  }),
}));

import { loadRoundsExtras } from '../rounds-extras';

const down: Answer = { data: null, error: { message: 'down' } };
const counts = { round_id: 'r1', eagles: 0, birdies: 3, pars: 12, bogeys: 3, double_bogeys: 0, triple_plus: 0 };

beforeEach(() => {
  calls.length = 0;
  logged.length = 0;
  answers.golf_round_stats_cache = { data: [counts], error: null };
  answers.golf_rounds = { data: [{ id: 'r1', qualifier_round_number: 2, qualifier: { name: ' Fall qualifying ' } }, { id: 'r2', qualifier_round_number: null, qualifier: { name: 'Spring qualifying' } }], error: null };
  answers.golf_tournament_player_rounds = { data: [{ round_id: 'r1', tround: { round_number: 1, t: { name: 'Winter Classic' } } }], error: null };
});

describe('what the Rounds page reads beside its list', () => {
  it('asks for the player’s own rows in every read', async () => {
    await loadRoundsExtras('p1');
    expect(calls.map((c) => c.table).sort()).toEqual(['golf_round_stats_cache', 'golf_rounds', 'golf_tournament_player_rounds']);
    for (const c of calls) expect(c.eq).toContainEqual(['player_id', 'p1']);
    expect(calls.find((c) => c.table === 'golf_rounds')!.eq).toContainEqual(['is_test', false]);
  });

  it('names a round by its tournament before its qualifier', async () => {
    const x = await loadRoundsExtras('p1');
    expect(x.events).toEqual({ r1: { name: 'Winter Classic', round: 1 }, r2: { name: 'Spring qualifying', round: null } });
    expect(x.holes?.r1).toMatchObject({ birdies: 3, pars: 12, bogeys: 3 });
  });

  it('lets each read fail alone', async () => {
    answers.golf_round_stats_cache = down;
    let x = await loadRoundsExtras('p1');
    expect(x.holes).toBeNull();
    expect(x.events?.r1?.name).toBe('Winter Classic');
    expect(logged).toEqual(['hole-counts']);

    answers.golf_tournament_player_rounds = down;
    x = await loadRoundsExtras('p1');
    expect(x.events?.r1).toEqual({ name: 'Fall qualifying', round: 2 });

    answers.golf_rounds = down;
    expect((await loadRoundsExtras('p1')).events).toBeNull();
  });
});
