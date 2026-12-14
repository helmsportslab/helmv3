import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { encodeChatEvent, type ChatEvent } from '@/lib/coachhelm/v3/chat/engine/protocol';
import { describeChatError } from '@/clubhouse/data/coachhelm-chat-error';
import { CHAT_ERROR_CONSENT } from '@/lib/coachhelm/v3/chat/error-message';
import { CoachHelmConsentContext, type CoachHelmConsentGate } from '../coachhelm-consent';
import { useCoachHelmChat } from '../useCoachHelmChat';

/**
 * The chat hook asks the consent gate before every request (App Store 5.1.2(i)). Not now sends nothing and leaves a
 * `consent` failure whose Try again asks again; a server refusal for want of consent makes the gate forget a stale grant.
 */

const CONVERSATION = '7b0c8c5e-5d0e-4d58-9d0b-0d2d1f1f4a11';
const answer: ChatEvent[] = [
  { type: 'message_start', conversation_id: CONVERSATION, message_id: 'a1', resumed: false },
  { type: 'text_delta', delta: 'Avery is at 71.4.' },
  { type: 'done', status: 'complete' },
];
const sse = (events: ChatEvent[]) => new Response(events.map(encodeChatEvent).join(''), { headers: { 'content-type': 'text/event-stream', 'x-conversation-id': CONVERSATION } });

const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>();
const gate = { status: null, ensure: vi.fn(async () => true), forget: vi.fn(), review: vi.fn(), withdraw: vi.fn(async () => true) } satisfies CoachHelmConsentGate;
const wrapper = ({ children }: { children: React.ReactNode }) => <CoachHelmConsentContext.Provider value={gate}>{children}</CoachHelmConsentContext.Provider>;

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  gate.ensure.mockReset().mockResolvedValue(true);
  gate.forget.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

describe('useCoachHelmChat and the consent gate', () => {
  it('asks the gate before it sends, and sends once it is allowed', async () => {
    fetchMock.mockResolvedValueOnce(sse(answer));
    const { result } = renderHook(() => useCoachHelmChat(), { wrapper });
    act(() => result.current.send('How is Avery scoring?'));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(gate.ensure).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.current.error).toBeUndefined();
  });

  it('Not now sends nothing: the question stays on screen with a consent notice, and Try again asks again', async () => {
    gate.ensure.mockResolvedValueOnce(false);
    const { result } = renderHook(() => useCoachHelmChat(), { wrapper });
    act(() => result.current.send('How is Avery scoring?'));
    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.current.error?.kind).toBe('consent');
    expect(describeChatError(result.current.error)).toEqual({ message: CHAT_ERROR_CONSENT, recovery: 'retry' });
    expect(result.current.messages.map((m) => m.role)).toEqual(['user']);

    fetchMock.mockResolvedValueOnce(sse(answer));
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(gate.ensure).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(fetchMock.mock.calls[0]![1]!.body))).toMatchObject({ message: 'How is Avery scoring?' });
  });

  it('a server refusal for want of consent is a consent notice, and the gate forgets the grant it held', async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: 'CoachHelm needs your permission before it sends anything to Anthropic.', kind: 'consent' }), { status: 403 }));
    const { result } = renderHook(() => useCoachHelmChat(), { wrapper });
    act(() => result.current.send('How is Avery scoring?'));
    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current.error?.kind).toBe('consent');
    expect(gate.forget).toHaveBeenCalledTimes(1);
    expect(describeChatError(result.current.error)).toEqual({ message: CHAT_ERROR_CONSENT, recovery: 'retry' });
  });

  it('a card decision asks the gate too', async () => {
    gate.ensure.mockResolvedValueOnce(false);
    const { result } = renderHook(() => useCoachHelmChat({ conversationId: CONVERSATION }), { wrapper });
    act(() => result.current.approve('focus:team-1:Putting:abc'));
    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.current.error?.kind).toBe('consent');
  });

  it('with no gate (a preview, outside the shell) it sends as before; the server is the check', async () => {
    fetchMock.mockResolvedValueOnce(sse(answer));
    const { result } = renderHook(() => useCoachHelmChat());
    act(() => result.current.send('How is Avery scoring?'));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
