import { describe, expect, it, vi } from 'vitest';

vi.mock('@/app/golf/actions/round-live', () => ({ setLiveShare: vi.fn(), setLivePrefs: vi.fn(), setNextLiveShare: vi.fn() }));
vi.mock('../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn() }));

import { floorShare, shareControl, shareOptions } from '../share';
import { browserSharePorts, readListedRoundShare, readPracticeShare, readRoundShare, roundsPageSharePorts } from '../share-ports';
import type { LiveClient } from '../live-queries';

describe('share levels', () => {
  it('floors a qualifier or tournament at coaches and leaves practice alone', () => {
    expect(floorShare('practice', 'off')).toBe('off');
    expect(floorShare('practice', 'team')).toBe('team');
    expect(floorShare('qualifier', 'off')).toBe('coaches');
    expect(floorShare('qualifier', 'team')).toBe('coaches');
    expect(floorShare('tournament', 'off')).toBe('coaches');
  });
  it('names the levels in words, disabling what a type cannot take', () => {
    expect(shareOptions('practice').map((o) => [o.label, !!o.disabled])).toEqual([['Not live', false], ['Coaches', false], ['Coaches and team', false]]);
    expect(shareOptions('qualifier').map((o) => [o.label, !!o.disabled])).toEqual([['Not live', true], ['Coaches', false], ['Coaches and team', true]]);
  });
  it('says what the player may do', () => {
    expect([shareControl('practice'), shareControl('qualifier'), shareControl('tournament')]).toEqual(['choose', 'floor', 'none']);
  });
});

/** A client whose `from(table)` answers by table. */
function client(tables: Record<string, { data?: unknown; error?: { code: string; message: string } | null }>): LiveClient {
  return {
    from: (table: string) => {
      const q = { select: () => q, eq: () => q, limit: () => q, maybeSingle: async () => ({ data: tables[table]?.data ?? null, error: tables[table]?.error ?? null }) };
      return q;
    },
  } as unknown as LiveClient;
}

describe('the share reads', () => {
  it('the practice default is off until the player chooses, and null when the table is not there', async () => {
    expect(await readPracticeShare(client({ golf_round_live_prefs: { data: { practice_share: 'team' } } }))).toEqual({ practiceShare: 'team', pendingNext: null });
    expect(await readPracticeShare(client({ golf_round_live_prefs: { data: null } }))).toEqual({ practiceShare: 'off', pendingNext: null });
    // A setup left without starting still holds its choice for the next round (round setup reads it, PMAC-04).
    expect(await readPracticeShare(client({ golf_round_live_prefs: { data: { practice_share: 'off', next_share: 'coaches' } } }))).toEqual({ practiceShare: 'off', pendingNext: 'coaches' });
    expect(await readPracticeShare(client({ golf_round_live_prefs: { data: { practice_share: 'off', next_share: 'nonsense' } } }))).toEqual({ practiceShare: 'off', pendingNext: null });
    expect(await readPracticeShare(client({ golf_round_live_prefs: { error: { code: '42P01', message: 'no relation' } } }))).toBeNull();
  });
  it('a read that fails throws, so it is never taken for a table that isn’t there', async () => {
    await expect(readPracticeShare(client({ golf_round_live_prefs: { error: { code: '57014', message: 'timeout' } } }))).rejects.toMatchObject({ code: '57014' });
  });
  it('a round’s level is its live row’s, else the floored default it will start at, else null', async () => {
    expect(await readRoundShare(client({ golf_round_live: { data: { share: 'team' } } }), 'r', 'practice')).toBe('team');
    expect(await readRoundShare(client({ golf_round_live: { data: null }, golf_round_live_prefs: { data: { practice_share: 'team' } } }), 'r', 'practice')).toBe('team');
    expect(await readRoundShare(client({ golf_round_live: { data: null }, golf_round_live_prefs: { data: { practice_share: 'off' } } }), 'r', 'qualifier')).toBe('coaches');
    expect(await readRoundShare(client({ golf_round_live: { error: { code: 'PGRST205', message: 'missing' } } }), 'r', 'practice')).toBeNull();
  });
});

/** The Rounds page's reader: the database makes a live row only for a team round dated today or yesterday (golf_round_live_refresh). */
describe('the level of a round the Rounds page lists', () => {
  // Half past midnight on Dec 31 in New York, still Dec 30 in Chicago.
  const now = new Date('2026-12-31T05:30:00Z');
  const tables = (round: { round_date: string; team_id: string | null }, more: Parameters<typeof client>[0] = {}) =>
    client({
      golf_rounds: { data: round },
      golf_team_settings: { data: { timezone: 'America/New_York' } },
      golf_round_live_prefs: { data: { practice_share: 'coaches' } },
      ...more,
    });
  const read = (c: LiveClient) => readListedRoundShare(c, 'r', 'practice', now);

  it('an old round with no live row has no level: nobody can see it, and no choice could be saved', async () => {
    expect(await read(tables({ round_date: '2026-12-29', team_id: 't' }))).toBeNull();
    expect(await readListedRoundShare(tables({ round_date: '2026-12-29', team_id: 't' }), 'r', 'qualifier', now)).toBeNull();
  });
  it('an old round with its live row keeps its level', async () => {
    expect(await read(tables({ round_date: '2026-12-29', team_id: 't' }, { golf_round_live: { data: { share: 'team' } } }))).toBe('team');
  });
  it('today and yesterday read as before, by the team’s calendar', async () => {
    expect(await read(tables({ round_date: '2026-12-31', team_id: 't' }))).toBe('coaches');
    expect(await read(tables({ round_date: '2026-12-30', team_id: 't' }))).toBe('coaches');
    expect(await read(tables({ round_date: '2026-12-29', team_id: 't' }, { golf_team_settings: { data: { timezone: 'America/Chicago' } } }))).toBe('coaches');
  });
  it('a round with no team has no level', async () => {
    expect(await read(tables({ round_date: '2026-12-31', team_id: null }))).toBeNull();
  });
  it('a failed read of the round throws, and says nothing on the page', async () => {
    await expect(read(client({ golf_rounds: { error: { code: '57014', message: 'timeout' } } }))).rejects.toMatchObject({ code: '57014' });
  });
  it('shot entry’s reader still gives an old round the level it would start at, and the Rounds page shares every write with it', async () => {
    expect(await readRoundShare(tables({ round_date: '2026-12-29', team_id: 't' }), 'r', 'practice')).toBe('coaches');
    expect({ ...roundsPageSharePorts, loadRoundShare: null }).toEqual({ ...browserSharePorts, loadRoundShare: null });
    expect(roundsPageSharePorts.loadRoundShare).not.toBe(browserSharePorts.loadRoundShare);
  });
});
