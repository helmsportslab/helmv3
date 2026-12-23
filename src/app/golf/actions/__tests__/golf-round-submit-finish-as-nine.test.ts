/**
 * @vitest-environment node
 *
 * RND-C17: an 18-hole practice round can be posted as the nine holes that were played, and only when the player said so.
 * A qualifier round never can.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabase, type FakeSupabase } from '@/test/fixtures/fake-supabase';

let fake: FakeSupabase;

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(async () => fake) }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn(() => fake) }));
vi.mock('next/server', () => ({ after: vi.fn(() => {}) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), updateTag: vi.fn() }));
vi.mock('@/lib/server-error-logger', () => ({
  logServerError: vi.fn(async () => {}),
  logServerException: vi.fn(async () => {}),
  logServerEvent: vi.fn(async () => {}),
}));
vi.mock('@/lib/cache/golf-stats-calculator', () => ({ invalidateOnRoundComplete: vi.fn(async () => ({ warnings: [] })) }));
vi.mock('@/lib/coachhelm/core/post-round-trigger', () => ({ postRoundTrigger: vi.fn(async () => ({ success: true })) }));
vi.mock('@/lib/admin-logger', () => ({ logRoundSubmitted: vi.fn(async () => {}) }));
vi.mock('@/lib/notifications', () => ({ notifyQualifierCreated: vi.fn(async () => {}) }));
vi.mock('@/lib/notifications/email', () => ({ sendEmailNotification: vi.fn(async () => ({ success: true })) }));
vi.mock('@/lib/notifications/push', () => ({ sendBulkPushNotification: vi.fn(async () => {}) }));

import { submitGolfRoundComprehensive } from '../round-submit';

const COURSE = '11111111-1111-4111-8111-111111111111';
const ROUND = '22222222-2222-4222-8222-222222222222';
const PLAYER = '33333333-3333-4333-8333-333333333333';
const QUALIFIER = '44444444-4444-4444-8444-444444444444';

const makeHole = (holeNumber: number) => ({
  holeNumber, par: 4, yardage: 380, score: 4, putts: 2,
  fairwayHit: true, greenInRegulation: true,
  drivingDistance: null, usedDriver: null, driveMissDirection: null,
  approachDistance: null, approachLie: null, approachProximity: null,
  approachMissDirection: null, scrambleAttempt: false, scrambleMade: false,
  sandSaveAttempt: false, sandSaveMade: false, penaltyStrokes: 0,
  firstPuttDistance: null, firstPuttLeave: null, firstPuttBreak: null,
  firstPuttSlope: null, firstPuttMissDirection: null,
  holedOutDistance: null, holedOutType: null,
  shots: [{
    shotNumber: 1, shotType: 'tee' as const, clubType: 'driver' as const,
    lieBefore: 'tee' as const, distanceToHoleBefore: 380,
    distanceUnitBefore: 'yards' as const, result: 'fairway' as const,
    distanceToHoleAfter: 150, distanceUnitAfter: 'yards' as const,
    shotDistance: 230, isPenalty: false,
  }],
});

const submitted = vi.fn(async (_args: unknown) => ({ data: { success: true, round_id: ROUND, updated_at: '2026-10-01T12:00:00.000Z' }, error: null }));

function seed(row: Record<string, unknown> = {}) {
  submitted.mockClear();
  fake = createFakeSupabase({
    user: { id: 'u-player' },
    tables: {
      golf_players: [{ id: PLAYER, user_id: 'u-player', first_name: 'Cole', last_name: 'Bennett' }],
      golf_team_members: [],
      golf_rounds: [{ id: ROUND, player_id: PLAYER, status: 'in_progress', round_type: 'practice', qualifier_id: null, qualifier_round_number: null, holes_played: 18, ...row }],
      golf_holes: [], golf_shots: [], golf_qualifiers: [], golf_qualifier_entries: [],
    },
    rpc: { submit_round_atomic: submitted },
  });
}
type Input = Parameters<typeof submitGolfRoundComprehensive>[0];
const send = (over: Partial<Input> = {}, id: string | null = ROUND) =>
  submitGolfRoundComprehensive({
    courseName: 'Bryan Park Champs', courseId: COURSE, roundType: 'practice', roundDate: '2026-08-31',
    holes: Array.from({ length: 9 }, (_, i) => makeHole(i + 1)) as unknown as Input['holes'], ...over,
  }, id ?? undefined);

const REFUSED = 'A qualifier round needs all 18 holes. Keep playing, or save it for later.';

beforeEach(() => seed());

describe('submitGolfRoundComprehensive: finish as nine holes', () => {
  it('takes nine holes of an 18-hole practice round when the player finished it as nine', async () => {
    await send({ finishAsNine: true });
    expect(submitted).toHaveBeenCalledTimes(1);
  });

  it('still refuses nine holes nobody asked to finish early', async () => {
    const result = await send();
    expect(result).toMatchObject({ success: false, code: 'round_implausible' });
    expect(submitted).not.toHaveBeenCalled();
  });

  it.each([
    ['its type', { round_type: 'qualifier' }],
    ['its qualifier', { qualifier_id: QUALIFIER, qualifier_round_number: 1 }],
  ])('refuses it for a qualifier round, known by %s', async (_name, row) => {
    seed(row);
    expect(await send({ finishAsNine: true })).toMatchObject({ success: false, error: REFUSED });
    expect(submitted).not.toHaveBeenCalled();
  });

  it('refuses it for a qualifier round that has no row yet', async () => {
    expect(await send({ finishAsNine: true, roundType: 'qualifier', qualifierId: QUALIFIER, qualifierRoundNumber: 1 }, null)).toMatchObject({ success: false, error: REFUSED });
    expect(submitted).not.toHaveBeenCalled();
  });
});
