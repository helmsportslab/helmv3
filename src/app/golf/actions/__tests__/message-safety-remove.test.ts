import { beforeEach, describe, expect, it, vi } from 'vitest';

/** messages-10: a coach's removal takes the message's files out of storage too, and a refused one takes nothing. */

const db = vi.hoisted(() => ({ error: null as null | { code: string; message: string } }));
const files = vi.hoisted(() => ({ removeFilesAfterDelete: vi.fn() }));
vi.mock('next/server', () => ({ after: (fn: () => unknown) => void fn() }));
vi.mock('@/lib/golf/after-message-delete', () => files);
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => undefined) }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: string, _m: unknown, fn: unknown) => fn }));
vi.mock('@/lib/admin/digest/transport', () => ({ sendOpsAlert: vi.fn() }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'coach' } } }) },
    rpc: async () => ({ data: null, error: db.error }),
  })),
}));

import { moderateDeleteGolfMessage } from '../message-safety';

const MESSAGE = '22222222-2222-4222-8222-222222222222';

describe('moderateDeleteGolfMessage and files', () => {
  beforeEach(() => {
    db.error = null;
    files.removeFilesAfterDelete.mockClear();
  });

  it('takes the files of the message it removed', async () => {
    expect(await moderateDeleteGolfMessage(MESSAGE)).toEqual({ success: true });
    expect(files.removeFilesAfterDelete).toHaveBeenCalledWith(MESSAGE);
  });

  it('takes nothing when the database refuses', async () => {
    db.error = { code: '42501', message: 'Only a coach of this team can remove messages' };
    expect(await moderateDeleteGolfMessage(MESSAGE)).toMatchObject({ success: false });
    expect(files.removeFilesAfterDelete).not.toHaveBeenCalled();
  });
});
