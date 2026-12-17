import { describe, expect, it } from 'vitest';
import { previewTeamPlayer, previewTeamRounds, PREVIEW_TEAM_ROUNDS_LIVE } from '../../../preview/fixtures-team-rounds';

/** RD-004: every preview state of Team rounds draws from the demo season, whose events are built by the page's own builder. */
describe('Team rounds preview fixtures', () => {
  it('loaded: nine players and six events, newest first, each round carrying its event', () => {
    const d = previewTeamRounds(undefined);
    expect(d.players).toHaveLength(9);
    expect(d.events.map((e) => e.name)).toEqual(['Fall Finale', 'Springfield Invitational', 'Bryan Park Champions', 'Pinehurst qualifier', 'Carolina Classic', 'Fall qualifier']);
    expect(d.events.every((e) => e.href != null)).toBe(true);
    const finale = d.events[0]!;
    expect(finale.board).toHaveLength(5);
    expect(finale.board.every((e) => e.rounds.length === 2)).toBe(true);
    expect(d.rounds.list.filter((r) => r.event).length).toBe(d.events.reduce((n, e) => n + e.board.reduce((m, b) => m + b.rounds.length, 0), 0));
    expect(d.rounds.list.some((r) => r.type === 'practice' && r.event)).toBe(false);
    expect(d.eventsError).toBe(false);
  });

  it('wd: Tyler withdraws from the last event after 11 holes and sits last', () => {
    const board = previewTeamRounds('wd').events[0]!.board;
    expect(board.at(-1)).toMatchObject({ playerId: 'tyler', status: 'wd', wdAfterHole: 11, position: null });
  });

  it('pnone: Sam is on the roster with no round; player opens Theo', () => {
    const d = previewTeamRounds('pnone');
    expect(d.players.some((p) => p.id === 'sam')).toBe(true);
    expect(d.rounds.list.some((r) => r.playerId === 'sam')).toBe(false);
    expect(previewTeamPlayer('pnone', null)).toBe('sam');
    expect(previewTeamPlayer('player', null)).toBe('theo');
    expect(previewTeamPlayer('player', 'cole')).toBe('cole');
    expect(previewTeamPlayer('live', null)).toBeNull();
  });

  it('one: a single round in a single event; long: long names', () => {
    const one = previewTeamRounds('one');
    expect(one.events).toHaveLength(1);
    expect(one.rounds.list).toHaveLength(1);
    const long = previewTeamRounds('long');
    expect(long.events.find((e) => e.name.startsWith('Springfield Intercollegiate'))).toBeDefined();
    expect(long.players.some((p) => p.name === 'Alexander Montgomery-Whitfield')).toBe(true);
  });

  it('keeps the error, empty, roster and events-error states', () => {
    expect(previewTeamRounds('error').rounds.error).toBe(true);
    expect(previewTeamRounds('failed').rounds.error).toBe(true);
    expect(previewTeamRounds('empty').rounds.list).toHaveLength(0);
    expect(previewTeamRounds('rosterfailed').rosterError).toBe(true);
    expect(previewTeamRounds('noroster').players).toHaveLength(0);
    expect(previewTeamRounds('eventserror')).toMatchObject({ eventsError: true, events: [] });
    expect(previewTeamRounds('unscored').rounds.unscored).toBe(2);
    expect(previewTeamRounds('earlier').rounds.list.some((r) => r.date < '2026-08-01')).toBe(true);
  });

  it('live: five players on the course', () => {
    expect(PREVIEW_TEAM_ROUNDS_LIVE.lanes.map((l) => [l.playerId, l.thru, l.toPar])).toEqual([['theo', 14, -2], ['cole', 11, 1], ['owen', 16, 0], ['dylan', 9, 2], ['tyler', 12, 3]]);
  });
});
