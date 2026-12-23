/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const getSession = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ auth: { getSession } }) }));

import { CH_KEPT_MAX_AGE_MS, CH_KEPT_PREFIX, clearAllKeptScores, dropKept, isNoSignal, keepScore, keptKey, readKept, refusedScores, sendKeptScores, type KeptScore } from '../kept-scores';

/** PRAC-5 (owner pick A, 3 Dec 2026): a score saved with no signal is kept on the phone and sent when the signal returns. */
const key = keptKey('user-1', 'plan-1')!;
/** A recent instant: kept scores older than a week are dropped unsent. */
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

  it('drop scores older than a week, and read bad JSON as nothing kept', () => {
    keepScore(key, score('p1'), 0);
    expect(readKept(key, CH_KEPT_MAX_AGE_MS + 1)).toEqual([]);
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

  it('a throw with no signal keeps the score; any other throw is a refusal', async () => {
    keepScore(key, score('p1'), T + 1);
    await sendKeptScores(key, () => Promise.reject(new TypeError('Load failed')));
    expect(readKept(key)).toHaveLength(1);
    await sendKeptScores(key, () => Promise.reject(new Error('Server Components render failed')));
    expect(readKept(key)).toEqual([]);
    expect(refusedScores(key)).toHaveLength(1);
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
