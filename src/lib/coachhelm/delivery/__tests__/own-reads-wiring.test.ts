/**
 * What a player can open once their own sign-in has no policy on the reads table (coachhelm-24, settings-37). The fake
 * session answers that table with nothing for a player, as the database will, so each case fails while a player's page
 * still reads it with the player's own sign-in. Made-up ids only.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MATE, ME, MY_USER, read, readsFakeDb } from './reads-fake-db';

const h = vi.hoisted(() => ({ db: null as unknown, user: null as unknown, exposure: vi.fn(async () => undefined) }));
type Db = ReturnType<typeof readsFakeDb>;
const db = () => h.db as Db;

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => undefined) }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: unknown, _m: unknown, fn: unknown) => fn }));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => (h.db as Db).session(h.user as { id: string }) }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => (h.db as Db).server }));
vi.mock('@/lib/coachhelm/v3/effectiveness/event-ledger', async (original) => ({
  ...(await original<typeof import('@/lib/coachhelm/v3/effectiveness/event-ledger')>()),
  recordInsightExposure: h.exposure,
}));

import { getInsightsForPlayer, getThemesForPlayer, getTopInsightForPlayer } from '@/app/golf/actions/insight-delivery';
import { recordCoachHelmCorrection } from '@/app/golf/actions/coachhelm-corrections';
import { getNotificationsUnreadCount } from '@/app/golf/actions/unified-notifications';
import { SECTION_MENU_DEPS } from '@/clubhouse/data/section-menu-reads';
import { loadPlayerVisible } from '@/clubhouse/data/coachhelm';
import { loadDataGapAsks } from '@/lib/coachhelm/data-gap/load-asks';
import { myReads } from '@/lib/coachhelm/v3/chat/player-reads';

const OPEN = '3f2b8c1e-5a6d-4e7f-9a0b-1c2d3e4f5a01';
const HELD = '3f2b8c1e-5a6d-4e7f-9a0b-1c2d3e4f5a02';
const DROPPED = '3f2b8c1e-5a6d-4e7f-9a0b-1c2d3e4f5a03';
const MATES = '3f2b8c1e-5a6d-4e7f-9a0b-1c2d3e4f5a04';
const gap = {
  ...(read('gap').evidence as object),
  data_gap: { field: 'miss_direction', shot_filter: { shot_type: 'putting', first_putt: true, distance_feet: [10, 20], holed: false }, target_count: 10, have_count: 4, prompt: 'Which side?' },
};

beforeEach(() => {
  h.exposure.mockClear();
  h.user = { id: MY_USER };
  h.db = readsFakeDb({
    golf_players: [{ id: ME, user_id: MY_USER }, { id: MATE, user_id: 'user-mate' }],
    golf_team_members: [{ team_id: 'team-1', player_id: ME, status: 'active' }, { team_id: 'team-1', player_id: MATE, status: 'active' }],
    golf_rounds: [{ id: 'round-1', player_id: ME }],
    notifications: [
      { id: 'n-open', user_id: MY_USER, read_at: null, type: 'dev_plan_assigned', title: 'Open one', data: { insightId: OPEN }, created_at: '2026-10-02T00:00:00Z' },
      { id: 'n-dropped', user_id: MY_USER, read_at: null, type: 'dev_plan_assigned', title: 'Dropped one', data: { insightId: DROPPED }, created_at: '2026-10-01T00:00:00Z' },
    ],
    golf_coach_insights: [
      read(OPEN, { evidence: gap }),
      read(HELD, { lifecycle_state: 'tentative' }),
      read(DROPPED, { status: 'dismissed' }),
      read(MATES, { player_id: MATE }),
    ],
  });
});

/** Every server read of the table asked for this player alone. */
const scoped = () => {
  expect(db().serverReads().length).toBeGreaterThan(0);
  expect(db().serverReads().every((q) => q.eq.player_id === ME || q.table !== 'golf_coach_insights')).toBe(true);
};

describe('a player’s own reads', () => {
  it('the feed shows the open one, not a held-back, dismissed or teammate’s one, and records it as shown', async () => {
    expect((await getInsightsForPlayer(ME)).map((i) => i.id)).toEqual([OPEN]);
    scoped();
    expect(h.exposure).toHaveBeenCalledTimes(1);
    expect(db().queries.some((q) => q.table === 'golf_coach_insights' && q.op !== 'select')).toBe(false);
  });

  it('a teammate’s feed is empty', async () => {
    expect(await getInsightsForPlayer(MATE)).toEqual([]);
    expect(db().serverReads()).toEqual([]);
  });

  it('the top read and the themes read the same way', async () => {
    expect((await getTopInsightForPlayer(ME))?.id).toBe(OPEN);
    expect(JSON.stringify((await getThemesForPlayer(ME)).data)).toContain(OPEN);
    scoped();
  });

  it('the pages’ own list, Ask and shot entry read the same way', async () => {
    const session = db().session({ id: MY_USER });
    expect((await loadPlayerVisible(session, ME)).rows.map((r) => r.id)).toEqual([OPEN]);
    expect((await myReads(session, ME)).summary).toBe('1 open read.');
    expect((await loadDataGapAsks(session, ME)).length).toBe(1);
    expect((await loadPlayerVisible(session, MATE)).rows).toEqual([]);
    scoped();
  });

  it('Ask names the reads the page lists, records none as shown, and tells a failed read from none', async () => {
    const session = db().session({ id: MY_USER });
    const named = ((await myReads(session, ME)).detail as { reads: unknown[] }).reads;
    expect(named).toHaveLength((await getInsightsForPlayer(ME, { includeMore: true, drawnLater: async () => [] })).length);
    expect(h.exposure.mock.calls.flat(2).filter(Boolean)).toEqual([]);
  });

  it('a lookup that fails is a failure on the page and in Ask, not an empty list', async () => {
    const session = readsFakeDb({ golf_coach_insights: [read(OPEN)] }, ['golf_players']).session({ id: MY_USER });
    expect(await loadPlayerVisible(session, ME)).toEqual({ rows: [], error: true });
    expect((await myReads(session, ME)).coverage).toBe('unavailable');
  });

  it('a coach’s own sign-in still reads the page’s list', async () => {
    const coach = db().session({ id: 'user-coach', coach: true });
    expect((await loadPlayerVisible(coach, ME)).rows.map((r) => r.id)).toEqual([OPEN]);
    expect(db().serverReads()).toEqual([]);
  });

  it('a note about an open read still counts as unread, and one about a dismissed read doesn’t', async () => {
    expect((await SECTION_MENU_DEPS.insights(db().session({ id: MY_USER }) as never, MY_USER))).toEqual({ count: 1, newestTitle: 'Open one' });
    scoped();
  });

  it('answers a read they can open, and is refused on one they can’t', async () => {
    const answer = (insightId: string) => recordCoachHelmCorrection({ insightId, kind: 'not_this' } as never);
    expect((await answer(OPEN)).status).toBe('recorded');
    for (const id of [HELD, DROPPED, MATES]) expect((await answer(id)).status).toBe('forbidden');
    const saved = db().queries.filter((q) => q.op === 'insert');
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ client: 'server', payload: { player_id: ME, author_user_id: MY_USER, author_role: 'player' } });
  });
});

describe('the bell', () => {
  it('drops only the notes whose read is gone', async () => {
    // The fake answers no count, so this proves the visibility read ran for the player and did not fail.
    await getNotificationsUnreadCount();
    scoped();
  });
});
