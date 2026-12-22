import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UIMessage } from 'ai';
import { buildTurns, drawsFigures, THINKING_TITLE_ID, type AskAssistantTurn } from '../../../../../data/coachhelm-chat-thread';
import { ASK_EV_FEW_PUTTS, ASK_EV_ROSTER_COUNT, ASK_MSGS_MIXED, ASK_MSGS_SHAPE, ASK_MSGS_TITLED, ASK_MSGS_WAITING } from '../../../../../preview/fixtures-ask-answers';
import { ASK_EV_EMPTY, ASK_EV_FAILED, ASK_EV_RANKING, ASK_EV_SLOPE } from '../../../../../preview/fixtures-ask-thread';
import { afterSentence, splitLead } from '../../Prose';
import { useReveal } from '../../reveal';
import { KeepsUp } from '../../thread-place';
import { figuresOf, useSteadyFigures } from '../answer-figures';
import { AnswerFootA } from '../AnswerFootA';

vi.mock('../../../../../lib/haptics', () => ({ haptic: vi.fn() }));

const answer = (messages: UIMessage[], busy = false) => buildTurns(messages, { busy }).at(-1) as AskAssistantTurn;
const refs = (t: AskAssistantTurn, live: boolean) => figuresOf(t, { live, onBoard: false }).map((b) => (b.kind === 'evidence' ? b.ref : b.kind));

describe('the figures under an answer (option A)', () => {
  it('a lone count is a step’s detail, not a card; a table, a ranking or a line is a card', () => {
    expect(drawsFigures(ASK_EV_ROSTER_COUNT)).toBe(false);
    expect(drawsFigures(ASK_EV_FAILED)).toBe(false);
    expect(drawsFigures(ASK_EV_EMPTY)).toBe(false);
    expect([ASK_EV_SLOPE, ASK_EV_RANKING, ASK_EV_FEW_PUTTS].every(drawsFigures)).toBe(true);
  });

  it('while it works: the first read worth drawing, before any words; settled: that same card stays, so nothing under the words moves', () => {
    expect(refs(answer(ASK_MSGS_WAITING, true), true)).toEqual(['e2']);
    expect(refs(answer(ASK_MSGS_TITLED, true), true)).toEqual(['e2']);
    expect(refs(answer(ASK_MSGS_SHAPE), false)).toEqual(['e2']);
  });

  it('a read that did not come back is always said, and one that found nothing is only a row in the sources when there are words', () => {
    expect(refs(answer(ASK_MSGS_MIXED), false)).toEqual(['e1', 'e3']);
  });
});

describe('the model’s live title', () => {
  const thought = (messages: UIMessage[], busy: boolean) => answer(messages, busy).thought ?? null;
  it('is the turn’s one changing line, never a step', () => {
    const t = answer(ASK_MSGS_TITLED, true);
    expect(t.thought?.text).toMatch(/^Weighing whether slope or pace/);
    expect(t.steps.some((s) => s.id === THINKING_TITLE_ID)).toBe(false);
    expect(t.steps).toHaveLength(4);
  });
  it('is gone once the words start, and once the turn is over', () => {
    expect(thought(ASK_MSGS_TITLED, false)).toBeNull();
    const [q, a] = ASK_MSGS_TITLED;
    const speaking = [q!, { ...a!, parts: [...a!.parts, { type: 'text', text: 'Downhill putts are the problem.' }] }] as UIMessage[];
    expect(thought(speaking, true)).toBeNull();
    expect(answer(speaking, true).steps).toHaveLength(4);
  });
});

describe('an answer in the new shape', () => {
  it('a marker after the full stop goes with its sentence, so the verdict is still one sentence', () => {
    const text = 'Downhill putts are the problem: 58%, against 81%. [e2] Uphill looks normal. [e3]';
    expect(text.slice(0, afterSentence(text, 1)!)).toBe('Downhill putts are the problem: 58%, against 81%. [e2] ');
    expect(splitLead([{ kind: 'paragraph', text }], 1).map((b) => (b.kind === 'paragraph' ? b.text : b.kind))).toEqual(['Downhill putts are the problem: 58%, against 81%. [e2]', 'Uphill looks normal. [e3]']);
  });
  it('two markers on one sentence, and a sentence with none, end where they did', () => {
    const two = 'He makes 66%. [e1] [e2] That is steady.';
    expect(two.slice(0, afterSentence(two, 1)!)).toBe('He makes 66%. [e1] [e2] ');
    expect(afterSentence('He makes 66%. That is steady.', 1)).toBe('He makes 66%. '.length);
    expect(afterSentence('He makes 66%. [e1]', 1)).toBeNull();
  });
});

describe('AnswerFootA: what the answer rests on', () => {
  afterEach(cleanup);
  it('one row a read, numbered as its marker is, opening that read; more than four fold behind one key', () => {
    const t = answer(ASK_MSGS_MIXED);
    const onOpen = vi.fn();
    render(<AnswerFootA reads={t.reads!} onOpen={onOpen} action={null} />);
    expect(screen.getByRole('heading', { name: 'From 5 reads' })).toBeTruthy();
    const rows = () => screen.getAllByRole('listitem').map((li) => li.textContent);
    expect(rows()).toHaveLength(4);
    expect(rows()[2]).toBe('3PracticeDidn’t come back');
    fireEvent.click(screen.getByRole('button', { name: /Trend/ }));
    expect(onOpen).toHaveBeenCalledWith('e2', 'Trend');
    fireEvent.click(screen.getByRole('button', { name: 'Show 2 more reads' }));
    expect(rows()).toHaveLength(5);
    expect(rows()[3]).toContain('Nothing recorded');
  });
});

describe('useReveal: the last lines run out instead of landing at once (option A)', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'setTimeout'] }));
  afterEach(() => vi.useRealTimers());
  const words = 'word '.repeat(80).trim();
  const run = (drain: boolean) => {
    const h = renderHook(({ on, text }) => useReveal(text, on, 'b1', 240, drain), { initialProps: { on: true, text: '' } });
    h.rerender({ on: true, text: words });
    return h;
  };

  it('drain: what is left is released in under a second, then everything is there and stays', () => {
    const h = run(true);
    act(() => void vi.advanceTimersByTime(200));
    const before = h.result.current.length;
    expect(before).toBeGreaterThan(0);
    expect(before).toBeLessThan(words.length);
    h.rerender({ on: false, text: words });
    expect(h.result.current.length).toBe(before);
    act(() => void vi.advanceTimersByTime(1000));
    expect(h.result.current).toBe(words);
    // A finished answer that changes later is whole at once.
    h.rerender({ on: false, text: `${words} more` });
    expect(h.result.current).toBe(`${words} more`);
  });
  it('an answer opened part-way keeps the words it had on screen, and only the rest is released', () => {
    const had = words.slice(0, 200);
    const h = renderHook(({ on, text }) => useReveal(text, on, 'b1', 240, true), { initialProps: { on: true, text: had } });
    expect(h.result.current).toBe(had);
    h.rerender({ on: true, text: words });
    expect(h.result.current).toBe(had);
    act(() => void vi.advanceTimersByTime(200));
    expect(h.result.current.length).toBeGreaterThan(had.length);
    expect(h.result.current.length).toBeLessThan(words.length);
  });
  it('without it, and for a restored answer, everything is there at once', () => {
    const h = run(false);
    act(() => void vi.advanceTimersByTime(200));
    h.rerender({ on: false, text: words });
    expect(h.result.current).toBe(words);
    expect(renderHook(() => useReveal(words, false, 'b1', 240, true)).result.current).toBe(words);
  });
});

describe('useSteadyFigures: the figures under words still being written', () => {
  /** The figures' top in the answer, the page's place in the scroller, and how much of it is below the view. */
  let top = 0;
  let rootTop = 100;
  let below = 0;
  const animate = vi.fn();
  const Turn = () => {
    const steady = useSteadyFigures({ on: true, listOpen: false, hasBody: true });
    return <div ref={steady.figures} data-testid="figures" />;
  };
  const thread = (keepsUp: boolean, tick: number) => (
    <KeepsUp.Provider value={{ current: keepsUp }}>
      <div data-testid="sp" style={{ overflowY: 'auto' }}>
        <div className="ch-ak-th">
          <span>{tick}</span>
          <Turn />
        </div>
      </div>
    </KeepsUp.Provider>
  );
  /** One more line of words above the figures, 26 px tall. */
  const line = (keepsUp: boolean) => {
    const view = render(thread(keepsUp, 0));
    const sp = screen.getByTestId('sp');
    Object.defineProperty(sp, 'scrollHeight', { configurable: true, value: 1000 });
    Object.defineProperty(sp, 'clientHeight', { configurable: true, value: 600 });
    sp.scrollTop = 400 - below;
    top += 26;
    view.rerender(thread(keepsUp, 1));
  };
  beforeEach(() => {
    top = 300;
    rootTop = 100;
    below = 0;
    animate.mockClear();
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(() => top);
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const y = (this as HTMLElement).dataset.testid === 'sp' ? 100 : rootTop + top;
      return { top: y, bottom: y, left: 0, right: 0, width: 0, height: 0, x: 0, y, toJSON: () => ({}) } as DOMRect;
    });
    (HTMLElement.prototype as { animate?: unknown }).animate = animate;
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    delete (HTMLElement.prototype as { animate?: unknown }).animate;
  });

  it('they glide to their new place for a coach the page stays still for', () => {
    below = 200;
    line(false);
    expect(animate).toHaveBeenCalledTimes(1);
    expect(animate.mock.calls[0]![0]).toEqual([{ transform: 'translateY(-26px)' }, { transform: 'none' }]);
  });

  it('they do not when the thread is about to move by as much itself: the two would be a bounce', () => {
    below = 26;
    line(true);
    expect(animate).not.toHaveBeenCalled();
  });

  it('nor when the browser holds the place of a coach reading below them; one that cannot (iPhones before 27) still gets the glide', () => {
    below = 200;
    rootTop = -500;
    vi.stubGlobal('CSS', { supports: (p: string, v: string) => p === 'overflow-anchor' && v === 'auto' });
    line(false);
    expect(animate).not.toHaveBeenCalled();
    cleanup();
    vi.stubGlobal('CSS', { supports: () => false });
    line(false);
    expect(animate).toHaveBeenCalledTimes(1);
  });
});
