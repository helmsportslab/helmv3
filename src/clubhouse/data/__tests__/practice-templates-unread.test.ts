import { beforeEach, describe, expect, it, vi } from 'vitest';

/** A saved template that no longer opens stays on the list and says so (PRAC-C13). It used to vanish without a word. */
const rows = vi.hoisted(() => ({ list: [] as unknown[] }));
const logged = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ from: () => ({ select: () => ({ eq: () => ({ order: async () => ({ data: rows.list, error: null }) }) }) }) }) }));
vi.mock('../../lib/track-server', () => ({ chLogServer: logged }));

import { loadTemplates } from '../practice-library';

const body = { v: 2, focus: '', notes: '', place: '', arrivalBufferMin: 15, bring: [], players: [], groups: [], variants: { main: { blocks: [] }, rain: null } };
beforeEach(() => logged.mockClear());

describe('loadTemplates', () => {
  it('keeps a template that can’t be read, with no body, and reports it', async () => {
    rows.list = [{ id: 'a', name: 'Good', kind: 'session', minutes: 60, body }, { id: 'b', name: 'Old one', kind: 'session', minutes: 90, body: { v: 1 } }];
    const load = await loadTemplates('t1');
    if (load.status !== 'ready') throw new Error('not ready');
    expect(load.data.map((t) => [t.name, t.body !== null])).toEqual([['Good', true], ['Old one', false]]);
    expect(logged).toHaveBeenCalledTimes(1);
  });
});
