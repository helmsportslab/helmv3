import { beforeEach, describe, expect, it, vi } from 'vitest';

/** Saving a template (PRAC-C13): its minutes are the plan's own, worked out here, and a body that can't be read is never stored. */
const inserted: Array<Record<string, unknown>> = [];
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from: () => ({ insert: (row: Record<string, unknown>) => (inserted.push(row), { select: () => ({ single: async () => ({ data: { id: 't9' }, error: null }) }) }) }),
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } }, error: null }) },
  }),
}));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: string, _o: unknown, fn: unknown) => fn }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(), logServerEvent: vi.fn() }));

import { savePracticeTemplate } from '../practice-library';

const block = (id: string, len: number) => ({ id, kind: 'team', title: id, len, coach: null, note: '', place: 'Range', drill: null });
const body = { v: 2, focus: '', notes: '', place: 'Lakeside', arrivalBufferMin: 15, bring: [], players: [], groups: [], variants: { main: { blocks: [block('a', 25), block('b', 40)] }, rain: null } };
const save = (over: Record<string, unknown>) => savePracticeTemplate({ teamId: 't1', name: 'Short game', kind: 'session', body, ...over } as never);

beforeEach(() => void (inserted.length = 0));

describe('savePracticeTemplate', () => {
  it('stores the minutes the body adds up to, whatever was sent', async () => {
    expect(await save({ minutes: 999 })).toEqual({ success: true, id: 't9' });
    expect(inserted[0]).toMatchObject({ minutes: 65, name: 'Short game', team_id: 't1', kind: 'session', created_by: 'u1' });
  });
  it('refuses a body it can’t read, and one with no name, and stores nothing', async () => {
    expect((await save({ body: { v: 1, blocks: [] } })).success).toBe(false);
    expect((await save({ name: '   ' })).success).toBe(false);
    expect(inserted).toEqual([]);
  });
});
