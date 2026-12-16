import { act, render } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThreadScroller } from '../ThreadScroller';
import { ARRIVAL_HOLD_MS, ARRIVAL_QUEUE_MAX, arrivalToAnnounce, arrivalsToAnnounce, nextSeen, queueArrivals } from '../use-arrival-announcement';
import type { ChMessagesApi } from '../../api/types';
import type { ChConv, ChMsg, ChThreadItem } from '../../model';

/**
 * Bug (Messages tab scout, 2026-12-03): the whole scroller was `aria-live`, so a screen reader could read the thread aloud
 * as it loaded in place of the skeleton. Now the scroller is not live, and a polite log says only a message someone else
 * sends while the thread is open, once.
 */
const msg = (id: string, over: Partial<ChMsg> = {}): ChMsg => ({
  id, senderId: 'eli', text: `text ${id}`, at: '2026-12-03T12:00:00Z', mine: false, seen: false, failed: null, edited: false,
  deleted: false, hasAttachments: false, ...over,
});
const conv = { id: 'c1', group: true, title: 'Varsity team', memberIds: ['eli'] } as unknown as ChConv;
const other = { id: 'c2', group: true, title: 'Juniors', memberIds: ['eli'] } as unknown as ChConv;

function apiOf(msgs: ChMsg[], loading = false): ChMessagesApi {
  return {
    msgs, msgsLoading: loading, msgsError: false, msgsStale: false, typing: false, refetchMsgs: () => {},
    directory: [{ userId: 'eli', name: 'Eli Brandt', role: 'player' }], members: [], timeZone: 'UTC', clock: '12h',
    viewer: { userId: 'me', role: 'coach', name: 'Coach' },
  } as unknown as ChMessagesApi;
}

function Harness({ api, c = conv }: { api: ChMessagesApi; c?: ChConv }) {
  const items: ChThreadItem[] = api.msgs.map((m) => ({ kind: 'msg', key: m.id, m }) as unknown as ChThreadItem);
  return (
    <ThreadScroller
      api={api}
      conv={c}
      scroller={createRef<HTMLDivElement>()}
      className="ch-ms-thread"
      items={items}
      renderBubble={(it) => <div key={it.key}>{(it as unknown as { m: ChMsg }).m.text}</div>}
      renderTyping={() => null}
    />
  );
}

const status = (root: HTMLElement) => root.querySelector('.ch-sr-only[role="log"]') as HTMLElement;

beforeEach(() => {
  HTMLElement.prototype.animate = (() => ({ cancel: () => {}, finish: () => {}, pause: () => {}, play: () => {}, finished: Promise.resolve(), onfinish: null })) as never;
  HTMLElement.prototype.getAnimations = (() => []) as never;
});

describe('the open thread announces arrivals, not the thread', () => {
  it('the scroller is not a live region; the log (implicitly polite) is there from the start, empty', () => {
    const { container } = render(<Harness api={apiOf([], true)} />);
    const scroller = container.querySelector('.ch-ms-thread') as HTMLElement;
    expect(scroller.hasAttribute('aria-live')).toBe(false);
    expect(scroller.getAttribute('role')).toBeNull();
    expect(status(container)).not.toBeNull();
    // Polite by its role: nothing makes it assertive, and it is the only live region in the thread.
    expect(status(container).hasAttribute('aria-live')).toBe(false);
    expect(container.querySelectorAll('[aria-live], [role="status"], [role="alert"], [role="log"]')).toHaveLength(1);
    expect(status(container).textContent).toBe('');
    // use-thread-anchor observes the scroller's first child: it stays the list.
    expect(scroller.firstElementChild?.className).toContain('ch-ms-msgs');
  });

  it('opening a thread (skeleton, then the messages) announces nothing', () => {
    const { container, rerender } = render(<Harness api={apiOf([], true)} />);
    rerender(<Harness api={apiOf([msg('1'), msg('2'), msg('3')])} />);
    expect(container.textContent).toContain('text 3');
    expect(status(container).textContent).toBe('');
  });

  it('a new incoming message is announced once, with who sent it', () => {
    const first = [msg('1'), msg('2')];
    const { container, rerender } = render(<Harness api={apiOf(first)} />);
    const next = [...first, msg('3', { text: 'Bus at 6' })];
    act(() => rerender(<Harness api={apiOf(next)} />));
    expect(status(container).textContent).toBe('Eli Brandt: Bus at 6');
    const spoken = status(container).firstElementChild;
    // The same list again (a re-render, a refetch with the same rows) says nothing new: the node is not replaced.
    act(() => rerender(<Harness api={apiOf([...next])} />));
    expect(status(container).firstElementChild).toBe(spoken);
    expect(status(container).textContent).toBe('Eli Brandt: Bus at 6');
  });

  it('your own send, older history loading above, and a conversation switch announce nothing', () => {
    const first = [msg('1'), msg('2')];
    const { container, rerender } = render(<Harness api={apiOf(first)} />);
    act(() => rerender(<Harness api={apiOf([...first, msg('mine', { mine: true })])} />));
    expect(status(container).textContent).toBe('');
    act(() => rerender(<Harness api={apiOf([msg('0'), ...first, msg('mine', { mine: true })])} />));
    expect(status(container).textContent).toBe('');
    // Another conversation: its rows replace the list, none of them news.
    act(() => rerender(<Harness c={other} api={apiOf([msg('a'), msg('b')])} />));
    expect(status(container).textContent).toBe('');
  });
});

describe('arrivalToAnnounce', () => {
  it('needs a settled first load, the same conversation, and the old last row still in the list', () => {
    const list = [msg('1'), msg('2')];
    const loading = nextSeen(null, 'c1', list, true);
    expect(arrivalToAnnounce(loading, 'c1', [...list, msg('3')], false)).toBeNull();
    const seen = nextSeen(null, 'c1', list, false);
    expect(arrivalToAnnounce(seen, 'c1', [...list, msg('3')], false)?.id).toBe('3');
    expect(arrivalToAnnounce(seen, 'c2', [...list, msg('3')], false)).toBeNull();
    expect(arrivalToAnnounce(seen, 'c1', [msg('x'), msg('y')], false)).toBeNull();
    expect(arrivalToAnnounce(seen, 'c1', [...list, msg('3', { deleted: true })], false)).toBeNull();
  });

  it('an empty conversation announces its first message, not a backlog that loads', () => {
    const empty = nextSeen(null, 'c1', [], false);
    expect(arrivalToAnnounce(empty, 'c1', [msg('1')], false)?.id).toBe('1');
    expect(arrivalToAnnounce(empty, 'c1', [msg('1'), msg('2')], false)).toBeNull();
  });
});

/** MSG-7 (owner pick, 3 Dec 2026): two arrivals in one second queue rather than overwrite. */
describe('71808 arrivals queue (MSG-7)', () => {
  afterEach(() => vi.useRealTimers());

  it('two that land together are both found, in order; your own between them is not', () => {
    const list = [msg('1'), msg('2')];
    const seen = nextSeen(null, 'c1', list, false);
    expect(arrivalsToAnnounce(seen, 'c1', [...list, msg('3'), msg('mine', { mine: true }), msg('4')], false).map((m) => m.id)).toEqual(['3', '4']);
  });

  it('a second arrival a moment later is appended as its own line; the first is not overwritten', () => {
    const first = [msg('1'), msg('2')];
    const { container, rerender } = render(<Harness api={apiOf(first)} />);
    act(() => rerender(<Harness api={apiOf([...first, msg('3', { text: 'Bus at 6' })])} />));
    const firstLine = status(container).firstElementChild;
    act(() => rerender(<Harness api={apiOf([...first, msg('3', { text: 'Bus at 6' }), msg('4', { text: 'Bring rain gear' })])} />));
    const lines = [...status(container).children].map((n) => n.textContent);
    expect(lines).toEqual(['Eli Brandt: Bus at 6', 'Eli Brandt: Bring rain gear']);
    // The first line is the same node: a log announces only what was added.
    expect(status(container).firstElementChild).toBe(firstLine);
  });

  it('holds at most a few lines, and each leaves quietly once the log has been quiet a while', () => {
    vi.useFakeTimers();
    const lines = queueArrivals([], [1, 2, 3, 4].map((seq) => ({ seq, text: `t${seq}` })));
    expect(lines.map((l) => l.seq)).toEqual([2, 3, 4]);
    expect(lines).toHaveLength(ARRIVAL_QUEUE_MAX);
    const first = [msg('1')];
    const { container, rerender } = render(<Harness api={apiOf(first)} />);
    act(() => rerender(<Harness api={apiOf([...first, msg('2')])} />));
    expect(status(container).children).toHaveLength(1);
    act(() => vi.advanceTimersByTime(ARRIVAL_HOLD_MS));
    expect(status(container).children).toHaveLength(0);
  });
});
