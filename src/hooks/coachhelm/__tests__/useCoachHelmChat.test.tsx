import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { encodeChatEvent, type ChatEvent, type ChatUIMessage } from '@/lib/coachhelm/v3/chat/engine/protocol';
import { describeChatError } from '@/lib/coachhelm/v3/chat/error-message';
import { useCoachHelmChat } from '../useCoachHelmChat';

/**
 * The hook against the wire protocol. The failure these guard against is the old one: the browser owned the thread and
 * re-sent it, and a Confirm was a local state change that had to be turned into a resubmit of everything. Now a request
 * carries one new message or one decision, and nothing else.
 */

const CONVERSATION = '7b0c8c5e-5d0e-4d58-9d0b-0d2d1f1f4a11';
const KEY = 'focus:team-1:Putting:abc';

const sse = (events: ChatEvent[], init: ResponseInit = {}) =>
  new Response(events.map(encodeChatEvent).join(''), { ...init, headers: { 'content-type': 'text/event-stream', 'x-conversation-id': CONVERSATION, ...(init.headers ?? {}) } });

const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>();
const bodyOf = (call: number): Record<string, unknown> => JSON.parse(String(fetchMock.mock.calls[call]![1]!.body)) as Record<string, unknown>;

const answer = (text: string): ChatEvent[] => [
  { type: 'message_start', conversation_id: CONVERSATION, message_id: 'a1', resumed: false },
  { type: 'read_started', id: 'progress-1', label: 'Reading Avery’s rounds', tool: 'get_player_stats' },
  { type: 'read_finished', id: 'progress-1', label: 'Reading Avery’s rounds', tool: 'get_player_stats', state: 'done' },
  { type: 'text_delta', delta: text.slice(0, 4) },
  { type: 'text_delta', delta: text.slice(4) },
  { type: 'usage', input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 0 },
  { type: 'done', status: 'complete' },
];

const waitingCard: ChatUIMessage = {
  id: 'a-card',
  role: 'assistant',
  parts: [
    { type: 'text', text: 'Here is the focus area.' },
    { type: 'data-action-proposal', id: `proposal-${KEY}`, data: { idempotency_key: KEY, tool: 'create_focus_area', summary: 'Create it.' } },
    { type: 'tool-create_focus_area', toolCallId: 'tu_1', state: 'approval-requested', input: {}, approval: { id: KEY } },
  ],
};

const onLine = vi.spyOn(window.navigator, 'onLine', 'get');
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  onLine.mockReturnValue(true);
});
afterEach(() => vi.unstubAllGlobals());

describe('useCoachHelmChat', () => {
  it('sends only the new message, never the thread, and folds the stream into the answer', async () => {
    fetchMock.mockResolvedValueOnce(sse(answer('Avery is at 71.4.')));
    const onConversationId = vi.fn();
    const { result } = renderHook(() => useCoachHelmChat({ surface: 'quick_chat', onConversationId, initialMessages: [{ id: 'old', role: 'assistant', parts: [{ type: 'text', text: 'Earlier.' }] }] }));

    act(() => result.current.send('  How is Avery scoring?  '));
    expect(result.current.busy).toBe(true);
    await waitFor(() => expect(result.current.status).toBe('ready'));

    const body = bodyOf(0);
    expect(body).toMatchObject({ conversation_id: null, surface: 'quick_chat', message: 'How is Avery scoring?' });
    expect(typeof body.client_turn_id).toBe('string');
    expect(body).not.toHaveProperty('messages');

    expect(result.current.conversationId).toBe(CONVERSATION);
    expect(onConversationId).toHaveBeenCalledWith(CONVERSATION);
    expect(result.current.messages.map((m) => m.role)).toEqual(['assistant', 'user', 'assistant']);
    expect(result.current.messages.at(-1)!.parts).toEqual([
      { type: 'data-progress', id: 'progress-1', data: { label: 'Reading Avery’s rounds', tool: 'get_player_stats', state: 'done', done: 'Reading Avery’s rounds' } },
      { type: 'text', text: 'Avery is at 71.4.' },
    ]);
    expect(result.current.error).toBeUndefined();
  });

  it('the next question carries the conversation id the server minted', async () => {
    fetchMock.mockResolvedValueOnce(sse(answer('One.'))).mockResolvedValueOnce(sse(answer('Two.').map((e) => (e.type === 'message_start' ? { ...e, message_id: 'a2' } : e))));
    const { result } = renderHook(() => useCoachHelmChat());
    act(() => result.current.send('First'));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    act(() => result.current.send('Second'));
    await waitFor(() => expect(result.current.messages).toHaveLength(4));
    expect(bodyOf(1)).toMatchObject({ conversation_id: CONVERSATION, message: 'Second' });
    expect(bodyOf(1).client_turn_id).not.toBe(bodyOf(0).client_turn_id);
  });

  it('passes on where the chat was opened from with each new message, as it is at that moment, and never with a decision', async () => {
    fetchMock
      .mockResolvedValueOnce(sse(answer('One.')))
      .mockResolvedValueOnce(sse(answer('Two.').map((e) => (e.type === 'message_start' ? { ...e, message_id: 'a2' } : e))))
      .mockResolvedValueOnce(sse([{ type: 'message_start', conversation_id: CONVERSATION, message_id: 'a-card', resumed: true }, { type: 'decision', key: KEY, approved: false }, { type: 'done', status: 'complete' }]));
    const { result, rerender } = renderHook(({ screen }: { screen: Record<string, unknown> | null }) => useCoachHelmChat({ screen, initialMessages: [waitingCard], conversationId: CONVERSATION }), {
      initialProps: { screen: { screen: 'roster', player_id: 'p-1' } as Record<string, unknown> | null },
    });
    act(() => result.current.send('Who is this?'));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(bodyOf(0).screen).toEqual({ screen: 'roster', player_id: 'p-1' });

    // The coach moved to another screen: the next message says so. No caller has to re-create the hook.
    rerender({ screen: { screen: 'stats' } });
    act(() => result.current.send('And here?'));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(bodyOf(1).screen).toEqual({ screen: 'stats' });

    // A decision continues a turn that already has its context.
    act(() => result.current.deny(KEY));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(bodyOf(2)).not.toHaveProperty('screen');
    expect(bodyOf(2)).toMatchObject({ decision: { key: KEY, approved: false } });
  });

  it('keeps what the server says about the turn: when it began, the screen it resolved, and that the model is thinking', async () => {
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      async start(controller) {
        controller.enqueue(encoder.encode(encodeChatEvent({ type: 'message_start', conversation_id: CONVERSATION, message_id: 'a1', resumed: false, started_at: '2026-11-10T12:00:00.000Z', context: { screen: 'roster', label: 'Roster' } })));
        controller.enqueue(encoder.encode(encodeChatEvent({ type: 'phase', phase: 'thinking' })));
        await held;
        controller.enqueue(encoder.encode(encodeChatEvent({ type: 'text_delta', delta: 'Avery.' })));
        controller.enqueue(encoder.encode(encodeChatEvent({ type: 'done', status: 'complete', duration_ms: 1200 })));
        controller.close();
      },
    });
    fetchMock.mockResolvedValueOnce(new Response(body, { headers: { 'content-type': 'text/event-stream' } }));
    const { result } = renderHook(() => useCoachHelmChat());
    act(() => result.current.send('Who is this?'));
    await waitFor(() => expect(result.current.phase).toBe('thinking'));
    // Thinking is not yet an answer arriving.
    expect(result.current.status).toBe('submitted');
    release();
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.phase).toBeNull();
    expect(result.current.messages.at(-1)).toMatchObject({ id: 'a1', metadata: { started_at: '2026-11-10T12:00:00.000Z', context: { screen: 'roster', label: 'Roster' } }, parts: [{ type: 'text', text: 'Avery.' }] });
  });

  it('a card withdrawn by a new question is marked in the earlier message that holds it', async () => {
    fetchMock.mockResolvedValueOnce(
      sse([
        { type: 'message_start', conversation_id: CONVERSATION, message_id: 'a2', resumed: false },
        { type: 'decision', key: KEY, approved: false, reason: 'superseded', message_id: 'a-card' },
        { type: 'text_delta', delta: 'Blake is at 74.' },
        { type: 'done', status: 'complete' },
      ]),
    );
    const { result } = renderHook(() => useCoachHelmChat({ initialMessages: [waitingCard], conversationId: CONVERSATION }));
    act(() => result.current.send('Actually, how is Blake?'));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    const card = result.current.messages.find((m) => m.id === 'a-card')!.parts.find((p) => p.type === 'tool-create_focus_area');
    expect(card).toMatchObject({ state: 'output-denied', approval: { id: KEY, approved: false, reason: 'superseded' } });
    expect(result.current.messages.at(-1)!.parts).toEqual([{ type: 'text', text: 'Blake is at 74.' }]);
  });

  it('a Confirm whose connection was lost: the next answer brings the card and its receipt up to date in the earlier message', async () => {
    const receipt = { type: 'data-action-receipt' as const, id: `receipt-${KEY}`, data: { idempotency_key: KEY, status: 'completed', summary: 'Created the focus area.' } };
    fetchMock.mockResolvedValueOnce(
      sse([
        { type: 'message_start', conversation_id: CONVERSATION, message_id: 'a2', resumed: false },
        { type: 'decision', key: KEY, approved: true, message_id: 'a-card' },
        { type: 'receipt', part: receipt, message_id: 'a-card' },
        { type: 'text_delta', delta: 'Blake is at 74.' },
        { type: 'done', status: 'complete' },
      ]),
    );
    const { result } = renderHook(() => useCoachHelmChat({ initialMessages: [waitingCard], conversationId: CONVERSATION }));
    act(() => result.current.send('How is Blake?'));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    const earlier = result.current.messages.find((m) => m.id === 'a-card')!.parts;
    expect(earlier.find((p) => p.type === 'tool-create_focus_area')).toMatchObject({ state: 'approval-responded', approval: { id: KEY, approved: true } });
    expect(earlier.find((p) => p.type === 'data-action-receipt')).toEqual(receipt);
    // Nothing of the earlier card lands in the new answer.
    expect(result.current.messages.at(-1)!.parts).toEqual([{ type: 'text', text: 'Blake is at 74.' }]);
  });

  it('an edit to a waiting card sends only the changed fields, replaces the card in place, and the Confirm that follows says which card was on screen', async () => {
    const revised = { type: 'data-action-proposal' as const, id: `proposal-${KEY}`, data: { idempotency_key: KEY, tool: 'create_focus_area', summary: 'Create the other one.', revision: 1 } };
    fetchMock
      .mockResolvedValueOnce(
        sse([
          { type: 'message_start', conversation_id: CONVERSATION, message_id: 'a-card', resumed: true },
          { type: 'proposal', part: revised },
          { type: 'part', part: { type: 'data-card-revision', id: `revision-${KEY}`, data: { key: KEY, accepted: true } } },
          { type: 'done', status: 'awaiting_decision' },
        ]),
      )
      .mockResolvedValueOnce(sse([{ type: 'message_start', conversation_id: CONVERSATION, message_id: 'a-card', resumed: true }, { type: 'decision', key: KEY, approved: true }, { type: 'done', status: 'complete' }]));
    const { result } = renderHook(() => useCoachHelmChat({ initialMessages: [waitingCard], conversationId: CONVERSATION }));

    act(() => result.current.revise!(KEY, { title: 'The other one' }));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    // A card never edited carries no revision, and the request says nothing of one.
    expect(bodyOf(0)).toMatchObject({ conversation_id: CONVERSATION, decision: { key: KEY, edits: { title: 'The other one' } } });
    expect(bodyOf(0).decision).not.toHaveProperty('revision');
    expect(bodyOf(0)).not.toHaveProperty('message');
    // One message, one card, replaced in place and still waiting; the notice sits beside it.
    expect(result.current.messages).toHaveLength(1);
    const parts = result.current.messages[0]!.parts;
    expect(parts.filter((p) => p.type === 'data-action-proposal')).toEqual([revised]);
    expect(parts.find((p) => p.type === 'data-card-revision')).toMatchObject({ data: { key: KEY, accepted: true } });
    expect(parts.find((p) => p.type === 'tool-create_focus_area')).toMatchObject({ state: 'approval-requested' });

    act(() => result.current.approve(KEY));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(bodyOf(1).decision).toEqual({ key: KEY, approved: true, revision: 1 });
  });

  it('every failure carries its kind: the server’s on a stream or a refusal, the browser’s own for a dropped connection', async () => {
    const { result } = renderHook(() => useCoachHelmChat({ initialMessages: [waitingCard], conversationId: CONVERSATION }));
    const kindAfter = async (arrange: () => void, act_: () => void) => {
      arrange();
      act(act_);
      await waitFor(() => expect(result.current.status).toBe('error'));
      return result.current.error?.kind;
    };
    const stream = (kind: 'truncated' | undefined) => sse([{ type: 'message_start', conversation_id: CONVERSATION, message_id: `m-${Math.random()}`, resumed: false }, { type: 'error', message: 'A sentence.', action: 'none', ...(kind ? { kind } : {}) }, { type: 'done', status: 'failed' }]);
    expect(await kindAfter(() => fetchMock.mockResolvedValueOnce(stream('truncated')), () => result.current.send('One'))).toBe('truncated');
    // A server that names no kind (an older deployment) is a model fault.
    expect(await kindAfter(() => fetchMock.mockResolvedValueOnce(stream(undefined)), () => result.current.send('Two'))).toBe('model');
    const refusal = (status: number, body: Record<string, unknown>) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    expect(await kindAfter(() => fetchMock.mockResolvedValueOnce(refusal(429, { error: 'Limit reached.', reason: 'budget_gated', kind: 'budget' })), () => result.current.send('Three'))).toBe('budget');
    expect(await kindAfter(() => fetchMock.mockResolvedValueOnce(refusal(429, { error: 'Too many requests. Please slow down.' })), () => result.current.send('Four'))).toBe('rate');
    expect(await kindAfter(() => fetchMock.mockResolvedValueOnce(refusal(401, { error: 'Unauthorized' })), () => result.current.send('Five'))).toBe('signed_out');
    expect(await kindAfter(() => fetchMock.mockResolvedValueOnce(refusal(404, { error: 'Conversation not found', kind: 'gone' })), () => result.current.send('Six'))).toBe('gone');
    // The connection dropped: an answer that never arrived is `lost`, a Confirm whose response was lost is `card_retry`. Changed on purpose
    // (22 Dec 2026): `lost` is said once the server has none of the answer and a second try of the question has dropped too.
    const nothingComing = () => refusal(404, { error: 'No answer is coming.', kind: 'lost' });
    const dropsTwice = () => fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(nothingComing()).mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(nothingComing());
    expect(await kindAfter(dropsTwice, () => result.current.send('Seven'))).toBe('lost');
    expect(await kindAfter(() => fetchMock.mockRejectedValueOnce(new TypeError('Load failed')), () => result.current.approve(KEY))).toBe('card_retry');
  });

  // Changed on purpose (22 Dec 2026): a coach's question asked with no connection waits for it (see "an answer this browser stopped
  // hearing"). `offline` is what is said where no thread is kept, a player's Ask, and there is nothing to wait for.
  it('where no thread is kept, a dropped line is a failure at once: offline when the device is, lost when it is not', async () => {
    const { result } = renderHook(() => useCoachHelmChat({ endpoint: '/player', kept: false }));
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    act(() => result.current.send('One'));
    await waitFor(() => expect(result.current.error?.kind).toBe('lost'));
    onLine.mockReturnValue(false);
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    act(() => result.current.send('Two'));
    await waitFor(() => expect(result.current.error?.kind).toBe('offline'));
    // Two questions, two requests: nothing was looked for and nothing was sent again.
    expect(fetchMock.mock.calls.map((c) => c[1]!.method)).toEqual(['POST', 'POST']);
  });

  it('where no thread is kept, a question takes the last messages on the page with it; where one is, it does not (CH-C10)', async () => {
    const second = (id: string) => sse(answer('Better.').map((e) => (e.type === 'message_start' ? { ...e, message_id: id } : e)));
    const player = renderHook(() => useCoachHelmChat({ kept: false }));
    fetchMock.mockResolvedValueOnce(sse(answer('You make 38.4%. [e1]'))).mockResolvedValueOnce(second('a2'));
    act(() => player.result.current.send('How is my putting?'));
    await waitFor(() => expect(player.result.current.status).toBe('ready'));
    act(() => player.result.current.send('What about last month?'));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(player.result.current.status).toBe('ready'));
    expect(bodyOf(0)).not.toHaveProperty('earlier');
    expect(bodyOf(1).earlier).toEqual([{ role: 'user', text: 'How is my putting?' }, { role: 'assistant', text: 'You make 38.4%.' }]);

    const coach = renderHook(() => useCoachHelmChat({ conversationId: CONVERSATION }));
    fetchMock.mockResolvedValueOnce(sse(answer('Steady.'))).mockResolvedValueOnce(second('a3'));
    act(() => coach.result.current.send('How is the putting?'));
    await waitFor(() => expect(coach.result.current.status).toBe('ready'));
    act(() => coach.result.current.send('And last month?'));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(4));
    expect(bodyOf(3)).not.toHaveProperty('earlier');
  });

  it('a question about a tapped thing carries the typed reference, keeps what the server accepted, and a retry carries it again', async () => {
    const about = { evidence_ref: 'e3', key: 'metric:sg_putting@p1' };
    fetchMock
      .mockResolvedValueOnce(sse([{ type: 'message_start', conversation_id: CONVERSATION, message_id: 'a1', resumed: false, about }, { type: 'error', message: 'That did not work.', action: 'retry', kind: 'model' }, { type: 'done', status: 'failed' }]))
      .mockResolvedValueOnce(sse([{ type: 'message_start', conversation_id: CONVERSATION, message_id: 'a1', resumed: false, about }, { type: 'text_delta', delta: 'From 6 to 10 feet.' }, { type: 'done', status: 'complete' }]))
      .mockResolvedValueOnce(sse(answer('Plain.').map((e) => (e.type === 'message_start' ? { ...e, message_id: 'a2' } : e))));
    const { result } = renderHook(() => useCoachHelmChat({ conversationId: CONVERSATION }));
    act(() => result.current.send('Why is this low?', { about }));
    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(bodyOf(0)).toMatchObject({ message: 'Why is this low?', about });
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(bodyOf(1)).toMatchObject({ message: 'Why is this low?', about });
    expect(bodyOf(1).client_turn_id).toBe(bodyOf(0).client_turn_id);
    expect(result.current.messages.at(-1)!.metadata).toMatchObject({ about });
    // The next plain question says nothing of it.
    act(() => result.current.send('And overall?'));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(bodyOf(2)).not.toHaveProperty('about');
  });

  it('a caller that supplies no screen sends none', async () => {
    fetchMock.mockResolvedValueOnce(sse(answer('One.')));
    const { result } = renderHook(() => useCoachHelmChat());
    act(() => result.current.send('First'));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(bodyOf(0)).not.toHaveProperty('screen');
  });

  it('Confirm sends the decision by the card’s key and the receipt lands in the same message', async () => {
    fetchMock.mockResolvedValueOnce(
      sse([
        { type: 'message_start', conversation_id: CONVERSATION, message_id: 'a-card', resumed: true },
        { type: 'decision', key: KEY, approved: true },
        { type: 'receipt', part: { type: 'data-action-receipt', id: `receipt-${KEY}`, data: { status: 'held', held_until: '2026-11-10T12:00:08Z' } } },
        { type: 'text_delta', delta: ' It is held for a few seconds.' },
        { type: 'done', status: 'complete' },
      ]),
    );
    const { result } = renderHook(() => useCoachHelmChat({ conversationId: CONVERSATION, initialMessages: [{ id: 'u1', role: 'user', parts: [{ type: 'text', text: 'Make it' }] }, waitingCard] }));

    act(() => result.current.approve(KEY));
    await waitFor(() => expect(result.current.status).toBe('ready'));

    const body = bodyOf(0);
    expect(body).toMatchObject({ conversation_id: CONVERSATION, decision: { key: KEY, approved: true } });
    expect(body).not.toHaveProperty('message');
    expect(body).not.toHaveProperty('messages');

    // No second assistant message: the decision continued the turn that holds the card.
    expect(result.current.messages).toHaveLength(2);
    const parts = result.current.messages[1]!.parts;
    expect(parts.find((p) => p.type === 'tool-create_focus_area')).toMatchObject({ state: 'approval-responded', approval: { id: KEY, approved: true } });
    expect(parts.find((p) => p.type === 'data-action-receipt')).toMatchObject({ id: `receipt-${KEY}`, data: { status: 'held' } });
    expect(parts.at(-1)).toEqual({ type: 'text', text: ' It is held for a few seconds.' });
  });

  it('a second card pressed while the first Confirm is still open is not lost: it is sent when the first has finished, and a repeat press is sent once', async () => {
    const KEY2 = 'task:team-1:Range:def';
    const twoCards: ChatUIMessage = {
      ...waitingCard,
      parts: [
        ...waitingCard.parts,
        { type: 'data-action-proposal', id: `proposal-${KEY2}`, data: { idempotency_key: KEY2, tool: 'create_task', summary: 'Create the task.', revision: 2 } },
        { type: 'tool-create_task', toolCallId: 'tu_2', state: 'approval-requested', input: {}, approval: { id: KEY2 } },
      ],
    };
    // The first Confirm's response stays open (its Undo window) until the test lets it finish.
    let finishFirst: () => void = () => undefined;
    const encoder = new TextEncoder();
    const first = new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(encoder.encode(encodeChatEvent({ type: 'message_start', conversation_id: CONVERSATION, message_id: 'a-card', resumed: true }) + encodeChatEvent({ type: 'decision', key: KEY, approved: true })));
          finishFirst = () => {
            controller.enqueue(encoder.encode(encodeChatEvent({ type: 'done', status: 'awaiting_decision' })));
            controller.close();
          };
        },
      }),
      { headers: { 'content-type': 'text/event-stream', 'x-conversation-id': CONVERSATION } },
    );
    fetchMock
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce(sse([{ type: 'message_start', conversation_id: CONVERSATION, message_id: 'a-card', resumed: true }, { type: 'decision', key: KEY2, approved: true }, { type: 'done', status: 'complete' }]));
    const { result } = renderHook(() => useCoachHelmChat({ initialMessages: [twoCards], conversationId: CONVERSATION }));

    act(() => result.current.approve(KEY));
    await waitFor(() => expect(result.current.messages[0]!.parts.find((p) => p.type === 'tool-create_focus_area')).toMatchObject({ state: 'approval-responded' }));
    // Pressed twice while the first is open, and the first pressed again: one request each, no more.
    act(() => result.current.approve(KEY2));
    act(() => result.current.approve(KEY2));
    act(() => result.current.approve(KEY));
    expect(fetchMock).toHaveBeenCalledTimes(1);

    act(() => finishFirst());
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(bodyOf(1).decision).toEqual({ key: KEY2, approved: true, revision: 2 });
    expect(result.current.messages[0]!.parts.find((p) => p.type === 'tool-create_task')).toMatchObject({ state: 'approval-responded' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('approve all names every waiting card with the revision on screen, and a card the batch reopens waits again', async () => {
    const KEY2 = 'task:team-1:Range:def';
    const twoCards: ChatUIMessage = {
      ...waitingCard,
      parts: [
        ...waitingCard.parts,
        { type: 'data-action-proposal', id: `proposal-${KEY2}`, data: { idempotency_key: KEY2, tool: 'create_task', summary: 'Create the task.', revision: 2 } },
        { type: 'tool-create_task', toolCallId: 'tu_2', state: 'approval-requested', input: {}, approval: { id: KEY2 } },
      ],
    };
    const held = (key: string) => ({ type: 'receipt' as const, part: { type: 'data-action-receipt' as const, id: `receipt-${key}`, data: { status: 'held', held_until: '2026-11-10T12:00:08Z' } } });
    fetchMock.mockResolvedValueOnce(
      sse([
        { type: 'message_start', conversation_id: CONVERSATION, message_id: 'a-card', resumed: true },
        { type: 'decision', key: KEY, approved: true },
        held(KEY),
        { type: 'decision', key: KEY2, approved: true },
        held(KEY2),
        { type: 'receipt', part: { type: 'data-action-receipt', id: `receipt-${KEY}`, data: { status: 'failed', summary: 'Could not create that.' } } },
        { type: 'decision_reopened', key: KEY2, reason: 'batch_stopped' },
        { type: 'done', status: 'awaiting_decision' },
      ]),
    );
    const { result } = renderHook(() => useCoachHelmChat({ initialMessages: [twoCards], conversationId: CONVERSATION }));
    act(() => result.current.approveAll!());
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(bodyOf(0)).toMatchObject({ conversation_id: CONVERSATION, approve_all: { cards: [{ key: KEY }, { key: KEY2, revision: 2 }] } });
    expect(bodyOf(0)).not.toHaveProperty('decision');
    const parts = result.current.messages[0]!.parts;
    expect(parts.find((p) => p.type === 'tool-create_focus_area')).toMatchObject({ state: 'approval-responded' });
    expect(parts.find((p) => p.type === 'tool-create_task')).toMatchObject({ state: 'approval-requested', approval: { id: KEY2 } });
    expect(parts.filter((p) => p.type === 'data-action-receipt').map((p) => [p.id, (p.data as { status: string }).status])).toEqual([[`receipt-${KEY}`, 'failed']]);
    // Nothing waiting: nothing is sent.
    const { result: none } = renderHook(() => useCoachHelmChat({ initialMessages: [], conversationId: CONVERSATION }));
    act(() => none.current.approveAll!());
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('Cancel sends approved false for the same key', async () => {
    fetchMock.mockResolvedValueOnce(sse([{ type: 'message_start', conversation_id: CONVERSATION, message_id: 'a-card', resumed: true }, { type: 'decision', key: KEY, approved: false }, { type: 'done', status: 'complete' }]));
    const { result } = renderHook(() => useCoachHelmChat({ conversationId: CONVERSATION, initialMessages: [waitingCard] }));
    act(() => result.current.deny(KEY));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(bodyOf(0)).toMatchObject({ decision: { key: KEY, approved: false } });
    expect(result.current.messages[0]!.parts.find((p) => p.type === 'tool-create_focus_area')).toMatchObject({ state: 'output-denied' });
  });

  it('a Confirm whose response was lost can be tried again: the same decision is sent, not a new question', async () => {
    fetchMock
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(sse([{ type: 'message_start', conversation_id: CONVERSATION, message_id: 'a-card', resumed: true }, { type: 'decision', key: KEY, approved: true }, { type: 'done', status: 'complete' }]));
    const { result } = renderHook(() => useCoachHelmChat({ conversationId: CONVERSATION, initialMessages: [waitingCard] }));
    act(() => result.current.approve(KEY));
    await waitFor(() => expect(result.current.status).toBe('error'));
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(bodyOf(1)).toMatchObject({ decision: { key: KEY, approved: true } });
    expect(bodyOf(1)).not.toHaveProperty('message');
    expect(result.current.messages).toHaveLength(1);
  });

  it('a refused request is an error the thread can explain', async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: 'You have reached today’s analysis limit for your program. It resets tomorrow.', reason: 'budget_gated' }), { status: 429 }));
    const { result } = renderHook(() => useCoachHelmChat());
    act(() => result.current.send('Hello'));
    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(describeChatError(result.current.error)).toEqual({ message: 'You have reached today’s analysis limit for your program. It resets tomorrow.', recovery: 'none' });
  });

  it('a server error event is shown in the coach’s words, and Try again asks under the same key', async () => {
    fetchMock
      .mockResolvedValueOnce(sse([{ type: 'message_start', conversation_id: CONVERSATION, message_id: 'a1', resumed: false }, { type: 'text_delta', delta: 'Avery is' }, { type: 'error', message: 'The model quota is exhausted.', action: 'retry' }, { type: 'done', status: 'failed' }]))
      .mockResolvedValueOnce(sse(answer('Avery is at 71.4.').map((e) => (e.type === 'message_start' ? { ...e, message_id: 'a2' } : e))));
    const { result } = renderHook(() => useCoachHelmChat());
    act(() => result.current.send('How is Avery scoring?'));
    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(describeChatError(result.current.error).message).toBe('The model quota is exhausted.');

    act(() => result.current.retry());
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(bodyOf(1).client_turn_id).toBe(bodyOf(0).client_turn_id);
    expect(bodyOf(1).message).toBe('How is Avery scoring?');
    // One question, one answer: the failed fragment is replaced, not kept beside the new answer.
    expect(result.current.messages.map((m) => m.role)).toEqual(['user', 'assistant']);
    expect(result.current.messages[1]!.parts.at(-1)).toEqual({ type: 'text', text: 'Avery is at 71.4.' });
    expect(result.current.error).toBeUndefined();
  });

  // S5 / audit 2026-12-02 finding 4: a chat reopened on a turn cut off on an earlier visit. Nothing was sent in this life of the
  // hook, so Try again takes the stored thread's last question, under its stored client_turn_id when the thread carries one.
  it('after a remount Try again asks the stored last question again and replaces the cut-off turn', async () => {
    fetchMock.mockResolvedValueOnce(sse(answer('Cole makes 7 of 10.').map((e) => (e.type === 'message_start' ? { ...e, message_id: 'a2' } : e))));
    const stored = [
      { id: 'row-u1', role: 'user', parts: [{ type: 'text', text: 'How is Cole putting?' }], metadata: { client_turn_id: 'turn-1' } },
      { id: 'row-a1', role: 'assistant', parts: [{ type: 'data-turn-incomplete', id: 'turn-verdict', data: { note: 'Stopped before it finished.' } }] },
    ] as unknown as NonNullable<Parameters<typeof useCoachHelmChat>[0]>['initialMessages'];
    const { result } = renderHook(() => useCoachHelmChat({ initialMessages: stored, conversationId: CONVERSATION }));
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(bodyOf(0).message).toBe('How is Cole putting?');
    expect(bodyOf(0).client_turn_id).toBe('turn-1');
    expect(result.current.messages.map((m) => m.role)).toEqual(['user', 'assistant']);
    expect(result.current.messages[1]!.parts.at(-1)).toEqual({ type: 'text', text: 'Cole makes 7 of 10.' });
  });

  it('a stream cut off before its last event is a failure, not an answer, when the server has no more of it either', async () => {
    fetchMock
      .mockResolvedValueOnce(sse([{ type: 'message_start', conversation_id: CONVERSATION, message_id: 'a1', resumed: false }, { type: 'text_delta', delta: 'Avery is' }]))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'No answer is coming.', kind: 'lost' }), { status: 404 }));
    const { result } = renderHook(() => useCoachHelmChat());
    act(() => result.current.send('How is Avery scoring?'));
    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(describeChatError(result.current.error).recovery).toBe('retry');
    // An answer that began and failed is not asked again unasked: that is the coach's to decide.
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  describe('what to ask next (the one event that may follow done)', () => {
    const ITEMS = [
      { label: 'Avery from 6 to 10 feet', prompt: 'How does Avery putt from 6 to 10 feet?', kind: 'read' as const },
      { label: 'Against the team', prompt: 'How does that compare with the team?', kind: 'compare' as const },
    ];
    /** A response whose body the test writes piece by piece, as the server does when it sends suggestions after `done`. */
    const open = () => {
      let controller!: ReadableStreamDefaultController<Uint8Array>;
      const body = new ReadableStream<Uint8Array>({ start: (c) => void (controller = c) });
      const encoder = new TextEncoder();
      return {
        response: new Response(body, { headers: { 'content-type': 'text/event-stream', 'x-conversation-id': CONVERSATION } }),
        push: (events: ChatEvent[]) => controller.enqueue(encoder.encode(events.map(encodeChatEvent).join(''))),
        close: () => controller.close(),
        fail: () => controller.error(new TypeError('network error')),
      };
    };
    const signalOf = (call: number) => fetchMock.mock.calls[call]![1]!.signal as AbortSignal;

    it('the turn is over at done: the coach can type while the suggestions are still on their way, and they land under the answer', async () => {
      const stream = open();
      fetchMock.mockResolvedValueOnce(stream.response);
      const { result } = renderHook(() => useCoachHelmChat());
      act(() => result.current.send('How is Avery putting?'));
      await act(async () => stream.push(answer('Avery is at 71.4.')));
      // `done` has arrived and the stream is still open: ready, not busy, and nothing suggested yet.
      await waitFor(() => expect(result.current.status).toBe('ready'));
      expect(result.current.busy).toBe(false);
      expect(result.current.suggestions).toEqual([]);

      await act(async () => stream.push([{ type: 'suggestions', items: ITEMS }]));
      await waitFor(() => expect(result.current.suggestions).toEqual(ITEMS));
      expect(result.current.status).toBe('ready');
      expect(result.current.messages.at(-1)!.parts.at(-1)).toEqual({ type: 'data-suggestions', id: 'suggestions', data: { items: ITEMS } });
      // Anything else after `done` is not this protocol's and is not folded in.
      await act(async () => stream.push([{ type: 'text_delta', delta: ' Late words.' }]));
      await act(async () => stream.close());
      expect(JSON.stringify(result.current.messages)).not.toContain('Late words');
      expect(result.current.error).toBeUndefined();
      expect(result.current.status).toBe('ready');
    });

    it('tapping one is only a message: its prompt is sent as the next question, and the suggestions are gone while it is asked', async () => {
      fetchMock.mockResolvedValueOnce(sse([...answer('Avery is at 71.4.'), { type: 'suggestions', items: ITEMS }]));
      const { result } = renderHook(() => useCoachHelmChat());
      act(() => result.current.send('How is Avery putting?'));
      await waitFor(() => expect(result.current.suggestions).toEqual(ITEMS));

      const next = open();
      fetchMock.mockResolvedValueOnce(next.response);
      act(() => result.current.send(result.current.suggestions![1]!.prompt));
      expect(result.current.suggestions).toEqual([]);
      expect(bodyOf(1)).toMatchObject({ conversation_id: CONVERSATION, message: 'How does that compare with the team?' });
      expect(bodyOf(1)).not.toHaveProperty('decision');
      // The new answer has none of its own yet; the earlier answer's stay with it in the thread and are not drawn as current.
      await act(async () => next.push(answer('Second in the team.').map((e) => (e.type === 'message_start' ? { ...e, message_id: 'a2' } : e))));
      await waitFor(() => expect(result.current.status).toBe('ready'));
      expect(result.current.suggestions).toEqual([]);
      await act(async () => next.close());
    });

    it('a question asked before they arrive ends the wait for them: the old response is let go and nothing late is drawn', async () => {
      const first = open();
      fetchMock.mockResolvedValueOnce(first.response).mockResolvedValueOnce(sse(answer('Two.').map((e) => (e.type === 'message_start' ? { ...e, message_id: 'a2' } : e))));
      const { result } = renderHook(() => useCoachHelmChat());
      act(() => result.current.send('How is Avery putting?'));
      await act(async () => first.push(answer('One.')));
      await waitFor(() => expect(result.current.status).toBe('ready'));
      expect(signalOf(0).aborted).toBe(false);

      act(() => result.current.send('And Blake?'));
      // The first response, still open for its suggestions, is aborted by the new question.
      expect(signalOf(0).aborted).toBe(true);
      await waitFor(() => expect(result.current.status).toBe('ready'));
      expect(result.current.messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user', 'assistant']);
      expect(result.current.suggestions).toEqual([]);
      expect(JSON.stringify(result.current.messages)).not.toContain('data-suggestions');
      expect(result.current.error).toBeUndefined();
    });

    it('a connection lost after done costs only the suggestions: the answer is not a failure', async () => {
      const stream = open();
      fetchMock.mockResolvedValueOnce(stream.response);
      const { result } = renderHook(() => useCoachHelmChat());
      act(() => result.current.send('How is Avery putting?'));
      await act(async () => stream.push(answer('Avery is at 71.4.')));
      await waitFor(() => expect(result.current.status).toBe('ready'));
      await act(async () => stream.fail());
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(result.current.status).toBe('ready');
      expect(result.current.error).toBeUndefined();
      expect(result.current.suggestions).toEqual([]);
    });

    it('a restored thread shows the last answer’s stored suggestions, and only the last answer’s', async () => {
      const withThem = (id: string, items: typeof ITEMS): ChatUIMessage => ({ id, role: 'assistant', parts: [{ type: 'text', text: 'An answer.' }, { type: 'data-suggestions', id: 'suggestions', data: { items } }] });
      const earlier = withThem('a0', [ITEMS[1]!, ITEMS[0]!]);
      const { result } = renderHook(() => useCoachHelmChat({ initialMessages: [earlier, { id: 'u1', role: 'user', parts: [{ type: 'text', text: 'Next' }] }, withThem('a1', ITEMS)] }));
      expect(result.current.suggestions).toEqual(ITEMS);
      // A thread that ends in the coach's own message, or in an answer without any, has none.
      const { result: other } = renderHook(() => useCoachHelmChat({ initialMessages: [earlier, { id: 'u1', role: 'user', parts: [{ type: 'text', text: 'Next' }] }] }));
      expect(other.current.suggestions).toEqual([]);
    });
  });

  it('under React StrictMode (every component mounts twice in development) a question just asked is still answered', async () => {
    fetchMock.mockResolvedValueOnce(sse(answer('Avery is at 71.4.')));
    const { result } = renderHook(() => useCoachHelmChat(), { wrapper: React.StrictMode });
    act(() => result.current.send('How is Avery scoring?'));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((fetchMock.mock.calls[0]![1]!.signal as AbortSignal).aborted).toBe(false);
    expect(result.current.messages.at(-1)!.parts.at(-1)).toEqual({ type: 'text', text: 'Avery is at 71.4.' });
  });

  it('a new chat clears the thread, the conversation and the failure', async () => {
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 500 }));
    const { result } = renderHook(() => useCoachHelmChat({ conversationId: CONVERSATION }));
    act(() => result.current.send('Hello'));
    await waitFor(() => expect(result.current.status).toBe('error'));
    act(() => result.current.newConversation());
    expect(result.current).toMatchObject({ messages: [], conversationId: null, status: 'ready', error: undefined });
  });

  it('GAP-H-08 restore puts back the thread a new chat cleared, and the next question goes into that conversation', async () => {
    const earlier: ChatUIMessage[] = [{ id: 'old', role: 'assistant', parts: [{ type: 'text', text: 'Earlier.' }] }];
    const { result } = renderHook(() => useCoachHelmChat({ conversationId: CONVERSATION, initialMessages: earlier }));
    act(() => result.current.newConversation());
    expect(result.current.messages).toEqual([]);
    act(() => result.current.restore!({ conversationId: CONVERSATION, messages: earlier }));
    expect(result.current).toMatchObject({ messages: earlier, conversationId: CONVERSATION, status: 'ready' });
    fetchMock.mockResolvedValueOnce(sse(answer('Back in the same chat.')));
    act(() => result.current.send('And now?'));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(JSON.parse(String(fetchMock.mock.calls[0]![1]!.body)).conversation_id).toBe(CONVERSATION);
  });

  it('R8 earlier messages go above the thread when it is idle, and are refused (false) while an answer is on its way', async () => {
    const shown: ChatUIMessage = { id: 'shown', role: 'assistant', parts: [{ type: 'text', text: 'Newest page.' }] };
    const older: ChatUIMessage[] = [{ id: 'older', role: 'assistant', parts: [{ type: 'text', text: 'Older page.' }] }];
    const { result } = renderHook(() => useCoachHelmChat({ conversationId: CONVERSATION, initialMessages: [shown] }));
    let release: (r: Response) => void = () => undefined;
    fetchMock.mockReturnValueOnce(new Promise<Response>((resolve) => (release = resolve)));
    act(() => result.current.send('Who is hot?'));
    let accepted: boolean | undefined;
    act(() => {
      accepted = result.current.prependEarlier!(older);
    });
    // Refused, and said so: the caller keeps its cursor on this page instead of skipping it.
    expect(accepted).toBe(false);
    expect(result.current.messages.map((m) => m.id)).not.toContain('older');
    await act(async () => release(sse(answer('Avery is hot.'))));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    act(() => {
      accepted = result.current.prependEarlier!(older);
    });
    expect(accepted).toBe(true);
    expect(result.current.messages[0]!.id).toBe('older');
  });

  it('GAP-H-08 Try again still works on a failed thread brought back by Undo', async () => {
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 500 }));
    const { result } = renderHook(() => useCoachHelmChat({ conversationId: CONVERSATION }));
    act(() => result.current.send('Who is hot?'));
    await waitFor(() => expect(result.current.status).toBe('error'));
    const left = result.current.messages;
    act(() => result.current.newConversation());
    act(() => result.current.restore!({ conversationId: CONVERSATION, messages: left }));
    fetchMock.mockResolvedValueOnce(sse(answer('Avery is hot.')));
    act(() => result.current.retry());
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(JSON.parse(String(fetchMock.mock.calls[1]![1]!.body)).conversation_id).toBe(CONVERSATION);
  });
});
