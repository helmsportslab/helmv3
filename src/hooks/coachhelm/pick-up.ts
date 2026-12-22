import { createChatEventParser, type ChatEvent } from '@/lib/coachhelm/v3/chat/engine/protocol';

/** How long between two looks: soon at first (it is often ready), then steady. */
const LOOK_FIRST_MS = 900;
const LOOK_MOST_MS = 2_500;
/** Looks in a row that reach nothing, with the device saying it is online, before the connection is called lost: about a minute and a half. */
const MOST_MISSES = 36;
/** How long the stored turn may go on not showing a card's answer, when the request that carried it was lost: it may still be landing. */
const LANDS_MS = 6_000;

/** What came of a look: the events that rebuild the answer; `none`, there is no answer coming; `refused`, this browser may not ask. */
export type PickedUp = readonly ChatEvent[] | 'none' | 'refused';

/** A controller that ends with `parent`, and can end alone. (`AbortSignal.any` needs Safari 17.4; the app runs on iOS 16.) */
export function endsWith(parent: AbortSignal): AbortController {
  const child = new AbortController();
  if (parent.aborted) child.abort();
  else parent.addEventListener('abort', () => child.abort(), { once: true });
  return child;
}

export function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const over = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', over);
      resolve();
    };
    const timer = setTimeout(over, ms);
    signal.addEventListener('abort', over, { once: true });
  });
}

const reachable = () => navigator.onLine !== false && document.visibilityState !== 'hidden';
/** Resolves once the device is online with the app in front, or `signal` ends: nothing is asked for from a locked phone. */
function whenReachable(signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const look = () => {
      if (!signal.aborted && !reachable()) return;
      window.removeEventListener('online', look);
      document.removeEventListener('visibilitychange', look);
      signal.removeEventListener('abort', look);
      resolve();
    };
    window.addEventListener('online', look);
    document.addEventListener('visibilitychange', look);
    signal.addEventListener('abort', look, { once: true });
    look();
  });
}

/**
 * An answer this browser stopped hearing: its line dropped, the phone was locked, the page was opened again. The server finishes it either
 * way and stores it (the stream route's `GET`), so it is asked for until it is there. Throws when the server cannot be reached at all.
 *
 * `reads` says what a stored turn that has come back is worth: `over` it is what was waited for, `going` there is more to come (a card
 * inside its Undo window), `not_there` what was waited for never reached the server. Left out, any stored turn is the end of it.
 */
export async function pickUpTurn(args: {
  endpoint: string;
  /** The key the turn's question was sent under. */
  turn: string;
  /** Its chat; null for a first question whose chat this browser was never told. */
  conversationId: string | null;
  signal: AbortSignal;
  reads?: (events: readonly ChatEvent[]) => 'over' | 'going' | 'not_there';
  /** How long a turn may go on being `going`. */
  patienceMs?: number;
}): Promise<PickedUp> {
  const { endpoint, turn, conversationId, signal, reads, patienceMs = 60_000 } = args;
  const url = `${endpoint}?turn=${encodeURIComponent(turn)}${conversationId ? `&conversation=${encodeURIComponent(conversationId)}` : ''}`;
  let misses = 0;
  let since = 0;
  for (let wait = LOOK_FIRST_MS; ; wait = Math.min(wait * 1.4, LOOK_MOST_MS)) {
    await whenReachable(signal);
    if (signal.aborted) return 'none';
    const { status, body } = await fetch(url, { signal, cache: 'no-store' }).then(
      async (r) => ({ status: r.status, body: r.status === 200 ? await r.text() : '' }),
      () => ({ status: 0, body: '' }),
    );
    if (signal.aborted) return 'none';
    if (status === 0 || status === 429 || status >= 500) {
      if (++misses >= MOST_MISSES) throw new Error('');
    } else {
      misses = 0;
      if (status === 404) return 'none';
      if (status !== 200 && status !== 202) return 'refused';
      if (status === 200) {
        const events = createChatEventParser()(body);
        if (!events.some((e) => e.type === 'message_start')) return 'none';
        const worth = reads ? reads(events) : 'over';
        if (worth === 'over') return events;
        since ||= Date.now();
        if (Date.now() - since > (worth === 'going' ? patienceMs : LANDS_MS)) return 'none';
      }
    }
    await pause(wait, signal);
  }
}
