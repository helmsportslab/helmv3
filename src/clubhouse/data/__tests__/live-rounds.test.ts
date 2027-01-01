import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/track-server', () => ({ chLogServer: vi.fn() }));
const tables = vi.hoisted(() => ({ current: {} as import('../../__tests__/supabase-fake').ChFakeTables, gate: undefined as ((t: string) => Promise<void>) | undefined }));
vi.mock('@/lib/supabase/server', async () => (await import('../../__tests__/supabase-fake')).fakeServer(tables));

import { chLogServer } from '../../lib/track-server';
import { loadEventScope, loadLiveRounds, loadQualifierNames, loadQuietDay, loadScopeName, loadOwnLegs, loadOwnLiveRound, loadPlayerLive } from '../live-rounds';

const absent = { error: { code: '42P01', message: 'relation does not exist' } };
const NOW = new Date('2026-10-14T18:40:00Z');
const poll = (id: string, over: Record<string, unknown> = {}) => ({
  id, player_id: `p-${id}`, team_id: 't1', round_type: 'qualifier', qualifier_id: 'q1', qualifier_round_number: 1, round_date: '2026-10-14', course_id: 'c1', course_name: 'Pine', holes_played: 18, current_hole: 2,
  status: 'in_progress', created_at: '2026-10-14T17:00:00Z', updated_at: '2026-10-14T18:38:00Z', plan: null, start_hole: null, golf_holes: [{ hole_number: 1, par: 4, score: 4, yardage: 380 }], ...over,
});
const profiles = { 'rpc:golf_player_profiles': { data: [{ id: 'p-a', first_name: 'Ada', last_name: 'Lin' }, { id: 'p-b', first_name: 'Ben', last_name: 'Fox' }] } };

afterEach(() => {
  tables.current = {};
  vi.mocked(chLogServer).mockClear();
});

const base = (rows: unknown[]) => ({ golf_team_settings: { data: { timezone: 'America/New_York' } }, golf_round_live: absent, golf_rounds: { data: rows }, golf_tournament_player_rounds: absent, golf_tournament_rounds: absent, ...profiles });

describe('loadLiveRounds', () => {
  it('reads the team’s live lanes through the viewer’s own session', async () => {
    tables.current = base([poll('a'), poll('b')]);
    const snap = await loadLiveRounds({ teamId: 't1', viewer: { role: 'coach', playerId: null }, now: NOW });
    expect(snap.lanes.map((l) => l.name).sort()).toEqual(['Ada Lin', 'Ben Fox']);
    expect(snap).toMatchObject({ teamId: 't1', zone: 'America/New_York', source: 'poll', error: false });
  });

  it('narrows to a qualifier, a player and a round type from the page’s query', async () => {
    tables.current = base([poll('a'), poll('b', { qualifier_id: 'q2', round_type: 'tournament' })]);
    const q = await loadLiveRounds({ teamId: 't1', viewer: { role: 'coach', playerId: null }, scope: { qualifierId: 'q1' }, now: NOW });
    expect(q.lanes.map((l) => l.playerId)).toEqual(['p-a']);
    const t = await loadLiveRounds({ teamId: 't1', viewer: { role: 'coach', playerId: null }, scope: { type: 'tournament' }, now: NOW });
    expect(t.lanes.map((l) => l.playerId)).toEqual(['p-b']);
    const p = await loadLiveRounds({ teamId: 't1', viewer: { role: 'coach', playerId: null }, scope: { playerId: 'p-b' }, now: NOW });
    expect(p.lanes).toHaveLength(1);
  });

  it('narrows to a calendar event by its day and course: another course that day is left out', async () => {
    tables.current = base([poll('a'), poll('b', { course_id: 'c2' }), poll('c', { round_date: '2026-10-13' })]);
    const snap = await loadLiveRounds({ teamId: 't1', viewer: { role: 'coach', playerId: null }, scope: { eventId: 'e1', date: '2026-10-14', courseId: 'c1' }, now: NOW });
    expect(snap.lanes.map((l) => l.playerId)).toEqual(['p-a']);
  });

  it('flags a failed read and logs it, and never throws into Home', async () => {
    tables.current = { golf_team_settings: { data: { timezone: 'America/New_York' } }, golf_round_live: { error: { code: '57014', message: 'timeout' } } };
    const snap = await loadLiveRounds({ teamId: 't1', viewer: { role: 'coach', playerId: null }, now: NOW });
    expect(snap.error).toBe(true);
    expect(snap.lanes).toEqual([]);
    expect(chLogServer).toHaveBeenCalled();
  });

  it('a zone that is not a real zone falls back to the product default', async () => {
    tables.current = { ...base([poll('a')]), golf_team_settings: { data: { timezone: 'Mars/Olympus' } } };
    expect((await loadLiveRounds({ teamId: 't1', viewer: { role: 'coach', playerId: null }, now: NOW })).zone).toBe('America/New_York');
  });
});

describe('loadEventScope', () => {
  it('resolves a calendar event to its day in the team’s zone and its course', async () => {
    tables.current = { golf_team_settings: { data: { timezone: 'America/New_York' } }, golf_events: { data: { start_time: '2026-10-15T01:30:00Z', course_id: 'c1' } } };
    expect(await loadEventScope({ teamId: 't1', eventId: 'e1' })).toEqual({ eventId: 'e1', date: '2026-10-14', courseId: 'c1' });
  });
  it('an all-day event is the day the team wrote, not the evening before', async () => {
    tables.current = { golf_team_settings: { data: { timezone: 'America/New_York' } }, golf_events: { data: { start_time: '2026-10-14T00:00:00+00:00', end_time: '2026-10-14T00:00:00+00:00', all_day: true, course_id: null } } };
    expect((await loadEventScope({ teamId: 't1', eventId: 'e1', now: NOW }))!.date).toBe('2026-10-14');
  });
  it('an event that lasts days is today while it is being played', async () => {
    tables.current = { golf_team_settings: { data: { timezone: 'America/New_York' } }, golf_events: { data: { start_time: '2026-10-12T00:00:00+00:00', end_time: '2026-10-15T00:00:00+00:00', all_day: true, course_id: null } } };
    expect((await loadEventScope({ teamId: 't1', eventId: 'e1', now: NOW }))!.date).toBe('2026-10-14');
  });
  it('is null for an event that is not the team’s', async () => {
    tables.current = { golf_team_settings: { data: { timezone: 'America/New_York' } }, golf_events: { data: null } };
    expect(await loadEventScope({ teamId: 't1', eventId: 'nope' })).toBeNull();
  });
});

describe('what a narrowed page is called', () => {
  it('an event brings its own title', async () => {
    tables.current = { golf_team_settings: { data: { timezone: 'America/New_York' } }, golf_events: { data: { title: ' Fall Invitational ', start_time: '2026-10-15T01:30:00Z', course_id: null } } };
    expect(await loadEventScope({ teamId: 't1', eventId: 'e1' })).toMatchObject({ label: 'Fall Invitational' });
  });
  it('a player is named from the roster, a qualifier by its own name', async () => {
    tables.current = { ...profiles, golf_qualifiers: { data: { name: 'Spring Qualifier' } } };
    expect(await loadScopeName({ teamId: 't1', scope: { playerId: 'p-a' } })).toBe('Ada Lin');
    expect(await loadScopeName({ teamId: 't1', scope: { qualifierId: 'q1' } })).toBe('Spring Qualifier');
  });
  it('is null, and logged, when the name can’t be read, and nothing is read for the whole page', async () => {
    tables.current = { golf_qualifiers: { error: { code: '57014', message: 'timeout' } } };
    expect(await loadScopeName({ teamId: 't1', scope: { qualifierId: 'q1' } })).toBeNull();
    expect(chLogServer).toHaveBeenCalledTimes(1);
    expect(await loadScopeName({ teamId: 't1', scope: {} })).toBeNull();
    expect(chLogServer).toHaveBeenCalledTimes(1);
  });
});

describe('loadOwnLiveRound', () => {
  it('finds the player’s own round in progress, whatever its type', async () => {
    tables.current = base([poll('a', { player_id: 'p-a', round_type: 'practice' })]);
    const lane = await loadOwnLiveRound({ teamId: 't1', playerId: 'p-a', now: NOW });
    expect(lane).toMatchObject({ playerId: 'p-a', roundType: 'practice' });
  });
  it('is null when the round is posted', async () => {
    tables.current = base([poll('a', { player_id: 'p-a', status: 'completed' })]);
    expect(await loadOwnLiveRound({ teamId: 't1', playerId: 'p-a', now: NOW })).toBeNull();
  });
});

/** Slice 1: Player Home's live data and the strokes gained legs of a practice round in progress. */
const shot = (n: number, s: Record<string, unknown>) => ({ id: `s${n}`, round_id: 'r-own', hole_number: 1, shot_number: n, club_type: null, lie_after: null, shot_distance: null, miss_direction: null, putt_break: null, putt_distance_feet: null, putt_slope: null, putt_made: null, is_penalty: null, penalty_type: null, ...s });
const SHOTS = [
  shot(1, { shot_type: 'tee', lie_before: 'tee', distance_to_hole_before: 420, distance_unit_before: 'yards', lie_after: 'fairway', distance_to_hole_after: 175, distance_unit_after: 'yards', result: 'other' }),
  shot(2, { shot_type: 'approach', lie_before: 'fairway', distance_to_hole_before: 175, distance_unit_before: 'yards', lie_after: 'green', distance_to_hole_after: 25, distance_unit_after: 'feet', result: 'green' }),
  shot(3, { shot_type: 'putting', lie_before: 'green', distance_to_hole_before: 25, distance_unit_before: 'feet', lie_after: 'green', distance_to_hole_after: 3, distance_unit_after: 'feet', result: 'green' }),
  shot(4, { shot_type: 'putting', lie_before: 'green', distance_to_hole_before: 3, distance_unit_before: 'feet', lie_after: 'green', distance_to_hole_after: 0, distance_unit_after: 'feet', result: 'hole', putt_made: true }),
];
const HOLE = { round_id: 'r-own', hole_number: 1, par: 4, yardage: 420, gir: true, score: 4, putts: 2, fairway_hit: true, sand_save: null, penalty_strokes: null };
const legsInput = { roundId: 'r-own', playerId: 'p-own', roundDate: '2026-10-14', courseName: 'Pine', holesPlanned: 18 };

describe('loadOwnLegs', () => {
  it('computes strokes gained by leg from the shots so far, with the team’s baseline scale', async () => {
    tables.current = { golf_shots: { data: SHOTS }, golf_holes: { data: [HOLE] }, 'rpc:sg_scale_for_player': { data: 1 } };
    const legs = await loadOwnLegs(legsInput);
    expect(legs).not.toBeNull();
    // Off the tee on Broadie's Table B.1 (SC-03): tee 420 yd 4.02, fairway 175 yd 3.055, so 4.02 − 3.055 − 1.
    expect(legs!.tee).toBeCloseTo(-0.035, 3);
    expect(legs!.putting).not.toBeNull();
  });
  it('is null before any shot is recorded, and when a read fails (logged, never thrown)', async () => {
    tables.current = { golf_shots: { data: [] }, golf_holes: { data: [HOLE] }, 'rpc:sg_scale_for_player': { data: 1 } };
    expect(await loadOwnLegs(legsInput)).toBeNull();
    tables.current = { golf_shots: { error: { code: '57014', message: 'timeout' } }, golf_holes: { data: [HOLE] }, 'rpc:sg_scale_for_player': { data: 1 } };
    expect(await loadOwnLegs(legsInput)).toBeNull();
    expect(chLogServer).toHaveBeenCalled();
  });
});

describe('loadPlayerLive', () => {
  const own = (over: Record<string, unknown> = {}) => poll('r-own', { player_id: 'p-own', round_type: 'practice', qualifier_id: null, qualifier_round_number: null, ...over });
  it('a practice round in progress brings its legs; the snapshot is the viewer’s own', async () => {
    tables.current = { ...base([own()]), golf_shots: { data: SHOTS }, golf_holes: { data: [HOLE] }, 'rpc:sg_scale_for_player': { data: 1 } };
    const live = await loadPlayerLive({ teamId: 't1', playerId: 'p-own', now: NOW });
    expect(live.snapshot.lanes.map((l) => l.playerId)).toEqual(['p-own']);
    expect(live.legs).not.toBeNull();
  });
  it('a qualifier round has no legs (owner call 2), and reads no shots for it', async () => {
    tables.current = { ...base([own({ round_type: 'qualifier', qualifier_id: 'q1' })]), golf_shots: { error: { code: 'XX', message: 'must not be read' } } };
    const live = await loadPlayerLive({ teamId: 't1', playerId: 'p-own', now: NOW });
    expect(live.legs).toBeNull();
    expect(live.snapshot.lanes).toHaveLength(1);
  });
  it('no round in progress is an empty snapshot and no legs', async () => {
    tables.current = base([]);
    const live = await loadPlayerLive({ teamId: 't1', playerId: 'p-own', now: NOW });
    expect(live.snapshot.lanes).toEqual([]);
    expect(live.legs).toBeNull();
  });
});

describe('what stands in for live rounds', () => {
  const round = (id: string, over: Record<string, unknown> = {}) => ({ id, player_id: 'p-a', course_name: 'Pine', round_date: '2026-10-11', total_score: 74, score_to_par: 2, holes_played: 18, ...over });
  const event = (id: string, over: Record<string, unknown> = {}) => ({ id, title: id, event_type: 'tournament', start_time: '2026-10-17T12:30:00Z', end_time: null, all_day: false, location: 'Pine', status: null, cancelled_at: null, ...over });
  const quiet = (rounds: unknown, events: unknown) => ({ golf_team_settings: { data: { timezone: 'America/New_York' } }, golf_team_members: { data: [{ player_id: 'p-a' }, { player_id: 'p-b' }] }, golf_rounds: rounds, golf_events: events, ...profiles }) as typeof tables.current;

  it('lists the last day’s rounds, best first, and the next event still to start', async () => {
    tables.current = quiet(
      { data: [round('r1'), round('r2', { player_id: 'p-b', total_score: 70, score_to_par: -2 }), round('r3', { total_score: null }), round('old', { round_date: '2026-10-09' })] },
      { data: [event('begun', { start_time: '2026-10-14T12:00:00Z' }), event('off', { status: 'cancelled' }), event('Fall Invitational')] },
    );
    const q = await loadQuietDay({ teamId: 't1', now: NOW });
    expect(q.last).toMatchObject({ day: 'Sun, Oct 11', count: 2 });
    expect(q.last!.rounds.map((r) => [r.name, r.toPar])).toEqual([['Ben Fox', -2], ['Ada Lin', 2]]);
    expect(q.next).toMatchObject({ title: 'Fall Invitational', day: 'Sat, Oct 17', time: '8:30 AM', href: '/golf/dashboard/calendar?event=Fall Invitational' });
  });

  it('leaves out a half that can’t be read, and logs it', async () => {
    const down = { error: { code: '57014', message: 'timeout' } };
    tables.current = quiet(down, down);
    expect(await loadQuietDay({ teamId: 't1', now: NOW })).toEqual({ last: null, next: null });
    expect(chLogServer).toHaveBeenCalledTimes(2);
  });

  it('names the qualifiers being played, and goes without when it can’t', async () => {
    tables.current = { golf_qualifiers: { data: [{ id: 'q1', name: ' Fall qualifier ' }, { id: 'q2', name: null }] } };
    expect(await loadQualifierNames({ teamId: 't1', ids: ['q1', 'q2'] })).toEqual({ q1: 'Fall qualifier' });
    tables.current = { golf_qualifiers: { error: { code: '57014', message: 'timeout' } } };
    expect(await loadQualifierNames({ teamId: 't1', ids: ['q1'] })).toEqual({});
  });
});
