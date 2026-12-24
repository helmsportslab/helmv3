import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * messages-11: a person added to a group starts from now, unless the coach shares the last 25 messages.
 * messages-16: nobody is taken out of the Team Channel by hand; it follows the roster.
 */
const COACH = '11111111-1111-4111-8111-111111111111';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), updateTag: vi.fn() }));
vi.mock('next/server', () => ({ after: vi.fn() }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(), logServerEvent: vi.fn(), logServerException: vi.fn() }));
vi.mock('@/lib/golf/after-message-delete', () => ({ removeFilesAfterDelete: vi.fn() }));
vi.mock('@/lib/admin/rls-denial', () => ({ maybeCaptureRlsDenial: vi.fn() }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_name: unknown, _meta: unknown, fn: unknown) => fn }));
vi.mock('@/lib/notifications/golf-message-fanout', () => ({ notifyGolfMessageRecipients: vi.fn() }));
vi.mock('@/lib/validation/server-action-validator', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/validation/server-action-validator')>()),
  logSecurityEvent: vi.fn(async () => {}),
}));

type Answer = { data: unknown; error: { code?: string; message?: string } | null };
const db = vi.hoisted(() => ({
  channel: false,
  hasSeesFrom: true,
  messages: { data: [], error: null } as Answer,
  inserts: [] as Record<string, unknown>[],
  deletes: 0,
  limits: [] as number[],
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: COACH } } }) },
    from(table: string) {
      let fields = '';
      let op = 'select';
      const answer = (): Answer => {
        if (table === 'golf_conversations') return { data: { id: 'g1', team_id: 't1', created_by: COACH, is_team_chat: true, is_team_channel: db.channel }, error: null };
        if (table === 'golf_messages') return db.messages;
        if (table === 'golf_conversation_participants' && op === 'select' && fields.includes('sees_from') && !db.hasSeesFrom) return { data: null, error: { code: '42703', message: 'column golf_conversation_participants.sees_from does not exist' } };
        return { data: [], error: null };
      };
      const chain = {
        select(value = '*') {
          fields = value;
          return chain;
        },
        eq: () => chain,
        order: () => chain,
        limit(n: number) {
          db.limits.push(n);
          return chain;
        },
        insert(row: Record<string, unknown>) {
          op = 'insert';
          db.inserts.push(row);
          return chain;
        },
        delete() {
          op = 'delete';
          db.deletes += 1;
          return chain;
        },
        maybeSingle: async () => answer(),
        then: (resolve: (value: unknown) => unknown) => Promise.resolve(answer()).then(resolve),
      };
      return chain;
    },
  }),
}));

import { addGolfGroupMember, getGolfGroupAddCandidates, removeGolfGroupMember } from '../messages';

beforeEach(() => {
  db.channel = false;
  db.hasSeesFrom = true;
  db.messages = { data: [], error: null };
  db.inserts = [];
  db.deletes = 0;
  db.limits = [];
});

describe('adding a person to a group', () => {
  it('leaves the start to the database, which sets it to now', async () => {
    expect(await addGolfGroupMember('g1', 'nora')).toEqual({ success: true });
    expect(db.inserts).toEqual([{ conversation_id: 'g1', user_id: 'nora' }]);
  });

  it('starts at the oldest of the last 25 when the coach shares them', async () => {
    db.messages = { data: [{ created_at: '2026-12-20T10:00:00.000002+00:00' }, { created_at: '2026-12-19T10:00:00.000001+00:00' }], error: null };
    expect(await addGolfGroupMember('g1', 'nora', { shareLast: true })).toEqual({ success: true });
    expect(db.limits).toEqual([25]);
    expect(db.inserts).toEqual([{ conversation_id: 'g1', user_id: 'nora', sees_from: '2026-12-19T10:00:00.000001+00:00' }]);
  });

  it('adds nobody when the messages to share can’t be read, rather than sharing less than asked', async () => {
    db.messages = { data: null, error: { code: '57014', message: 'canceling statement due to statement timeout' } };
    expect(await addGolfGroupMember('g1', 'nora', { shareLast: true })).toHaveProperty('error');
    expect(db.inserts).toEqual([]);
  });

  it('offers the choice only where the database can keep it', async () => {
    expect(await getGolfGroupAddCandidates('g1')).toEqual({ candidates: [], mayShareLast: true });
    db.hasSeesFrom = false;
    expect(await getGolfGroupAddCandidates('g1')).toEqual({ candidates: [], mayShareLast: false });
  });
});

describe('removing a person', () => {
  it('works in a group the coach made', async () => {
    expect(await removeGolfGroupMember('g1', 'nora')).toEqual({ success: true });
    expect(db.deletes).toBe(1);
  });

  it('is refused in the Team Channel', async () => {
    db.channel = true;
    expect(await removeGolfGroupMember('g1', 'nora')).toEqual({ error: expect.stringContaining('Team Channel') });
    expect(db.deletes).toBe(0);
  });
});
