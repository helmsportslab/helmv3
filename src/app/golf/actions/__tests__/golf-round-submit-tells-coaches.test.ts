import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabase, type FakeSupabase } from '@/test/fixtures/fake-supabase';

/**
 * What a finished round sends its coaches (SET-C4). The bell line is written whatever the push switches say, and a round
 * that was submitted before is refused before either goes out, so yesterday's round is never counted again today.
 */
let fake: FakeSupabase;
const sent = vi.hoisted(() => ({ line: vi.fn(async () => {}), push: vi.fn(async () => {}) }));

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(async () => fake) }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn(() => fake) }));
vi.mock('next/server', () => ({ after: (cb: () => Promise<void> | void) => void cb() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), updateTag: vi.fn() }));
vi.mock('@/lib/server-error-logger', () => ({
  logServerError: vi.fn(async () => {}),
  logServerException: vi.fn(async () => {}),
  logServerEvent: vi.fn(async () => {}),
}));
vi.mock('@/lib/cache/golf-stats-calculator', () => ({ invalidateOnRoundComplete: vi.fn(async () => ({ warnings: [] })) }));
vi.mock('@/lib/admin-logger', () => ({ logRoundSubmitted: vi.fn(async () => {}) }));
vi.mock('@/lib/notifications', () => ({ notifyQualifierCreated: vi.fn(async () => {}) }));
vi.mock('@/lib/golf/rounds-posted-notice', () => ({ recordRoundPosted: sent.line }));
vi.mock('@/lib/notifications/push', () => ({ sendBulkPushNotification: sent.push }));

import { submitGolfRoundComprehensive } from '../round-submit';

const COURSE_ID = '11111111-1111-4111-8111-111111111111';
const ROUND_ID = '22222222-2222-4222-8222-222222222222';

function makeShot(shotNumber: number) {
  return {
    shotNumber,
    shotType: 'tee' as const,
    clubType: 'driver' as const,
    lieBefore: 'tee' as const,
    distanceToHoleBefore: 380,
    distanceUnitBefore: 'yards' as const,
    result: 'fairway' as const,
    distanceToHoleAfter: 150,
    distanceUnitAfter: 'yards' as const,
    shotDistance: 230,
    isPenalty: false,
  };
}

function makeHole(holeNumber: number) {
  return {
    holeNumber,
    par: 4,
    yardage: 380,
    score: 5,
    putts: 2,
    fairwayHit: true,
    greenInRegulation: false,
    drivingDistance: null,
    usedDriver: null,
    driveMissDirection: null,
    approachDistance: null,
    approachLie: null,
    approachProximity: null,
    approachMissDirection: null,
    scrambleAttempt: false,
    scrambleMade: false,
    sandSaveAttempt: false,
    sandSaveMade: false,
    penaltyStrokes: 0,
    firstPuttDistance: null,
    firstPuttLeave: null,
    firstPuttBreak: null,
    firstPuttSlope: null,
    firstPuttMissDirection: null,
    holedOutDistance: null,
    holedOutType: null,
    shots: [makeShot(1)],
  };
}

function makeRoundInput() {
  return {
    courseName: 'Test Course',
    courseId: COURSE_ID,
    roundType: 'practice' as const,
    roundDate: new Date().toISOString().slice(0, 10),
    holes: Array.from({ length: 9 }, (_, i) => makeHole(i + 1)),
  };
}

function seed(status: string, rpc: { success: boolean }) {
  fake = createFakeSupabase({
    user: { id: 'u-p1' },
    tables: {
      golf_players: [{ id: 'player-1', user_id: 'u-p1', first_name: 'Avery', last_name: 'Lee' }],
      golf_team_members: [{ player_id: 'player-1', team_id: 'team-1', status: 'active' }],
      golf_team_coach_staff: [{ team_id: 'team-1', coach: { user_id: 'coach-a' } }],
      golf_rounds: [{ id: ROUND_ID, player_id: 'player-1', status, draft_data: null, total_score: 36 }],
    },
    rpc: { submit_round_atomic: async () => ({ data: rpc, error: null }) },
  });
}

beforeEach(() => vi.clearAllMocks());

describe('a finished round reaches its coaches', () => {
  it('writes the bell line and sends the push', async () => {
    seed('in_progress', { success: true });
    expect(await submitGolfRoundComprehensive(makeRoundInput(), ROUND_ID)).toMatchObject({ success: true });
    await vi.waitFor(() => expect(sent.push).toHaveBeenCalledTimes(1));
    expect(sent.line).toHaveBeenCalledWith(fake, { teamId: 'team-1', roundId: ROUND_ID, playerName: 'Avery Lee' });
  });

  it('sends neither for a round that was already in', async () => {
    seed('completed', { success: true });
    expect((await submitGolfRoundComprehensive(makeRoundInput(), ROUND_ID)).success).toBe(false);
    expect(sent.line).not.toHaveBeenCalled();
    expect(sent.push).not.toHaveBeenCalled();
  });
});
