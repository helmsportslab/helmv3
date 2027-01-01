import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OlderMessages } from '@/hooks/golf/use-older-messages';
import { ThreadScroller } from '../screens/messages/thread/ThreadScroller';
import { ReplyQuote } from '../screens/messages/thread/MessageText';
import { useFocusMessage } from '../screens/messages/use-focus-message';
import { THREAD_SETTLE_MS } from '../screens/messages/use-thread-anchor';
import { useTailCount, useThreadHistory, whenStill } from '../screens/messages/thread/use-thread-history';
import type { ChMessagesApi } from '../screens/messages/api/types';
import type { ChConv, ChMsg, ChThreadItem } from '../screens/messages/model';

/** messages-01: the thread stopped at its newest 200 messages; older ones could not be scrolled to or opened from search. */
const msg = (id: string): ChMsg => ({ id, senderId: 'eli', text: `text ${id}`, at: '2026-12-03T12:00:00Z', mine: false, seen: false, failed: null, edited: false, deleted: false, hasAttachments: false }) as ChMsg;
const list = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => msg(`m${from + i}`));
const conv = { id: 'c1', group: true, title: 'Varsity team', memberIds: ['eli'] } as unknown as ChConv;
const olderOf = (over: Partial<OlderMessages> = {}): OlderMessages => ({ known: true, hasOlder: true, atStart: false, loading: false, failed: false, loadOlder: vi.fn(async () => {}), loadTo: vi.fn(async () => true), ...over });
const apiOf = (msgs: ChMsg[], over: Partial<ChMessagesApi> = {}): ChMessagesApi =>
  ({
    msgs, msgsLoading: false, msgsError: false, msgsStale: false, typing: false, refetchMsgs: () => {},
    directory: [{ userId: 'eli', name: 'Eli Brandt', role: 'player' }], members: [], now: '2026-12-04T12:00:00Z', timeZone: 'UTC', clock: '12h',
    viewer: { userId: 'me', role: 'coach', name: 'Coach' }, ...over,
  }) as unknown as ChMessagesApi;

function Harness({ api }: { api: ChMessagesApi }) {
  const scroller = useRef<HTMLDivElement>(null);
  const history = useThreadHistory(scroller, api, conv.id);
  useFocusMessage(scroller, { target: api.focusMessageId ?? null, loading: api.msgsLoading || history.seeking, count: api.msgs.length, reduced: true, onDone: (id) => api.messageFocused?.(id), toEnd: () => {} });
  const items = api.msgs.map((m) => ({ kind: 'msg', key: m.id, m }) as unknown as ChThreadItem);
  return (
    <ThreadScroller
      api={api} conv={conv} scroller={scroller} className="ch-ms-scroll" items={items} renderTyping={() => null}
      renderBubble={(it) => <div key={it.key} id={`ch-ms-message-${it.m.id}`} className="ch-ms-msg">{it.m.text}</div>}
    />
  );
}
const scrollerOf = (root: HTMLElement) => root.querySelector<HTMLElement>('.ch-ms-scroll')!;
const view = (s: HTMLElement, { height = 800, top = 0 }) => {
  Object.defineProperty(s, 'clientHeight', { configurable: true, value: height });
  s.scrollTop = top;
};

beforeEach(() => {
  HTMLElement.prototype.animate = (() => ({ cancel: () => {}, finished: Promise.resolve(), onfinish: null })) as never;
  HTMLElement.prototype.getAnimations = (() => []) as never;
  HTMLElement.prototype.scrollIntoView = vi.fn();
});
afterEach(() => vi.useRealTimers());

describe('older messages in the thread', () => {
  it('asks for a page as the reader nears the top, not while the thread settles or further down', () => {
    const older = olderOf();
    const now = vi.spyOn(performance, 'now').mockReturnValue(0);
    const { container } = render(<Harness api={apiOf(list(31, 230), { older })} />);
    const s = scrollerOf(container);
    view(s, { top: 100 });
    fireEvent.scroll(s);
    expect(older.loadOlder).not.toHaveBeenCalled();
    now.mockReturnValue(THREAD_SETTLE_MS + 1);
    view(s, { top: 5000 });
    fireEvent.scroll(s);
    expect(older.loadOlder).not.toHaveBeenCalled();
    view(s, { top: 900 });
    fireEvent.scroll(s);
    expect(older.loadOlder).toHaveBeenCalledTimes(1);
    now.mockRestore();
  });

  it('keeps the message being read where it was when a page goes in above it', () => {
    const { container, rerender } = render(<Harness api={apiOf(list(51, 60), { older: olderOf() })} />);
    const s = scrollerOf(container);
    view(s, { top: 40 });
    // Each row is 60 px tall, laid out from the top of the list.
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const at = Array.from(s.querySelectorAll('.ch-ms-msg')).indexOf(this);
      return { top: at < 0 ? 0 : at * 60 - s.scrollTop } as DOMRect;
    });
    rerender(<Harness api={apiOf(list(1, 60), { older: olderOf({ hasOlder: false, atStart: true }) })} />);
    expect(s.scrollTop).toBe(40 + 50 * 60);
    expect(screen.getByText('Start of the conversation · Dec 3')).toBeInTheDocument();
    vi.restoreAllMocks();
  });

  it('a page added above is not an arrival; one added at the end is', () => {
    const { result, rerender } = renderHook(({ id, msgs }) => useTailCount(id, msgs), { initialProps: { id: 'c1', msgs: list(51, 60) } });
    expect(result.current).toBe(10);
    rerender({ id: 'c1', msgs: list(1, 60) });
    expect(result.current).toBe(10);
    rerender({ id: 'c1', msgs: list(1, 61) });
    expect(result.current).toBe(11);
    rerender({ id: 'c2', msgs: list(1, 3) });
    expect(result.current).toBe(3);
  });

  it('waits for the scrolling to stop and the finger to lift before rows go in', async () => {
    vi.useFakeTimers();
    const s = document.createElement('div');
    document.body.append(s);
    let down = true;
    const done = vi.fn();
    void whenStill(s, () => down).then(done);
    await vi.advanceTimersByTimeAsync(500);
    expect(done).not.toHaveBeenCalled();
    down = false;
    s.dispatchEvent(new Event('scroll'));
    await vi.advanceTimersByTimeAsync(100);
    expect(done).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(50);
    expect(done).toHaveBeenCalled();
    s.remove();
  });

  it('CH-7220: a page that fails says so above the messages, which stay, and can be tried again', () => {
    const older = olderOf({ failed: true });
    const { container } = render(<Harness api={apiOf(list(31, 40), { older })} />);
    expect(container.querySelector('[data-ch-code="CH-7220"]')).toHaveTextContent('Older messages didn’t load');
    expect(screen.getByText('text m31')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(older.loadOlder).toHaveBeenCalledTimes(1);
  });

  it('a short conversation has no line above it', () => {
    const { container } = render(<Harness api={apiOf(list(1, 4), { older: olderOf({ hasOlder: false }) })} />);
    expect(container.querySelector('.ch-ms-top')).toBeNull();
  });
});

describe('a jump to a message further back', () => {
  it('reads back to a search hit, then goes to it', async () => {
    const messageFocused = vi.fn();
    const older = olderOf();
    const { rerender } = render(<Harness api={apiOf(list(31, 230), { older, focusMessageId: 'm1', messageFocused })} />);
    expect(older.loadTo).toHaveBeenCalledWith('m1');
    expect(messageFocused).not.toHaveBeenCalled();
    rerender(<Harness api={apiOf(list(1, 230), { older, focusMessageId: 'm1', messageFocused })} />);
    await waitFor(() => expect(messageFocused).toHaveBeenCalledWith('m1'));
  });

  it('waits for the first read before it decides, when an earlier copy is on screen', () => {
    const messageFocused = vi.fn();
    render(<Harness api={apiOf(list(31, 230), { older: olderOf({ known: false, hasOlder: false }), focusMessageId: 'm1', messageFocused })} />);
    expect(messageFocused).not.toHaveBeenCalled();
  });

  it('CH-7035: a hit that is gone ends the jump, once', async () => {
    const messageFocused = vi.fn();
    const older = olderOf({ loadTo: vi.fn(async () => false) });
    render(<Harness api={apiOf(list(31, 230), { older, focusMessageId: 'gone', messageFocused })} />);
    await waitFor(() => expect(messageFocused).toHaveBeenCalledWith(null));
    expect(older.loadTo).toHaveBeenCalledTimes(1);
  });

  it('a quoted message that is further back can be opened from the quote', () => {
    const goToMessage = vi.fn();
    const api = apiOf(list(31, 40), { older: olderOf(), goToMessage });
    const { rerender } = render(<ReplyQuote api={api} replyToId="m2" />);
    fireEvent.click(screen.getByRole('button'));
    expect(goToMessage).toHaveBeenCalledWith('m2');
    rerender(<ReplyQuote api={{ ...api, older: olderOf({ hasOlder: false }) }} replyToId="m2" />);
    expect(screen.getByRole('button')).toBeDisabled();
    act(() => {});
  });
});
