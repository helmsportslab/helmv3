import { act, render, renderHook } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChConv, ChMsg } from '../model';
import { threadItems } from '../thread/model';
import { useUnreadLine } from '../thread/use-unread-line';
import { useThreadAnchor } from '../use-thread-anchor';

/** messages-92: a chat with a lot unread opens at the first unread message, under a "New" line. */
const at = (i: number) => new Date(Date.UTC(2026, 9, 18, 13, i)).toISOString();
const msg = (i: number, mine = false): ChMsg => ({ id: `m${i}`, senderId: mine ? 'me' : 'dan', text: `${i}`, at: at(i), mine, seen: false, failed: null, edited: false, deleted: false, hasAttachments: false });
const msgs = (n: number) => Array.from({ length: n }, (_, i) => msg(i));
const conv = (unread: number, newest: number, id = 'a'): Pick<ChConv, 'id' | 'unread' | 'lastAt'> => ({ id, unread, lastAt: at(newest) });

describe('useUnreadLine', () => {
  const show = (c: ReturnType<typeof conv>, list: ChMsg[]) => renderHook((p: { c: typeof c; list: ChMsg[] }) => useUnreadLine(p.c, p.list), { initialProps: { c, list } });

  it('sits above the first unread message, and stays there when opening the chat clears its count', () => {
    const view = show(conv(40, 49), msgs(50));
    expect(view.result.current).toBe('m10');
    view.rerender({ c: conv(0, 49), list: msgs(50) });
    expect(view.result.current).toBe('m10');
    // One more arrives while it is open: the line doesn't move.
    view.rerender({ c: conv(0, 50), list: msgs(51) });
    expect(view.result.current).toBe('m10');
  });

  it('waits for the newest message when the device’s own copy stops short of it', () => {
    const view = show(conv(3, 12), msgs(10));
    expect(view.result.current).toBeNull();
    view.rerender({ c: conv(0, 12), list: msgs(13) });
    expect(view.result.current).toBe('m10');
  });

  it('goes once the viewer writes something, and is never there with nothing unread', () => {
    const view = show(conv(4, 9), msgs(10));
    expect(view.result.current).toBe('m6');
    view.rerender({ c: conv(0, 10), list: [...msgs(10), msg(10, true)] });
    expect(view.result.current).toBeNull();
    expect(show(conv(0, 9), msgs(10)).result.current).toBeNull();
  });

  it('belongs to one chat: the next one opened has its own', () => {
    const view = show(conv(4, 9), msgs(10));
    view.rerender({ c: conv(2, 7, 'b'), list: msgs(8) });
    expect(view.result.current).toBe('m6');
    view.rerender({ c: conv(0, 9, 'c'), list: msgs(10) });
    expect(view.result.current).toBeNull();
  });
});

describe('threadItems with a New line', () => {
  it('starts a new block at the line, so the first unread message carries its sender', () => {
    const items = threadItems(msgs(4), at(5), 'America/New_York', 'm2').flatMap((i) => (i.kind === 'msg' ? [`${i.m.id}${i.first ? 'F' : ''}${i.last ? 'L' : ''}${i.startsNew ? '*' : ''}`] : []));
    expect(items).toEqual(['m0F', 'm1L', 'm2F*', 'm3L']);
  });
});

/** jsdom has no layout: every row is 100 px high in a 400 px window. */
const ROW = 100;
let el: HTMLDivElement;
function Thread({ convId = 'a', count, newAt = null, paused = false, lastMine = false }: { convId?: string; count: number; newAt?: number | null; paused?: boolean; lastMine?: boolean }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const { atEnd } = useThreadAnchor(ref, { convId, count, lastMine, typing: false, newId: newAt === null ? null : `m${newAt}`, paused });
  return (
    <>
      <div
        ref={(n) => {
          ref.current = n;
          if (!n) return;
          el = n;
          Object.defineProperty(n, 'clientHeight', { configurable: true, value: 400 });
          Object.defineProperty(n, 'scrollHeight', { configurable: true, get: () => Number(n.dataset.rows) * ROW });
        }}
        data-rows={count}
      >
        {newAt !== null && (
          <div
            data-ch-new=""
            ref={(n) => {
              if (n) n.getBoundingClientRect = () => ({ top: newAt * ROW - (n.parentElement?.scrollTop ?? 0) }) as DOMRect;
            }}
          />
        )}
      </div>
      {!atEnd && <span>away from the end</span>}
    </>
  );
}

describe('useThreadAnchor with a New line', () => {
  afterEach(() => vi.useRealTimers());

  it('opens on the first of 40 unread messages, not at the end', () => {
    const view = render(<Thread count={50} newAt={10} />);
    expect(el.scrollTop).toBe(1000);
    expect(view.queryByText('away from the end')).toBeTruthy();
  });

  it('opens at the end when the line is on screen there', () => {
    render(<Thread count={50} newAt={48} />);
    expect(el.scrollTop).toBe(5000);
  });

  it('goes to the line when the messages land after the chat is up', () => {
    const view = render(<Thread count={0} />);
    view.rerender(<Thread count={50} newAt={10} />);
    expect(el.scrollTop).toBe(1000);
  });

  it('is held at the line while the chat settles', () => {
    vi.useFakeTimers();
    render(<Thread count={50} newAt={10} />);
    el.scrollTop = 0; // The push resets the scroll under it.
    act(() => {
      el.dispatchEvent(new Event('scroll'));
      vi.advanceTimersByTime(50);
    });
    expect(el.scrollTop).toBe(1000);
  });

  it('leaves a search hit and a reader who scrolled away alone', () => {
    const hit = render(<Thread count={0} paused />);
    el.scrollTop = 2500;
    hit.rerender(<Thread count={50} newAt={10} paused />);
    expect(el.scrollTop).toBe(2500);
    hit.unmount();
    const view = render(<Thread count={49} />);
    el.scrollTop = 300;
    act(() => void el.dispatchEvent(new Event('scroll')));
    view.rerender(<Thread count={50} newAt={10} />);
    expect(el.scrollTop).toBe(300);
  });

  it('your own message still takes you to the end', () => {
    const view = render(<Thread count={50} newAt={10} />);
    view.rerender(<Thread count={51} lastMine />);
    expect(el.scrollTop).toBe(5100);
  });
});
