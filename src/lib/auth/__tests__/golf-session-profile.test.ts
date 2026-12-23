import { beforeEach, describe, expect, it, vi } from 'vitest';

/** A failed profile read used to come back as `role: null`, the same as an account with no profile (every-page-41). */
type Outcome = { data: unknown; error: unknown };
const queues: Record<string, Outcome[]> = {};
const reads: string[] = [];
const ok = (data: unknown): Outcome => ({ data, error: null });
const fails: Outcome = { data: null, error: { message: 'connection reset', code: '08006' } };

vi.mock('react', async (original) => ({ ...(await original<typeof import('react')>()), cache: <T,>(fn: T) => fn }));
vi.mock('@/lib/auth/resilient-get-user', () => ({ getUserResilient: async () => ({ user: { id: 'u1' }, degraded: false }) }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from: (table: string) => {
      const chain = {
        select: () => chain,
        eq: () => chain,
        maybeSingle: async () => {
          reads.push(table);
          const q = queues[table] ?? [];
          return (q.length > 1 ? q.shift() : q[0]) ?? ok(null);
        },
      };
      return chain;
    },
  }),
}));

import { getGolfSessionProfile } from '../session';

beforeEach(() => {
  reads.length = 0;
  for (const k of Object.keys(queues)) delete queues[k];
});

describe('getGolfSessionProfile when a read fails', () => {
  it('asks the failed one again and uses the second answer', async () => {
    queues.golf_coaches = [fails, ok({ id: 'c1' })];
    expect(await getGolfSessionProfile()).toMatchObject({ role: 'coach', coach: { id: 'c1' } });
    expect(reads).toEqual(['golf_coaches', 'golf_players', 'golf_coaches']);
  });

  it('throws when it still cannot tell, instead of saying there is no profile', async () => {
    queues.golf_players = [fails];
    await expect(getGolfSessionProfile()).rejects.toMatchObject({ name: 'ProfileReadError' });
  });

  it('a profile in hand is enough: the other read failing changes nothing', async () => {
    queues.golf_coaches = [fails];
    queues.golf_players = [ok({ id: 'p1' })];
    expect(await getGolfSessionProfile()).toMatchObject({ role: 'player' });
    expect(reads).toHaveLength(2);
  });

  it('an account with no golf profile still reads as none', async () => {
    expect(await getGolfSessionProfile()).toEqual({ userId: 'u1', role: null, coach: null, player: null });
  });
});
