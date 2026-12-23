// =============================================================================
// src/app/golf/actions/__tests__/message-attachments-conversation-files.test.ts
//
// getGolfConversationFiles (D-48) lists a conversation's shared files for the
// phone's Details. Three things it must keep true:
//
//   1. Only a participant gets anything: the membership check runs first, and
//      a non-participant is refused before golf_message_attachments is read.
//   2. It returns metadata only. Storage paths and signed URLs never leave
//      this action (team-communications: attachments must not expose storage
//      paths broadly); opening a file signs it per message instead.
//   3. Files on deleted messages are left out.
//   4. It is HELD (D-61): it answers only where the Clubhouse UI is on for the
//      caller's role, and refuses before any read everywhere else.
// =============================================================================

import { describe, it, expect, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(async () => ({ data: { user: { id: 'u-1' } } as { user: { id: string } | null } })),
  membership: { data: { id: 'p-1' } as unknown, error: null as unknown },
  files: { data: [] as unknown[], error: null as unknown, count: undefined as number | undefined },
  ranges: [] as Array<[number, number]>,
  attachmentReads: 0,
  notFilters: [] as unknown[][],
  eqFilters: [] as unknown[][],
  logServerError: vi.fn(async () => undefined),
  clubhouse: true,
  ruleMissing: false,
  role: 'coach' as 'coach' | 'player' | 'dual-player' | null,
  isClubhouseFor: vi.fn((role: string | null | undefined) => (role === 'coach' || role === 'player') && mocks.clubhouse),
}));

vi.mock('next/server', () => ({ after: (fn: () => unknown) => void fn() }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: mocks.logServerError }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: string, _m: unknown, fn: unknown) => fn }));
vi.mock('@/lib/notifications/golf-message-fanout', () => ({ notifyGolfMessageRecipients: vi.fn() }));
vi.mock('@/clubhouse/gate', () => ({ isClubhouseFor: mocks.isClubhouseFor }));
// The session's real shape: the gate is given the dashboard layout's role (golf-dashboard-role.ts), which reads the
// profiles, not session.role. 'dual-player' is a coach row never onboarded beside an onboarded player profile:
// session.role says coach ("has a coach row"), the layout draws the player shell.
vi.mock('@/lib/auth/session', () => ({
  getGolfSessionProfile: vi.fn(async () => {
    const r = mocks.role;
    if (r === null) return { userId: 'u-1', role: null, coach: null, player: null };
    if (r === 'dual-player') return { userId: 'u-1', role: 'coach', coach: { onboarding_completed: false }, player: { onboarding_completed: true } };
    return { userId: 'u-1', role: r, coach: r === 'coach' ? { onboarding_completed: true } : null, player: r === 'player' ? { onboarding_completed: true } : null };
  }),
}));
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: mocks.getUser },
    from: vi.fn((table: string) => {
      if (table === 'golf_conversation_participants') {
        return { select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => mocks.membership }) }) }) };
      }
      if (table === 'golf_message_attachments') {
        mocks.attachmentReads += 1;
        let hides = false;
        const chain = {
          eq: (...args: unknown[]) => (mocks.eqFilters.push(args), (hides ||= args[0] === 'message.hidden_from_me'), chain),
          not: (...args: unknown[]) => (mocks.notFilters.push(args), chain),
          order: () => chain,
          range: async (from: number, to: number) => (
            mocks.ranges.push([from, to]),
            hides && mocks.ruleMissing ? { data: null, error: { code: '42703', message: 'column golf_messages_1.hidden_from_me does not exist' } } : mocks.files
          ),
        };
        return { select: () => chain };
      }
      throw new Error(`unexpected table ${table}`);
    }),
  })),
}));

import { __resetHiddenRuleForTests } from '@/lib/golf/hidden-messages';
import { getGolfConversationFiles } from '../message-attachments';

const row = (id: string, deleted: boolean | null) => ({
  id,
  message_id: `m-${id}`,
  file_name: `${id}.pdf`,
  mime_type: 'application/pdf',
  file_size: 48 * 1024,
  created_at: '2026-10-14T15:02:00Z',
  storage_path: `team/conv/${id}.pdf`,
  message: { conversation_id: 'c-1', sender_id: 'u-2', is_deleted: deleted },
});

describe('getGolfConversationFiles', () => {
  beforeEach(() => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: 'u-1' } } });
    mocks.membership = { data: { id: 'p-1' }, error: null };
    mocks.files = { data: [], error: null, count: undefined };
    mocks.ranges = [];
    mocks.attachmentReads = 0;
    mocks.notFilters = [];
    mocks.eqFilters = [];
    mocks.clubhouse = true;
    mocks.role = 'coach';
    mocks.isClubhouseFor.mockClear();
    mocks.logServerError.mockClear();
    __resetHiddenRuleForTests();
  });

  it('72302 is HELD: refuses before any read unless the Clubhouse UI is on for the caller', async () => {
    mocks.clubhouse = false;
    const res = await getGolfConversationFiles('c-1');
    expect(res).toEqual({ error: 'Not available' });
    expect(mocks.isClubhouseFor).toHaveBeenCalledWith('coach');
    expect(mocks.attachmentReads).toBe(0);
    mocks.clubhouse = true;
    mocks.role = null;
    expect(await getGolfConversationFiles('c-1')).toEqual({ error: 'Not available' });
    mocks.role = 'player';
    expect((await getGolfConversationFiles('c-1')).error).toBeUndefined();
  });

  it('asks the gate with the dashboard layout role, so a dual-profile user on the player shell gets files', async () => {
    mocks.role = 'dual-player';
    const res = await getGolfConversationFiles('c-1');
    expect(mocks.isClubhouseFor).toHaveBeenCalledWith('player');
    expect(mocks.isClubhouseFor).not.toHaveBeenCalledWith('coach');
    expect(res.error).toBeUndefined();
    // Fairway for that user (the gate says no) is still refused before any read.
    mocks.clubhouse = false;
    mocks.attachmentReads = 0;
    expect(await getGolfConversationFiles('c-1')).toEqual({ error: 'Not available' });
    expect(mocks.attachmentReads).toBe(0);
  });

  it('refuses someone who is not in the conversation, before reading any file', async () => {
    mocks.membership = { data: null, error: null };
    const res = await getGolfConversationFiles('c-1');
    expect(res.error).toMatch(/not a participant/i);
    expect(res.files).toBeUndefined();
    expect(mocks.attachmentReads).toBe(0);
  });

  it('reads only the conversation asked for, for a caller in more than one', async () => {
    await getGolfConversationFiles('c-A');
    expect(mocks.eqFilters.filter(([column]) => column !== 'message.hidden_from_me')).toEqual([['message.conversation_id', 'c-A']]);
  });

  it('refuses a signed-out caller', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null } });
    expect((await getGolfConversationFiles('c-1')).error).toBe('Unauthorized');
  });

  it('returns metadata only, newest first as read, without deleted messages', async () => {
    mocks.files = { data: [row('a', false), row('b', true), row('c', null)], error: null, count: 3 };
    const res = await getGolfConversationFiles('c-1');
    expect(res.files?.map((f) => f.id)).toEqual(['a', 'c']);
    expect(res.files?.[0]).toEqual({ id: 'a', messageId: 'm-a', fileName: 'a.pdf', mimeType: 'application/pdf', fileSize: 48 * 1024, sentAt: '2026-10-14T15:02:00Z', senderId: 'u-2' });
    expect(JSON.stringify(res)).not.toMatch(/storage|team\/conv|signed/i);
  });

  it('leaves deleted messages out in the query, so they take no slots under the cap', async () => {
    await getGolfConversationFiles('c-1');
    expect(mocks.notFilters).toEqual([['message.is_deleted', 'is', true]]);
  });

  it('reports a failed read as an error, and logs it', async () => {
    mocks.files = { data: [], error: { message: 'boom' }, count: undefined };
    const res = await getGolfConversationFiles('c-1');
    expect(res.error).toBe('Failed to load files');
    expect(mocks.logServerError).toHaveBeenCalled();
  });

  it('leaves out files on messages the reader hid, by the database rule', async () => {
    await getGolfConversationFiles('c-1');
    expect(mocks.eqFilters).toContainEqual(['message.hidden_from_me', false]);
    expect(mocks.attachmentReads).toBe(1);
  });

  it('lists the files as before on a database without the rule', async () => {
    mocks.ruleMissing = true;
    mocks.files = { data: [row('a', false)], error: null, count: 1 };
    const res = await getGolfConversationFiles('c-1');
    expect(res.files?.map((f) => f.id)).toEqual(['a']);
    expect(mocks.logServerError).not.toHaveBeenCalled();
    mocks.ruleMissing = false;
  });

  // Item 43: the list stopped at 100 with nothing saying there was more.
  it('answers a page of 100 with the total, and the next page from where it is asked', async () => {
    mocks.files = { data: [row('a', false)], error: null, count: 143 };
    expect((await getGolfConversationFiles('c-1')).total).toBe(143);
    await getGolfConversationFiles('c-1', 100);
    expect(mocks.ranges).toEqual([[0, 99], [100, 199]]);
  });
});
