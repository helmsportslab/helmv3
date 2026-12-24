/**
 * rounds-06: a try that failed for lack of signal says nothing about the round, so it never counts toward the ten tries
 * after which the sender gives up. Real stores (a fake IndexedDB) and the real engine; only the server action is stubbed.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { databases, installFakeIndexedDB, type Row } from '../__fixtures__/fake-indexeddb';

const sent = { success: true as const, data: { roundId: 'server-1', lastAutoSave: '2026-12-22T00:00:00.000Z' } };
const saveRoundDraft = vi.fn();
let now = Date.now();

const v1Row = (id: string) => databases.get('golfhelm_offline')!.stores.get('offline_rounds')!.rows.get(id) as Row;
const v2Rows = () => databases.get('golfhelm_offline_v2')!.stores.get('offline_rounds')!.rows;

async function queueV1(id: string, over: Row = {}) {
  const v1 = await import('../indexed-db');
  await v1.saveOfflineRound({ id, playerId: 'player-1', draftData: { step: 'tracking' } });
  Object.assign(v1Row(id), over);
}
async function queueV2(id: string, over: Row = {}) {
  await (await import('../shot-storage')).getPendingRounds();
  v2Rows().set(id, { _offline_id: id, _sync_status: 'pending', _retry_count: 0, _created_offline: new Date(now).toISOString(), player_id: 'player-1', ...over });
}
/** One pass, two minutes after the last: always past the longest wait between tries. */
async function pass() {
  now += 120_000;
  const { getSyncEngine } = await import('../sync-engine');
  return getSyncEngine().syncAll();
}

beforeEach(async () => {
  databases.clear();
  vi.resetModules();
  installFakeIndexedDB();
  saveRoundDraft.mockReset();
  vi.doMock('@/app/golf/actions/round-drafts', () => ({ saveRoundDraft }));
  now = Date.now();
  vi.spyOn(Date, 'now').mockImplementation(() => now);
  (await import('../session-player')).setSyncSessionPlayer('player-1');
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('a round waiting for signal is never given up on', () => {
  it('is sent after eleven tries with no signal', async () => {
    await queueV1('waiting');
    saveRoundDraft.mockRejectedValue(new TypeError('Failed to fetch'));
    for (let i = 0; i < 11; i++) await pass();
    expect(saveRoundDraft).toHaveBeenCalledTimes(11);
    expect(v1Row('waiting')).toMatchObject({ syncStatus: 'pending', syncAttempts: 0 });

    saveRoundDraft.mockResolvedValue(sent);
    await pass();
    expect(v1Row('waiting').syncStatus).toBe('synced');
  });

  it('is sent after eleven tries signed out', async () => {
    await queueV1('signed-out');
    saveRoundDraft.mockResolvedValue({ success: false, error: 'You must be signed in' });
    for (let i = 0; i < 11; i++) await pass();
    saveRoundDraft.mockResolvedValue(sent);
    await pass();
    expect(v1Row('signed-out').syncStatus).toBe('synced');
  });

  it('holds for the newer store too', async () => {
    await queueV2('v2-waiting');
    saveRoundDraft.mockRejectedValue(new TypeError('Load failed'));
    for (let i = 0; i < 11; i++) await pass();
    saveRoundDraft.mockResolvedValue(sent);
    await pass();
    expect((v2Rows().get('v2-waiting') as Row)._sync_status).toBe('synced');
  });

  it('starts over with a round an older version gave up on for lack of signal', async () => {
    await queueV1('stuck', { syncStatus: 'failed', syncAttempts: 10, lastSyncAttempt: now, error: 'Failed to fetch' });
    await queueV2('v2-stuck', { _sync_status: 'failed', _retry_count: 10, _last_retry: new Date(now).toISOString(), _error_message: 'Failed to fetch' });
    saveRoundDraft.mockResolvedValue(sent);
    await pass();
    expect(v1Row('stuck').syncStatus).toBe('synced');
    expect((v2Rows().get('v2-stuck') as Row)._sync_status).toBe('synced');
  });
});

describe('the timer, while the server gives no answer', () => {
  /** What the 30 second timer does, without waiting for it. */
  async function tick(ms = 30_000) {
    now += ms;
    const { getSyncEngine } = await import('../sync-engine');
    return getSyncEngine().syncPendingData({ byTimer: true });
  }

  it('waits longer after each try, up to ten minutes, and never gives up', async () => {
    await queueV1('steady');
    saveRoundDraft.mockRejectedValue(new Error('Internal error'));
    for (let i = 0; i < 40; i++) await tick();
    // Twenty minutes of ticks: tries at 0.5, 1, 2, 4, 8 and 16 minutes, not forty of them.
    expect(saveRoundDraft).toHaveBeenCalledTimes(6);
    expect(v1Row('steady')).toMatchObject({ syncStatus: 'pending', syncAttempts: 0, unansweredTries: 6 });
    await tick(10 * 60_000);
    expect(saveRoundDraft).toHaveBeenCalledTimes(7);
  });

  it('is not waited for when the player or the phone asks', async () => {
    await queueV1('asked', { unansweredTries: 9, lastSyncAttempt: now });
    saveRoundDraft.mockResolvedValue(sent);
    await tick();
    expect(saveRoundDraft).not.toHaveBeenCalled();
    const { getSyncEngine } = await import('../sync-engine');
    await getSyncEngine().syncAll();
    expect(v1Row('asked').syncStatus).toBe('synced');
  });
});

describe('a round the server refuses', () => {
  it('still stops after ten tries, with the reason kept', async () => {
    await queueV1('refused');
    saveRoundDraft.mockResolvedValue({ success: false, error: 'You are not entered in this qualifier.' });
    for (let i = 0; i < 12; i++) await pass();
    expect(saveRoundDraft).toHaveBeenCalledTimes(10);
    expect(v1Row('refused')).toMatchObject({ syncStatus: 'failed', error: 'You are not entered in this qualifier.' });
  });
});

it('sends what is waiting when the app comes back into view, though the online event was missed', async () => {
  await queueV1('missed-event');
  saveRoundDraft.mockResolvedValue(sent);
  const { getSyncEngine } = await import('../sync-engine');
  const engine = getSyncEngine();
  (engine as unknown as { handleOffline(): void }).handleOffline();
  await engine.syncAll();
  expect(saveRoundDraft).not.toHaveBeenCalled();
  vi.stubGlobal('navigator', { onLine: true });
  engine.wake();
  await vi.waitFor(() => expect(v1Row('missed-event').syncStatus).toBe('synced'));
});
