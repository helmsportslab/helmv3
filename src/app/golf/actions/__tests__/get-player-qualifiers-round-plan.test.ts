/**
 * @vitest-environment node
 *
 * qualifiers-07: the coach sets a course and tees for each round of a qualifier, and round setup never got them, because
 * the player's own read of their qualifiers left them out. qualifiers-13: a player who missed day 1 could only play
 * day 2 as round 1, because the server named one open round, never the others.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabase, type FakeSupabase } from '@/test/fixtures/fake-supabase';
import { failSelect } from '@/test/fixtures/fake-supabase-fail-select';

let fake: FakeSupabase;

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(async () => fake) }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn(() => fake) }));
vi.mock('next/server', () => ({ after: vi.fn((cb: () => unknown) => cb()) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), updateTag: vi.fn() }));
vi.mock('@/lib/server-error-logger', () => ({
  logServerError: vi.fn(async () => {}),
  logServerException: vi.fn(async () => {}),
  logServerEvent: vi.fn(async () => {}),
}));
vi.mock('@/lib/coachhelm/core/post-round-trigger', () => ({ postRoundTrigger: vi.fn(async () => {}) }));
vi.mock('@/lib/cache/golf-stats-calculator', () => ({ invalidateOnRoundComplete: vi.fn(async () => {}), invalidateStatsCache: vi.fn(async () => {}) }));
vi.mock('@/lib/admin-logger', () => ({ logRoundSubmitted: vi.fn(async () => {}) }));
vi.mock('@/lib/notifications', () => ({ notifyQualifierCreated: vi.fn(async () => {}) }));
vi.mock('@/lib/notifications/email', () => ({ sendEmailNotification: vi.fn(async () => ({ success: true })) }));
vi.mock('@/lib/notifications/push', () => ({ sendBulkPushNotification: vi.fn(async () => {}) }));
vi.mock('@/lib/auth/resilient-get-user', () => ({ getUserResilient: vi.fn(async () => ({ user: { id: 'u-p1' }, degraded: false })) }));

import { logServerError } from '@/lib/server-error-logger';
import { getNextQualifierRoundNumber, getPlayerQualifiers } from '../qualifier-actions';

const Q = '33333333-3333-4333-8333-333333333333';
const TEE = { id: 'tee-blue', course_id: 'course-1', tee_name: 'Blue', tee_color: '#1d4ed8', course_rating: 72.4, slope_rating: 131, total_yards: 6810, total_par: 72, holes_count: 18, is_draft: false, deleted_at: null };

function world(over: { plan?: Array<Record<string, unknown>>; tees?: Array<Record<string, unknown>>; rounds?: Array<Record<string, unknown>>; numRounds?: number } = {}) {
  const numRounds = over.numRounds ?? 2;
  fake = createFakeSupabase({
    user: { id: 'u-p1' },
    tables: {
      golf_players: [{ id: 'player-1', user_id: 'u-p1' }],
      golf_qualifiers: [{ id: Q, num_rounds: numRounds, status: 'in_progress' }],
      golf_qualifier_entries: [
        {
          id: 'e1',
          qualifier_id: Q,
          player_id: 'player-1',
          rounds_completed: 0,
          total_score: null,
          total_to_par: null,
          qualifier: { id: Q, name: 'Fall qualifier', description: null, course_name: null, start_date: '2026-10-01', end_date: null, status: 'in_progress', num_rounds: numRounds, is_test: false },
        },
      ],
      golf_rounds: over.rounds ?? [],
      golf_qualifier_round_courses: over.plan ?? [
        { id: 'c2', qualifier_id: Q, round_number: 2, course_id: null, course_name: 'Duke University GC', tee_id: null },
        { id: 'c1', qualifier_id: Q, round_number: 1, course_id: 'course-1', course_name: 'Finley GC', tee_id: 'tee-blue' },
        { id: 'cx', qualifier_id: 'other', round_number: 1, course_id: 'course-9', course_name: 'Somewhere else', tee_id: null },
      ],
      golf_course_tees: over.tees ?? [TEE],
    },
  });
}

beforeEach(() => vi.clearAllMocks());

describe('the course and tees the coach set for each round (qualifiers-07)', () => {
  it('come back with the player’s qualifier, in round order, with what the tee card shows', async () => {
    world();
    const result = await getPlayerQualifiers();
    expect(result.success && result.data?.[0]?.plannedRounds).toEqual([
      {
        roundNumber: 1,
        courseId: 'course-1',
        courseName: 'Finley GC',
        tee: { id: 'tee-blue', name: 'Blue', color: '#1d4ed8', rating: 72.4, slope: 131, yards: 6810 },
      },
      { roundNumber: 2, courseId: null, courseName: 'Duke University GC', tee: null },
    ]);
  });

  it.each([
    ['removed', { ...TEE, deleted_at: '2026-09-01T00:00:00Z' }],
    ['unfinished', { ...TEE, is_draft: true }],
  ])('tees that were %s since are left out, and the course stays', async (_what, tee) => {
    world({ tees: [tee] });
    const result = await getPlayerQualifiers();
    expect(result.success && result.data?.[0]?.plannedRounds?.[0]).toEqual({ roundNumber: 1, courseId: 'course-1', courseName: 'Finley GC', tee: null });
  });

  it.each(['golf_qualifier_round_courses', 'golf_course_tees'])('a failed read of %s is logged and never costs the player the list', async (table) => {
    world();
    failSelect(fake, table, 'connection reset');
    const result = await getPlayerQualifiers();
    expect(result.success && result.data?.[0]).toMatchObject({ id: Q, name: 'Fall qualifier' });
    expect(logServerError).toHaveBeenCalledWith(expect.stringContaining('connection reset'), expect.objectContaining({ featureArea: 'qualifiers' }), 'warning');
  });
});

describe('every round still open to the player (qualifiers-13)', () => {
  it('is named, lowest first, beside the next one', async () => {
    world({ numRounds: 3, rounds: [{ id: 'r2', qualifier_id: Q, player_id: 'player-1', qualifier_round_number: 2, status: 'completed' }] });
    const result = await getNextQualifierRoundNumber(Q);
    expect(result).toMatchObject({ success: true, data: { nextRoundNumber: 1, openRounds: [1, 3] } });
  });

  it('is none while a round is in progress', async () => {
    world({ rounds: [{ id: 'r1', qualifier_id: Q, player_id: 'player-1', qualifier_round_number: 1, status: 'in_progress' }] });
    const result = await getNextQualifierRoundNumber(Q);
    expect(result).toMatchObject({ success: true, data: { activeRoundId: 'r1' } });
    expect(result.success && result.data?.openRounds).toBeUndefined();
  });
});
