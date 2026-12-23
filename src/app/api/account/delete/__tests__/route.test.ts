// =============================================================================
// src/app/api/account/delete/__tests__/route.test.ts
//
// DELETE /api/account/delete, after App Store guideline 5.1.1(v) work
// (migration 20261213140000_account_delete_attribution_set_null):
//
//   1. Every account type deletes: the route makes ONE destructive call,
//      auth.admin.deleteUser, and never answers 409 "contact support" — a coach
//      with goals, qualifier selections, travel expenses, box score uploads or
//      any other former blocker gets 200. (The database side, that the cascade
//      really completes and keeps team rows, is proven by the pgTAP suite
//      supabase/tests/rls/account_delete_never_blocked.sql.)
//   2. Nothing is written before that call, so a refused delete leaves the
//      account whole and the person sees a retry message (500), never a
//      half-deleted account.
//   3. The shared demo accounts are refused with 403 before anything runs.
//   4. Engagement events are enumerated by the resolved baseball_coaches.id
//      before the delete and removed after it (the cascade SET NULLs coach_id).
//   5. Messages are never hand-deleted: both sender_id FKs cascade.
//   6. The person's profile photos (`avatars/<user id>/...`) are removed after
//      the delete.
//   7. Files the person sent in chats (`golf-attachments`) are removed BEFORE
//      the delete, because the rows that name them go with it. If that fails
//      the delete stops and says so. Team documents are never touched.
//   8. `warnings` carries labels only; the raw PostgREST / Storage message
//      behind each one goes to the server log, never to the client.
//
// Earlier versions of this file asserted the hand-written pre-delete nulling
// and the 409 "reassigned by an admin" answers. Those requirements are changed
// on purpose: the migration moves them into the database's own delete rules,
// and 5.1.1(v) does not allow a contact-support answer.
// =============================================================================

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const BASEBALL_COACH_ID = 'bcoach-1';
const USER_ID = 'user-1';
const ENGAGEMENT_IDS = ['ee-1', 'ee-2'];
const GOLF_DEMO_EMAIL = 'golf-demo@example.test';
const BASEBALL_DEMO_SEED_EMAIL = 'demo-coach@baseballhelmdemo.com';

const getUser = vi.fn();
const logServerError = vi.hoisted(() => vi.fn(async () => {}));
const observeAuthResult = vi.hoisted(() => vi.fn());
const observeStorageResult = vi.hoisted(() => vi.fn());

vi.mock('@/lib/server-error-logger', () => ({ logServerError }));
vi.mock('@/lib/observability/supabase/observe-auth', () => ({ observeAuthResult }));
vi.mock('@/lib/observability/supabase/observe-storage', () => ({ observeStorageResult }));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({ auth: { getUser } })),
}));

// Every admin call lands here in order, the auth delete and the rpc included,
// so tests can assert what ran and in which order.
type Call = {
  kind: 'read' | 'page' | 'insert' | 'update' | 'delete' | 'count' | 'auth.deleteUser' | 'rpc' | 'storage.list' | 'storage.remove';
  table?: string;
  bucket?: string;
  column?: string;
  value?: unknown;
  values?: unknown;
};
let calls: Call[] = [];
/** Rows each table "holds" for this user; a probe (count) or read would see them. */
let rowsByTable: Record<string, number> = {};
let authDeleteError: { message: string; status?: number; code?: string } | null = null;
type DbError = { message: string; code?: string } | null;
let engagementDeleteError: DbError = null;
let rpcError: DbError = null;
let avatarNames: string[] = [];
let avatarListError: DbError = null;
let avatarRemoveError: DbError = null;
/** Files this person sent in chats, as the attachment rows hold them. Each one's message is in the chat its path names. */
let chatFilePaths: string[] = [];
/** The chat a path's message is really in, where that isn't the one its path names. */
let chatOfPath: Record<string, string> = {};
/** Rows of other people's messages that name a file: null is a sender whose account is gone. */
let otherSendersFiles: Array<{ storage_path: string; sender_id: string | null }> = [];
let chatFileReadError: DbError = null;
/** The second read, of who else names these files. */
let chatFileOwnerReadError: DbError = null;
let chatFileRemoveError: DbError = null;
/** Golf teams this person coaches, their other coaches and their active players. Empty: not a golf coach. */
let golfTeams: { id: string; name: string; otherCoaches: number; players: number }[] = [];
let golfStaffError: DbError = null;
let noticeError: DbError = null;
const GOLF_COACH_ID = 'gcoach-1';

/** The reads behind the only-coach question: they answer from `golfTeams`, whatever order the filters come in. */
function makeGolfChain(table: string) {
  const f: { eqCoach?: unknown; neqCoach?: unknown; ids?: string[] } = {};
  const rows = () => {
    const teams = golfTeams.filter((t) => !f.ids || f.ids.includes(t.id));
    if (table === 'golf_teams') return teams.map(({ id, name }) => ({ id, name }));
    if (table === 'golf_team_members') return teams.flatMap((t) => Array.from({ length: t.players }, () => ({ team_id: t.id })));
    if (f.eqCoach === GOLF_COACH_ID) return teams.map((t) => ({ team_id: t.id }));
    return teams.flatMap((t) => Array.from({ length: t.otherCoaches }, (_, i) => ({ team_id: t.id, coach: { user_id: `${t.id}-coach-${i + 1}` } })));
  };
  const chain = {
    eq: (c: string, v: unknown) => {
      if (c === 'coach_id') f.eqCoach = v;
      if (c === 'team_id') f.ids = [v as string];
      return chain;
    },
    neq: () => chain,
    in: (_c: string, ids: string[]) => {
      f.ids = ids;
      return chain;
    },
    order: () => chain,
    limit: () => chain,
    maybeSingle: async () => ({ data: golfTeams.length ? { id: GOLF_COACH_ID } : null, error: null }),
    then: (resolve: (r: { data: unknown; error: DbError }) => unknown) =>
      resolve(table === 'golf_team_coach_staff' && golfStaffError ? { data: null, error: golfStaffError } : { data: rows(), error: null }),
  };
  return chain;
}
const GOLF_READS = new Set(['golf_coaches', 'golf_team_coach_staff', 'golf_teams', 'golf_team_members']);
/** Which removal the error above starts at: 0 is the first batch. */
let chatFileRemoveFailsFrom = 0;
/** Paths the "who else names it" read leaves out, as when a row goes between the two reads. */
let pathsTheSecondReadMisses: string[] = [];

function makeSelectChain(table: string, column?: string, value?: unknown) {
  const chain = {
    eq: (c: string, v: unknown) => makeSelectChain(table, c, v),
    in: (c: string, v: unknown) => makeSelectChain(table, c, v),
    order: () => chain,
    range: async () => {
      calls.push({ kind: 'page', table, column, value });
      if (table === 'baseball_player_engagement_events') {
        return { data: ENGAGEMENT_IDS.map((id) => ({ id })), error: null };
      }
      if (table === 'golf_message_attachments') {
        const mine = chatFilePaths.map((storage_path, i) => ({
          id: `att-${i}`,
          storage_path,
          golf_messages: { sender_id: USER_ID, conversation_id: chatOfPath[storage_path] ?? storage_path.split('/')[1]! },
        }));
        if (column === 'storage_path') {
          if (chatFileOwnerReadError) return { data: null, error: chatFileOwnerReadError };
          const others = otherSendersFiles.map(({ storage_path, sender_id }, i) => ({
            id: `other-${i}`,
            storage_path,
            golf_messages: { sender_id, conversation_id: storage_path.split('/')[1]! },
          }));
          return { data: [...mine, ...others].filter((row) => (value as string[]).includes(row.storage_path) && !pathsTheSecondReadMisses.includes(row.storage_path)), error: null };
        }
        if (chatFileReadError) return { data: null, error: chatFileReadError };
        return { data: column === 'golf_messages.sender_id' && value === USER_ID ? mine : [], error: null };
      }
      return { data: [], error: null };
    },
    maybeSingle: async () => {
      calls.push({ kind: 'read', table, column, value });
      if (table === 'baseball_coaches' && column === 'user_id' && value === USER_ID) {
        return { data: { id: BASEBALL_COACH_ID }, error: null };
      }
      return { data: null, error: null };
    },
    // A `head: true, count: 'exact'` probe awaits the builder directly.
    then: (resolve: (r: { count: number; error: null }) => unknown) => {
      calls.push({ kind: 'count', table, column, value });
      return resolve({ count: rowsByTable[table] ?? 0, error: null });
    },
  };
  return chain;
}

function makeTable(table: string) {
  return {
    select: () => (GOLF_READS.has(table) ? makeGolfChain(table) : makeSelectChain(table)),
    insert: async (values: unknown) => {
      calls.push({ kind: 'insert', table, values });
      return { error: table === 'notifications' ? noticeError : null };
    },
    update: () => ({
      eq: async (column: string, value: unknown) => {
        calls.push({ kind: 'update', table, column, value });
        return { error: null };
      },
    }),
    delete: () => ({
      eq: async (column: string, value: unknown) => {
        calls.push({ kind: 'delete', table, column, value });
        return { error: null };
      },
      in: async (column: string, values: unknown) => {
        calls.push({ kind: 'delete', table, column, values });
        return { error: table === 'baseball_player_engagement_events' ? engagementDeleteError : null };
      },
    }),
  };
}

const adminFrom = vi.fn((table: string) => makeTable(table));
const adminRpc = vi.fn(async (fn: string) => {
  calls.push({ kind: 'rpc', value: fn });
  return { data: null, error: rpcError };
});
const storageFrom = vi.fn((bucket: string) => ({
  list: async (prefix: string) => {
    calls.push({ kind: 'storage.list', bucket, value: prefix });
    if (avatarListError) return { data: null, error: avatarListError };
    return { data: avatarNames.map((name) => ({ name, id: `obj-${name}` })), error: null };
  },
  remove: async (paths: string[]) => {
    calls.push({ kind: 'storage.remove', bucket, values: paths });
    if (bucket !== 'golf-attachments') return { data: null, error: avatarRemoveError };
    const batch = calls.filter((c) => c.kind === 'storage.remove' && c.bucket === bucket).length - 1;
    return { data: null, error: batch >= chatFileRemoveFailsFrom ? chatFileRemoveError : null };
  },
}));
const deleteUserMock = vi.fn(async (id: string) => {
  calls.push({ kind: 'auth.deleteUser', value: id });
  return { error: authDeleteError };
});
const createAdminClient = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient }));
createAdminClient.mockImplementation(() => ({
  from: adminFrom,
  rpc: adminRpc,
  storage: { from: storageFrom },
  auth: { admin: { deleteUser: deleteUserMock } },
}));

import { DELETE } from '@/app/api/account/delete/route';

function signedIn(user: { id?: string; email?: string; user_metadata?: Record<string, unknown> } = {}) {
  getUser.mockResolvedValue({
    data: { user: { id: USER_ID, email: 'coach@example.test', user_metadata: {}, ...user } },
    error: null,
  });
}

const deleteUserIndex = () => calls.findIndex((c) => c.kind === 'auth.deleteUser');

describe('/api/account/delete', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    calls = [];
    rowsByTable = {};
    authDeleteError = null;
    engagementDeleteError = null;
    rpcError = null;
    avatarNames = [];
    avatarListError = null;
    avatarRemoveError = null;
    chatFilePaths = [];
    chatOfPath = {};
    otherSendersFiles = [];
    chatFileOwnerReadError = null;
    chatFileRemoveFailsFrom = 0;
    pathsTheSecondReadMisses = [];
    chatFileReadError = null;
    chatFileRemoveError = null;
    golfTeams = [];
    golfStaffError = null;
    noticeError = null;
    vi.stubEnv('DEMO_COACH_EMAIL', GOLF_DEMO_EMAIL);
    vi.stubEnv('DEMO_BASEBALL_COACH_EMAIL', '');
    signedIn();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('rejects unauthenticated callers', async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null });

    const res = await DELETE();

    expect(res.status).toBe(401);
    expect(deleteUserMock).not.toHaveBeenCalled();
  });

  describe('the only coach of a team with players', () => {
    const url = 'https://helm.test/api/account/delete';
    const removed = () => calls.filter((c) => c.kind !== 'read' && c.kind !== 'page' && c.kind !== 'count');

    it('is told which team, and nothing is removed', async () => {
      golfTeams = [{ id: 't1', name: 'Women’s Golf', otherCoaches: 0, players: 12 }];
      const res = await DELETE(new Request(url, { method: 'DELETE' }));
      expect(res.status).toBe(409);
      expect(await res.json()).toEqual({ error: 'You’re the only coach of Women’s Golf (12 players).', soleCoachOf: [{ name: 'Women’s Golf', players: 12 }] });
      expect(removed()).toEqual([]);
    });

    it('deletes when they say delete anyway', async () => {
      golfTeams = [{ id: 't1', name: 'Women’s Golf', otherCoaches: 0, players: 12 }];
      const res = await DELETE(new Request(`${url}?anyway=1`, { method: 'DELETE' }));
      expect(res.status).toBe(200);
      expect(deleteUserMock).toHaveBeenCalledWith(USER_ID);
    });

    it.each([
      ['another coach is on the team', { otherCoaches: 1, players: 12 }],
      ['the team has no players', { otherCoaches: 0, players: 0 }],
    ])('deletes at once when %s', async (_why, team) => {
      golfTeams = [{ id: 't1', name: 'Women’s Golf', ...team }];
      const res = await DELETE(new Request(url, { method: 'DELETE' }));
      expect(res.status).toBe(200);
      expect(deleteUserMock).toHaveBeenCalledWith(USER_ID);
    });

    it('names only the team that would be left with nobody', async () => {
      golfTeams = [
        { id: 't1', name: 'Men’s Golf', otherCoaches: 1, players: 9 },
        { id: 't2', name: 'Women’s Golf', otherCoaches: 0, players: 1 },
      ];
      const res = await DELETE(new Request(url, { method: 'DELETE' }));
      expect((await res.json()).error).toBe('You’re the only coach of Women’s Golf (1 player).');
    });

    it('stops with a retry message when the teams can’t be read', async () => {
      golfTeams = [{ id: 't1', name: 'Women’s Golf', otherCoaches: 0, players: 12 }];
      golfStaffError = { message: 'connection reset' };
      const res = await DELETE(new Request(url, { method: 'DELETE' }));
      expect(res.status).toBe(500);
      expect(removed()).toEqual([]);
      expect(logServerError).toHaveBeenCalled();
    });
  });

  // Every table that used to block the delete, or that the route used to probe
  // or clean by hand. A coach with rows in any of them now deletes like anyone.
  const FORMER_BLOCKERS = [
    'golf_goals',
    'golf_qualifier_selections',
    'golf_travel_expenses',
    'baseball_box_score_uploads',
    'baseball_documents',
    'baseball_team_invitations',
    'baseball_games',
    'baseball_practice_blocks',
    'golf_announcements',
    'golf_travel_itineraries',
    'golf_academic_exclusions',
    'crm_notes',
    'crm_tasks',
  ];

  it.each(FORMER_BLOCKERS)('a coach with %s rows deletes their account (200, no 409)', async (table) => {
    rowsByTable[table] = 3;

    const res = await DELETE();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true });
    expect(deleteUserMock).toHaveBeenCalledTimes(1);
    expect(deleteUserMock).toHaveBeenCalledWith(USER_ID);
  });

  it('a coach with every former blocker at once still deletes, in one auth delete', async () => {
    for (const table of FORMER_BLOCKERS) rowsByTable[table] = 5;

    const res = await DELETE();

    expect(res.status).toBe(200);
    expect(calls.filter((c) => c.kind === 'auth.deleteUser')).toHaveLength(1);
  });

  it('writes nothing before the auth delete: the only destructive step is the atomic deleteUser', async () => {
    await DELETE();

    const before = calls.slice(0, deleteUserIndex());
    expect(before.every((c) => c.kind === 'read' || c.kind === 'page')).toBe(true);
    // No probes and no hand-deletes of the public.users row: the cascade from auth.users does that.
    expect(calls.some((c) => c.kind === 'count')).toBe(false);
    expect(calls.some((c) => c.kind === 'update')).toBe(false);
    expect(calls.some((c) => c.table === 'users')).toBe(false);
  });

  it('enumerates engagement events by the resolved coach id and deletes them only AFTER the auth delete', async () => {
    await DELETE();

    // REGRESSION: engagement events are scoped by the resolved baseball_coaches.id,
    // never the raw auth user id (a different id space that matched 0 rows).
    const enumerate = calls.find((c) => c.table === 'baseball_player_engagement_events' && c.kind === 'page');
    expect(enumerate?.column).toBe('coach_id');
    expect(enumerate?.value).toBe(BASEBALL_COACH_ID);

    const engagementDeleteIdx = calls.findIndex(
      (c) => c.table === 'baseball_player_engagement_events' && c.kind === 'delete',
    );
    expect(calls[engagementDeleteIdx]?.column).toBe('id');
    expect(calls[engagementDeleteIdx]?.values).toEqual(ENGAGEMENT_IDS);
    expect(calls.indexOf(enumerate!)).toBeLessThan(deleteUserIndex());
    expect(engagementDeleteIdx).toBeGreaterThan(deleteUserIndex());
  });

  it('forgets the Bridge signal counts after the auth delete', async () => {
    await DELETE();

    const rpcIdx = calls.findIndex((c) => c.kind === 'rpc' && c.value === 'clubhouse_forget_user');
    expect(rpcIdx).toBeGreaterThan(deleteUserIndex());
  });

  it('never hand-deletes messages — both sender_id FKs are ON DELETE CASCADE', async () => {
    await DELETE();

    expect(calls.some((c) => c.table === 'baseball_messages')).toBe(false);
    expect(calls.some((c) => c.table === 'golf_messages')).toBe(false);
  });

  it('a refused auth delete returns a retry message, removes nothing else, and logs no raw auth message', async () => {
    authDeleteError = {
      message: 'Database error deleting user for someone@example.test',
      status: 500,
      code: 'unexpected_failure',
    };

    const res = await DELETE();
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error).toBe("We couldn't delete your account. Nothing was removed. Please try again.");
    expect(body.error).not.toMatch(/support/i);
    // Nothing destructive ran around the refused delete, profile photos included.
    expect(
      calls.some((c) => ['delete', 'update', 'rpc', 'storage.list', 'storage.remove'].includes(c.kind)),
    ).toBe(false);
    expect(observeAuthResult).toHaveBeenCalledWith(
      expect.objectContaining({ feature: 'account_deletion', action: 'delete_auth_user' }),
    );
    expect(logServerError).toHaveBeenCalledWith(
      expect.stringContaining('status=500 code=unexpected_failure'),
      expect.objectContaining({ userId: USER_ID }),
    );
    expect(logServerError).not.toHaveBeenCalledWith(expect.stringContaining('@'), expect.anything());
  });

  describe('files sent in chats', () => {
    const removed = (bucket: string) => calls.filter((c) => c.kind === 'storage.remove' && c.bucket === bucket);

    it('removes the photo and both chat files, and never touches a team document', async () => {
      avatarNames = ['avatar-1.png'];
      chatFilePaths = ['messages/conv-1/a.jpg', 'messages/conv-2/b.pdf'];

      const res = await DELETE();

      expect(res.status).toBe(200);
      expect((await res.json()).warnings).toBeUndefined();
      expect(removed('golf-attachments').map((c) => c.values)).toEqual([chatFilePaths]);
      expect(removed('avatars')).toHaveLength(1);
      expect(calls.some((c) => c.bucket === 'documents' || c.bucket === 'recruit-documents')).toBe(false);
      // Before the sign-in goes: afterwards the rows that name these files are gone.
      const filesAt = calls.findIndex((c) => c.kind === 'storage.remove' && c.bucket === 'golf-attachments');
      expect(filesAt).toBeGreaterThan(-1);
      expect(filesAt).toBeLessThan(deleteUserIndex());
    });

    it('removes many files in batches', async () => {
      chatFilePaths = Array.from({ length: 450 }, (_, i) => `messages/conv-1/${i}.jpg`);

      await DELETE();

      const batches = removed('golf-attachments').map((c) => c.values as string[]);
      expect(batches.every((batch) => batch.length <= 200)).toBe(true);
      expect(batches.flat()).toEqual(chatFilePaths);
    });

    it('stops with nothing removed when the list of files cannot be read', async () => {
      chatFileReadError = { message: 'timeout reading secret-table' };

      const res = await DELETE();

      expect(res.status).toBe(500);
      expect((await res.json()).error).toBe("We couldn't delete your account. Nothing was removed. Please try again.");
      expect(deleteUserMock).not.toHaveBeenCalled();
      expect(logServerError).toHaveBeenCalledTimes(1);
    });

    it('asks who else names the files in lists short enough for one web address, however long the names are', async () => {
      chatFilePaths = Array.from(
        { length: 300 },
        (_, i) => `conversations/11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222/1766500000000_${i}_${'n'.repeat(i % 3 ? 5 : 200)}.jpg`,
      );
      const res = await DELETE();
      expect(res.status).toBe(200);
      const lists = calls.filter((c) => c.kind === 'page' && c.table === 'golf_message_attachments' && c.column === 'storage_path').map((c) => c.value as string[]);
      expect(lists.flat()).toEqual(chatFilePaths);
      // The database's web address limit is about 22.8 KB for the whole request, filters included.
      for (const list of lists) expect(encodeURIComponent(list.map((path) => `"${path}"`).join(',')).length).toBeLessThan(16_000);
      expect(removed('golf-attachments').flatMap((c) => c.values as string[])).toEqual(chatFilePaths);
    });

    it('removes a file whose name has two dots in a row', async () => {
      chatFilePaths = ['conversations/conv-1/m1/1_team..photo.jpg'];
      const res = await DELETE();
      expect(res.status).toBe(200);
      expect(removed('golf-attachments').map((c) => c.values)).toEqual([chatFilePaths]);
    });

    it('leaves a path longer than any stored file can have, and the account still goes', async () => {
      chatFilePaths = [`conversations/conv-1/m1/${'n'.repeat(30_000)}.jpg`];
      const res = await DELETE();
      expect(res.status).toBe(200);
      expect(removed('golf-attachments')).toEqual([]);
      expect(calls.some((c) => c.kind === 'page' && c.column === 'storage_path')).toBe(false);
    });

    it('leaves a file in another chat’s folder, and one whose path climbs out of its folder', async () => {
      chatFilePaths = ['messages/conv-1/a.jpg', 'messages/conv-9/theirs.jpg', 'messages/conv-1/../conv-9/theirs.jpg'];
      chatOfPath = { 'messages/conv-9/theirs.jpg': 'conv-1' };

      const res = await DELETE();

      expect(res.status).toBe(200);
      expect(removed('golf-attachments').map((c) => c.values)).toEqual([['messages/conv-1/a.jpg']]);
      expect(deleteUserMock).toHaveBeenCalled();
      expect(logServerError).toHaveBeenCalledWith(expect.stringContaining('left 2 chat file(s)'), expect.anything());
      expect(logServerError).not.toHaveBeenCalledWith(expect.stringContaining('theirs.jpg'), expect.anything());
    });

    it('leaves a file that somebody else’s message also names, even when that person has left', async () => {
      chatFilePaths = ['messages/conv-1/a.jpg', 'messages/conv-1/b.jpg', 'messages/conv-1/c.jpg'];
      otherSendersFiles = [
        { storage_path: 'messages/conv-1/b.jpg', sender_id: 'user-2' },
        { storage_path: 'messages/conv-1/c.jpg', sender_id: null },
      ];

      const res = await DELETE();

      expect(res.status).toBe(200);
      expect(removed('golf-attachments').map((c) => c.values)).toEqual([['messages/conv-1/a.jpg']]);
    });

    it('leaves a file the second look did not come back with: nothing says it is only theirs', async () => {
      chatFilePaths = ['messages/conv-1/a.jpg', 'messages/conv-1/b.jpg'];
      pathsTheSecondReadMisses = ['messages/conv-1/b.jpg'];

      const res = await DELETE();

      expect(res.status).toBe(200);
      expect(removed('golf-attachments').map((c) => c.values)).toEqual([['messages/conv-1/a.jpg']]);
    });

    it('stops with nothing removed when it cannot check who else names the files', async () => {
      chatFilePaths = ['messages/conv-1/a.jpg'];
      chatFileOwnerReadError = { message: 'timeout reading secret-table' };

      const res = await DELETE();

      expect(res.status).toBe(500);
      expect((await res.json()).error).toBe("We couldn't delete your account. Nothing was removed. Please try again.");
      expect(removed('golf-attachments')).toHaveLength(0);
      expect(deleteUserMock).not.toHaveBeenCalled();
    });

    it('says files may be gone when a later batch fails', async () => {
      chatFilePaths = Array.from({ length: 250 }, (_, i) => `messages/conv-1/${i}.jpg`);
      chatFileRemoveError = { message: 'storage is down' };
      chatFileRemoveFailsFrom = 1;

      const res = await DELETE();

      expect(res.status).toBe(500);
      expect((await res.json()).error).toBe("We couldn't delete your account. Some files you sent in chats may already be gone. Please try again.");
      expect(removed('golf-attachments')).toHaveLength(2);
      expect(deleteUserMock).not.toHaveBeenCalled();
    });

    it('stops and keeps the account when a file will not delete', async () => {
      chatFilePaths = ['messages/conv-1/a.jpg'];
      chatFileRemoveError = { message: 'storage is down' };

      const res = await DELETE();
      const body = await res.json();

      expect(res.status).toBe(500);
      expect(body.error).toBe("We couldn't delete your account. Some files you sent in chats may already be gone. Please try again.");
      expect(deleteUserMock).not.toHaveBeenCalled();
      expect(logServerError).toHaveBeenCalledWith(expect.stringContaining('storage is down'), expect.objectContaining({ userId: USER_ID }));
    });

    it('says the files are gone when the sign-in then refuses to delete', async () => {
      chatFilePaths = ['messages/conv-1/a.jpg'];
      authDeleteError = { message: 'nope', status: 500, code: 'unexpected_failure' };

      const res = await DELETE();

      expect(res.status).toBe(500);
      expect((await res.json()).error).toBe("We couldn't delete your account. Some files you sent in chats may already be gone. Please try again.");
    });
  });

  it('removes the person\'s profile photos (avatars/<user id>/...) only after the auth delete', async () => {
    avatarNames = ['avatar-1.png', 'avatar-2.jpg'];

    const res = await DELETE();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true });
    const list = calls.find((c) => c.kind === 'storage.list');
    const remove = calls.find((c) => c.kind === 'storage.remove');
    expect(list).toMatchObject({ bucket: 'avatars', value: USER_ID });
    expect(remove).toMatchObject({ bucket: 'avatars', values: [`${USER_ID}/avatar-1.png`, `${USER_ID}/avatar-2.jpg`] });
    expect(calls.indexOf(list!)).toBeGreaterThan(deleteUserIndex());
    expect(observeStorageResult).toHaveBeenCalledWith(
      expect.objectContaining({ feature: 'account_deletion', action: 'delete_avatar_objects', operation: 'delete', error: null }),
    );
  });

  it('skips the Storage remove when the person has no profile photos', async () => {
    await DELETE();

    expect(calls.some((c) => c.kind === 'storage.list')).toBe(true);
    expect(calls.some((c) => c.kind === 'storage.remove')).toBe(false);
  });

  it('a profile photo that will not delete is a warning label; the account is still gone', async () => {
    avatarNames = ['avatar-1.png'];
    avatarRemoveError = { message: 'new row violates row-level security policy for bucket avatars' };

    const res = await DELETE();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, warnings: ['avatar_files'] });
    expect(observeStorageResult).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'delete_avatar_objects', error: avatarRemoveError }),
    );
    expect(logServerError).toHaveBeenCalledWith(
      expect.stringContaining('row-level security'),
      expect.objectContaining({ action: 'route.DELETE', userId: USER_ID }),
    );
  });

  it('clean-up failures come back as labels only; the raw database messages stay in the server log', async () => {
    engagementDeleteError = { message: 'permission denied for table baseball_player_engagement_events', code: '42501' };
    rpcError = { message: 'violates constraint clubhouse_signal_hourly_pkey', code: '23505' };
    avatarListError = { message: 'Bucket not found' };

    const res = await DELETE();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({
      success: true,
      warnings: ['engagement_events_delete', 'bridge_signal_counts', 'avatar_files'],
    });
    const serialized = JSON.stringify(body);
    for (const raw of ['permission', 'violates', 'constraint', 'Bucket not found', 'baseball_player_engagement_events']) {
      expect(serialized).not.toContain(raw);
    }
    expect(logServerError).toHaveBeenCalledTimes(1);
    const [logged] = logServerError.mock.calls[0] as unknown as [string];
    expect(logged).toContain('permission denied for table baseball_player_engagement_events');
    expect(logged).toContain('clubhouse_signal_hourly_pkey');
    expect(logged).toContain('Bucket not found');
  });

  describe('a coach who shares a team', () => {
    const notices = () => calls.filter((c) => c.kind === 'insert' && c.table === 'notifications');

    it('tells each other coach of each team once, after the account is gone, without naming the person', async () => {
      golfTeams = [
        { id: 't1', name: 'Men’s Golf', otherCoaches: 2, players: 9 },
        { id: 't2', name: 'Women’s Golf', otherCoaches: 1, players: 8 },
      ];
      expect((await DELETE()).status).toBe(200);
      const rows = notices().flatMap((c) => c.values as Array<{ user_id: string; body: string; action_url: string }>);
      expect(rows.map((row) => row.user_id)).toEqual(['t1-coach-1', 't1-coach-2', 't2-coach-1']);
      expect(rows[0]).toMatchObject({
        body: 'A coach closed their account and is no longer on the staff of Men’s Golf.',
        action_url: '/golf/dashboard/settings#set-staff',
      });
      expect(calls.findIndex((c) => c.kind === 'insert')).toBeGreaterThan(deleteUserIndex());
    });

    it('says nothing when the delete is refused', async () => {
      golfTeams = [{ id: 't1', name: 'Men’s Golf', otherCoaches: 1, players: 9 }];
      authDeleteError = { message: 'refused', status: 500 };
      expect((await DELETE()).status).toBe(500);
      expect(notices()).toEqual([]);
    });

    it('still deletes when the notice can’t be written', async () => {
      golfTeams = [{ id: 't1', name: 'Men’s Golf', otherCoaches: 1, players: 9 }];
      noticeError = { message: 'permission denied' };
      expect((await DELETE()).status).toBe(200);
      expect(logServerError).toHaveBeenCalledWith(expect.stringContaining('staff notice insert failed'), expect.anything(), 'warning');
    });
  });

  describe('shared demo accounts', () => {
    it('refuses the GolfHelm demo coach (DEMO_COACH_EMAIL) with 403 before anything runs', async () => {
      signedIn({ email: GOLF_DEMO_EMAIL.toUpperCase() });

      const res = await DELETE();
      const body = await res.json();

      expect(res.status).toBe(403);
      expect(body.error).toBe("The demo account can't be deleted.");
      expect(createAdminClient).not.toHaveBeenCalled();
      expect(deleteUserMock).not.toHaveBeenCalled();
      expect(calls).toEqual([]);
    });

    it('refuses the BaseballHelm demo coach (the seed address when no env override)', async () => {
      signedIn({ email: BASEBALL_DEMO_SEED_EMAIL });

      const res = await DELETE();

      expect(res.status).toBe(403);
      expect(deleteUserMock).not.toHaveBeenCalled();
    });

    it('refuses an account the demo gates stamped with user_metadata.is_demo', async () => {
      signedIn({ email: 'renamed-demo@example.test', user_metadata: { is_demo: true } });

      const res = await DELETE();

      expect(res.status).toBe(403);
      expect(deleteUserMock).not.toHaveBeenCalled();
    });

    it('still refuses the demo address when a visitor has cleared is_demo', async () => {
      signedIn({ email: GOLF_DEMO_EMAIL, user_metadata: { is_demo: false } });

      const res = await DELETE();

      expect(res.status).toBe(403);
      expect(deleteUserMock).not.toHaveBeenCalled();
    });

    it('does not treat a real account as the demo when DEMO_COACH_EMAIL is unset', async () => {
      vi.stubEnv('DEMO_COACH_EMAIL', '');
      signedIn({ email: 'coach@example.test' });

      const res = await DELETE();

      expect(res.status).toBe(200);
      expect(deleteUserMock).toHaveBeenCalledTimes(1);
    });
  });
});
