/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const getSession = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ auth: { getSession } }) }));

import { CH_KEPT_MAX_AGE_MS, CH_KEPT_PREFIX, clearAllKeptScores, dropKept, isNoSignal, keepScore, keptKey, readKept, refusedScores, sendKeptScores, sendStaleScore, staleScores, type KeptScore } from '../kept-scores';

/** PRAC-5 (owner pick A, 3 Dec 2026): a score saved with no signal is kept on the phone and sent when the signal returns. */
const key = keptKey('user-1', 'plan-1')!;
/** A recent instant: a kept score older than a week no longer sends by itself. */
const T = Date.now() - 60_000;
const score = (playerId: string, value = 5) => ({ blockId: 'b1', drillId: 'd1', playerId, value });

const signedInAs = (id: string | null) => ({ data: { session: id ? { user: { id } } : null }, error: null });

beforeEach(() => {
  getSession.mockReset().mockResolvedValue(signedInAs('user-1'));
});
afterEach(() => {
  clearAllKeptScores();
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

describe('kept scores', () => {
  it('are keyed per user and plan, and keep nothing with no one signed in or on a preview', () => {
    expect(key).toBe(`${CH_KEPT_PREFIX}user-1:plan-1`);
    expect(keptKey(null, 'plan-1')).toBeNull();
    expect(keptKey('user-1', 'preview')).toBeNull();
    expect(keepScore(null, score('p1'))).toBe(false);
    expect(window.localStorage.length).toBe(0);
  });

  it('keep one score a player and drill, oldest first, the newest entry replacing the kept one', () => {
    keepScore(key, score('p1', 3), 1000);
    keepScore(key, score('p2', 4), 2000);
    keepScore(key, score('p1', 7), 3000);
    expect(readKept(key, 4000).map((k) => [k.playerId, k.value])).toEqual([
      ['p2', 4],
      ['p1', 7],
    ]);
    // Another coach on the same phone has their own.
    expect(readKept(keptKey('user-2', 'plan-1'), 4000)).toEqual([]);
  });

  it('stop sending a score by themselves after a week, and keep it for its writer to send or delete', async () => {
    keepScore(key, score('p1'), Date.now() - CH_KEPT_MAX_AGE_MS - 1000);
    keepScore(key, score('p2'));
    expect(readKept(key).map((k) => k.playerId)).toEqual(['p2']);
    expect(staleScores(key).map((k) => k.playerId)).toEqual(['p1']);
    const send = vi.fn(async () => ({ status: 'sent' as const, id: 'r' }));
    await sendKeptScores(key, send);
    expect(send).toHaveBeenCalledTimes(1);
    expect(staleScores(key)).toHaveLength(1);

    const old = staleScores(key)[0]!;
    await expect(sendStaleScore(key, old, async () => ({ status: 'offline' }))).resolves.toEqual({ status: 'offline' });
    expect(staleScores(key)).toHaveLength(1);
    await expect(sendStaleScore(key, old, send)).resolves.toEqual({ status: 'sent', id: 'r' });
    expect(staleScores(key)).toEqual([]);
  });

  it('a score older than a week that the server refuses is said with its reason, as any refused one is', async () => {
    keepScore(key, score('p1'), Date.now() - CH_KEPT_MAX_AGE_MS - 1000);
    await sendStaleScore(key, staleScores(key)[0]!, async () => ({ status: 'refused', error: 'This practice was taken down.' }));
    expect(staleScores(key)).toEqual([]);
    expect(refusedScores(key)).toEqual([expect.objectContaining({ playerId: 'p1', error: 'This practice was taken down.' })]);
  });

  it('read bad JSON as nothing kept', () => {
    window.localStorage.setItem(key, '{not json');
    expect(readKept(key)).toEqual([]);
  });

  it('send oldest first, stop at the first with no signal, and keep it and the rest', async () => {
    keepScore(key, score('p1'), T + 1);
    keepScore(key, score('p2'), T + 2);
    keepScore(key, score('p3'), T + 3);
    const order: string[] = [];
    const sent = await sendKeptScores(key, async (s: KeptScore) => {
      order.push(s.playerId);
      return s.playerId === 'p2' ? { status: 'offline' } : { status: 'sent', id: `id-${s.playerId}` };
    });
    expect(order).toEqual(['p1', 'p2']);
    expect(sent.map((s) => s.id)).toEqual(['id-p1']);
    expect(readKept(key).map((k) => k.playerId)).toEqual(['p2', 'p3']);
  });

  it('turn a refusal from the server into that row’s own error, never a silent drop', async () => {
    keepScore(key, score('p1'), T + 1);
    keepScore(key, score('p2'), T + 2);
    await sendKeptScores(key, async (s) => (s.playerId === 'p1' ? { status: 'refused', error: 'This practice was taken down.' } : { status: 'sent', id: 'x' }));
    expect(readKept(key)).toEqual([]);
    expect(refusedScores(key)).toEqual([expect.objectContaining({ playerId: 'p1', error: 'This practice was taken down.' })]);
  });

  it('keeps a refused score on the phone, apart from the waiting ones, until it is entered again', async () => {
    keepScore(key, score('p1', 5), T + 1);
    await sendKeptScores(key, async () => ({ status: 'refused', error: 'This practice was taken down.' }));
    // The app was closed and opened again: only what is on the phone is left.
    vi.resetModules();
    const reopened = await import('../kept-scores');
    expect(reopened.refusedScores(key)).toEqual([expect.objectContaining({ playerId: 'p1', value: 5, error: 'This practice was taken down.' })]);
    expect(reopened.readKept(key)).toEqual([]);
    // It isn't sent again by itself.
    const send = vi.fn();
    await reopened.sendKeptScores(key, send);
    expect(send).not.toHaveBeenCalled();
    // Keeping or sending another player's score leaves it there.
    reopened.keepScore(key, score('p2', 3));
    await reopened.sendKeptScores(key, async () => ({ status: 'sent', id: 'x' }));
    expect(reopened.refusedScores(key).map((r) => r.playerId)).toEqual(['p1']);
    reopened.clearRefused(key, score('p1'));
    expect(reopened.refusedScores(key)).toEqual([]);
    expect(window.localStorage.getItem(key)).toBeNull();
  });

  it('a score entered again while its older one is refused stays waiting, with no refusal beside it', async () => {
    keepScore(key, score('p1', 5), T + 1);
    await sendKeptScores(key, async () => {
      keepScore(key, score('p1', 7), T + 2);
      return { status: 'refused', error: 'A newer score was saved for this player.' };
    });
    expect(readKept(key).map((k) => k.value)).toEqual([7]);
    expect(refusedScores(key)).toEqual([]);
  });

  it('a refusal stays a week from when it was refused, not from when the score was kept', async () => {
    const day = 24 * 60 * 60 * 1000;
    keepScore(key, score('p1'), Date.now() - CH_KEPT_MAX_AGE_MS + day);
    await sendKeptScores(key, async () => ({ status: 'refused', error: 'This practice was taken down.' }));
    expect(refusedScores(key, Date.now() + 2 * day)).toHaveLength(1);
    expect(refusedScores(key, Date.now() + CH_KEPT_MAX_AGE_MS + day)).toEqual([]);
  });

  it('a throw with no signal keeps the score; any other throw is a refusal', async () => {
    keepScore(key, score('p1'), T + 1);
    await sendKeptScores(key, () => Promise.reject(new TypeError('Load failed')));
    expect(readKept(key)).toHaveLength(1);
    await sendKeptScores(key, () => Promise.reject(new Error('Server Components render failed')));
    expect(readKept(key)).toEqual([]);
    expect(refusedScores(key)).toHaveLength(1);
  });

  it('two open tabs never send the same score at once', async () => {
    const held = new Set<string>();
    const locks = {
      request: async (name: string, _o: { ifAvailable: true }, run: (lock: object | null) => Promise<unknown>) => {
        if (held.has(name)) return run(null);
        held.add(name);
        try {
          return await run({});
        } finally {
          held.delete(name);
        }
      },
    };
    Object.defineProperty(navigator, 'locks', { configurable: true, value: locks });
    try {
      const key = keptKey('user-1', 'pl');
      keepScore(key, { blockId: 'b1', drillId: 'd1', playerId: 'me', value: 8 });
      held.add(`${key}`); // the other tab is sending
      const send = vi.fn(async () => ({ status: 'sent' as const, id: 'r1' }));
      expect(await sendKeptScores(key, send)).toEqual([]);
      expect(send).not.toHaveBeenCalled();
      expect(readKept(key)).toHaveLength(1);
      held.clear();
      expect(await sendKeptScores(key, send)).toHaveLength(1);
      expect(readKept(key)).toEqual([]);
    } finally {
      delete (navigator as unknown as { locks?: unknown }).locks;
    }
  });

  it('are sent without the lock when the browser refuses it, and never twice when the send itself fails', async () => {
    const key = keptKey('user-1', 'pl');
    const send = vi.fn(async () => ({ status: 'sent' as const, id: 'r1' }));
    const lockWith = (request: unknown) => Object.defineProperty(navigator, 'locks', { configurable: true, value: { request } });
    try {
      for (const refuse of [() => Promise.reject(new DOMException('No locks here.', 'SecurityError')), () => { throw new DOMException('No locks here.', 'InvalidStateError'); }]) {
        lockWith(refuse);
        keepScore(key, { blockId: 'b1', drillId: 'd1', playerId: 'me', value: 8 });
        expect(await sendKeptScores(key, send)).toHaveLength(1);
        expect(readKept(key)).toEqual([]);
      }
      expect(send).toHaveBeenCalledTimes(2);
      // The lock was given and lost after the send: what went is not sent again.
      lockWith(async (_n: string, _o: object, run: (lock: object) => Promise<unknown>) => { await run({}); throw new DOMException('Lost.', 'AbortError'); });
      keepScore(key, { blockId: 'b1', drillId: 'd1', playerId: 'me', value: 9 });
      send.mockClear();
      await expect(sendKeptScores(key, send)).rejects.toThrow('Lost.');
      expect(send).toHaveBeenCalledTimes(1);
    } finally {
      delete (navigator as unknown as { locks?: unknown }).locks;
    }
  });

  it.each([
    ['another person has signed in', 'user-2'],
    ['nobody is signed in any more', null],
  ])('when %s: none is sent, and each waits for the person who entered it', async (_when, id) => {
    keepScore(key, score('p1'), T + 1);
    keepScore(key, score('p2'), T + 2);
    getSession.mockResolvedValue(signedInAs(id));
    const send = vi.fn(async (_s: KeptScore) => ({ status: 'sent' as const, id: 'x' }));
    await expect(sendKeptScores(key, send)).resolves.toEqual([]);
    expect(send).not.toHaveBeenCalled();
    expect(readKept(key)).toHaveLength(2);
    expect(refusedScores(key)).toEqual([]);
    // A change part way through stops the rest.
    getSession.mockResolvedValueOnce(signedInAs('user-1'));
    await expect(sendKeptScores(key, send)).resolves.toHaveLength(1);
    expect(readKept(key).map((k) => k.playerId)).toEqual(['p2']);
  });

  it('tell no signal from a server failure', () => {
    expect(isNoSignal(new TypeError('Failed to fetch'))).toBe(true);
    expect(isNoSignal(new Error('Load failed'))).toBe(true);
    expect(isNoSignal(new Error('Invalid input'))).toBe(false);
    vi.stubGlobal('navigator', { ...navigator, onLine: false });
    expect(isNoSignal(new Error('Invalid input'))).toBe(true);
  });

  it('are swept by sign-out, every user and plan, and nothing else', () => {
    keepScore(key, score('p1'));
    keepScore(keptKey('user-2', 'plan-9'), score('p2'));
    window.localStorage.setItem('ch-draft:v1:user-1:x:y', '{}');
    dropKept(key, score('p9'));
    clearAllKeptScores();
    expect(readKept(key)).toEqual([]);
    expect(readKept(keptKey('user-2', 'plan-9'))).toEqual([]);
    expect(window.localStorage.getItem('ch-draft:v1:user-1:x:y')).toBe('{}');
  });
});
