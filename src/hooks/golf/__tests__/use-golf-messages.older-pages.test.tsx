/**
 * Every message of a long conversation can be reached (messages-01).
 *
 * The thread read the newest 200 messages and offered no way past them, so a team chat's 201st message back could not
 * be opened by scrolling or by tapping it in a search. It now pages back 50 at a time as the reader scrolls up, and a
 * search hit reads down to its own message.
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const CONVERSATION = 'long-conversation';
type Row = { id: string; conversation_id: string; sender_id: string; content: string; created_at: string; is_deleted: boolean };
const mock = vi.hoisted(() => ({
  rows: [] as Record<string, unknown>[],
  fail: false,
  hold: null as null | Promise<void>,
  reads: [] as number[],
}));

/** Answers the thread's own query shape: equality filters, the before-this-message cursor, the order and the limit. */
function answer(table: string, q: { eq: [string, unknown][]; or: string | null; limit: number | null; single: boolean }) {
  if (table !== 'golf_messages') return { data: q.single ? null : [], error: null };
  if (mock.fail) return { data: null, error: { code: '57014', message: 'canceling statement due to statement timeout' } };
  let rows = (mock.rows as Row[]).filter((r) => q.eq.every(([k, v]) => (r as Record<string, unknown>)[k] === v));
  const cursor = q.or?.match(/^created_at\.lt\."([^"]+)",and\(created_at\.eq\."([^"]+)",id\.lt\."([^"]+)"\)$/);
  if (q.or && !cursor) throw new Error(`unexpected filter ${q.or}`);
  if (cursor) rows = rows.filter((r) => r.created_at < cursor[1]! || (r.created_at === cursor[2] && r.id < cursor[3]!));
  rows.sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id));
  if (q.single) return { data: rows[0] ?? null, error: null };
  mock.reads.push(q.limit ?? -1);
  return { data: rows.slice(0, q.limit ?? undefined), error: null };
}

vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({
  auth: { getUser: async () => ({ data: { user: { id: 'viewer' } }, error: null }) },
  rpc: async () => ({ data: [], error: null }),
  from: (table: string) => {
    const q = { eq: [] as [string, unknown][], or: null as string | null, limit: null as number | null, single: false };
    const chain: Record<string, unknown> = {};
    for (const method of ['select', 'in', 'neq', 'not', 'gt', 'is', 'order', 'range']) chain[method] = () => chain;
    chain.eq = (k: string, v: unknown) => (q.eq.push([k, v]), chain);
    chain.or = (f: string) => ((q.or = f), chain);
    chain.limit = (n: number) => ((q.limit = n), chain);
    chain.maybeSingle = () => ((q.single = true), chain);
    chain.single = chain.maybeSingle;
    chain.then = (resolve: (value: unknown) => unknown) => (mock.hold ?? Promise.resolve()).then(() => answer(table, q)).then(resolve);
    return chain;
  },
  channel: () => {
    const channel = { on: () => channel, subscribe: () => channel, send: vi.fn() };
    return channel;
  },
  removeChannel: vi.fn(),
}) }));
vi.mock('@/app/golf/actions/messages', () => ({
  getGolfActiveTeamConversationIds: async () => null,
  getGolfConversationParticipantIdentities: async () => ({ participants: [] }),
  markGolfMessagesAsRead: async () => ({ success: true }),
  sendGolfMessage: vi.fn(), sendGolfMessageWithAttachments: vi.fn(), updateGolfMessage: vi.fn(), deleteGolfMessage: vi.fn(),
}));
vi.mock('@/lib/observability/supabase/realtime', () => ({ observeRealtimeChannel: (channel: unknown) => channel }));
vi.mock('@/lib/error-logging', () => ({ logError: vi.fn() }));

import { logError } from '@/lib/error-logging';
import { messagesCacheKey, useGolfMessages } from '../use-golf-messages';
import { __resetCachedResourcesForTests, readCachedResource } from '@/lib/golf/client-resource-cache';

const idOf = (n: number) => `m-${String(n).padStart(4, '0')}`;
/** Message 1 is the oldest. Every ten share one timestamp, so a page boundary can fall inside a tie. */
const thread = (count: number): Row[] =>
  Array.from({ length: count }, (_, i) => ({
    id: idOf(i + 1),
    conversation_id: CONVERSATION,
    sender_id: 'coach',
    content: `Message ${i + 1}`,
    created_at: new Date(Date.UTC(2026, 8, 1, 12, Math.floor(i / 10))).toISOString(),
    is_deleted: false, is_test: false,
  }));

beforeEach(() => {
  __resetCachedResourcesForTests();
  window.sessionStorage.clear();
  mock.rows = [];
  mock.fail = false;
  mock.hold = null;
  mock.reads = [];
});

async function open(id = CONVERSATION) {
  const hook = renderHook(({ conv }) => useGolfMessages(conv, 'viewer', { deferMarkRead: true }), { initialProps: { conv: id } });
  await waitFor(() => expect(hook.result.current.loading).toBe(false));
  return hook;
}
const ids = (r: { current: { messages: { id: string }[] } }) => r.current.messages.map((m) => m.id);

describe('useGolfMessages · older messages (messages-01)', () => {
  it('reaches message 1 of 230 by paging back 50 at a time, in order, with none twice', async () => {
    mock.rows = thread(230);
    const { result } = await open();
    expect(ids(result)[0]).toBe(idOf(31));
    expect(result.current.older.hasOlder).toBe(true);
    await act(() => result.current.older.loadOlder());
    expect(ids(result)).toEqual(Array.from({ length: 230 }, (_, i) => idOf(i + 1)));
    expect(result.current.older.hasOlder).toBe(false);
    expect(result.current.older.atStart).toBe(true);
  });

  it('a short conversation has nothing older and says nothing about its start', async () => {
    mock.rows = thread(12);
    const { result } = await open();
    expect(result.current.older).toMatchObject({ hasOlder: false, atStart: false, loading: false, failed: false });
  });

  it('one request at a time, however often the reader reaches the top', async () => {
    mock.rows = thread(400);
    const { result } = await open();
    const before = mock.reads.length;
    await act(() => Promise.all([result.current.older.loadOlder(), result.current.older.loadOlder()]).then(() => undefined));
    expect(mock.reads.length - before).toBe(1);
    expect(ids(result)[0]).toBe(idOf(151));
  });

  it('a search hit far back is read down to, with messages around it and no hole', async () => {
    mock.rows = thread(900);
    const { result } = await open();
    let found = false;
    await act(async () => { found = await result.current.older.loadTo(idOf(120)); });
    expect(found).toBe(true);
    const got = ids(result);
    const first = Number(got[0]!.slice(2));
    expect(first).toBeLessThan(120);
    expect(got).toEqual(Array.from({ length: 900 - first + 1 }, (_, i) => idOf(first + i)));
  });

  it('a hit that is gone says so and reads nothing more', async () => {
    mock.rows = thread(300);
    const { result } = await open();
    let found = true;
    await act(async () => { found = await result.current.older.loadTo('m-gone'); });
    expect(found).toBe(false);
    expect(ids(result)).toHaveLength(200);
  });

  it('a hit whose place could not be read is reported, not taken for one that is gone', async () => {
    mock.rows = thread(300);
    const { result } = await open();
    vi.mocked(logError).mockClear();
    mock.fail = true;
    let found = true;
    await act(async () => { found = await result.current.older.loadTo(idOf(20)); });
    expect(found).toBe(false);
    expect(logError).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ action: 'load-older' }), 'low');
    expect(ids(result)).toHaveLength(200);
  });

  it('a page that fails keeps what is shown and can be tried again', async () => {
    mock.rows = thread(230);
    const { result } = await open();
    mock.fail = true;
    await act(() => result.current.older.loadOlder());
    expect(result.current.older).toMatchObject({ failed: true, hasOlder: true, loading: false });
    expect(result.current.error).toBe(false);
    expect(ids(result)).toHaveLength(200);
    mock.fail = false;
    await act(() => result.current.older.loadOlder());
    expect(ids(result)[0]).toBe(idOf(1));
  });

  it('a refresh keeps the older pages, and drops one that was deleted meanwhile', async () => {
    mock.rows = thread(230);
    const { result } = await open();
    await act(() => result.current.older.loadOlder());
    (mock.rows[4] as Row).is_deleted = true;
    await act(() => result.current.refetch());
    expect(ids(result)).toHaveLength(229);
    expect(ids(result)[0]).toBe(idOf(1));
    expect(ids(result)).not.toContain(idOf(5));
  });

  it('a page that lands after the reader left the conversation is thrown away', async () => {
    mock.rows = [...thread(230), ...thread(3).map((r) => ({ ...r, id: `b-${r.id}`, conversation_id: 'other' }))];
    const { result, rerender } = await open();
    let release = () => {};
    mock.hold = new Promise<void>((r) => { release = r; });
    let pending: Promise<unknown> = Promise.resolve();
    act(() => { pending = result.current.older.loadOlder(); });
    mock.hold = null;
    rerender({ conv: 'other' });
    await waitFor(() => expect(ids(result)).toHaveLength(3));
    await act(async () => { release(); await pending; });
    expect(ids(result)).toHaveLength(3);
    expect(result.current.older).toMatchObject({ hasOlder: false, loading: false });
  });

  it('keeps only the newest page on the device', async () => {
    mock.rows = thread(230);
    const { result } = await open();
    await act(() => result.current.older.loadOlder());
    expect(result.current.messages).toHaveLength(230);
    expect(readCachedResource<unknown[]>(messagesCacheKey(CONVERSATION, 'viewer'))?.data).toHaveLength(200);
  });
});
