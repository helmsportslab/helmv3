import { beforeEach, describe, expect, it, vi } from 'vitest';

/** W29: the browser tab's words for a round. A score to par nobody recorded is left out; level par is a result, "E". */

const tables = vi.hoisted(() => ({ current: {} as import('@/clubhouse/__tests__/supabase-fake').ChFakeTables }));
vi.mock('@/lib/supabase/server', async () => (await import('@/clubhouse/__tests__/supabase-fake')).fakeServer(tables));
const log = vi.hoisted(() => vi.fn());
vi.mock('@/clubhouse/lib/track-server', () => ({ chLogServer: log }));
vi.mock('@/lib/auth/session', () => ({ getGolfSessionProfile: vi.fn() }));
vi.mock('@/clubhouse/routes/round-review', () => ({ ClubhouseRoundReviewRoute: () => null }));

import { generateMetadata } from '../page';

const title = async (row: Record<string, unknown> | null, error: unknown = null) => {
  tables.current = { golf_rounds: { data: row && { course_name: 'Finley GC', round_date: '2026-10-14', total_score: 74, score_to_par: 2, ...row }, error } };
  return (await generateMetadata({ params: Promise.resolve({ id: '11111111-1111-4111-8111-111111111111' }) })).title;
};

beforeEach(() => log.mockClear());

describe('round detail metadata', () => {
  it('names the course, the score and the score to par', async () => expect(await title({})).toBe('Finley GC - 74 (+2)'));
  it('says E for level par', async () => expect(await title({ total_score: 72, score_to_par: 0 })).toBe('Finley GC - 72 (E)'));
  it('leaves the brackets off when no score to par was recorded, never "E"', async () => expect(await title({ score_to_par: null })).toBe('Finley GC - 74'));
  it('names only the course when no score was recorded, never dashes', async () => {
    expect(await title({ total_score: null, score_to_par: null })).toBe('Finley GC');
    expect(await title({ total_score: null, score_to_par: 2 })).toBe('Finley GC');
  });
  it('says the total the page prints when the nines were changed after the round was posted', async () =>
    expect(await title({ front_nine: 37, back_nine: 39, holes_played: 18 })).toBe('Finley GC - 76 (+4)'));
  it('keeps the plain title, and logs, when the read fails', async () => {
    expect(await title(null, { message: 'down' })).toBe('Round');
    expect(log).toHaveBeenCalledWith('rounds', 'metadata', expect.anything());
  });
});
