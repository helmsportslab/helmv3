import { beforeEach, describe, expect, it, vi } from 'vitest';

/** messages-03: a block list that can't be read is a failure, never "you blocked nobody". */

const db = vi.hoisted(() => ({
  user: { id: 'me' } as { id: string } | null,
  answers: {} as Record<string, { data: unknown; error: unknown }>,
}));
vi.mock('next/server', () => ({ after: (fn: () => unknown) => void fn() }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => undefined) }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: string, _m: unknown, fn: unknown) => fn }));
vi.mock('@/lib/admin/digest/transport', () => ({ sendOpsAlert: vi.fn() }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: async () => ({ data: { user: db.user } }) },
    from: (table: string) => {
      const q = { select: () => q, eq: () => q, not: () => q, then: (ok: (a: unknown) => unknown) => Promise.resolve(db.answers[table]).then(ok) };
      return q;
    },
  })),
}));

import { getGolfMessageSafety } from '../message-safety';

const FAILED = { data: null, error: { code: '57014', message: 'canceling statement due to statement timeout' } };

describe('getGolfMessageSafety', () => {
  beforeEach(() => {
    db.user = { id: 'me' };
    db.answers = {
      golf_user_blocks: { data: [{ blocked_id: 'eli' }], error: null },
      golf_content_reports: { data: [{ message_id: 'm9' }], error: null },
    };
  });

  it('answers both lists', async () => {
    expect(await getGolfMessageSafety()).toEqual({ success: true, available: true, blockedUserIds: ['eli'], reportedMessageIds: ['m9'] });
  });

  it.each(['golf_user_blocks', 'golf_content_reports'])('fails when %s can’t be read', async (table) => {
    db.answers[table] = FAILED;
    expect(await getGolfMessageSafety()).toMatchObject({ success: false });
  });

  it('fails when nobody is signed in', async () => {
    db.user = null;
    expect(await getGolfMessageSafety()).toMatchObject({ success: false });
  });

  it('is "not available", not a failure, before the tables exist', async () => {
    db.answers.golf_user_blocks = { data: null, error: { code: 'PGRST205', message: 'Could not find the table' } };
    expect(await getGolfMessageSafety()).toEqual({ success: true, available: false, blockedUserIds: [], reportedMessageIds: [] });
  });
});
