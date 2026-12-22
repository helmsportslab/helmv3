import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../../__tests__/dialog-polyfill';

/**
 * Leaving Ask for another page and coming back with Back. The router hands the page back as the server first read it (the same object),
 * so the chat has to be opened as it was left. The hook, the thread and the page are the real ones; only the network is stood in for.
 */

vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }), usePathname: () => '/golf/dashboard/coachhelm' }));
const phone = vi.hoisted(() => ({ on: true }));
vi.mock('../../../../lib/use-phone', () => ({ useChPhone: () => phone.on, CH_PHONE_QUERY: '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' }));
vi.mock('../../../../data/coachhelm-chat-manage', async (original) => ({ ...(await original<object>()), readChatTitle: vi.fn(async () => null) }));

import { encodeChatEvent, type ChatEvent, type ChatUIMessage } from '@/lib/coachhelm/v3/chat/engine/protocol';
import type { RateAnswer } from '@/lib/coachhelm/v3/chat/feedback';
import type { ChAskData, ChAskLoad, ChAskThread } from '../../../../data/coachhelm-chat-shape';
import { readChatTitle } from '../../../../data/coachhelm-chat-manage';
import { PREVIEW_ASK_DATA } from '../../../../preview/fixtures-ask';
import { PhoneChromeProvider } from '../../../../shell/phone-chrome';
import { ClubhouseMarker } from '../../../../shell/context';
import { markAppRunning, RouteScope } from '../../../../lib/session-state';
import { ToastProvider } from '../../../../ui/Toast';
import { Ask } from '../Ask';
import { COACHHELM_HREF } from '../SubTabs';

const CHAT = '7b0c8c5e-5d0e-4d58-9d0b-0d2d1f1f4a11';
const SAVED = '9a1d2c3b-0000-4d58-9d0b-0d2d1f1f4a22';

/** The server: what it says to each POST and GET, in order, and every request it was sent. */
const replies = { POST: [] as Array<() => Response | Promise<Response>>, GET: [] as Array<() => Response | Promise<Response>> };
const requests: Array<{ method: string; url: string }> = [];
const sent = (method: string) => requests.filter((r) => r.method === method && r.url.includes('/chat/stream'));
const wire = (events: ChatEvent[]) => events.map(encodeChatEvent).join('');
const answer = (words: string, id = 'a-live', chat = CHAT): ChatEvent[] => [
  { type: 'message_start', conversation_id: chat, message_id: id, resumed: false },
  { type: 'text_delta', delta: words },
  { type: 'part', part: { type: 'data-turn-meta', id: 'turn-meta', data: { started_at: '2026-12-22T15:00:00.000Z', duration_ms: 900, reads: 0 } } },
  { type: 'done', status: 'complete' },
];
const reply = (events: ChatEvent[], chat = CHAT) => new Response(wire(events), { headers: { 'content-type': 'text/event-stream', 'x-conversation-id': chat } });
/** An answer that has begun and is never finished on this line. */
const begun = (words: string) => new Response(new ReadableStream<Uint8Array>({ start: (c) => c.enqueue(new TextEncoder().encode(wire(answer(words).slice(0, 2)))) }), { headers: { 'content-type': 'text/event-stream', 'x-conversation-id': CHAT } });

const page = (over: Partial<ChAskData> = {}): ChAskLoad => ({ status: 'ready', data: { ...PREVIEW_ASK_DATA, coachId: 'coach-1', role: 'coach', ...over } });
const said = (id: string, role: 'user' | 'assistant', text: string, over: object = {}) => ({ id, role, parts: [{ type: 'text', text }, ...(role === 'assistant' ? [{ type: 'data-turn-meta', id: 'turn-meta', data: { started_at: '2026-12-20T15:00:00.000Z', duration_ms: 900, reads: 0 } }] : [])], ...over }) as unknown as ChatUIMessage;
const savedThread = (over: Partial<ChAskThread> = {}): ChAskThread => ({ id: SAVED, title: 'Putting inside 6 feet', messages: [said('q0', 'user', 'How is putting?', { metadata: { client_turn_id: 't0' } }), said('a0', 'assistant', 'Putting is steady.')], ...over });

const tree = (load: ChAskLoad, rate?: RateAnswer) => (
  <LazyMotion features={domAnimation}>
    <ToastProvider>
      <PhoneChromeProvider>
        {/* eslint-disable-next-line jsx-a11y/aria-role -- role is a component prop, not an ARIA role */}
        <ClubhouseMarker role="coach">
          <RouteScope value={'/golf/dashboard/coachhelm\u0000team-1'}>
            <style>{'.ch-ask-scroll { overflow-y: auto }'}</style>
            <div className="ch-root" data-ui="clubhouse">
              <Ask load={load} look="a" {...(rate ? { rate } : {})} />
            </div>
          </RouteScope>
        </ClubhouseMarker>
      </PhoneChromeProvider>
    </ToastProvider>
  </LazyMotion>
);
const open = (load: ChAskLoad) => render(tree(load));
const thread = () => document.querySelector('.ch-ak-th')?.textContent ?? '';
const scroller = () => document.querySelector<HTMLElement>('.ch-ask-scroll')!;
const askIt = async (question: string) => {
  await userEvent.type(screen.getByRole('textbox'), question);
  await userEvent.click(screen.getByRole('button', { name: /^(Send|Ask)/ }));
};
const address = () => window.location.search;

beforeEach(() => {
  phone.on = true;
  markAppRunning();
  sessionStorage.clear();
  replies.POST = [];
  replies.GET = [];
  requests.length = 0;
  vi.mocked(readChatTitle).mockClear();
  window.history.replaceState(null, '', COACHHELM_HREF.ask);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const method = init.method ?? 'GET';
      requests.push({ method, url: String(input) });
      if (!String(input).includes('/chat/stream')) return new Response('{}', { status: 200 });
      const next = method === 'POST' || method === 'GET' ? replies[method].shift() : undefined;
      return next ? next() : new Promise<Response>(() => {});
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('back on Ask with Back', () => {
  it('a chat that began on that visit is there as it was left, with its name and its place, and nothing is asked again', async () => {
    replies.POST.push(() => reply(answer('Avery is steady.')));
    const first = page();
    const visit = open(first);
    await askIt('How is Avery?');
    await waitFor(() => expect(thread()).toContain('Avery is steady.'));
    await waitFor(() => expect(address()).toBe(`?view=ask&c=${CHAT}`));
    scroller().scrollTop = 140;
    visit.unmount();

    // The router gives back the page the server read before any of it: the home.
    open(first);
    expect(thread()).toContain('How is Avery?');
    expect(thread()).toContain('Avery is steady.');
    expect(document.body.textContent).toContain('How is Avery');
    expect(document.querySelector('.ch-ask-scroll.is-home')).toBeNull();
    expect(scroller().scrollTop).toBe(140);
    expect(address()).toBe(`?view=ask&c=${CHAT}`);
    await act(async () => new Promise((r) => setTimeout(r, 60)));
    expect(sent('POST')).toHaveLength(1);
    expect(sent('GET')).toHaveLength(0);
  });

  it('a question that was still being answered is waited for, and its answer arrives whole', async () => {
    let finish!: (r: Response) => void;
    replies.POST.push(() => begun('Avery is'));
    replies.GET.push(() => new Promise<Response>((r) => (finish = r)));
    const first = page();
    const visit = open(first);
    await askIt('How is Avery?');
    await waitFor(() => expect(thread()).toContain('Avery is'));
    await waitFor(() => expect(address()).toContain(CHAT));
    visit.unmount();

    open(first);
    expect(thread()).toContain('How is Avery?');
    // Stop, not Send: the page is waiting from its first paint, and says for what.
    expect(screen.getByRole('button', { name: /^Stop/ })).toBeTruthy();
    await waitFor(() => expect(thread()).toContain('Getting your answer'));
    await waitFor(() => expect(sent('GET')).toHaveLength(1));
    expect(sent('GET')[0]!.url).toContain(`conversation=${CHAT}`);
    await act(async () => finish(reply(answer('Avery is steady.'))));
    await waitFor(() => expect(thread()).toContain('Avery is steady.'));
    expect(sent('POST')).toHaveLength(1);
    expect(document.querySelector('[data-ch-code="CH-13251"]')).toBeNull();
  });

  it('left before the chat had a name, it learns it with the answer, and the address names it', async () => {
    replies.POST.push(() => new Promise<Response>(() => {}));
    replies.GET.push(() => reply(answer('Avery is steady.')));
    const first = page();
    const visit = open(first);
    await askIt('How is Avery?');
    await waitFor(() => expect(sent('POST')).toHaveLength(1));
    expect(address()).toBe('?view=ask');
    visit.unmount();

    open(first);
    await waitFor(() => expect(thread()).toContain('Avery is steady.'));
    await waitFor(() => expect(address()).toBe(`?view=ask&c=${CHAT}`));
    expect(sent('POST')).toHaveLength(1);
  });

  it('a saved chat has what was asked in it since it was opened', async () => {
    replies.POST.push(() => reply(answer('Chipping is the gap.', 'a1', SAVED), SAVED));
    window.history.replaceState(null, '', `?view=ask&c=${SAVED}`);
    const first = page({ thread: savedThread() });
    const visit = open(first);
    await askIt('And chipping?');
    await waitFor(() => expect(thread()).toContain('Chipping is the gap.'));
    visit.unmount();

    open(first);
    expect(thread()).toContain('Putting is steady.');
    expect(thread()).toContain('And chipping?');
    expect(thread()).toContain('Chipping is the gap.');
  });

  it('New chat was pressed before leaving: it is a new chat again, not the saved one', async () => {
    phone.on = false;
    window.history.replaceState(null, '', `?view=ask&c=${SAVED}`);
    const first = page({ thread: savedThread() });
    const visit = open(first);
    await userEvent.click(screen.getAllByRole('button', { name: 'New chat' })[0]!);
    expect(address()).toBe('?view=ask');
    visit.unmount();

    open(first);
    expect(document.querySelector('.ch-ask-scroll.is-home')).not.toBeNull();
    expect(document.body.textContent).not.toContain('Putting is steady.');
  });

  it('New chat pressed on "Chat not found" is a new chat again too', async () => {
    phone.on = false;
    window.history.replaceState(null, '', `?view=ask&c=${SAVED}`);
    const first = page({ notFound: true });
    const visit = open(first);
    expect(document.body.textContent).toContain('Chat not found');
    await userEvent.click(screen.getAllByRole('button', { name: 'New chat' })[0]!);
    visit.unmount();

    open(first);
    expect(document.body.textContent).not.toContain('Chat not found');
    expect(document.querySelector('.ch-ask-scroll.is-home')).not.toBeNull();
  });

  it('an answer that had failed still says so, with Try again, and never reads as a finished one', async () => {
    replies.POST.push(
      () => reply([...answer('Avery is').slice(0, 2), { type: 'error', message: 'CoachHelm couldn’t answer right now. Please try again. Nothing was changed.', action: 'retry', kind: 'model' }, { type: 'done', status: 'failed' }]),
      () => reply(answer('Avery is steady.')),
    );
    const first = page();
    const visit = open(first);
    await askIt('How is Avery?');
    await waitFor(() => expect(screen.getByRole('button', { name: /^Try again/ })).toBeTruthy());
    visit.unmount();

    open(first);
    expect(thread()).toContain('Avery is');
    expect(thread()).toContain('CoachHelm couldn’t answer right now.');
    await userEvent.click(screen.getByRole('button', { name: /^Try again/ }));
    await waitFor(() => expect(thread()).toContain('Avery is steady.'));
    expect(sent('POST')).toHaveLength(2);
    expect(thread().match(/How is Avery\?/g)).toHaveLength(1);
  });

  it('a chat without a name is opened once: afterwards the page it began on is a new chat', async () => {
    replies.POST.push(() => new Promise<Response>(() => {}));
    replies.GET.push(() => reply(answer('Avery is steady.')));
    const first = page();
    const before = open(first);
    await askIt('How is Avery?');
    await waitFor(() => expect(sent('POST')).toHaveLength(1));
    before.unmount();
    const again = open(first);
    await waitFor(() => expect(address()).toBe(`?view=ask&c=${CHAT}`));
    again.unmount();

    window.history.replaceState(null, '', COACHHELM_HREF.ask);
    const home = open(first);
    expect(document.querySelector('.ch-ask-scroll.is-home')).not.toBeNull();
    home.unmount();

    // By its name it is still there.
    window.history.replaceState(null, '', `?view=ask&c=${CHAT}`);
    open(first);
    expect(thread()).toContain('Avery is steady.');
  });

  it('a rating given on that visit is still on its answer', async () => {
    phone.on = false;
    window.history.replaceState(null, '', `?view=ask&c=${SAVED}`);
    const first = page({ thread: savedThread() });
    const rate = vi.fn(async () => 'saved' as const);
    const visit = render(tree(first, rate));
    await userEvent.click(screen.getByRole('button', { name: 'Good answer' }));
    await waitFor(() => expect(rate).toHaveBeenCalledWith({ messageId: 'a0', rating: 'up', reason: null }));
    visit.unmount();

    render(tree(first, rate));
    expect(screen.getByRole('button', { name: 'Good answer' }).getAttribute('aria-pressed')).toBe('true');
  });
});

describe('a page the server has just read', () => {
  it('is shown as it was read: what this tab remembers of that chat is older', async () => {
    phone.on = false;
    replies.POST.push(() => begun('Avery is'));
    const visit = open(page());
    await askIt('How is Avery?');
    await waitFor(() => expect(address()).toContain(CHAT));
    visit.unmount();

    // Opened again from the chats list a minute later: the server has the whole answer.
    open(page({ thread: { id: CHAT, title: 'Avery’s rounds', messages: [said('q', 'user', 'How is Avery?', { metadata: { client_turn_id: 't' } }), said('a', 'assistant', 'Avery is steady, by the server.')] } }));
    expect(thread()).toContain('Avery is steady, by the server.');
    expect(document.body.textContent).toContain('Avery’s rounds');
    await act(async () => new Promise((r) => setTimeout(r, 60)));
    expect(sent('GET')).toHaveLength(0);
  });

  it('is a new chat when the Ask tab is tapped, whatever was open before', async () => {
    replies.POST.push(() => reply(answer('Avery is steady.')));
    const visit = open(page());
    await askIt('How is Avery?');
    await waitFor(() => expect(thread()).toContain('Avery is steady.'));
    visit.unmount();
    window.history.replaceState(null, '', COACHHELM_HREF.ask);
    open(page());
    expect(document.querySelector('.ch-ask-scroll.is-home')).not.toBeNull();
    expect(thread()).toBe('');
  });

  it('mounted twice at once, as development does, is still a page just read', () => {
    phone.on = false;
    window.history.replaceState(null, '', `?view=ask&c=${SAVED}`);
    render(<StrictMode>{tree(page({ thread: savedThread() }))}</StrictMode>);
    expect(thread()).toContain('Putting is steady.');
    expect(screen.getByRole('heading', { level: 1, name: 'Putting inside 6 feet' })).toBeTruthy();
  });
});

describe('a player’s Ask, which the server keeps nothing of', () => {
  /** What the server calls a player's thread. It opens nothing. */
  const THEIRS = 'player-1f0b7a52-0000-4d58-9d0b-0d2d1f1f4a33';
  const theirs = () => page({ role: 'player', coachId: undefined, allowance: undefined, conversations: { list: [], error: false } });

  it('has its answers again with Back', async () => {
    phone.on = false;
    replies.POST.push(() => reply(answer('Your approach is up.', 'a1', THEIRS), THEIRS), () => reply(answer('From 150, mostly.', 'a2', THEIRS), THEIRS));
    const first = theirs();
    const visit = open(first);
    await askIt('How is my approach?');
    await waitFor(() => expect(thread()).toContain('Your approach is up.'));
    // Named by its question, and nothing more: no id in the address, and no saved name to ask for.
    expect(screen.getByRole('heading', { level: 1, name: 'How is my approach?' })).toBeTruthy();
    expect(address()).toBe('?view=ask');
    expect(readChatTitle).not.toHaveBeenCalled();
    expect(screen.getByPlaceholderText('Ask another question')).toBeTruthy();
    visit.unmount();

    open(first);
    expect(thread()).toContain('How is my approach?');
    expect(thread()).toContain('Your approach is up.');
    expect(screen.getByRole('heading', { level: 1, name: 'How is my approach?' })).toBeTruthy();
    await askIt('From where?');
    await waitFor(() => expect(thread()).toContain('From 150, mostly.'));
    expect(address()).toBe('?view=ask');
  });

  it('left part-way, the answer ended there: it says so, with Try again, and is not looked for', async () => {
    replies.POST.push(() => begun('Your approach'), () => reply(answer('Your approach is up.')));
    const first = theirs();
    const visit = open(first);
    await askIt('How is my approach?');
    await waitFor(() => expect(thread()).toContain('Your approach'));
    visit.unmount();

    open(first);
    expect(thread()).toContain('Stopped before it finished.');
    expect(sent('GET')).toHaveLength(0);
    await userEvent.click(screen.getByRole('button', { name: /^Try again/ }));
    await waitFor(() => expect(thread()).toContain('Your approach is up.'));
    expect(thread()).not.toContain('Stopped before it finished.');
  });
});
