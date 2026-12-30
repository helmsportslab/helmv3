import { describe, expect, it, vi, beforeEach } from 'vitest';

/** Item 37: rename and hand over go through the database functions, and their refusals read as plain sentences. */

const rpc = vi.fn();
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(async () => ({ rpc, auth: { getUser: async () => ({ data: { user: { id: 'me' } } }) } })) }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: string, _o: unknown, fn: unknown) => fn }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => {}) }));

import { canManageGolfGroups, handOverGolfGroup, renameGolfGroup } from '../group-admin';

const id = '00000000-0000-4000-8000-000000000001';
const other = '00000000-0000-4000-8000-000000000002';

beforeEach(() => rpc.mockReset());

describe('group admin actions', () => {
  it('offers nothing until the database has the functions', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: 'PGRST202', message: 'not found' } });
    expect(await canManageGolfGroups()).toBe(false);
  });

  it('renames with the trimmed name', async () => {
    rpc.mockResolvedValue({ error: null });
    expect(await renameGolfGroup(id, '  Travel five ')).toEqual({ success: true });
    expect(rpc).toHaveBeenCalledWith('golf_rename_group', { p_conversation_id: id, p_title: 'Travel five' });
  });

  it('refuses a blank or over-long name before asking', async () => {
    for (const name of ['   ', 'x'.repeat(81)]) expect(await renameGolfGroup(id, name)).toEqual({ error: 'A group name is 1 to 80 characters.' });
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([
    ['golf_group_denied', 'Only a coach in this group can do that.'],
    ['golf_group_new_owner', 'Choose another coach who is in the group.'],
  ])('says %s plainly', async (hint, text) => {
    rpc.mockResolvedValue({ error: { code: '42501', message: 'raw', hint } });
    expect(await handOverGolfGroup(id, other)).toEqual({ error: text });
  });

  it('hands over', async () => {
    rpc.mockResolvedValue({ error: null });
    expect(await handOverGolfGroup(id, other)).toEqual({ success: true });
    expect(rpc).toHaveBeenCalledWith('golf_hand_over_group', { p_conversation_id: id, p_new_owner: other });
  });
});
