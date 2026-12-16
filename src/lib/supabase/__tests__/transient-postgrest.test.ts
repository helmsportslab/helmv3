import { describe, it, expect } from 'vitest';
import { isTransientPostgrestFailure, withTransientPostgrestRetry } from '../transient-postgrest';

const ok = { data: { success: true }, error: null, status: 200 };
const blip = { data: null, error: { code: '', message: 'Service temporarily unavailable.' }, status: 503 };

function clock() {
  let t = 0;
  return { now: () => t, sleep: async (ms: number) => { t += ms; }, advance: (ms: number) => { t += ms; } };
}

describe('isTransientPostgrestFailure', () => {
  it.each([
    ['503 from PostgREST (the 2026-12-15 incident)', blip],
    ['502', { error: { message: 'Bad gateway' }, status: 502 }],
    ['504', { error: { message: 'Gateway timeout' }, status: 504 }],
    ['PGRST000', { error: { code: 'PGRST000', message: 'x' }, status: 503 }],
    ['PGRST001', { error: { code: 'PGRST001', message: 'x' } }],
    ['PGRST002 schema cache', { error: { code: 'PGRST002', message: 'Could not query the database for the schema cache' } }],
    ['PGRST003 pool timeout', { error: { code: 'PGRST003', message: 'x' }, status: 504 }],
    ['transport failure', { error: { code: '', message: 'TypeError: fetch failed' }, status: 0 }],
  ])('treats %s as transient', (_label, result) => {
    expect(isTransientPostgrestFailure(result)).toBe(true);
  });

  it.each([
    ['success', ok],
    ['statement timeout 57014 (the query ran)', { error: { code: '57014', message: 'canceling statement due to statement timeout' }, status: 500 }],
    ['a real SQL error', { error: { code: '23505', message: 'duplicate key' }, status: 409 }],
    ['function missing', { error: { code: 'PGRST202', message: 'not found' }, status: 404 }],
  ])('does not treat %s as transient', (_label, result) => {
    expect(isTransientPostgrestFailure(result)).toBe(false);
  });
});

describe('withTransientPostgrestRetry', () => {
  it('returns at once when the first attempt succeeds', async () => {
    const c = clock();
    let calls = 0;
    const out = await withTransientPostgrestRetry(async () => { calls++; return ok; }, { delaysMs: [300, 900], budgetMs: 15_000, ...c });
    expect(calls).toBe(1);
    expect(out).toMatchObject({ attempts: 1, exhausted: false, failures: [] });
  });

  it('retries a 503 and returns the success, with the failure recorded', async () => {
    const c = clock();
    const answers = [blip, ok];
    const out = await withTransientPostgrestRetry(async () => answers.shift()!, { delaysMs: [300, 900], budgetMs: 15_000, ...c });
    expect(out.result).toBe(ok);
    expect(out.attempts).toBe(2);
    expect(out.exhausted).toBe(false);
    expect(out.failures).toEqual([{ code: '', status: 503, message: 'Service temporarily unavailable.', elapsedMs: 0 }]);
  });

  it('backs off 300 ms then 900 ms and stops after two retries', async () => {
    const c = clock();
    const slept: number[] = [];
    let calls = 0;
    const out = await withTransientPostgrestRetry(async () => { calls++; return blip; }, {
      delaysMs: [300, 900], budgetMs: 15_000, now: c.now, sleep: async (ms) => { slept.push(ms); await c.sleep(ms); },
    });
    expect(calls).toBe(3);
    expect(slept).toEqual([300, 900]);
    expect(out).toMatchObject({ attempts: 3, exhausted: true });
    expect(out.failures).toHaveLength(3);
  });

  it('starts no retry past the budget (a ~10 s PostgREST stall each time)', async () => {
    const c = clock();
    let calls = 0;
    const out = await withTransientPostgrestRetry(async () => { calls++; c.advance(10_400); return blip; }, {
      delaysMs: [300, 900], budgetMs: 15_000, now: c.now, sleep: c.sleep,
    });
    // 10.4 s + 300 ms fits; 21.1 s + 900 ms does not.
    expect(calls).toBe(2);
    expect(out.exhausted).toBe(true);
  });

  it('does not retry a non-transient error', async () => {
    const c = clock();
    let calls = 0;
    const sqlError = { data: null, error: { code: '23505', message: 'duplicate key' }, status: 409 };
    const out = await withTransientPostgrestRetry(async () => { calls++; return sqlError; }, { delaysMs: [300, 900], budgetMs: 15_000, ...c });
    expect(calls).toBe(1);
    expect(out).toMatchObject({ attempts: 1, exhausted: false, failures: [] });
  });

  it('with no delays it makes one attempt and reports a transient failure as exhausted', async () => {
    const c = clock();
    const out = await withTransientPostgrestRetry(async () => blip, { delaysMs: [], budgetMs: 0, ...c });
    expect(out).toMatchObject({ attempts: 1, exhausted: true });
  });
});
