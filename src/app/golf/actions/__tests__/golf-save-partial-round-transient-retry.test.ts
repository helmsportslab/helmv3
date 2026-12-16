/**
 * @vitest-environment node
 *
 * Server-module test — same reason as golf-save-partial-round.test.ts: the
 * default jsdom environment defines `window`, and server-only logging guards
 * on `typeof window === 'undefined'`, so under jsdom the branch under test
 * never runs and the assertions silently pass against nothing.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createFakeSupabase, type FakeSupabase } from '@/test/fixtures/fake-supabase';

let fake: FakeSupabase;
let adminFake: FakeSupabase;

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(async () => fake) }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn(() => adminFake) }));
vi.mock('next/server', () => ({ after: vi.fn((cb: () => Promise<void> | void) => cb()) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), updateTag: vi.fn() }));
vi.mock('@/lib/server-error-logger', () => ({
  logServerError: vi.fn(async () => {}),
  logServerException: vi.fn(async () => {}),
  logServerEvent: vi.fn(async () => {}),
}));
vi.mock('@/lib/coachhelm/core/post-round-trigger', () => ({ postRoundTrigger: vi.fn(async () => {}) }));
vi.mock('@/lib/cache/golf-stats-calculator', () => ({ invalidateOnRoundComplete: vi.fn(async () => {}) }));
vi.mock('@/lib/admin-logger', () => ({ logRoundSubmitted: vi.fn(async () => {}) }));
vi.mock('@/lib/notifications', () => ({ notifyQualifierCreated: vi.fn(async () => {}) }));
vi.mock('@/lib/notifications/email', () => ({ sendEmailNotification: vi.fn(async () => ({ success: true })) }));
vi.mock('@/lib/notifications/push', () => ({ sendBulkPushNotification: vi.fn(async () => {}) }));

import { savePartialRound } from '../round-partial';
import { logServerError } from '@/lib/server-error-logger';

const COURSE = '11111111-1111-4111-8111-111111111111';
const ROUND = '0add54b8-1b5b-4ba1-9b24-e666a6c1583c';


type RpcAnswer = { data: unknown; error: unknown; status?: number };
const OK: RpcAnswer = { data: { success: true, updated_at: '2026-12-15T21:10:01Z' }, error: null, status: 200 };
const BLIP: RpcAnswer = { data: null, error: { code: '', message: 'Service temporarily unavailable.' }, status: 503 };
const TOKEN = '2026-12-15T21:09:30Z';

let rpcCalls = 0;
function seed(answers: RpcAnswer[]) {
  rpcCalls = 0;
  fake = createFakeSupabase({
    user: { id: 'u-p1' },
    tables: {
      golf_players: [{ id: 'player-1', user_id: 'u-p1' }],
      golf_team_members: [{ id: 'm-1', team_id: 'team-1', player_id: 'player-1', status: 'active' }],
      golf_rounds: [{
        id: ROUND, player_id: 'player-1', team_id: 'team-1', course_id: COURSE, course_name: 'Pinehurst',
        round_date: '2026-12-15', status: 'in_progress', updated_at: TOKEN,
      }],
    },
    rpc: {
      save_partial_round_atomic: async () => {
        rpcCalls++;
        return (answers.length > 1 ? answers.shift() : answers[0]) as { data: unknown; error: unknown };
      },
    },
  });
  adminFake = fake;
}

const partialData = {
  courseName: 'Pinehurst',
  courseId: COURSE,
  roundType: 'practice' as const,
  roundDate: '2026-12-15',
  currentHole: 10,
  holesToPlay: 18,
  holes: [],
  holeConfigs: [{ holeNumber: 1, par: 4, yardage: 400 }],
};
const withToken = { ...partialData, expectedUpdatedAt: TOKEN };

beforeEach(() => { vi.clearAllMocks(); });

function rpcLogs() {
  return vi.mocked(logServerError).mock.calls.filter((c) => c[1]?.traceStep === 'db.save_partial_round_atomic');
}

/**
 * Sentry JAVASCRIPT-NEXTJS-1NN, 2026-12-15 (trace 12e11cee-34c0-4815-8159-c45bb54059f8):
 * PostgREST answered save_partial_round_atomic with 503 "Service temporarily
 * unavailable." and Postgres never ran the call; the next tick 16 s later
 * saved. A blip like that is retried in the same request and does not page.
 */
describe('savePartialRound — transient PostgREST failures', () => {
  it('retries a 503 and succeeds, logging a warning and no error', async () => {
    seed([BLIP, OK]);
    const result = await savePartialRound(withToken, ROUND);
    expect(result.success).toBe(true);
    expect(rpcCalls).toBe(2);
    const logs = rpcLogs();
    expect(logs.map((c) => c[2])).toEqual(['warning']);
    expect(logs[0]?.[1]?.extra).toMatchObject({ attempts: 2, postgrestCode: '', httpStatus: 503 });
  });

  it('after two retries gives up with an error that carries the code, status and attempts', async () => {
    seed([BLIP]);
    const result = await savePartialRound(withToken, ROUND);
    expect(result.success).toBe(false);
    expect(rpcCalls).toBe(3);
    const logs = rpcLogs();
    expect(logs.map((c) => c[2] ?? 'error')).toEqual(['error']);
    expect(logs[0]?.[1]?.extra).toMatchObject({ postgrestCode: '', httpStatus: 503, attempts: 3, retriesExhausted: true });
  });

  it('reports a conflict met on a retry as busy, not as another device', async () => {
    seed([BLIP, { data: { success: false, error: 'conflict' }, error: null, status: 200 }]);
    const result = await savePartialRound(withToken, ROUND);
    expect(result.success === false && result.error).toBe('busy');
  });

  it('a conflict on the first attempt is still a conflict', async () => {
    seed([{ data: { success: false, error: 'conflict' }, error: null, status: 200 }]);
    const result = await savePartialRound(withToken, ROUND);
    expect(result.success === false && result.error).toBe('conflict');
  });

  it('does not retry a save without the optimistic-lock token (a beacon)', async () => {
    seed([BLIP, OK]);
    const result = await savePartialRound(partialData, ROUND);
    expect(result.success).toBe(false);
    expect(rpcCalls).toBe(1);
    expect(rpcLogs()[0]?.[1]?.extra).toMatchObject({ attempts: 1, retriesExhausted: false, httpStatus: 503 });
  });

  it('does not retry a real database error', async () => {
    seed([{ data: null, error: { code: '23505', message: 'duplicate key' }, status: 409 }, OK]);
    const result = await savePartialRound(withToken, ROUND);
    expect(result.success).toBe(false);
    expect(rpcCalls).toBe(1);
  });
});
