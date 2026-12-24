import { beforeEach, describe, expect, it, vi } from 'vitest';

/** messages-08: reading a chat also reads the bell rows its messages left, the reader's own and that chat's only. */
const h = vi.hoisted(() => ({ writes: [] as Array<{ table: string; patch: Record<string, unknown>; where: Record<string, unknown> }>, bellError: null as { message: string } | null }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'me' } } }) },
    rpc: async () => ({ data: null, error: null }),
    from: (table: string) => {
      const where: Record<string, unknown> = {};
      const chain: Record<string, unknown> = {
        select: () => chain,
        eq: (k: string, v: unknown) => ((where[k] = v), chain),
        neq: () => chain,
        is: (k: string, v: unknown) => ((where[k] = v), chain),
        single: async () => ({ data: { id: 'seat' }, error: null }),
        maybeSingle: async () => ({ data: { id: 'seat' }, error: null }),
        update: (patch: Record<string, unknown>) => (h.writes.push({ table, patch, where }), chain),
        then: (done: (v: unknown) => void) => Promise.resolve({ data: null, error: table === 'golf_calendar_notifications' ? h.bellError : null }).then(done),
      };
      return chain;
    },
  }),
}));

import { markMessagesAsRead } from '../messages';

const chat = '11111111-1111-4111-8111-111111111111';
beforeEach(() => {
  h.writes.length = 0;
  h.bellError = null;
});

describe('markMessagesAsRead', () => {
  it('reads the chat’s own message alerts in the bell', async () => {
    await markMessagesAsRead({ conversationId: chat, sport: 'golf' });
    const bell = h.writes.filter((w) => w.table === 'golf_calendar_notifications');
    expect(bell).toHaveLength(1);
    expect(bell[0]!.patch).toEqual({ read_at: expect.any(String) });
    expect(bell[0]!.where).toEqual({ user_id: 'me', notification_type: 'message', action_url: `/golf/dashboard/messages?conversation=${chat}`, read_at: null });
  });

  it('a bell that can’t be written leaves the chat read', async () => {
    h.bellError = { message: 'nope' };
    await expect(markMessagesAsRead({ conversationId: chat, sport: 'golf' })).resolves.not.toThrow();
    expect(h.writes[0]!.patch).toHaveProperty('last_read_at');
  });

  it('baseball has no such rows', async () => {
    await markMessagesAsRead({ conversationId: chat, sport: 'baseball' });
    expect(h.writes.some((w) => w.table === 'golf_calendar_notifications')).toBe(false);
  });
});
