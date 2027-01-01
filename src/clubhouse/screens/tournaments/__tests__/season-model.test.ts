import { describe, expect, it } from 'vitest';
import { tourFixture } from '../../../preview/fixtures-tournaments';
import { deskRows } from '../desk-model';
import { candidateStats } from '../lineup-model';
import { parScale } from '../ParChart';
import { carryRows, countEdge, eventFacts, fieldAround, holeMix, holesLeft, lineupForm, myFigures, myRounds, pointsAverage, roundSpread, seasonBefore, seasonField, seasonLines, seasonPoints, shownSeason } from '../season-model';
import type { ChTourCandidate, ChTourEvent, ChTourLivePlayer } from '../types';

const { home, player, live } = tourFixture('ready');
const oakmont = home.events.find((e) => e.id === 'e33')!;
const change = (e: ChTourEvent, next: Partial<ChTourEvent>): ChTourEvent => ({ ...e, ...next });

describe('the season in team rounds', () => {
  it('reads each finished event as strokes to par a round, oldest first', () => {
    const points = seasonPoints(home.events, '2026-27');
    expect(points.map((p) => p.event.id)).toEqual(['e31', 'e32', 'e33']);
    expect(points[2]).toMatchObject({ value: -2, rounds: 3 });
  });
  it('leaves out a cancelled event, one still to play and one with no whole team score', () => {
    expect(seasonPoints([change(oakmont, { cancelled: true })], '2026-27')).toEqual([]);
    expect(seasonPoints([change(oakmont, { status: 'upcoming' })], '2026-27')).toEqual([]);
    expect(seasonPoints([change(oakmont, { team: { ...oakmont.team, result: null } })], '2026-27')).toEqual([]);
  });
  it('weighs an event by its rounds', () => {
    expect(pointsAverage([{ value: 3, rounds: 1 }, { value: 0, rounds: 3 }])).toBe(0.75);
    expect(pointsAverage([])).toBeNull();
  });
  it('knows the season before, over a century too', () => {
    expect(seasonBefore('2026-27')).toBe('2025-26');
    expect(seasonBefore('2100-01')).toBe('2099-00');
  });
  it('speaks for last season until this one has a finished event, and for none when neither has', () => {
    expect(shownSeason(home.events, '2026-27')).toEqual({ id: '2026-27', current: true });
    expect(shownSeason(home.events, '2027-28')).toEqual({ id: '2026-27', current: false });
    expect(shownSeason([], '2026-27')).toBeNull();
  });
  it('puts a season in a line with its best finish, and skips a season with nothing finished', () => {
    const lines = seasonLines(home.events, ['2027-28', '2026-27', '2025-26']);
    expect(lines.map((x) => x.id)).toEqual(['2026-27', '2025-26']);
    expect(lines[0]!.best).toMatchObject({ place: '3', of: 14 });
  });
});

describe('who counts', () => {
  it('leaves out a score tied with the last one in, as the event page does, and never lists an individual', () => {
    const rounds = oakmont.playerRounds.map((p, i) => (i === 0 ? { ...p, count: 'tie' as const } : p));
    const tied = rounds[0]!;
    const row = carryRows([change(oakmont, { playerRounds: rounds })], home.players, '2026-27').find((r) => r.player.id === tied.playerId)!;
    expect(row.marks.find((m) => m.roundNumber === tied.roundNumber)!.counted).toBe(false);
    const solo = carryRows([oakmont], home.players, '2026-27').map((r) => r.player.id);
    expect(solo).not.toContain('priya');
  });
  it('gives a player the same tally on Events, on the event and in the lineup when a score ties for the last spot', () => {
    // The round's dropped score becomes level with the last one in: the page that lists the round and the two that add it up.
    const out = oakmont.playerRounds.find((p) => p.count === 'dropped')!;
    const tied = change(oakmont, { playerRounds: oakmont.playerRounds.map((p) => (p === out ? { ...p, count: 'tie' as const } : p)) });
    const events = carryRows([tied], home.players, '2026-27');
    const event = deskRows(tied, home.players).filter((r) => !r.individual);
    expect(events.length).toBeGreaterThan(3);
    for (const r of events) {
      const row = event.find((x) => x.entry.playerId === r.player.id)!;
      const lineup = candidateStats(r.player.id, [tied], 'none', []);
      expect([row.counted, row.played], r.player.id).toEqual([r.counted, r.played]);
      expect(Math.round(lineup.countRate! * lineup.countRounds), r.player.id).toBe(r.counted);
    }
    expect(events.reduce((n, r) => n + r.counted, 0)).toBe(tied.team.rounds.length * tied.format.counting);
  });
  it('splits a round into the scores it took and the first one it left out', () => {
    expect(roundSpread(oakmont, 1)).toEqual({ counted: [70, 71, 72, 74], out: 75 });
  });
});

describe('a score left out level with the last one in', () => {
  const at = oakmont.playerRounds.filter((p) => p.roundNumber === 1 && p.role === 'lineup');
  const scores = [70, 71, 72, 74, 74];
  const counts = ['counted', 'counted', 'counted', 'counted', 'tie'] as const;
  const tied = change(oakmont, { playerRounds: oakmont.playerRounds.map((p) => { const i = at.indexOf(p); return i < 0 ? p : { ...p, total: scores[i]!, count: counts[i]! }; }) });
  it('is the first one out, so the closest count is level', () => {
    expect(roundSpread(tied, 1)).toEqual({ counted: [70, 71, 72, 74], out: 74 });
    expect(eventFacts(tied).find((f) => f.key === 'close')).toMatchObject({ value: 0, round: 1 });
  });
});

describe('a place the host gave', () => {
  const at = (finish: ChTourEvent['finish']) => seasonField([change(oakmont, { finish })], '2026-27')!.finishes[0]!;
  it('is read against the field, never the few teams scored, and stays on the track', () => {
    expect(at({ place: '8', placeN: 8, of: 3, field: 12 })).toMatchObject({ of: 12, words: 'of 12' });
    expect(at({ place: '8', placeN: 8, of: 3, field: null })).toMatchObject({ words: '', at: 1 });
  });
  it('says scored where the field is larger than the scores entered', () => {
    expect(at({ place: '4', placeN: 4, of: 4, field: 12 })).toMatchObject({ of: 4, words: 'of 4 scored', at: 1 });
  });
});

describe('against the field', () => {
  it('adds the record up over the season and places each finish from first (0) to last (1)', () => {
    const s = seasonField(home.events, '2026-27')!;
    const won = home.events.filter((e) => e.seasonId === '2026-27' && e.status === 'complete').reduce((n, e) => n + (e.record?.w ?? 0), 0);
    expect(s.record.w).toBe(won);
    expect(s.finishes.at(-1)!.at).toBeCloseTo(2 / 13);
    expect(seasonField([change(oakmont, { finish: null })], '2026-27')).toBeNull();
  });
  const team = (placeN: number, us = false) => ({ us, placeN, total: 850 + placeN });
  it('keeps the winner and the run around us, and says when places are left out between', () => {
    const teams = Array.from({ length: 14 }, (_, i) => team(i + 1, i === 9));
    const a = fieldAround(teams)!;
    expect(a.rows.map((t) => t.placeN)).toEqual([1, 8, 9, 10, 11, 12]);
    expect(a.gapAfterFirst).toBe(true);
    expect(fieldAround(teams.map((t, i) => ({ ...t, us: i === 13 })))!.rows.map((t) => t.placeN)).toEqual([1, 10, 11, 12, 13, 14]);
    expect(fieldAround(teams.map((t, i) => ({ ...t, us: i === 0 })))!.gapAfterFirst).toBe(false);
  });
  it('has nothing to show without us in it', () => {
    expect(fieldAround([team(1), team(2)])).toBeNull();
    expect(fieldAround([team(1, true)])).toBeNull();
  });
});

describe('holes', () => {
  it('sorts every hole played into one result, and skips the ones with no score', () => {
    const mix = holeMix([{ holes: [{ par: 4, strokes: 3 }, { par: 4, strokes: 4 }, { par: 3, strokes: 4 }, { par: 5, strokes: 8 }, { par: 5, strokes: null }] }])!;
    expect(mix).toMatchObject({ holes: 4, under: 1, par: 1, bogey: 1, worse: 1 });
    expect(mix.byPar).toEqual([{ par: 3, holes: 1, toPar: 1 }, { par: 4, holes: 2, toPar: -0.5 }, { par: 5, holes: 1, toPar: 3 }]);
    expect(holeMix([{ holes: [{ par: 4, strokes: null }] }])).toBeNull();
  });
});

describe('a round in play', () => {
  const lane = (over: Partial<ChTourLivePlayer>): ChTourLivePlayer => ({ ...tourFixture('live').live.lanes[0]!, role: 'lineup', status: 'ok', wrongHoles: undefined, ...over });
  it('finds the last score that counts and the first that does not', () => {
    const lanes = [lane({ playerId: 'a', toPar: -2, count: 'counted' }), lane({ playerId: 'b', toPar: 1, count: 'counted' }), lane({ playerId: 'c', toPar: 5, count: 'dropped' }), lane({ playerId: 'd', toPar: 3, count: 'dropped' })];
    expect(countEdge(lanes)).toMatchObject({ last: { playerId: 'b' }, next: { playerId: 'd' }, gap: 2 });
    expect(countEdge(lanes.slice(0, 2))).toBeNull();
    expect(countEdge([lanes[0]!, lane({ toPar: 1, count: 'dropped', status: 'wd' })])).toBeNull();
  });
  it('adds up the holes the lineup has left, and not for a card that cannot say', () => {
    expect(holesLeft([lane({ thru: 14 }), lane({ thru: 0 }), lane({ thru: 9, role: 'individual' }), lane({ status: 'wd', thru: 3 })], 18)).toEqual({ left: 22, of: 36 });
    // One typed total and four players with no linked round: where those four stand isn't known.
    expect(holesLeft([lane({ thru: 18 }), lane({ thru: null })], 18)).toBeNull();
    expect(holesLeft([lane({ thru: 9, wrongHoles: 9 })], 18)).toBeNull();
    expect(live).toBeTruthy();
  });
});

describe('a lineup being picked', () => {
  const c = (playerId: string, form: Array<number | null>, course = { rounds: 0, avgToPar: null as number | null }) => ({ playerId, form: form.map((toPar, i) => ({ roundId: `${playerId}${i}`, toPar, counted: null })), course }) as unknown as ChTourCandidate;
  it('averages each player’s rounds, and weighs the course by rounds played there', () => {
    const map = new Map([c('a', [1, 3, null], { rounds: 3, avgToPar: 1 }), c('b', [], { rounds: 1, avgToPar: 5 }), c('z', [9])].map((x) => [x.playerId, x]));
    const f = lineupForm(['a', 'b', 'gone'], map);
    expect(f.rows).toEqual([{ playerId: 'a', average: 2, rounds: 2 }]);
    expect(f).toMatchObject({ average: 2, course: { players: 2, rounds: 4, average: 2 } });
  });
});

describe('a player’s own rounds', () => {
  it('runs them oldest first and reads the average, the best and each round of an event', () => {
    const rounds = myRounds(player.list.list);
    expect(rounds.map((r) => r.startDate)).toEqual([...rounds.map((r) => r.startDate)].sort());
    const f = myFigures(rounds.filter((r) => r.eventId === 'e33'));
    expect(f.best).toMatchObject({ total: 69, toPar: -3, roundNumber: 3 });
    expect(f.average).toBeCloseTo(4 / 3);
    expect(f.byRound.map((x) => x.average)).toEqual([3, 4, -3]);
  });
  it('has no figure with no scores', () => {
    expect(myFigures([])).toEqual({ average: null, best: null, byRound: [] });
  });
});

describe('what an event’s scores say', () => {
  it('names the low round, the low total, the widest counting scores and the closest count', () => {
    expect(eventFacts(oakmont)).toEqual([
      { key: 'low-round', playerId: 'jonah', value: 69, round: 3, n: 1 },
      { key: 'low-total', playerId: 'theo', value: 214, round: null, n: 1 },
      { key: 'spread', playerId: null, value: 4, round: 1, n: 1 },
      { key: 'close', playerId: null, value: 1, round: 1, n: 1 },
    ]);
  });
  it('says nothing of an event with no scores', () => {
    expect(eventFacts(change(oakmont, { playerRounds: [] }))).toEqual([]);
  });
});

describe('the chart’s scale', () => {
  it('always has par on it, whole steps, and room for the longest bar', () => {
    for (const values of [[2, 3, -2], [-1, -2, -3], [7, 12], [0, 0], [0.3], [-41, 60]]) {
      const { lo, hi, ticks } = parScale(values);
      expect(ticks).toContain(0);
      expect(lo).toBeLessThanOrEqual(Math.min(...values));
      expect(hi).toBeGreaterThanOrEqual(Math.max(...values));
      expect(hi).toBeGreaterThan(lo);
      expect(ticks.length).toBeLessThanOrEqual(6);
    }
  });
});
