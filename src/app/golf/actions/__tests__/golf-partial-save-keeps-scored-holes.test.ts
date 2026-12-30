/**
 * @vitest-environment node
 *
 * An older copy of a round must not erase newer scored holes (rounds-02).
 *
 * The database refuses such a save (supabase/tests/rls/golf_partial_save_keeps_scored_holes.sql proves that half). Here:
 * the action names the holes the player reopened, tells the caller which holes a refused save would have dropped, and
 * the restore that has no round id refuses the same way before it writes anything.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createFakeSupabase, type FakeSupabase } from '@/test/fixtures/fake-supabase';
import type { HoleStats } from '@/lib/types/golf';

let fake: FakeSupabase;
let adminFake: FakeSupabase;
let rpcCalls: Array<Record<string, unknown>> = [];
let rpcAnswer: Record<string, unknown>;

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(async () => fake) }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn(() => adminFake) }));
vi.mock('next/server', () => ({ after: vi.fn((cb: () => unknown) => cb()) }));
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

const COURSE = '11111111-1111-4111-8111-111111111111';
const TEE = '33333333-3333-4333-8333-333333333333';
const ROUND = '22222222-2222-4222-8222-222222222222';

function goodHole(n: number): HoleStats {
  return {
    holeNumber: n, par: 4, yardage: 400, score: 4, putts: 2,
    fairwayHit: true, greenInRegulation: true, drivingDistance: null, usedDriver: true,
    driveMissDirection: null, approachDistance: 150, approachLie: 'fairway',
    approachProximity: 10, approachMissDirection: null, scrambleAttempt: false,
    scrambleMade: false, sandSaveAttempt: false, sandSaveMade: false, penaltyStrokes: 0,
    firstPuttDistance: null, firstPuttLeave: null, firstPuttBreak: null, firstPuttSlope: null,
    firstPuttMissDirection: null, holedOutDistance: null, holedOutType: null, shots: [],
  };
}

const configs = Array.from({ length: 9 }, (_, i) => ({ holeNumber: i + 1, par: 4, yardage: 400 }));

/** A phone that saw only the first `scored` holes of the nine. */
function payload(scored: number) {
  return {
    courseName: 'Winchester CC', courseId: COURSE, teeId: TEE, roundType: 'practice' as const,
    roundDate: '2026-09-01', currentHole: scored + 1, holesToPlay: 9 as const,
    holes: Array.from({ length: scored }, (_, i) => goodHole(i + 1)),
    holeConfigs: configs,
  };
}

function seed() {
  rpcCalls = [];
  rpcAnswer = { success: true, updated_at: '2026-09-01T02:05:00Z' };
  fake = createFakeSupabase({
    user: { id: 'u-p1' },
    tables: {
      golf_players: [{ id: 'player-1', user_id: 'u-p1' }],
      golf_team_members: [{ id: 'm-1', team_id: 'team-1', player_id: 'player-1', status: 'active' }],
      golf_rounds: [{
        id: ROUND, player_id: 'player-1', team_id: 'team-1', course_id: COURSE,
        course_name: 'Winchester CC', round_date: '2026-09-01', status: 'in_progress', round_type: 'practice',
        qualifier_id: null, qualifier_round_number: null, current_hole: 9,
        updated_at: '2026-09-01T02:00:00Z',
      }],
      golf_holes: Array.from({ length: 9 }, (_, i) => ({ id: `hole-${i + 1}`, round_id: ROUND, hole_number: i + 1, score: 4 })),
      golf_shots: [],
    },
    rpc: {
      save_partial_round_atomic: async (args: unknown) => {
        rpcCalls.push(args as Record<string, unknown>);
        return { data: rpcAnswer, error: null };
      },
    },
  });
  adminFake = fake;
}

const tables = async () =>
  JSON.stringify([(await fake.from('golf_rounds').select('*')).data, (await fake.from('golf_holes').select('*')).data]);

beforeEach(() => {
  vi.clearAllMocks();
  seed();
});

describe('savePartialRound keeps scored holes', () => {
  it('sends the holes the player reopened, so the database lets only those go', async () => {
    const result = await savePartialRound({ ...payload(8), reopenedHoles: [9] }, ROUND);

    expect(result.success).toBe(true);
    expect((rpcCalls[0]?.p_round_data as { reopened_holes?: number[] }).reopened_holes).toEqual([9]);
  });

  it('says which holes a refused save would have dropped', async () => {
    rpcAnswer = { success: false, error_code: 'would_drop_scored_holes', holes: [4, 5, 6, 7, 8, 9], error: 'A sentence.' };

    const result = await savePartialRound(payload(3), ROUND);

    expect(result).toEqual({
      success: false,
      error: 'would_drop_scored_holes',
      code: 'would_drop_scored_holes',
      holes: [4, 5, 6, 7, 8, 9],
      roundId: ROUND,
    });
  });

  it('refuses a restore with no round id the same way, and writes nothing', async () => {
    const before = await tables();

    const result = await savePartialRound(payload(3), undefined, { allowReuse: true });

    expect(result).toMatchObject({ success: false, error: 'would_drop_scored_holes', holes: [4, 5, 6, 7, 8, 9], roundId: ROUND });
    expect(await tables()).toBe(before);
  });

  it('lets that restore through once the player chose this version', async () => {
    const result = await savePartialRound(
      { ...payload(3), reopenedHoles: [4, 5, 6, 7, 8, 9] },
      undefined,
      { allowReuse: true },
    );

    expect(result.success).toBe(true);
    const holes = (await fake.from('golf_holes').select('*')).data as Array<{ hole_number: number; score: number | null }>;
    expect(holes.filter((h) => h.score != null).map((h) => h.hole_number)).toEqual([1, 2, 3]);
  });
});
