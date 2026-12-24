// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { encodeChatEvent, type ChatEvent } from '@/lib/coachhelm/v3/chat/engine/protocol';
import { endsWith, pause, pickUpTurn } from '../pick-up';

/**
 * Looking for an answer this browser stopped hearing. When it looks (never from a locked phone or with no connection), how often, and
 * when it gives up are all here; what the chat does with what it finds is in useCoachHelmChat.rejoin.test.tsx.
 */

const CHAT = '7b0c8c5e-5d0e-4d58-9d0b-0d2d1f1f4a11';
const ANSWER: ChatEvent[] = [
  { type: 'message_start', conversation_id: CHAT, message_id: 'a1', resumed: false },
  { type: 'text_delta', delta: 'Avery is steady.' },
  { type: 'done', status: 'complete' },
];
const stored = (events: ChatEvent[] = ANSWER) => new Response(events.map(encodeChatEvent).join(''), { status: 200 });
const status = (code: number) => new Response('{}', { status: code });

/** What the server says to each look, in order; the last one goes on being said. */
let said: Array<() => Response | Error>;
const looks: string[] = [];
const at: number[] = [];
const onLine = vi.spyOn(window.navigator, 'onLine', 'get');
const visibility = vi.spyOn(document, 'visibilityState', 'get');

beforeEach(() => {
  vi.useFakeTimers();
  looks.length = 0;
  at.length = 0;
  said = [() => status(202)];
  onLine.mockReturnValue(true);
  visibility.mockReturnValue('visible');
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      looks.push(url);
      at.push(Date.now());
      const reply = (said.length > 1 ? said.shift()! : said[0]!)();
      if (reply instanceof Error) throw reply;
      return reply;
    }),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function pick(over: Partial<Parameters<typeof pickUpTurn>[0]> = {}) {
  const abort = new AbortController();
  const state: { came?: Awaited<ReturnType<typeof pickUpTurn>>; threw?: unknown } = {};
  const done = pickUpTurn({ endpoint: '/chat', turn: 'turn 1', conversationId: CHAT, signal: abort.signal, ...over }).then(
    (came) => void (state.came = came),
    (err: unknown) => void (state.threw = err),
  );
  return { abort, state, done };
}
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

describe('looking for an answer', () => {
  it('asks by the question’s own key, in its chat; a first question whose chat was never named asks by the key alone', async () => {
    said = [() => stored()];
    await pick().done;
    await pick({ conversationId: null }).done;
    expect(looks).toEqual([`/chat?turn=turn%201&conversation=${CHAT}`, '/chat?turn=turn%201']);
  });

  it('while it is being written looks soon at first, then steadily, and never more than 2.5 s apart', async () => {
    said = [...Array.from({ length: 8 }, () => () => status(202)), () => stored()];
    const { state } = pick();
    await wait(60_000);
    expect(state.came).toEqual(ANSWER);
    const gaps = at.slice(1).map((t, i) => t - at[i]!);
    expect(gaps[0]).toBe(900);
    expect(gaps).toEqual([...gaps].sort((a, b) => a - b));
    expect(Math.max(...gaps)).toBe(2500);
  });

  it('goes on for as long as the server says it is being written: a long answer is not given up on', async () => {
    const { state, abort } = pick();
    await wait(5 * 60_000);
    expect(state).toEqual({});
    abort.abort();
    await wait(0);
    expect(state.came).toBe('none');
  });

  it.each([
    ['nothing is coming', 404, 'none'],
    ['the session has ended', 401, 'refused'],
    ['a player’s Ask keeps no thread', 403, 'refused'],
  ])('%s: says so at once', async (_name, code, came) => {
    said = [() => status(code)];
    const { state } = pick();
    await wait(0);
    expect(state.came).toBe(came);
    expect(looks).toHaveLength(1);
  });

  it('a reply that is not an answer (a proxy’s page) is no answer, not a wait for ever', async () => {
    said = [() => new Response('<html>Sign in</html>', { status: 200 })];
    const { state } = pick();
    await wait(0);
    expect(state.came).toBe('none');
  });

  it('a server that cannot be reached is asked again, and called lost only after about a minute and a half of nothing', async () => {
    said = [() => new TypeError('Load failed'), () => status(503), () => status(429), () => new TypeError('Load failed')];
    const { state } = pick();
    await wait(60_000);
    expect(state).toEqual({});
    await wait(60_000);
    expect(state.threw).toBeInstanceOf(Error);
    expect(looks).toHaveLength(36);
    expect(at.at(-1)! - at[0]!).toBeGreaterThan(75_000);
    expect(at.at(-1)! - at[0]!).toBeLessThan(95_000);
  });

  it('one word from the server starts that count again', async () => {
    said = [...Array.from({ length: 35 }, () => () => status(500)), () => status(202), ...Array.from({ length: 35 }, () => () => status(500)), () => stored()];
    const { state } = pick();
    await wait(4 * 60_000);
    expect(state.came).toEqual(ANSWER);
  });

  it('asks nothing from a locked phone or with no connection, and looks the moment both are back', async () => {
    onLine.mockReturnValue(false);
    visibility.mockReturnValue('hidden');
    said = [() => stored()];
    const { state } = pick();
    await wait(10 * 60_000);
    expect(looks).toHaveLength(0);
    onLine.mockReturnValue(true);
    window.dispatchEvent(new Event('online'));
    await wait(0);
    expect(looks).toHaveLength(0);
    visibility.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    await wait(0);
    expect(looks).toHaveLength(1);
    expect(state.came).toEqual(ANSWER);
  });

  it('let go of while it waits for the phone, it ends without asking', async () => {
    visibility.mockReturnValue('hidden');
    const { state, abort } = pick();
    await wait(1000);
    abort.abort();
    await wait(0);
    expect(state.came).toBe('none');
    expect(looks).toHaveLength(0);
  });
});

describe('a turn that is stored already, and is not yet what was waited for', () => {
  it('with a card inside its Undo window there is more to come, for as long as that may take', async () => {
    const reads = vi.fn<(events: readonly ChatEvent[]) => 'over' | 'going' | 'not_there'>(() => 'going');
    said = [() => stored()];
    const { state } = pick({ reads });
    await wait(20_000);
    expect(state).toEqual({});
    reads.mockReturnValue('over');
    await wait(2_500);
    expect(state.came).toEqual(ANSWER);
  });

  it('and is given up on when it never ends', async () => {
    said = [() => stored()];
    const { state } = pick({ reads: () => 'going', patienceMs: 10_000 });
    await wait(9_000);
    expect(state).toEqual({});
    await wait(5_000);
    expect(state.came).toBe('none');
  });

  it('a Confirm that was lost on the way may still be landing: a few seconds, no more', async () => {
    said = [() => stored()];
    const { state } = pick({ reads: () => 'not_there' });
    await wait(5_000);
    expect(state).toEqual({});
    await wait(4_000);
    expect(state.came).toBe('none');
  });
});

describe('what it is let go of by', () => {
  it('a look ends with the request it belongs to, and can end alone', () => {
    const parent = new AbortController();
    const [one, two] = [endsWith(parent.signal), endsWith(parent.signal)];
    one.abort();
    expect([parent.signal.aborted, two.signal.aborted]).toEqual([false, false]);
    parent.abort();
    expect(two.signal.aborted).toBe(true);
    expect(endsWith(parent.signal).signal.aborted).toBe(true);
  });

  it('a pause ends early when it is let go of, and is not begun after that', async () => {
    const abort = new AbortController();
    let over = 0;
    void pause(5_000, abort.signal).then(() => (over += 1));
    await wait(1_000);
    expect(over).toBe(0);
    abort.abort();
    await wait(0);
    expect(over).toBe(1);
    void pause(5_000, abort.signal).then(() => (over += 1));
    await wait(0);
    expect(over).toBe(2);
    expect(vi.getTimerCount()).toBe(0);
  });
});
