import { beforeEach, describe, expect, it, vi } from 'vitest';

/** What the page is handed for each way the feed can answer (data/whats-new.ts), and the day headings near midnight. */
const mocks = vi.hoisted(() => ({ feed: vi.fn(), log: vi.fn(), team: vi.fn(), members: vi.fn(), focus: vi.fn(), zone: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('@/app/golf/actions/whats-new', () => ({ getWhatsNewForCoach: mocks.feed }));
vi.mock('@/lib/golf/dashboard-request-cache', () => ({ resolveCoachActiveTeamForRequest: mocks.team }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    from: (table: string) =>
      table === 'golf_player_focus_areas'
        ? { select: () => ({ in: (_c: string, ids: string[]) => ({ or: (team: string) => ({ in: (_s: string, statuses: string[]) => ({ order: () => ({ limit: () => mocks.focus(ids, team, statuses) }) }) }) }) }) }
        : { select: () => ({ eq: (_c: string, teamId: string) => ({ eq: () => mocks.members(teamId) }) }) },
  })),
}));
vi.mock('../../../lib/golf/team-timezone', async (orig) => ({ ...(await orig<typeof import('../../../lib/golf/team-timezone')>()), readTeamTimezone: mocks.zone }));
vi.mock('../../lib/track-server', () => ({ chLogServer: mocks.log }));

import { loadWhatsNew } from '../whats-new';
import { toWhatsNew } from '../whats-new-shape';

const row = { type: 'insight_detected' as const, occurredAt: new Date().toISOString(), playerId: 'p1', playerName: 'Ada Park', title: 'Putting', insightId: 'i1' };

beforeEach(() => {
  mocks.feed.mockReset();
  mocks.log.mockReset();
  mocks.team.mockReset().mockResolvedValue({ status: 'ok', teamId: 't1' });
  mocks.zone.mockReset().mockResolvedValue({ data: null, error: null });
  mocks.members.mockReset().mockResolvedValue({ data: [{ player_id: 'p1', player: { first_name: 'Ada', last_name: 'Park' } }], error: null });
  mocks.focus.mockReset().mockResolvedValue({ data: [], error: null });
});
const COACH = { id: 'coach-1', organization_id: 'org-1' };

describe('loadWhatsNew', () => {
  it('CH-13231 a read that failed is an error, logged, never an empty week', async () => {
    mocks.feed.mockResolvedValue({ success: false, error: 'boom' });
    expect(await loadWhatsNew(COACH)).toMatchObject({ error: true, noTeam: false, total: 0 });
    expect(mocks.log).toHaveBeenCalledWith('whats-new', 'feed', { message: 'boom' }, 'teams');
  });
  it('CH-13385 a coach with no team is told so', async () => {
    mocks.feed.mockResolvedValue({ success: true, items: [], noTeam: true });
    expect(await loadWhatsNew(COACH)).toMatchObject({ error: false, noTeam: true });
  });
  it('CH-13285 a kind that failed travels with what did load, and is logged', async () => {
    mocks.feed.mockResolvedValue({ success: true, items: [row], failed: ['patterns'], timeZone: 'America/Chicago' });
    expect(await loadWhatsNew(COACH)).toMatchObject({ error: false, total: 1, failed: ['patterns'] });
    expect(mocks.log).toHaveBeenCalledTimes(1);
  });
  it('marks the rows of a player who isn’t on the coach’s active team', async () => {
    mocks.feed.mockResolvedValue({ success: true, items: [row, { ...row, playerId: 'left', insightId: 'i2' }] });
    const items = (await loadWhatsNew(COACH)).days.flatMap((d) => d.items);
    expect(items.map((i) => [i.playerId, i.offTeam ?? false])).toEqual([['p1', false], ['left', true]]);
    expect(mocks.team).toHaveBeenCalledWith('org-1', 'coach-1');
    expect(mocks.members).toHaveBeenCalledWith('t1');
  });
  it('a roster that didn’t read takes no link away, and is logged', async () => {
    mocks.members.mockResolvedValue({ data: null, error: { message: 'timeout' } });
    mocks.feed.mockResolvedValue({ success: true, items: [{ ...row, playerId: 'left' }] });
    expect((await loadWhatsNew(COACH)).days[0]!.items[0]!.offTeam).toBeUndefined();
    expect(mocks.log).toHaveBeenCalledTimes(1);
  });
});

describe('what the page reads beside the week', () => {
  const area = { id: 'f1', player_id: 'p1', title: 'Lag putts', status: 'active', created_at: new Date().toISOString(), started_at: null, target_date: null, from_insight_id: 'i9' };
  it('the roster’s open focus areas, and the insights one was already made from, finished ones included', async () => {
    mocks.feed.mockResolvedValue({ success: true, items: [row] });
    mocks.focus.mockResolvedValue({ data: [area, { ...area, id: 'f2', status: 'completed', from_insight_id: 'i1' }, { ...area, id: 'f3', status: 'declined', from_insight_id: 'i3' }], error: null });
    const { side } = await loadWhatsNew(COACH);
    expect(side).toMatchObject({ roster: 1, focus: { madeFrom: ['i9', 'i1'], declined: ['i3'] } });
    expect(side!.focus!.open.map((f) => [f.id, f.player, f.since])).toEqual([['f1', 'Ada Park', 'Started today']]);
    expect(mocks.focus.mock.calls[0]![0]).toEqual(['p1']);
    expect(mocks.focus.mock.calls[0]![1]).toBe('team_id.is.null,team_id.eq.t1');
  });
  it('CH-13234 focus areas that didn’t read are null, never none, and the week still draws', async () => {
    mocks.feed.mockResolvedValue({ success: true, items: [row] });
    mocks.focus.mockResolvedValue({ data: null, error: { message: 'timeout' } });
    expect(await loadWhatsNew(COACH)).toMatchObject({ error: false, total: 1, side: { roster: 1, focus: null } });
    expect(mocks.log).toHaveBeenCalledWith('whats-new', 'focus', { message: 'timeout' }, 'golf_player_focus_areas');
  });
  it('a roster that didn’t read asks for no one’s focus areas', async () => {
    mocks.members.mockResolvedValue({ data: null, error: { message: 'timeout' } });
    mocks.feed.mockResolvedValue({ success: true, items: [row] });
    expect((await loadWhatsNew(COACH)).side).toEqual({ roster: null, focus: null });
    expect(mocks.focus).not.toHaveBeenCalled();
  });
});

describe('the clock the week is read in', () => {
  const at = { ...row, occurredAt: '2026-12-10T06:01:00Z' };
  const time = async () => (await loadWhatsNew(COACH)).days[0]!.items[0]!.time;
  it('is the zone set in Settings, as on every other page, not the one the feed carries', async () => {
    mocks.zone.mockResolvedValue({ data: { timezone: 'America/Denver' }, error: null });
    mocks.feed.mockResolvedValue({ success: true, items: [at], timeZone: 'America/New_York' });
    expect(await time()).toBe('11:01 PM');
    expect(mocks.zone).toHaveBeenCalledWith(expect.anything(), 't1');
  });
  it('is Eastern when it didn’t read, as on every other page, and the failed read is logged', async () => {
    mocks.zone.mockResolvedValue({ data: null, error: { message: 'timeout' } });
    mocks.feed.mockResolvedValue({ success: true, items: [at], timeZone: 'America/Denver' });
    expect(await time()).toBe('1:01 AM');
    expect(mocks.log).toHaveBeenCalledWith('whats-new', 'timezone', { message: 'timeout' });
  });
});

describe('day headings near midnight', () => {
  const at = (iso: string) => ({ ...row, occurredAt: iso, insightId: iso });
  it('a minute either side of the team’s midnight falls on two days, in that team’s zone', () => {
    // 05:59 and 06:01 UTC are 23:59 and 00:01 in Chicago (standard time).
    const items = [at('2026-12-10T05:59:00Z'), at('2026-12-10T06:01:00Z')];
    const labels = (zone: string) => toWhatsNew(items, { nowMs: Date.parse('2026-12-10T06:05:00Z'), zone }).days.map((d) => [d.label, d.items.map((i) => i.time)]);
    expect(labels('America/Chicago')).toEqual([['Today', ['12:01 AM']], ['Yesterday', ['11:59 PM']]]);
    expect(labels('America/New_York')).toEqual([['Today', ['1:01 AM', '12:59 AM']]]);
  });
  it('Yesterday holds across the day the clocks change', () => {
    const feed = toWhatsNew([at('2026-11-01T04:30:00Z')], { nowMs: Date.parse('2026-11-02T04:30:00Z'), zone: 'America/New_York' });
    expect(feed.days.map((d) => d.label)).toEqual(['Today']);
    const next = toWhatsNew([at('2026-11-01T04:30:00Z')], { nowMs: Date.parse('2026-11-02T05:30:00Z'), zone: 'America/New_York' });
    expect(next.days.map((d) => d.label)).toEqual(['Yesterday']);
  });
});
