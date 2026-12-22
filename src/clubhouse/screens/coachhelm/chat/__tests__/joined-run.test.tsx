import { act, cleanup, render, renderHook } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UseCoachHelmChatResult } from '@/hooks/coachhelm/useCoachHelmChat';
import type { ChatUIMessage } from '@/lib/coachhelm/v3/chat/engine/protocol';
import { useJoinedRun } from '../joined-run';

/**
 * "Open in Ask" while quick chat is still answering (05 S-PANEL.full): the page draws quick chat's run while it goes on, and takes the
 * thread over when it ends, so the answer the coach is reading never leaves the screen.
 */

const said = (text: string): ChatUIMessage[] => [
  { id: 'u1', role: 'user', parts: [{ type: 'text', text: 'How is Cole putting?' }] },
  { id: 'a1', role: 'assistant', parts: [{ type: 'text', text }] },
];
const chat = (over: Partial<UseCoachHelmChatResult> = {}): UseCoachHelmChatResult =>
  ({ messages: [], status: 'ready', error: undefined, busy: false, conversationId: 'c1', context: [], send: vi.fn(), stop: vi.fn(), retry: vi.fn(), newConversation: vi.fn(), approve: vi.fn(), deny: vi.fn(), addContext: vi.fn(), removeContext: vi.fn(), ...over }) as unknown as UseCoachHelmChatResult;

afterEach(cleanup);

describe('the page and quick chat’s run', () => {
  /** Everything the coach was shown, one entry a paint. */
  function page(first: UseCoachHelmChatResult | null) {
    const painted: string[] = [];
    let setRun: (run: UseCoachHelmChatResult | null) => void = () => {};
    const restored = vi.fn();
    function Page() {
      const [run, set] = useState(first);
      setRun = set;
      const [own, setOwn] = useState<{ messages: ChatUIMessage[]; error?: Error }>({ messages: said('As the server had it when the page opened') });
      const drawn = useJoinedRun(run, chat({ ...own, restore: (snapshot) => { restored(snapshot); setOwn({ messages: snapshot.messages, error: snapshot.error }); } }), 'c1');
      const text = String((drawn.messages.at(-1)?.parts[0] as { text?: string } | undefined)?.text ?? '') + (drawn.error ? ` / ${drawn.error.message}` : '') + (drawn.busy ? ' …' : '');
      return <p ref={(el) => void (el && painted.push(el.textContent ?? ''))}>{text}</p>;
    }
    const view = render(<Page />);
    return { painted, restored, to: (run: UseCoachHelmChatResult | null) => act(() => setRun(run)), now: () => view.container.textContent };
  }

  it('draws the run while it goes on, then keeps its answer without a frame of anything older', () => {
    const p = page(chat({ messages: said('Cole is'), busy: true }));
    expect(p.now()).toBe('Cole is …');
    p.to(chat({ messages: said('Cole is steady from'), busy: true }));
    p.to(chat({ messages: said('Cole is steady from six feet.'), busy: false }));
    expect(p.now()).toBe('Cole is steady from six feet.');
    expect(p.restored).toHaveBeenCalledTimes(1);
    expect(p.restored).toHaveBeenCalledWith({ conversationId: 'c1', messages: said('Cole is steady from six feet.'), error: undefined });
    expect(p.painted.join('|')).not.toContain('As the server had it');
    // Quick chat's session goes away later: the page has its own copy.
    p.to(null);
    expect(p.now()).toBe('Cole is steady from six feet.');
    expect(p.restored).toHaveBeenCalledTimes(1);
  });

  it('a run that ends in a failure hands that over too, so the page offers Try again on it', () => {
    const p = page(chat({ messages: said('Cole is'), busy: true }));
    p.to(chat({ messages: said('Cole is'), busy: false, error: new Error('CoachHelm is busy right now.') }));
    expect(p.now()).toBe('Cole is / CoachHelm is busy right now.');
  });

  it('is the page’s own chat when quick chat is on another thread, or was at rest when the page opened', () => {
    const own = chat({ messages: said('Own') });
    const other = chat({ conversationId: 'c2', messages: said('Another chat'), busy: true });
    expect(renderHook(() => useJoinedRun(other, own, 'c1')).result.current).toBe(own);
    expect(renderHook(() => useJoinedRun(chat({ messages: said('Finished there') }), own, 'c1')).result.current).toBe(own);
    // A new chat has no thread to share, whatever quick chat is doing in one of its own that has no name yet.
    expect(renderHook(() => useJoinedRun(chat({ conversationId: null, busy: true }), own, null)).result.current).toBe(own);
    expect(own.restore).toBeUndefined();
  });

  it('once the page has its thread back, a question asked there is the page’s: the run, still held, does not come back', () => {
    const run = chat({ messages: said('Cole is'), busy: true });
    const own = chat({ messages: said('Own'), restore: vi.fn() });
    const h = renderHook(({ r, o }) => useJoinedRun(r, o, 'c1'), { initialProps: { r: run, o: own } });
    const ended = { ...run, busy: false };
    h.rerender({ r: ended, o: own });
    const asking = { ...own, busy: true };
    h.rerender({ r: ended, o: asking });
    expect(h.result.current).toBe(asking);
    expect(own.restore).toHaveBeenCalledTimes(1);
  });
});
