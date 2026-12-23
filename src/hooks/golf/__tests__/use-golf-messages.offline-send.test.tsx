import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const CONVERSATION = 'offline-conversation';
const mock = vi.hoisted(() => ({
  send: vi.fn(),
  attachmentSend: vi.fn(),
  upload: vi.fn(),
  remove: vi.fn(),
  getUser: vi.fn(),
  getSession: vi.fn(),
  rows: [] as Record<string, unknown>[],
  projections: [] as string[],
  inserted: null as null | ((payload: { new: Record<string, unknown> }) => void),
}));

vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({
  auth: { getUser: mock.getUser, getSession: mock.getSession },
  storage: { from: () => ({ remove: mock.remove }) },
  rpc: async () => ({ data: [], error: null }),
  from: (table: string) => {
    const chain: Record<string, unknown> = {};
    for (const method of ['eq', 'in', 'neq', 'not', 'gt', 'is', 'order', 'limit', 'range', 'single', 'maybeSingle']) chain[method] = () => chain;
    chain.select = (fields: string) => { if (table === 'golf_messages') mock.projections.push(fields); return chain; };
    chain.then = (resolve: (value: unknown) => unknown) => Promise.resolve({ data: table === 'golf_messages' ? [...mock.rows] : [], error: null }).then(resolve);
    return chain;
  },
  channel: () => {
    const channel = {
      on: (_kind: string, filter: { table?: string; event?: string }, callback: typeof mock.inserted) => {
        if (filter.table === 'golf_messages' && filter.event === 'INSERT') mock.inserted = callback;
        return channel;
      },
      subscribe: () => channel,
      send: vi.fn(),
    };
    return channel;
  },
  removeChannel: vi.fn(),
}) }));
vi.mock('@/app/golf/actions/messages', () => ({
  getGolfActiveTeamConversationIds: async () => null,
  getGolfConversationParticipantIdentities: async () => ({ participants: [] }),
  markGolfMessagesAsRead: async () => ({ success: true }),
  sendGolfMessage: mock.send,
  sendGolfMessageWithAttachments: mock.attachmentSend,
  updateGolfMessage: vi.fn(), deleteGolfMessage: vi.fn(),
}));
vi.mock('@/lib/observability/supabase/realtime', () => ({ observeRealtimeChannel: (channel: unknown) => channel }));
vi.mock('@/lib/error-logging', () => ({ logError: vi.fn() }));
vi.mock('@/lib/storage/attachments', () => ({ uploadAttachment: mock.upload, STORAGE_BUCKET: 'golf-attachments' }));

import { DRAIN_BACKOFF_MS, drainMessageOutbox, OFFLINE_SEND_ERROR, QUEUED, useGolfMessages } from '../use-golf-messages';
import { __resetCachedResourcesForTests, clearAllCachedResources } from '@/lib/golf/client-resource-cache';
import { addToOutbox, NOT_THE_WRITER_ERROR, outboxKey, readOutbox } from '@/lib/golf/message-outbox';

/** What the browser says of the session, as `auth.getSession()` answers it. */
const signedInAs = (id: string | null) => ({ data: { session: id ? { user: { id } } : null }, error: null });

beforeEach(() => {
  __resetCachedResourcesForTests();
  window.sessionStorage.clear();
  window.localStorage.clear();
  mock.getUser.mockReset().mockResolvedValue({ data: { user: { id: 'viewer' } }, error: null });
  mock.getSession.mockReset().mockResolvedValue(signedInAs('viewer'));
  mock.rows = [];
  mock.projections = [];
  mock.inserted = null;
  mock.send.mockReset().mockResolvedValue({ success: true });
  mock.attachmentSend.mockReset().mockResolvedValue({ success: true });
  mock.upload.mockReset();
  mock.remove.mockReset().mockResolvedValue({ error: null });
});

async function loadedHook() {
  const hook = renderHook(() => useGolfMessages(CONVERSATION, 'viewer', { deferMarkRead: true }));
  await waitFor(() => expect(hook.result.current.loading).toBe(false));
  return hook;
}

const setOnline = (v: boolean) => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => v });
afterEach(() => {
  setOnline(true);
  vi.restoreAllMocks();
});
const signalBack = async () => {
  setOnline(true);
  await act(async () => { window.dispatchEvent(new Event('online')); });
};

/**
 * MSG-1 (owner pick, 3 Dec 2026, changing contract 10703 for message text): a text written with no signal waits on the
 * device and sends itself when the signal returns, in order, each under the id it was written with. Before it (tab scout,
 * 2026-12-03) an offline send was kept as Not delivered, with Try again the user's.
 */
describe('70702 an offline send (MSG-1)', () => {
  it('waits for signal: no request, the row is waiting, and the outbox holds it under its id', async () => {
    const { result } = await loadedHook();
    setOnline(false);
    let out: unknown;
    await act(async () => { out = await result.current.sendMessage('Bus at 6'); });
    expect(out).toBe(QUEUED);
    expect(mock.send).not.toHaveBeenCalled();
    const row = result.current.messages[0]!;
    expect(row).toMatchObject({ content: 'Bus at 6', waiting: true });
    expect(row.sendFailed).toBeFalsy();
    expect(row.pending).toBeFalsy();
    expect(readOutbox('viewer', CONVERSATION)).toMatchObject([{ id: row.id, content: 'Bus at 6', replyToId: null }]);
  });

  it('when the signal returns the waiting messages send in order, each once, with the ids they were written with', async () => {
    const { result } = await loadedHook();
    setOnline(false);
    await act(async () => { await result.current.sendMessage('First'); });
    await act(async () => { await result.current.sendMessage('Second', 'quoted-id'); });
    const [a, b] = result.current.messages;
    await signalBack();
    await waitFor(() => expect(mock.send).toHaveBeenCalledTimes(2));
    expect(mock.send.mock.calls).toEqual([
      [CONVERSATION, 'First', a!.id, null, { writerId: 'viewer' }],
      [CONVERSATION, 'Second', b!.id, 'quoted-id', { writerId: 'viewer' }],
    ]);
    await waitFor(() => expect(result.current.messages.every((m) => !m.waiting && !m.pending && !m.sendFailed)).toBe(true));
    expect(readOutbox('viewer', CONVERSATION)).toEqual([]);
    // A second signal-back sends nothing again.
    await signalBack();
    expect(mock.send).toHaveBeenCalledTimes(2);
  });

  it('a new send online goes after whatever was still waiting', async () => {
    addToOutbox('viewer', { id: 'waiting-1', conversationId: CONVERSATION, content: 'Written offline', replyToId: null, createdAt: '2026-12-03T10:00:00.000Z' });
    setOnline(false);
    const { result } = await loadedHook();
    expect(result.current.messages.map((m) => m.id)).toContain('waiting-1');
    setOnline(true);
    await act(async () => { expect(await result.current.sendMessage('Written online')).toBe(true); });
    expect(mock.send.mock.calls.map((c) => c[1])).toEqual(['Written offline', 'Written online']);
  });

  it('survives a reload: the outbox is drawn back in as waiting, and drains on a mount with signal', async () => {
    setOnline(false);
    const first = await loadedHook();
    await act(async () => { await first.result.current.sendMessage('Bus at 6'); });
    const id = first.result.current.messages[0]!.id;
    first.unmount();
    __resetCachedResourcesForTests();
    const again = await loadedHook();
    expect(again.result.current.messages.find((m) => m.id === id)).toMatchObject({ waiting: true });
    again.unmount();
    setOnline(true);
    const online = await loadedHook();
    await waitFor(() => expect(mock.send).toHaveBeenCalledWith(CONVERSATION, 'Bus at 6', id, null, { writerId: 'viewer' }));
    expect(mock.send).toHaveBeenCalledTimes(1);
    online.unmount();
  });

  it('a send that fails on the wire stays waiting, nothing overtakes it, and the drain tries again after a backoff', async () => {
    const { result } = await loadedHook();
    setOnline(false);
    await act(async () => { await result.current.sendMessage('First'); });
    await act(async () => { await result.current.sendMessage('Second'); });
    // Online by the browser's flag, but the radio isn't up yet (WKWebView's "Load failed").
    mock.send.mockRejectedValue(new TypeError('Load failed'));
    await signalBack();
    await waitFor(() => expect(mock.send).toHaveBeenCalledTimes(2), { timeout: 3000 });
    await waitFor(() => expect(result.current.messages[0]).toMatchObject({ waiting: true, pending: false }));
    expect(result.current.messages[0]?.sendFailed).toBeFalsy();
    expect(new Set(mock.send.mock.calls.map((c) => c[1]))).toEqual(new Set(['First']));
    expect(readOutbox('viewer', CONVERSATION).map((e) => e.state)).toEqual([undefined, undefined]);
    // A new send while they wait joins them rather than overtake them.
    let out: unknown;
    await act(async () => { out = await result.current.sendMessage('Third'); });
    expect(out).toBe(QUEUED);
    expect(readOutbox('viewer', CONVERSATION).map((e) => e.content)).toEqual(['First', 'Second', 'Third']);
    // The radio comes up: the backoff's drain sends all three, in order, under their own ids.
    mock.send.mockReset().mockResolvedValue({ success: true });
    await waitFor(() => expect(mock.send).toHaveBeenCalledTimes(3), { timeout: DRAIN_BACKOFF_MS[1] + 3000 });
    expect(mock.send.mock.calls.map((c) => c[1])).toEqual(['First', 'Second', 'Third']);
    await waitFor(() => expect(result.current.messages.every((m) => !m.waiting && !m.pending && !m.sendFailed)).toBe(true));
  }, 15_000);

  it('a refusal is kept as Not delivered, and Try again sends it by hand', async () => {
    const { result } = await loadedHook();
    setOnline(false);
    await act(async () => { await result.current.sendMessage('Bus at 6'); });
    const id = result.current.messages[0]!.id;
    mock.send.mockResolvedValueOnce({ success: false, error: 'nope' });
    await signalBack();
    await waitFor(() => expect(result.current.messages[0]).toMatchObject({ sendFailed: true, sendOutcome: 'refused' }));
    await act(async () => { expect(await result.current.retryMessage(id)).toBe(true); });
    expect(mock.send).toHaveBeenLastCalledWith(CONVERSATION, 'Bus at 6', id, null, { writerId: 'viewer' });
    expect(readOutbox('viewer', CONVERSATION)).toEqual([]);
  });

  it('Delete takes a waiting message out before the signal can send it', async () => {
    const { result } = await loadedHook();
    setOnline(false);
    await act(async () => { await result.current.sendMessage('Never mind'); });
    act(() => result.current.discardFailedMessage(result.current.messages[0]!.id));
    expect(result.current.messages).toHaveLength(0);
    expect(readOutbox('viewer', CONVERSATION)).toEqual([]);
    await signalBack();
    expect(mock.send).not.toHaveBeenCalled();
  });

  it('a session that runs out clears the cached rows and keeps what each person has waiting (messages-15)', async () => {
    addToOutbox('viewer', { id: 'w1', conversationId: CONVERSATION, content: 'x', replyToId: null, createdAt: '2026-12-03T10:00:00.000Z' });
    addToOutbox('someone-else', { id: 'w2', conversationId: 'c2', content: 'y', replyToId: null, createdAt: '2026-12-03T10:00:00.000Z' });
    clearAllCachedResources();
    expect(window.localStorage.getItem(outboxKey('viewer', CONVERSATION))).not.toBeNull();
    expect(window.localStorage.getItem(outboxKey('someone-else', 'c2'))).not.toBeNull();
  });

  it('a drain started elsewhere (the shell) still redraws the open thread', async () => {
    const { result } = await loadedHook();
    setOnline(false);
    await act(async () => { await result.current.sendMessage('Bus at 6'); });
    expect(result.current.messages[0]).toMatchObject({ waiting: true });
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true });
    await act(async () => { await drainMessageOutbox('viewer'); });
    expect(result.current.messages[0]).toMatchObject({ content: 'Bus at 6', waiting: false, pending: false });
  });

  it('only the signed-in user’s outbox ever sends', async () => {
    addToOutbox('someone-else', { id: 'w2', conversationId: CONVERSATION, content: 'Not mine', replyToId: null, createdAt: '2026-12-03T10:00:00.000Z' });
    const { result } = await loadedHook();
    await signalBack();
    await act(async () => {});
    expect(mock.send).not.toHaveBeenCalled();
    expect(result.current.messages).toHaveLength(0);
  });

  describe('goes out only while its writer is the person signed in', () => {
    const waiting = () => addToOutbox('viewer', { id: 'w1', conversationId: CONVERSATION, content: 'Bus at 6', replyToId: null, createdAt: '2026-12-03T10:00:00.000Z' });

    it.each([
      ['another person has signed in in another tab', 'someone-else'],
      ['nobody is signed in any more', null],
    ])('%s: nothing is sent, and it waits for its writer', async (_when, id) => {
      waiting();
      mock.getSession.mockResolvedValue(signedInAs(id));
      await expect(drainMessageOutbox('viewer')).resolves.toBe('not-theirs');
      expect(mock.send).not.toHaveBeenCalled();
      expect(readOutbox('viewer', CONVERSATION).map((e) => e.state)).toEqual([undefined]);
      // The writer is back: it goes.
      mock.getSession.mockResolvedValue(signedInAs('viewer'));
      await expect(drainMessageOutbox('viewer')).resolves.toBe('done');
      expect(mock.send).toHaveBeenCalledTimes(1);
      expect(readOutbox('viewer', CONVERSATION)).toEqual([]);
    });

    it('checks again before each one, so a change part way through stops the rest', async () => {
      waiting();
      addToOutbox('viewer', { id: 'w2', conversationId: CONVERSATION, content: 'Bring a coat', replyToId: null, createdAt: '2026-12-03T10:01:00.000Z' });
      mock.getSession.mockResolvedValueOnce(signedInAs('viewer')).mockResolvedValue(signedInAs('someone-else'));
      await expect(drainMessageOutbox('viewer')).resolves.toBe('not-theirs');
      expect(mock.send.mock.calls.map((c) => c[1])).toEqual(['Bus at 6']);
      expect(readOutbox('viewer', CONVERSATION).map((e) => [e.id, e.state])).toEqual([['w2', undefined]]);
    });

    it('the server answers that someone else is signed in: it stays waiting, not Not delivered, and is not tried again by itself', async () => {
      const { result } = await loadedHook();
      setOnline(false);
      await act(async () => { await result.current.sendMessage('Bus at 6'); });
      mock.send.mockResolvedValue({ success: false, error: 'x', notWriter: true });
      await signalBack();
      await waitFor(() => expect(mock.send).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(result.current.messages[0]).toMatchObject({ waiting: true, pending: false }));
      expect(result.current.messages[0]?.sendFailed).toBeFalsy();
      await new Promise((r) => setTimeout(r, DRAIN_BACKOFF_MS[0] + 200));
      expect(mock.send).toHaveBeenCalledTimes(1);
    }, 10_000);

    it('a message sent now, or tried again by hand, carries its writer too, and one the server holds back says why', async () => {
      const { result } = await loadedHook();
      mock.send.mockResolvedValue({ success: false, error: NOT_THE_WRITER_ERROR, notWriter: true });
      let thrown: unknown;
      await act(async () => { thrown = await result.current.sendMessage('Bus at 6').catch((error: unknown) => error); });
      expect((thrown as Error).message).toBe(NOT_THE_WRITER_ERROR);
      const row = result.current.messages[0]!;
      expect(row).toMatchObject({ content: 'Bus at 6', sendFailed: true, sendOutcome: 'refused' });
      await act(async () => { expect(await result.current.retryMessage(row.id)).toBe(false); });
      expect(mock.send.mock.calls.map((c) => c[4])).toEqual([{ writerId: 'viewer' }, { writerId: 'viewer' }]);
    });

    it('a session the browser could not refresh for want of signal is not taken as signed out', async () => {
      waiting();
      mock.getSession.mockResolvedValue({ data: { session: null }, error: Object.assign(new Error('Load failed'), { name: 'AuthRetryableFetchError' }) });
      await expect(drainMessageOutbox('viewer')).resolves.toBe('done');
      expect(mock.send).toHaveBeenCalledWith(CONVERSATION, 'Bus at 6', 'w1', null, { writerId: 'viewer' });
    });
  });
});

/** When the outbox can't keep it (storage refused), the tab scout's behaviour stands: Not delivered, no request. */
describe('an offline send the outbox could not keep', () => {
  it('stays in the thread as Not delivered (refused), with no request, and Try again once back online sends it', async () => {
    const { result } = await loadedHook();
    setOnline(false);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('QuotaExceededError'); });
    let thrown: unknown;
    await act(async () => { thrown = await result.current.sendMessage('Bus at 6').catch((error: unknown) => error); });
    expect((thrown as Error).message).toBe(OFFLINE_SEND_ERROR);
    expect(mock.send).not.toHaveBeenCalled();
    const row = result.current.messages[0]!;
    expect(row).toMatchObject({ content: 'Bus at 6', sendFailed: true, sendOutcome: 'refused' });
    vi.restoreAllMocks();
    setOnline(true);
    await act(async () => { expect(await result.current.retryMessage(row.id)).toBe(true); });
    expect(mock.send).toHaveBeenCalledTimes(1);
    expect(mock.send).toHaveBeenLastCalledWith(CONVERSATION, 'Bus at 6', row.id, null, { writerId: 'viewer' });
  });

  it('online, a send still goes out as before', async () => {
    const { result } = await loadedHook();
    await act(async () => { expect(await result.current.sendMessage('Bus at 6')).toBe(true); });
    expect(mock.send).toHaveBeenCalledTimes(1);
    expect(result.current.messages[0]).toMatchObject({ content: 'Bus at 6' });
    expect(result.current.messages[0]?.sendFailed).toBeFalsy();
  });
});
