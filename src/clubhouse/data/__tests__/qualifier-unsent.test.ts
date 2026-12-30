import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChFakeHandle } from '../../__tests__/supabase-fake';

/** Rounds started for one qualifier and never sent in, for the coach's page of it (RND-C19). */
vi.mock('server-only', () => ({}));
const logServer = vi.hoisted(() => vi.fn());
vi.mock('../../lib/track-server', () => ({ chLogServer: logServer }));
const tables = vi.hoisted((): ChFakeHandle => ({ current: {} }));
vi.mock('@/lib/supabase/server', async () => (await import('../../__tests__/supabase-fake')).fakeServer(tables));

import { loadQualifierUnsent } from '../qualifier-unsent';

const NOW = new Date('2026-12-21T18:00:00Z');
const row = (id: string, over: Record<string, unknown> = {}) => ({
  id, player_id: 'p1', round_date: '2026-12-14', round_type: 'qualifier', course_name: 'Pines', qualifier_id: 'q1', qualifier_round_number: 2, holes_played: 18,
  updated_at: '2026-12-14T22:00:00Z', golf_holes: Array.from({ length: 18 }, (_, i) => ({ hole_number: i + 1, score: 4 })), ...over,
});
type Filters = Array<[string, unknown[]]>;
const has = (f: Filters, key: string, ...args: unknown[]) => f.some(([k, a]) => k === key && args.every((x, i) => a[i] === x));

let open: unknown[] = [];
let posted: { data?: unknown[]; error?: unknown } = { data: [] };
beforeEach(() => {
  logServer.mockClear();
  open = [row('r1')];
  posted = { data: [] };
  tables.current = {
    golf_rounds: (f: Filters) => (has(f, 'eq', 'status', 'in_progress') ? { data: open } : posted) as never,
    'rpc:golf_player_profiles': { data: [{ id: 'p1', first_name: 'Ann', last_name: 'Hill' }] },
  } as never;
});
const load = () => loadQualifierUnsent({ teamId: 't1', qualifierId: 'q1' }, NOW);

describe('loadQualifierUnsent', () => {
  it('lists a scored round from last week that was never posted, with who has it', async () => {
    expect(await load()).toEqual([expect.objectContaining({ id: 'r1', player: 'Ann Hill', qualifierRound: 2, course: 'Pines', scored: 18, holes: 18 })]);
  });

  it('leaves out a round whose number the player has posted since', async () => {
    posted = { data: [{ player_id: 'p1', qualifier_id: 'q1', qualifier_round_number: 2 }] };
    expect(await load()).toEqual([]);
  });

  it('leaves out a round with no score, and one saved in the last four hours', async () => {
    open = [row('r1', { golf_holes: [] }), row('r2', { updated_at: '2026-12-21T17:00:00Z' })];
    expect(await load()).toEqual([]);
  });

  it.each([
    ['the open rounds', () => (tables.current.golf_rounds = { error: { message: 'down' } } as never)],
    ['the posted rounds', () => (posted = { error: { message: 'down' } })],
    ['the names', () => (tables.current['rpc:golf_player_profiles'] = { error: { message: 'down' } } as never)],
  ])('a failed read of %s is null, never "none", and is logged', async (_, fail) => {
    fail();
    expect(await load()).toBeNull();
    expect(logServer).toHaveBeenCalled();
  });
});
