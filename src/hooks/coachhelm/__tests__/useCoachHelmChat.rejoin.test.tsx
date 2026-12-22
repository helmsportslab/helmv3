import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ActionReceipt } from '@/lib/coachhelm/v3/chat/action-types';
import { encodeChatEvent, wasStopped, type ChatEvent, type ChatUIMessage } from '@/lib/coachhelm/v3/chat/engine/protocol';
import { useCoachHelmChat } from '../useCoachHelmChat';

/**
 * The two ways a question and its browser part. The browser stops hearing the answer (a dropped line, a locked phone, a reload): the
 * server finishes it, so it is picked up and nothing is called a failure that is not one. Or the coach presses Stop: that is said to the
 * server, and while a card is going through it takes the card back.
 */

const CHAT = '7b0c8c5e-5d0e-4d58-9d0b-0d2d1f1f4a11';
const KEY = 'focus:team-1:Putting:abc';
const KEY2 = 'task:team-1:Range:def';

/** The server, one method at a time, each reply in the order given. A method with none left never replies. */
const replies = { POST: [] as Array<() => Promise<Response>>, GET: [] as Array<() => Promise<Response>>, DELETE: [] as Array<() => Promise<Response>> };
type Method = keyof typeof replies;
const requests: Array<{ method: Method; url: string; body: Record<string, unknown> | null; init: RequestInit }> = [];
const say = (method: Method, ...given: Array<Response | Error | Promise<Response>>) => replies[method].push(...given.map((r) => () => (r instanceof Error ? Promise.reject(r) : Promise.resolve(r))));
const sent = (method: Method) => requests.filter((r) => r.method === method);

const wire = (events: ChatEvent[]) => events.map(encodeChatEvent).join('');
const headers = { 'content-type': 'text/event-stream', 'x-conversation-id': CHAT };
const stored = (events: ChatEvent[]) => new Response(wire(events), { headers });
const json = (status: number, body: Record<string, unknown> = {}, extra: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...extra } });
const dropped = () => new TypeError('Load failed');

/** How to cut the body of a response the test is still writing. */
const cut = new WeakMap<Response, () => void>();
/** A response whose body the test writes as it goes. */
const open = () => {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start: (c) => void (controller = c) });
  const response = new Response(body, { headers });
  cut.set(response, () => controller.error(new DOMException('Aborted', 'AbortError')));
  return {
    response,
    push: (...events: ChatEvent[]) => act(async () => controller.enqueue(new TextEncoder().encode(wire(events)))),
    close: () => act(async () => controller.close()),
    drop: () => act(async () => controller.error(dropped())),
  };
};
const start = (id = 'a1', resumed = false): ChatEvent => ({ type: 'message_start', conversation_id: CHAT, message_id: id, resumed });
const words = (delta: string): ChatEvent => ({ type: 'text_delta', delta });
const over: ChatEvent = { type: 'done', status: 'complete' };
const receipt = (key: string, status: string): ChatEvent => ({ type: 'receipt', part: { type: 'data-action-receipt', id: `receipt-${key}`, data: { status, held_until: '2026-12-22T12:00:08Z' } } });
const confirmed = (key: string): ChatEvent => ({ type: 'decision', key, approved: true });

const cardParts = (key: string, tool: string) =>
  [
    { type: 'data-action-proposal', id: `proposal-${key}`, data: { idempotency_key: key, tool, action: 'Create it', summary: 'Create it.' } },
    { type: `tool-${tool}`, toolCallId: `tu-${key}`, state: 'approval-requested', input: {}, approval: { id: key } },
  ] as ChatUIMessage['parts'];
const question = (over: Record<string, unknown> = {}): ChatUIMessage => ({ id: 'q1', role: 'user', parts: [{ type: 'text', text: 'Make them' }], metadata: { client_turn_id: 'turn-1', ...over } }) as ChatUIMessage;
const withCards: ChatUIMessage[] = [question(), { id: 'a-card', role: 'assistant', parts: [{ type: 'text', text: 'Here.' }, ...cardParts(KEY, 'create_focus_area'), ...cardParts(KEY2, 'create_task')] }];

type Hook = { current: ReturnType<typeof useCoachHelmChat> };
const last = (result: Hook) => result.current.messages.at(-1)!;
const textIn = (m: ChatUIMessage) => m.parts.map((p) => (p.type === 'text' ? p.text : '')).join('');
const cardState = (result: Hook, tool: string) => (result.current.messages.flatMap((m) => m.parts).find((p) => p.type === `tool-${tool}`) as unknown as { state: string }).state;
const receiptOf = (result: Hook, key: string) => (result.current.messages.flatMap((m) => m.parts).find((p) => p.id === `receipt-${key}`)?.data as ActionReceipt | undefined)?.status;
const settled = () => act(async () => new Promise((r) => setTimeout(r, 80)));

const onLine = vi.spyOn(window.navigator, 'onLine', 'get');
const visibility = vi.spyOn(document, 'visibilityState', 'get');
const seen = (state: 'hidden' | 'visible') =>
  act(async () => {
    visibility.mockReturnValue(state);
    document.dispatchEvent(new Event('visibilitychange'));
  });
/** The app put away and brought back, `ms` later. */
const away = async (ms: number) => {
  await seen('hidden');
  const now = Date.now();
  const clock = vi.spyOn(Date, 'now').mockReturnValue(now + ms);
  await seen('visible');
  clock.mockRestore();
};

beforeEach(() => {
  for (const method of Object.keys(replies) as Method[]) replies[method] = [];
  requests.length = 0;
  onLine.mockReturnValue(true);
  visibility.mockReturnValue('visible');
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init: RequestInit = {}) => {
      const method = (init.method ?? 'GET') as Method;
      requests.push({ method, url: String(input), body: init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null, init });
      const reply = replies[method].shift();
      return new Promise<Response>((resolve, reject) => {
        // As a browser does: a request that is let go of rejects, and so does the body of one that was already being read.
        init.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
        void reply?.().then((response) => {
          init.signal?.addEventListener('abort', () => cut.get(response)?.());
          resolve(response);
        }, reject);
      });
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe('an answer this browser stopped hearing', () => {
  it('whose line drops half-way is picked up where the server keeps it, in place of what had arrived, and is never called a failure', async () => {
    const line = open();
    say('POST', line.response);
    const { result } = renderHook(() => useCoachHelmChat());
    act(() => result.current.send('How is Avery?'));
    await line.push(start(), words('Avery is at'));
    await waitFor(() => expect(textIn(last(result))).toBe('Avery is at'));
    await line.drop();

    // The half stays on screen while the rest is fetched.
    await waitFor(() => expect(result.current.phase).toBe('rejoining'));
    expect(result.current.busy).toBe(true);
    expect(textIn(last(result))).toBe('Avery is at');
    expect(sent('GET').map((r) => r.url)).toEqual([`/api/coachhelm/v3/chat/stream?turn=${String(sent('POST')[0]!.body!.client_turn_id)}&conversation=${CHAT}`]);
    expect(result.current.error).toBeUndefined();
  });

  it('is waited for while it is still being written, and drawn once when it is there', async () => {
    say('POST', stored([start(), words('Avery is at')]));
    say('GET', json(202, { answering: true }), stored([start(), words('Avery is at 71.4.'), over]));
    const { result } = renderHook(() => useCoachHelmChat());
    act(() => result.current.send('How is Avery?'));
    await waitFor(() => expect(sent('GET')).toHaveLength(1));
    expect(result.current.busy).toBe(true);
    await waitFor(() => expect(result.current.status).toBe('ready'), { timeout: 3_000 });
    expect(sent('GET')).toHaveLength(2);
    expect(result.current.messages.map((m) => m.role)).toEqual(['user', 'assistant']);
    expect(textIn(last(result))).toBe('Avery is at 71.4.');
    expect(result.current.phase).toBeNull();
    expect(result.current.error).toBeUndefined();
  });

  it('that never reached the server is sent once more, under the same key', async () => {
    say('POST', dropped(), stored([start(), words('71.4.'), over]));
    say('GET', json(404, { kind: 'gone' }));
    const { result } = renderHook(() => useCoachHelmChat());
    act(() => result.current.send('How is Avery?'));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    const [first, second] = sent('POST');
    expect(second!.body).toEqual(first!.body);
    expect(result.current.messages.map((m) => m.role)).toEqual(['user', 'assistant']);
    expect(result.current.error).toBeUndefined();
  });

  it('that another request is already writing (a double send, a second tab) is picked up, in the chat the server names', async () => {
    say('POST', json(409, { error: 'That question is already being answered.', kind: 'rate', reason: 'turn_in_flight' }, { 'x-conversation-id': CHAT }));
    say('GET', stored([start(), words('71.4.'), over]));
    const { result } = renderHook(() => useCoachHelmChat());
    act(() => result.current.send('How is Avery?'));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(sent('GET')[0]!.url).toContain(`conversation=${CHAT}`);
    expect(result.current.conversationId).toBe(CHAT);
    expect(textIn(last(result))).toBe('71.4.');
  });

  it('asked with no connection waits for one, and says so by its phase, not as an error', async () => {
    onLine.mockReturnValue(false);
    say('POST', dropped(), stored([start(), words('71.4.'), over]));
    say('GET', json(404, { kind: 'gone' }));
    const { result } = renderHook(() => useCoachHelmChat());
    act(() => result.current.send('How is Avery?'));
    await waitFor(() => expect(result.current.phase).toBe('rejoining'));
    await settled();
    // Nothing is asked for over a connection the device says it does not have.
    expect(sent('GET')).toHaveLength(0);
    expect(result.current.error).toBeUndefined();
    onLine.mockReturnValue(true);
    act(() => void window.dispatchEvent(new Event('online')));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(textIn(last(result))).toBe('71.4.');
    // The wait asks when the connection is back; the line that had already gone does not ask beside it.
    expect(sent('GET')).toHaveLength(1);
  });

  describe('when the page is opened again part-way', () => {
    it('the thread is waiting from its first paint and the answer arrives without being asked for again', async () => {
      say('GET', stored([start(), words('71.4.'), over]));
      const { result } = renderHook(() => useCoachHelmChat({ conversationId: CHAT, initialMessages: [question({ answering: true })] }));
      expect(result.current).toMatchObject({ busy: true, phase: 'rejoining' });
      await waitFor(() => expect(result.current.status).toBe('ready'));
      expect(sent('GET')[0]!.url).toBe(`/api/coachhelm/v3/chat/stream?turn=turn-1&conversation=${CHAT}`);
      expect(sent('POST')).toHaveLength(0);
      expect(result.current.messages.map((m) => m.role)).toEqual(['user', 'assistant']);
    });

    it('and nothing is coming after all, Try again asks the same question under its own key', async () => {
      say('GET', json(404, { kind: 'lost' }));
      const { result } = renderHook(() => useCoachHelmChat({ conversationId: CHAT, initialMessages: [question({ answering: true })] }));
      await waitFor(() => expect(result.current.error?.kind).toBe('lost'));
      say('POST', stored([start(), words('71.4.'), over]));
      act(() => result.current.retry());
      await waitFor(() => expect(result.current.status).toBe('ready'));
      expect(sent('POST')[0]!.body).toMatchObject({ client_turn_id: 'turn-1', message: 'Make them' });
    });

    it('a thread whose last question was answered, or was left long ago, asks for nothing', async () => {
      renderHook(() => useCoachHelmChat({ conversationId: CHAT, initialMessages: withCards }));
      const { result } = renderHook(() => useCoachHelmChat({ conversationId: CHAT, initialMessages: [question()] }));
      await settled();
      expect(result.current.busy).toBe(false);
      expect(requests).toHaveLength(0);
    });
  });

  describe('when the coach comes back to the app', () => {
    const asked = async (options: Parameters<typeof useCoachHelmChat>[0] = {}) => {
      const line = open();
      say('POST', line.response);
      const { result } = renderHook(() => useCoachHelmChat(options));
      act(() => result.current.send('How is Avery?'));
      await line.push(start(), words('Avery is at'));
      return { line, result };
    };

    it('a line that died without a word gives way to the finished answer', async () => {
      const { result } = await asked();
      say('GET', stored([start(), words('Avery is at 71.4.'), over]));
      await away(60_000);
      await waitFor(() => expect(result.current.status).toBe('ready'));
      expect(textIn(last(result))).toBe('Avery is at 71.4.');
      expect(sent('GET')).toHaveLength(1);
      expect(sent('POST')).toHaveLength(1);
    });

    it('a line that is alive goes on, and the look is let go of', async () => {
      const { line, result } = await asked();
      say('GET', json(202, { answering: true }));
      await away(60_000);
      await line.push(words(' 71.4.'), over);
      await waitFor(() => expect(result.current.status).toBe('ready'));
      expect(textIn(last(result))).toBe('Avery is at 71.4.');
      expect(sent('GET')[0]!.init.signal!.aborted).toBe(true);
    });

    it('a browser that may not ask any more keeps the line it has', async () => {
      const { line, result } = await asked();
      say('GET', json(401, { kind: 'signed_out' }));
      await away(60_000);
      await settled();
      expect(result.current).toMatchObject({ busy: true, error: undefined });
      await line.push(words(' 71.4.'), over);
      await waitFor(() => expect(result.current.status).toBe('ready'));
      expect(textIn(last(result))).toBe('Avery is at 71.4.');
    });

    it('a glance at another app, a player’s Ask, and an idle chat are not checked', async () => {
      await asked();
      await away(1_000);
      expect(sent('GET')).toHaveLength(0);
      await asked({ endpoint: '/player', kept: false });
      const mine = requests.length;
      await away(60_000);
      // The coach's chat above is still open and looks; the player's asks nothing of its own route.
      expect(requests.slice(mine).filter((r) => r.url.startsWith('/player'))).toEqual([]);
      const idle = renderHook(() => useCoachHelmChat());
      const before = requests.length;
      idle.rerender();
      expect(requests).toHaveLength(before);
    });
  });
});

describe('Stop on a question', () => {
  it('is said to the server by the question’s own key, and leaves what arrived, marked as the server stores it', async () => {
    const line = open();
    say('POST', line.response);
    say('DELETE', json(200, { stopped: true, undone: [] }));
    const { result } = renderHook(() => useCoachHelmChat({ conversationId: CHAT }));
    act(() => result.current.send('How is Avery?'));
    await line.push(start(), words('Avery is at'));
    await waitFor(() => expect(textIn(last(result))).toBe('Avery is at'));
    act(() => result.current.stop());

    expect(result.current).toMatchObject({ busy: false, status: 'ready', error: undefined });
    const [asked] = sent('DELETE');
    expect(asked!.body).toEqual({ client_turn_id: sent('POST')[0]!.body!.client_turn_id, conversation_id: CHAT });
    // A page that is closed the moment after Stop still says it.
    expect(asked!.init.keepalive).toBe(true);
    expect(wasStopped(last(result).parts)).toBe(true);
    expect(textIn(last(result))).toBe('Avery is at');
    expect(sent('POST')[0]!.init.signal!.aborted).toBe(true);
    await settled();
    expect(result.current.error).toBeUndefined();
  });

  it('before a word has arrived leaves an answer that says it was stopped, and no failure', async () => {
    say('POST', open().response);
    say('DELETE', json(200, { stopped: true, undone: [] }));
    const { result } = renderHook(() => useCoachHelmChat({ conversationId: CHAT }));
    act(() => result.current.send('How is Avery?'));
    act(() => result.current.stop());
    expect(result.current.messages.map((m) => m.role)).toEqual(['user', 'assistant']);
    expect(wasStopped(last(result).parts)).toBe(true);
  });

  it('then Try again asks it again under its own key, in place of what was stopped', async () => {
    say('POST', open().response, stored([start(), words('71.4.'), over]));
    say('DELETE', json(200, { stopped: true, undone: [] }));
    const { result } = renderHook(() => useCoachHelmChat({ conversationId: CHAT }));
    act(() => result.current.send('How is Avery?'));
    act(() => result.current.stop());
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(sent('POST')[1]!.body!.client_turn_id).toBe(sent('POST')[0]!.body!.client_turn_id);
    expect(result.current.messages.map((m) => m.role)).toEqual(['user', 'assistant']);
    expect(wasStopped(last(result).parts)).toBe(false);
  });

  it('a server that cannot be told changes nothing here: the answer is stopped on screen all the same', async () => {
    say('POST', open().response);
    say('DELETE', dropped());
    const { result } = renderHook(() => useCoachHelmChat({ conversationId: CHAT }));
    act(() => result.current.send('How is Avery?'));
    act(() => result.current.stop());
    await settled();
    expect(result.current).toMatchObject({ status: 'ready', error: undefined });
  });

  describe('that began the chat, before the server had named it', () => {
    /** A first question, stopped at once; `name` is the server's answer to it, whenever that comes. */
    const stoppedEarly = async () => {
      let name!: (r: Response) => void;
      say('POST', new Promise<Response>((resolve) => (name = resolve)));
      say('DELETE', json(200, { stopped: false, undone: [] }));
      const onConversationId = vi.fn();
      const { result } = renderHook(() => useCoachHelmChat({ onConversationId }));
      act(() => result.current.send('How is Avery?'));
      await waitFor(() => expect(sent('POST')).toHaveLength(1));
      act(() => result.current.stop());
      return { result, onConversationId, name: () => act(async () => name(open().response)) };
    };

    it('still learns the name, so a reload finds the chat, and then lets the request go', async () => {
      const { result, onConversationId, name } = await stoppedEarly();
      expect(sent('POST')[0]!.init.signal!.aborted).toBe(false);
      await name();
      await waitFor(() => expect(onConversationId).toHaveBeenCalledWith(CHAT));
      expect(result.current.conversationId).toBe(CHAT);
      expect(sent('POST')[0]!.init.signal!.aborted).toBe(true);
    });

    it('the next question waits for it and goes into the same chat', async () => {
      const { result, name } = await stoppedEarly();
      say('POST', stored([start('a2'), words('74.'), over]));
      act(() => result.current.send('And Blake?'));
      await settled();
      expect(sent('POST')).toHaveLength(1);
      await name();
      await waitFor(() => expect(result.current.status).toBe('ready'));
      expect(sent('POST')[1]!.body).toMatchObject({ conversation_id: CHAT, message: 'And Blake?' });
    });

    it('a new chat started meanwhile keeps its own name', async () => {
      const { result, onConversationId, name } = await stoppedEarly();
      act(() => result.current.newConversation());
      await name();
      await settled();
      expect(onConversationId).not.toHaveBeenCalled();
      expect(result.current.conversationId).toBeNull();
    });

    it('a name that takes too long is not waited for, and does not pull the page back when it comes', async () => {
      const { result, onConversationId, name } = await stoppedEarly();
      const OTHER = '7b0c8c5e-5d0e-4d58-9d0b-0d2d1f1f4a99';
      say('POST', new Response(wire([{ type: 'message_start', conversation_id: OTHER, message_id: 'a2', resumed: false }, words('74.'), over]), { headers: { ...headers, 'x-conversation-id': OTHER } }));
      act(() => result.current.send('And Blake?'));
      await waitFor(() => expect(result.current.status).toBe('ready'), { timeout: 6_000 });
      expect(sent('POST')[1]!.body).toMatchObject({ conversation_id: null });
      await name();
      await settled();
      expect(result.current.conversationId).toBe(OTHER);
      expect(onConversationId.mock.calls).toEqual([[OTHER]]);
    }, 10_000);
  });
});

describe('Stop while a card is going through', () => {
  /** A Confirm on its way, its line open and nothing said yet. */
  const pressed = async (press: (chat: ReturnType<typeof useCoachHelmChat>) => void) => {
    const line = open();
    let undone!: (keys: string[]) => void;
    say('POST', line.response);
    say('DELETE', new Promise<Response>((resolve) => (undone = (keys) => resolve(json(200, { stopped: true, undone: keys })))));
    const { result } = renderHook(() => useCoachHelmChat({ conversationId: CHAT, initialMessages: withCards }));
    act(() => press(result.current));
    await line.push(start('a-card', true));
    return { line, result, undone: (...keys: string[]) => act(async () => undone(keys)) };
  };
  const one = () => pressed((chat) => chat.approve(KEY));

  it('names the card, gives the coach the box back at once, and says nothing was stopped: the card says how it ended', async () => {
    const { line, result, undone } = await one();
    await line.push(confirmed(KEY), receipt(KEY, 'held'));
    await waitFor(() => expect(receiptOf(result, KEY)).toBe('held'));
    act(() => result.current.stop());
    expect(sent('DELETE')[0]!.body).toEqual({ client_turn_id: sent('POST')[0]!.body!.client_turn_id, conversation_id: CHAT, cards: [KEY] });
    expect(result.current).toMatchObject({ busy: false, status: 'ready', error: undefined });
    expect(wasStopped(last(result).parts)).toBe(false);
    // The request is still read, for the card.
    expect(sent('POST')[0]!.init.signal!.aborted).toBe(false);
    await undone(KEY);
    await waitFor(() => expect(receiptOf(result, KEY)).toBe('cancelled'));
    // Pressing Stop is not a failed Confirm that Try again would send again.
    expect(cardState(result, 'create_task')).toBe('approval-requested');
  });

  it('before its hold began: it stays on its way, with nothing to press, and is never counted down', async () => {
    const { line, result, undone } = await one();
    act(() => result.current.stop());
    expect(cardState(result, 'create_focus_area')).toBe('approval-responded');
    await line.push(confirmed(KEY), receipt(KEY, 'held'));
    await settled();
    expect(receiptOf(result, KEY)).toBeUndefined();
    await undone(KEY);
    await waitFor(() => expect(receiptOf(result, KEY)).toBe('cancelled'));
  });

  it('too late: what happened is drawn, and nothing else of the answer is', async () => {
    const { line, result, undone } = await one();
    act(() => result.current.stop());
    await undone();
    await line.push(confirmed(KEY), receipt(KEY, 'held'), receipt(KEY, 'completed'), words('Done: it is on the board.'), over);
    await line.close();
    await waitFor(() => expect(receiptOf(result, KEY)).toBe('completed'));
    expect(textIn(last(result))).toBe('Here.');
  });

  it('several at once: each is named, and each says how it ended', async () => {
    const { result, undone } = await pressed((chat) => chat.approveAll!());
    act(() => result.current.stop());
    expect(sent('DELETE')[0]!.body).toMatchObject({ cards: [KEY, KEY2] });
    await undone(KEY, KEY2);
    await waitFor(() => expect([receiptOf(result, KEY), receiptOf(result, KEY2)]).toEqual(['cancelled', 'cancelled']));
  });

  it('a line that ends without a word on the card gives it back to press, or leaves it to its own hold when one began', async () => {
    const nothing = await one();
    act(() => nothing.result.current.stop());
    await nothing.undone();
    await nothing.line.drop();
    await waitFor(() => expect(cardState(nothing.result, 'create_focus_area')).toBe('approval-requested'));

    const held = await one();
    act(() => held.result.current.stop());
    await held.undone();
    await held.line.push(confirmed(KEY), receipt(KEY, 'held'));
    await held.line.drop();
    await waitFor(() => expect(receiptOf(held.result, KEY)).toBe('held'));
  });

  it('a question asked straight after goes, and does not cut off what is still to be heard of the card', async () => {
    const { result, undone } = await one();
    act(() => result.current.stop());
    say('POST', stored([start('a2'), words('71.4.'), over]));
    act(() => result.current.send('How is Avery?'));
    await waitFor(() => expect(textIn(last(result))).toBe('71.4.'));
    expect(sent('POST')[0]!.init.signal!.aborted).toBe(false);
    await undone(KEY);
    await waitFor(() => expect(receiptOf(result, KEY)).toBe('cancelled'));
    expect(textIn(last(result))).toBe('71.4.');
  });

  it('a Cancel or an edit has nothing to take back, and no card is named', async () => {
    const { result } = await pressed((chat) => chat.deny(KEY));
    act(() => result.current.stop());
    expect(sent('DELETE')[0]!.body).not.toHaveProperty('cards');
  });

  it('forgets the cards that were queued behind it', async () => {
    const { line, result, undone } = await one();
    act(() => result.current.approve(KEY2));
    act(() => result.current.stop());
    await undone(KEY);
    await line.push(over);
    await line.close();
    await settled();
    expect(sent('POST')).toHaveLength(1);
    expect(cardState(result, 'create_task')).toBe('approval-requested');
  });
});
