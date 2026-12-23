import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const steps = vi.hoisted(() => ({ order: [] as string[], teardownMs: 0 }));
vi.mock('@/lib/utils/push-registration', () => ({
  teardownDeviceTokenOnSignOut: () =>
    new Promise<void>((done) =>
      setTimeout(() => {
        steps.order.push('teardown done');
        done();
      }, steps.teardownMs),
    ),
}));
vi.mock('@/lib/golf/client-resource-cache', () => ({ clearAllCachedResources: () => {} }));
const who = vi.hoisted(() => ({ id: 'u1' as string | null }));
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({ auth: { signOut: async () => ({ error: null }), getSession: async () => ({ data: { session: who.id ? { user: { id: who.id } } : null } }) } }),
}));
vi.mock('../track', () => ({ chReport: () => {} }));
const sends = vi.hoisted(() => ({ drain: vi.fn(), score: vi.fn() }));
vi.mock('@/hooks/golf/use-golf-messages', () => ({ drainMessageOutbox: sends.drain }));
vi.mock('@/app/golf/actions/practice-scores', () => ({ recordDrillScore: sends.score }));

import { addToOutbox, readOutbox, removeFromOutbox } from '@/lib/golf/message-outbox';
import { keepScore, keptKey, readKept, refusedScores, staleScores } from '../kept-scores';
import { keepTick, readTicks, tickKey } from '../kept-ticks';
// Loaded up front: chSignOut imports it when it is needed, and these tests run on a fake clock.
import '../send-kept-scores';
import { CH_PUSH_TEARDOWN_WAIT_MS, chEndSession, chSignOut } from '../sign-out';
import { CH_SEND_BEFORE_SIGN_OUT_MS, hostSignOutQuestion, type Unsent } from '../unsent-work';
import { draftKey, writeDraft } from '../use-local-draft';

let replace: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.useFakeTimers();
  steps.order.length = 0;
  steps.teardownMs = 0;
  who.id = 'u1';
  window.localStorage.clear();
  window.sessionStorage.clear();
  sends.drain.mockReset().mockResolvedValue('done');
  sends.score.mockReset().mockResolvedValue({ success: true, id: 'r1' });
  replace = vi.fn();
  Object.defineProperty(window, 'location', { configurable: true, value: { ...window.location, replace } });
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
    steps.order.push('session ended');
    return new Response('{"success":true}', { status: 200 });
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('chSignOut', () => {
  it('ends the session only once the push token is switched off (a slow one included)', async () => {
    steps.teardownMs = 900;
    const done = chSignOut();
    await vi.advanceTimersByTimeAsync(1000);
    await done;
    expect(steps.order).toEqual(['teardown done', 'session ended']);
    expect(replace).toHaveBeenCalledWith('/golf/login');
  });

  it('never waits on the token longer than 1.5s: the person is signed out regardless', async () => {
    steps.teardownMs = 10_000;
    const done = chSignOut();
    await vi.advanceTimersByTimeAsync(CH_PUSH_TEARDOWN_WAIT_MS + 10);
    await done;
    expect(steps.order).toEqual(['session ended']);
    expect(replace).toHaveBeenCalledWith('/golf/login');
  });
});

describe('chEndSession', () => {
  it("drops the service worker's cached pages before the login page loads (a shared phone, offline)", async () => {
    const deleted: string[] = [];
    vi.stubGlobal('caches', {
      keys: async () => ['golfhelm-v1-static', 'golfhelm-v1-dynamic', 'golfhelm-v1-api'],
      delete: async (name: string) => {
        deleted.push(name);
        steps.order.push(`deleted ${name}`);
        return true;
      },
    });
    replace.mockImplementation(() => steps.order.push('login loaded'));
    steps.teardownMs = 0;
    const done = chSignOut();
    await vi.advanceTimersByTimeAsync(10);
    await done;
    expect(deleted.sort()).toEqual(['golfhelm-v1-api', 'golfhelm-v1-dynamic']);
    // Both deletes landed before the jump to login, which would cut them off.
    expect(steps.order.at(-1)).toBe('login loaded');
    expect(steps.order.filter((s) => s.startsWith('deleted'))).toHaveLength(2);
  });
});

/** messages-15 and login-11, one rule: what a person wrote is theirs. A chosen sign-out sends it or asks; it never drops it unasked. */
describe('what has not sent yet, at a chosen sign-out', () => {
  const message = (user: string, id = 'm1') => addToOutbox(user, { id, conversationId: 'c1', content: 'Bus at 6', replyToId: null, createdAt: '2026-12-03T10:00:00.000Z' });
  const score = (user: string, keptAt?: number) => keepScore(keptKey(user, 'p1'), { blockId: 'b', drillId: 'd', playerId: 'x', value: 7 }, keptAt);
  const online = (on: boolean) => vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(on);
  let unhost: () => void = () => {};
  const asked = vi.fn<(left: Unsent) => Promise<'stay' | 'leave'>>();
  beforeEach(() => {
    asked.mockReset().mockResolvedValue('stay');
    unhost = hostSignOutQuestion({ userId: 'u1', ask: asked });
  });
  afterEach(() => unhost());
  const run = async () => {
    const done = chSignOut();
    await vi.advanceTimersByTimeAsync(CH_SEND_BEFORE_SIGN_OUT_MS + CH_PUSH_TEARDOWN_WAIT_MS + 100);
    return done;
  };

  it('with no signal it asks, and staying keeps the message, the score, the pushes and the session', async () => {
    online(false);
    message('u1');
    score('u1');
    expect(await run()).toBe(false);
    expect(asked).toHaveBeenCalledWith({ messages: 1, scores: 1, waiting: 2 });
    expect(steps.order).toEqual([]);
    expect(replace).not.toHaveBeenCalled();
    expect(readOutbox('u1', 'c1')).toHaveLength(1);
    expect(readKept(keptKey('u1', 'p1'))).toHaveLength(1);
  });

  it('signing out anyway forgets them, and every draft this person typed', async () => {
    online(false);
    asked.mockResolvedValue('leave');
    message('u1');
    score('u1');
    writeDraft(draftKey('u1', 'event', 'new'), { title: 'Lift' });
    window.sessionStorage.setItem('ch.msg.drafts.u1', '{"c1":"half a line"}');
    window.sessionStorage.setItem('ch:ask:draft:/ask\u0000coach:new', 'Who is');
    window.sessionStorage.setItem('ch-prc-draft-p1', '{}');
    window.localStorage.setItem('helm-golf-theme', 'dark');
    expect(await run()).toBe(true);
    expect(replace).toHaveBeenCalledWith('/golf/login');
    expect(Object.keys(window.sessionStorage)).toEqual([]);
    expect(Object.keys(window.localStorage)).toEqual(['helm-golf-theme']);
  });

  it('with a signal it sends them first and never asks', async () => {
    online(true);
    message('u1');
    score('u1');
    sends.drain.mockImplementation(async () => {
      removeFromOutbox('u1', 'c1', 'm1');
      steps.order.push('sent');
      return 'done';
    });
    expect(await run()).toBe(true);
    expect(sends.score).toHaveBeenCalledWith(expect.objectContaining({ planId: 'p1', blockId: 'b', drillId: 'd', playerId: 'x', value: 7, writerId: 'u1' }));
    expect(asked).not.toHaveBeenCalled();
    expect(steps.order).toEqual(['sent', 'teardown done', 'session ended']);
  });

  it('a score the server says is another person’s to send is kept and asked about, never dropped', async () => {
    online(true);
    score('u1');
    sends.score.mockResolvedValue({ success: false, error: 'x', notWriter: true });
    expect(await run()).toBe(false);
    expect(asked).toHaveBeenCalledWith({ messages: 0, scores: 1, waiting: 1 });
    expect(readKept(keptKey('u1', 'p1'))).toHaveLength(1);
  });

  it('a score kept 20 days ago is asked about, not sent by itself and never dropped unasked', async () => {
    const twentyDaysAgo = Date.now() - 20 * 24 * 60 * 60 * 1000;
    online(true);
    score('u1', twentyDaysAgo);
    expect(await run()).toBe(false);
    expect(asked).toHaveBeenCalledWith({ messages: 0, scores: 1, waiting: 0 });
    expect(sends.score).not.toHaveBeenCalled();
    expect(staleScores(keptKey('u1', 'p1'))).toHaveLength(1);
    expect(steps.order).toEqual([]);
    // Signing out anyway is the choice to lose it.
    asked.mockResolvedValue('leave');
    expect(await run()).toBe(true);
    expect(staleScores(keptKey('u1', 'p1'))).toEqual([]);
  });

  it.each([
    ['answers with an error of its own', () => Promise.resolve({ success: false, error: 'Couldn’t save the score.' })],
    ['throws', () => Promise.reject(new Error('An unexpected response was received from the server.'))],
  ])('a score still waits when the server %s for a moment, so staying signed in sends it later', async (_how, answer) => {
    online(true);
    score('u1');
    sends.score.mockImplementation(answer);
    expect(await run()).toBe(false);
    expect(asked).toHaveBeenCalledWith({ messages: 0, scores: 1, waiting: 1 });
    expect(readKept(keptKey('u1', 'p1'))).toHaveLength(1);
    expect(refusedScores(keptKey('u1', 'p1'))).toEqual([]);
  });

  it('a score the server refused is asked about too: signing out is what would lose the number', async () => {
    online(true);
    score('u1');
    sends.score.mockResolvedValue({ success: false, error: 'A newer score was saved for this player.', code: 'CH-17112' });
    expect(await run()).toBe(false);
    expect(asked).toHaveBeenCalledWith({ messages: 0, scores: 1, waiting: 0 });
    expect(refusedScores(keptKey('u1', 'p1'))).toHaveLength(1);
  });

  it('a tick kept for want of signal stays on the phone for the player who marked it', async () => {
    online(false);
    keepTick(tickKey('u1'), { kind: 'own', planId: 'p1', blockId: 'b', done: true });
    expect(await run()).toBe(true);
    expect(asked).not.toHaveBeenCalled();
    expect(readTicks(tickKey('u1'))).toHaveLength(1);
  });

  it('a send that hangs is given up on after a few seconds, and then it asks', async () => {
    online(true);
    message('u1');
    sends.drain.mockImplementation(() => new Promise(() => {}));
    expect(await run()).toBe(false);
    expect(asked).toHaveBeenCalledWith({ messages: 1, scores: 0, waiting: 1 });
  });

  it('a message the server refused still counts: it is asked about, not dropped', async () => {
    online(true);
    addToOutbox('u1', { id: 'm9', conversationId: 'c1', content: 'x', replyToId: null, createdAt: '2026-12-03T10:00:00.000Z', state: 'refused' });
    expect(await run()).toBe(false);
    expect(asked).toHaveBeenCalledWith({ messages: 1, scores: 0, waiting: 0 });
  });

  it('nothing waiting: it signs out without a question, and nothing is sent', async () => {
    online(true);
    expect(await run()).toBe(true);
    expect(asked).not.toHaveBeenCalled();
    expect(sends.drain).not.toHaveBeenCalled();
  });

  it("never touches what another person left on this phone when their session ran out", async () => {
    online(false);
    asked.mockResolvedValue('leave');
    message('u1');
    message('u2', 'm2');
    score('u2');
    writeDraft(draftKey('u2', 'event', 'new'), { title: 'Theirs' });
    window.sessionStorage.setItem('ch.msg.drafts.u2', '{"c1":"theirs"}');
    expect(await run()).toBe(true);
    expect(readOutbox('u1', 'c1')).toEqual([]);
    expect(readOutbox('u2', 'c1')).toHaveLength(1);
    expect(readKept(keptKey('u2', 'p1'))).toHaveLength(1);
    expect(window.localStorage.getItem(draftKey('u2', 'event', 'new')!)).not.toBeNull();
    expect(window.sessionStorage.getItem('ch.msg.drafts.u2')).not.toBeNull();
  });

  it('with nobody there to ask (outside the shell) it signs out and keeps what is unsent for that person', async () => {
    unhost();
    online(false);
    message('u1');
    expect(await run()).toBe(true);
    expect(readOutbox('u1', 'c1')).toHaveLength(1);
  });

  it('the account is gone (a delete): everything of theirs goes with it, unasked', async () => {
    message('u1');
    score('u1');
    const done = chEndSession('settings.session');
    await vi.advanceTimersByTimeAsync(10);
    await done;
    expect(asked).not.toHaveBeenCalled();
    expect(readOutbox('u1', 'c1')).toEqual([]);
    expect(readKept(keptKey('u1', 'p1'))).toEqual([]);
  });
});
