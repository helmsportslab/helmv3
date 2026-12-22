import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MATE, ME, MY_USER, read, readsFakeDb } from './reads-fake-db';

const admin = vi.hoisted(() => ({ make: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: admin.make }));
const logServerError = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock('@/lib/server-error-logger', () => ({ logServerError }));

import { readsClient, readsClientFor, visibleReadIds } from '../own-reads-client';

const players = [{ id: ME, user_id: MY_USER }, { id: MATE, user_id: 'user-mate' }];
const dbWith = (reads = [read('mine'), read('mates', { player_id: MATE })]) => {
  const db = readsFakeDb({ golf_players: players, golf_coach_insights: reads });
  admin.make.mockReturnValue(db.server);
  return db;
};

beforeEach(() => {
  admin.make.mockReset();
  logServerError.mockClear();
});

describe('readsClient', () => {
  it('gives the server client for a player’s own reads, and a coach keeps their session', () => {
    const db = dbWith();
    const session = db.session({ id: MY_USER });
    expect(readsClient(session, { allowed: true, reason: 'self' })).toBe(db.server);
    expect(readsClient(session, { allowed: true, reason: 'coach' })).toBe(session);
    expect(readsClient(session, { allowed: false, reason: 'denied' })).toBe(session);
    expect(readsClient(session, { allowed: false, reason: 'self' })).toBe(session);
  });

  it('falls back to the session, and says so in the log, when the server client can’t be made', () => {
    const db = dbWith();
    admin.make.mockImplementation(() => {
      throw new Error('no key');
    });
    const session = db.session({ id: MY_USER });
    expect(readsClient(session, { allowed: true, reason: 'self' })).toBe(session);
    expect(logServerError).toHaveBeenCalledTimes(1);
  });
});

describe('readsClientFor', () => {
  it('gives the server client only when the player asked for is the person signed in', async () => {
    const db = dbWith();
    const session = db.session({ id: MY_USER });
    expect(await readsClientFor(session, ME)).toBe(db.server);
    expect(await readsClientFor(session, MATE)).toBe(session);
    const signedOut = db.session(null);
    expect(await readsClientFor(signedOut, ME)).toBe(signedOut);
    const coach = db.session({ id: 'user-coach', coach: true });
    expect(await readsClientFor(coach, ME)).toBe(coach);
  });

  it('gives none when it can’t tell who is asking, so a page says it failed and not that nothing is there', async () => {
    const db = readsFakeDb({ golf_players: players }, ['golf_players']);
    expect(await readsClientFor(db.session({ id: MY_USER }), ME)).toBeNull();
  });
});

describe('visibleReadIds', () => {
  it('finds a player’s own open reads and nobody else’s', async () => {
    const db = dbWith([read('mine'), read('dropped', { status: 'dismissed' }), read('checking', { lifecycle_state: 'tentative' }), read('mates', { player_id: MATE })]);
    const ids = await visibleReadIds(db.session({ id: MY_USER }), MY_USER, ['mine', 'dropped', 'checking', 'mates']);
    expect([...ids!]).toEqual(['mine']);
    expect(db.serverReads().every((q) => q.eq.player_id === ME)).toBe(true);
  });

  it('a coach’s come from their own session, with no server read', async () => {
    const db = dbWith();
    const ids = await visibleReadIds(db.session({ id: 'user-coach', coach: true }), 'user-coach', ['mine', 'mates', 'gone']);
    expect([...ids!].sort()).toEqual(['mates', 'mine']);
    expect(db.serverReads()).toEqual([]);
  });
});
