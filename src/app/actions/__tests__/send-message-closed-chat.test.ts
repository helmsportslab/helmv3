/**
 * Item 40: a two person chat with someone no longer on the team is read only. Both send paths refuse before anything is
 * written, in words the sender can read.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const USER = '11111111-1111-4111-8111-111111111111';
const CONVERSATION = '33333333-3333-4333-8333-333333333333';

const world = vi.hoisted(() => ({ closed: [] as string[], inserts: [] as string[] }));
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), updateTag: vi.fn() }));
vi.mock('next/server', () => ({ after: vi.fn() }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(), logServerEvent: vi.fn(), logServerException: vi.fn() }));
vi.mock('@/lib/admin/rls-denial', () => ({ maybeCaptureRlsDenial: vi.fn() }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: unknown, _m: unknown, fn: unknown) => fn }));
vi.mock('@/lib/notifications/golf-message-fanout', () => ({ notifyGolfMessageRecipients: vi.fn() }));
vi.mock('@/lib/golf/departed', async (orig) => ({ ...(await orig<Record<string, unknown>>()), chatIsClosed: vi.fn(async () => world.closed.length > 0) }));

const chain = (table: string) => {
  const c = {
    select: () => c,
    eq: () => c,
    insert: () => (world.inserts.push(table), c),
    update: () => c,
    single: async () => ({ data: { id: 'x' }, error: null }),
    maybeSingle: async () => ({ data: null, error: null }),
    then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok),
  };
  return c;
};
const client = { auth: { getUser: async () => ({ data: { user: { id: USER } } }) }, from: chain, storage: { from: () => ({ remove: vi.fn() }) } };
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => client }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => client }));

import { sendGolfMessage } from '@/app/actions/messages';
import { sendGolfMessageWithAttachments } from '@/app/golf/actions/message-attachments';

const WORDS = 'Replies are off: you no longer share a team.';

beforeEach(() => {
  world.closed = [CONVERSATION];
  world.inserts = [];
});

describe('a closed two person chat', () => {
  it('refuses a text', async () => {
    const res = await sendGolfMessage(CONVERSATION, 'Still there?');
    expect(res).toMatchObject({ success: false, error: WORDS });
    expect(world.inserts).not.toContain('golf_messages');
  });
  it('refuses a file', async () => {
    const res = await sendGolfMessageWithAttachments(CONVERSATION, 'Card', [{ fileName: 'c.jpg', fileType: 'image', mimeType: 'image/jpeg', fileSize: 1, storagePath: 'golf/c.jpg' }]);
    expect(res).toMatchObject({ success: false, sendOutcome: 'refused', error: WORDS });
    expect(world.inserts).toEqual([]);
  });
  it('an open chat sends as before', async () => {
    world.closed = [];
    await sendGolfMessage(CONVERSATION, 'See you');
    expect(world.inserts).toContain('golf_messages');
  });
});
