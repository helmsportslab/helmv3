/**
 * REC-C4 with MSG-C6: a note is added on top of the prospect's old notes, and the whole text is saved. The language check
 * read all of it, so one old line it doesn't accept stopped every note after it. It reads what this save adds.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabase } from '@/test/fixtures/fake-supabase';
import { OBJECTIONABLE_LANGUAGE_MESSAGE } from '@/lib/moderation/word-filter';

vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn().mockResolvedValue(undefined) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/observability/supabase/observe-storage', () => ({ observeStorageResult: vi.fn() }));
vi.mock('@/lib/golf/dashboard-request-cache', () => ({ resolveCoachActiveTeamForRequest: vi.fn(async () => ({ status: 'ok', teamId: 'team-1' })) }));
const createClientMock = vi.fn();
vi.mock('@/lib/supabase/server', () => ({ createClient: () => createClientMock() }));

import { createRecruit, updateRecruit } from '../recruiting';

/** Written ROT13, as the list itself is (word-filter.test.ts). */
const rot13 = (s: string) => s.replace(/[a-z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 97 + 13) % 26) + 97));
const REFUSED = `Oct 1, 2026 · Dana: ${rot13('ergneqrq')} swing thought`;
const OLD = `${REFUSED}\n\nSep 1, 2026 · Dana: Strong with the putter`;
const NEW = 'Dec 2, 2026 · Dana: Saw them at the junior event';

function world(notes: string | null) {
  const row = {
    id: 'rec-1', team_id: 'team-1', first_name: 'Ellie', last_name: 'Morrow', hs_class: 2027, notes, status: 'watched',
    created_at: '2026-12-01T10:00:00.000Z', updated_at: '2026-12-01T10:00:00.000Z',
  };
  createClientMock.mockResolvedValue(
    createFakeSupabase({
      user: { id: 'user-1' },
      tables: { golf_coaches: [{ id: 'coach-1', user_id: 'user-1', organization_id: 'org-1' }], golf_recruits: [row] },
    }),
  );
  return row;
}

beforeEach(() => vi.clearAllMocks());

describe('the language check on a prospect’s notes', () => {
  it('an old line it doesn’t accept can’t stop a new note', async () => {
    const row = world(OLD);
    expect((await updateRecruit('rec-1', { notes: `${NEW}\n\n${OLD}` }, { was: { notes: OLD } })).success).toBe(true);
    expect(row.notes).toBe(`${NEW}\n\n${OLD}`);
    expect((await updateRecruit('rec-1', { notes: `${NEW} again\n\n${OLD}` })).success).toBe(true);
  });

  it('a new line it doesn’t accept is refused, whatever the page says was there before', async () => {
    for (const opts of [undefined, { was: { notes: null } }, { was: { notes: REFUSED } }]) {
      const row = world('Strong with the putter');
      const res = await updateRecruit('rec-1', { notes: `${REFUSED}\n\nStrong with the putter` }, opts);
      expect(res).toEqual({ success: false, error: OBJECTIONABLE_LANGUAGE_MESSAGE });
      expect(row.notes).toBe('Strong with the putter');
    }
  });

  it('another field is still checked, and so are the notes a prospect is added with', async () => {
    world(OLD);
    expect((await updateRecruit('rec-1', { hometown: rot13('ergneqrq') })).error).toBe(OBJECTIONABLE_LANGUAGE_MESSAGE);
    expect((await createRecruit({ first_name: 'Ellie', notes: REFUSED })).error).toBe(OBJECTIONABLE_LANGUAGE_MESSAGE);
  });
});
