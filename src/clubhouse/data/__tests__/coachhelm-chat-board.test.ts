import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ProgramPulse } from '@/lib/coachhelm/v3/chat/program-pulse';
import type { ChRound } from '../season';

vi.mock('server-only', () => ({}));
const loadSgRounds = vi.hoisted(() => vi.fn());
vi.mock('../stats-common', async (actual) => ({ ...(await actual<object>()), loadSgRounds }));
vi.mock('../../lib/track-server', () => ({ chLogServer: vi.fn() }));

import { loadPlayerAskBoard, loadTeamAskRounds, playerBoard, pulseBoard, teamMovers, teamScoring, teamStrokes } from '../coachhelm-chat-board';

const round = (id: string, over: Partial<ChRound> = {}): ChRound =>
  ({ id, player_id: 'cole', round_date: '2026-10-02T12:00:00Z', round_type: 'tournament', status: 'completed', recorded_holes: 18, is_complete: true, holes_played: 18, total_only: false, course_name: 'Bayou Oaks', total_score: 74, score_to_par: 2, strokes_gained_total: -1.5, strokes_gained_tee: 0.5, strokes_gained_approach: -1.5, strokes_gained_around_green: 0, strokes_gained_putting: -0.5, ...over }) as unknown as ChRound;
const on = (day: number, player: string, over: Partial<ChRound> = {}) => round(`${player}-${day}`, { player_id: player, round_date: `2026-10-${String(day).padStart(2, '0')}T12:00:00Z`, ...over });
/** Newest first, as the loader gives them. */
const days = (player: string, over: Partial<ChRound> = {}) => [6, 5, 4, 3, 2, 1].map((d) => on(d, player, over));
const sb = {} as never;

afterEach(() => vi.clearAllMocks());

describe('the team’s strokes', () => {
  const team = [{ id: 'cole', name: 'Cole Ames' }, { id: 'dev', name: 'Dev Shah' }];
  it('names the player each part costs most, and nobody for a part nobody is losing', () => {
    const s = teamStrokes([...days('cole'), ...days('dev', { strokes_gained_approach: -3, strokes_gained_total: -3 })], team)!;
    const by = Object.fromEntries(s.legs.map((l) => [l.key, l.worst]));
    expect(by.approach).toEqual({ name: 'Dev Shah', value: -3 });
    expect(by.tee).toBeNull();
    expect(s.players).toBe(2);
  });
  it('is none with no rounds', () => {
    expect(teamStrokes([], team)).toBeNull();
  });
});

describe('the team’s scoring days', () => {
  const four = ['a', 'b', 'c', 'd'];
  it('leave out a day fewer than three played, so one round is never the team’s', () => {
    const s = teamScoring([on(3, 'a'), on(2, 'a', { score_to_par: 1 }), on(2, 'b', { score_to_par: 2 }), on(2, 'c', { score_to_par: 6 }), on(1, 'a'), on(1, 'b')], four)!;
    expect(s.points).toEqual([expect.objectContaining({ toPar: 3, rounds: 3 })]);
    expect(s.rounds).toBe(6);
  });
  it('two players on a 36-hole day are still two players', () => {
    expect(teamScoring([on(1, 'a'), round('a-pm', { player_id: 'a', round_date: '2026-10-01T18:00:00Z' }), on(1, 'b')], four)!.points).toEqual([]);
  });
  it('a squad of two needs both', () => {
    expect(teamScoring([on(2, 'a'), on(1, 'a'), on(1, 'b')], ['a', 'b'])!.points).toHaveLength(1);
  });
});

describe('who moved', () => {
  const team = [{ id: 'cole', name: 'Cole Ames' }, { id: 'dev', name: 'Dev Shah' }];
  const moved = (player: string, toPars: number[], over: Partial<ChRound> = {}) => toPars.map((score_to_par, i) => on(6 - i, player, { score_to_par, ...over }));
  it('is the biggest move first, with the six rounds oldest first and the day it began', () => {
    expect(teamMovers([...moved('cole', [5, 5, 5, 4, 4, 4]), ...moved('dev', [0, 1, 2, 4, 5, 6])], team, '2026-10-07')).toEqual([
      { id: 'dev', name: 'Dev Shah', delta: -4, since: 'Oct 4', rounds: [6, 5, 4, 2, 1, 0] },
      { id: 'cole', name: 'Cole Ames', delta: 1, since: 'Oct 4', rounds: [4, 4, 4, 5, 5, 5] },
    ]);
  });
  it('never calls nine holes or practice a move', () => {
    const steady = moved('cole', [8, 8, 8, 8, 8, 8]);
    for (const over of [{ holes_played: 9 }, { round_type: 'practice' }] as Partial<ChRound>[]) {
      const recent = [9, 8, 7].map((d) => on(d, 'cole', { score_to_par: 4, ...over }));
      expect(teamMovers([...recent, ...steady], team, '2026-10-10')).toEqual([]);
    }
  });
  it('leaves out a player who has not played lately', () => {
    expect(teamMovers(moved('dev', [0, 1, 2, 4, 5, 6]), team, '2027-01-07')).toEqual([]);
  });
});

describe('a player’s board', () => {
  it('runs oldest to newest, ends on the last round, and names nobody', () => {
    const b = playerBoard(days('cole'));
    expect(b.scoring!.points.map((p) => p.id)).toEqual(['cole-1', 'cole-2', 'cole-3', 'cole-4', 'cole-5', 'cole-6']);
    expect(b.last).toMatchObject({ id: 'cole-6', score: 74, toPar: 2, best: { label: 'Off the tee', value: 0.5 }, worst: { label: 'Approach', value: -1.5 } });
    expect(b.strokes!.legs.every((l) => l.worst === null)).toBe(true);
    expect(b.strokes!.players).toBeNull();
    expect(b).not.toHaveProperty('movers');
    expect(b).not.toHaveProperty('next');
  });
  it('counts only the rounds its strokes rest on', () => {
    const b = playerBoard([...days('cole').slice(0, 4), ...[2, 1].map((d) => on(d, 'cole', { strokes_gained_total: null }))]);
    expect(b.strokes!.rounds).toBe(4);
  });
  it('the last round is the newest one played, and says when it was practice or nine holes', () => {
    expect(playerBoard([on(8, 'cole', { round_type: 'practice', holes_played: 9, total_score: 38 }), ...days('cole')]).last).toMatchObject({ id: 'cole-8', kind: '9 holes, Practice round' });
    expect(playerBoard(days('cole')).last!.kind).toBeNull();
  });
  it('a total-only round gives no best or worst part', () => {
    expect(playerBoard([on(6, 'cole', { total_only: true })]).last).toMatchObject({ best: null, worst: null });
  });
  it('reads that one player and no other', async () => {
    loadSgRounds.mockResolvedValue({ rounds: days('cole'), error: null });
    await loadPlayerAskBoard(sb, 'cole', 'America/New_York');
    expect(loadSgRounds).toHaveBeenCalledTimes(1);
    expect(loadSgRounds.mock.calls[0]![1]).toEqual(['cole']);
  });
});

describe('a board that did not read', () => {
  it('says so when the check for estimated strokes did not read', async () => {
    loadSgRounds.mockResolvedValue({ rounds: days('cole'), error: false, sgUnknown: true });
    expect(await loadPlayerAskBoard(sb, 'cole', 'America/New_York')).toHaveProperty('sgBasisUnknown', true);
  });
  it('is failed, never empty, whether the read answers an error or throws', async () => {
    const failed = { failed: true, strokes: null, scoring: null };
    loadSgRounds.mockResolvedValueOnce({ rounds: [], error: { message: 'down' } });
    expect(await loadTeamAskRounds(sb, [{ id: 'cole', name: 'Cole Ames' }], 'America/New_York')).toEqual(failed);
    loadSgRounds.mockRejectedValueOnce(new Error('down'));
    expect(await loadPlayerAskBoard(sb, 'cole', 'America/New_York')).toEqual(failed);
  });
});

describe('the pulse’s part of the board', () => {
  const now = new Date('2026-10-05T23:30:00Z');
  const pulse = (over: Partial<ProgramPulse>) => over as ProgramPulse;
  const next = { id: 'e1', title: 'Bayou City', start_time: '2026-10-07T00:00:00Z', event_type: 'tournament' };

  it('an all-day event keeps its own calendar day west of Greenwich', () => {
    expect(pulseBoard(pulse({ next_event: { ...next, all_day: true } }), 'America/Los_Angeles', now).next).toMatchObject({ month: 'Oct', day: '7', when: 'Wed, all day', away: 'In 2 days', href: '/golf/dashboard/calendar?event=e1', replies: null });
  });
  it('a timed one is read in the team’s zone', () => {
    expect(pulseBoard(pulse({ next_event: { ...next, all_day: false } }), 'America/New_York', now).next).toMatchObject({ day: '6', away: 'Tomorrow', when: 'Tue, 8:00 PM' });
  });
  it('a part that did not read stays absent; an empty calendar is null', () => {
    expect(pulseBoard(null, 'America/New_York', now)).toEqual({});
    expect(pulseBoard(pulse({}), 'America/New_York', now)).toEqual({});
    expect(pulseBoard(pulse({ next_event: null }), 'America/New_York', now)).toEqual({ next: null });
  });
});
