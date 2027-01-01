import { describe, expect, it } from 'vitest';
import {
  buildSeason,
  buildTeamEvents,
  entryPosition,
  eventHref,
  isCountedRound,
  playerForm,
  type ChQualifierRow,
  type ChTourLinkRow,
  type ChTourLinkTournament,
} from '../../../data/team-events';
import type { ChTeamRound } from '../../../data/team-rounds-shape';
import { FORMER_MEMBER } from '../../../lib/person-fallback';
import { seasonStartDate } from '../../../data/season';
import { buildBoard, positionLabel, roundOfRow, type ChQEntrant } from '../../qualifiers/model';
import { TOUR_ROUTES } from '../../tournaments/paths';

/**
 * RD-004 Team rounds: the pure events builder and the player form. One board per event, ranked by the qualifier page's rule
 * (RANK_RULE), WD and DQ last, rounds with no event in Other counted rounds, practice kept apart.
 */

const SEASON = '2026-08-01';
const NAMES: Record<string, string> = { ava: 'Ava Brooks', ben: 'Ben Carter', cal: 'Cal Dunn', dee: 'Dee Evans', eli: 'Eli Ford', fay: 'Fay Green' };

let seq = 0;
const round = (playerId: string, date: string, score: number, over: Partial<ChTeamRound> = {}): ChTeamRound => ({
  id: `r${++seq}`,
  date,
  course: 'Pine Hollow',
  tee: null,
  teeColor: null,
  type: 'tournament',
  holes: 18,
  score,
  toPar: score - 72,
  out: null,
  inn: null,
  fairways: null,
  greens: null,
  putts: null,
  countable: true,
  playerId,
  player: NAMES[playerId] ?? playerId,
  event: null,
  qualifierId: null,
  qualifierRound: null,
  ...over,
});

const T = (id: string, over: Partial<ChTourLinkTournament> = {}): ChTourLinkTournament => ({
  id,
  name: `Event ${id}`,
  start_date: '2026-10-05',
  end_date: '2026-10-06',
  rounds_count: 2,
  event_kind: 'regular',
  tiebreak: 'ties_stand',
  ...over,
});
const link = (r: ChTeamRound | null, t: ChTourLinkTournament, n: number, over: Partial<ChTourLinkRow> = {}): ChTourLinkRow => ({
  round_id: r?.id ?? null,
  player_id: r?.playerId ?? 'x',
  status: 'ok',
  wd_after_hole: null,
  tround: { round_number: n, tournament_id: t.id, t },
  ...over,
});
const Q = (id: string, over: Partial<ChQualifierRow> = {}): ChQualifierRow => ({ id, name: `Qualifier ${id}`, status: 'completed', start_date: '2026-09-10', end_date: '2026-09-11', num_rounds: 2, ...over });

const build = (rounds: ChTeamRound[], tourLinks: ChTourLinkRow[] = [], qualifiers: ChQualifierRow[] = []) =>
  buildSeason({ rounds, tourLinks, qualifiers, seasonStart: SEASON, hrefFor: () => null });

describe('buildTeamEvents: grouping', () => {
  it('draws a 2-round, 5-player tournament as one board of 5 rows, and events newest first', () => {
    const t1 = T('1');
    const t2 = T('2', { start_date: '2026-09-20', end_date: '2026-09-21' });
    const rounds: ChTeamRound[] = [];
    const links: ChTourLinkRow[] = [];
    for (const [i, p] of ['ava', 'ben', 'cal', 'dee', 'eli'].entries()) {
      for (const n of [1, 2]) {
        const r = round(p, n === 1 ? '2026-10-05' : '2026-10-06', 72 + i + n);
        rounds.push(r);
        links.push(link(r, t1, n));
      }
    }
    const old = round('ava', '2026-09-20', 75);
    rounds.push(old);
    links.push(link(old, t2, 1));
    const events = buildTeamEvents({ rounds, tourLinks: links, qualifiers: [], seasonStart: SEASON, hrefFor: () => null });
    expect(events.map((e) => e.key)).toEqual(['t:1', 't:2']);
    expect(events[0]!.board).toHaveLength(5);
    expect(events[0]!.board.every((e) => e.rounds.length === 2)).toBe(true);
    expect(events[0]!.roundsPlayed).toBe(2);
    expect(events[0]!.roundsPlanned).toBe(2);
    expect(events[0]!.course).toBe('Pine Hollow');
    expect(events[0]!.kind).toBe('tournament');
  });

  it('orders events by end date, then start, then name', () => {
    const same = (id: string, over: Partial<ChTourLinkTournament>) => T(id, { end_date: '2026-10-06', ...over });
    const defs = [same('a', { name: 'Zed Open', start_date: '2026-10-05' }), same('b', { name: 'Alpha Open', start_date: '2026-10-05' }), same('c', { name: 'Long Open', start_date: '2026-10-03' })];
    const rounds = defs.map((_t, i) => round('ava', '2026-10-05', 70 + i));
    const links = defs.map((t, i) => link(rounds[i]!, t, 1));
    expect(buildTeamEvents({ rounds, tourLinks: links, qualifiers: [], seasonStart: SEASON, hrefFor: () => null }).map((e) => e.name)).toEqual(['Alpha Open', 'Zed Open', 'Long Open']);
  });

  it('puts a round with a tournament link and a qualifier id in the tournament only', () => {
    const r = round('ava', '2026-09-10', 74, { qualifierId: 'q1', qualifierRound: 1 });
    const out = build([r], [link(r, T('1'), 1)], [Q('q1')]);
    expect(out.events.map((e) => e.key)).toEqual(['t:1']);
    expect(out.roundEvents.get(r.id)?.kind).toBe('tournament');
  });

  it('names an unnamed event by kind and date, and leaves the course out when the rounds differ', () => {
    const a = round('ava', '2026-10-05', 74, { course: 'Pine Hollow' });
    const b = round('ben', '2026-10-05', 75, { course: 'Oak Ridge' });
    const t = T('1', { name: ' ' });
    const [ev] = buildTeamEvents({ rounds: [a, b], tourLinks: [link(a, t, 1), link(b, t, 1)], qualifiers: [], seasonStart: SEASON, hrefFor: () => null });
    expect(ev!.name).toBe('Tournament · Oct 5');
    expect(ev!.course).toBeNull();
    const q = round('cal', '2026-09-10', 74, { qualifierId: 'q9', qualifierRound: 1 });
    const [qe] = buildTeamEvents({ rounds: [q], tourLinks: [], qualifiers: [Q('q9', { name: null, start_date: '2026-09-10' })], seasonStart: SEASON, hrefFor: () => null });
    expect(qe!.name).toBe('Qualifier · Sep 10');
  });

  it('maps each event round onto the round (event, round number, status)', () => {
    const t = T('1');
    const r1 = round('ava', '2026-10-05', 74);
    const r2 = round('ava', '2026-10-06', 76);
    const out = build([r2, r1], [link(r1, t, 1), link(r2, t, 2)]);
    expect(out.roundEvents.get(r2.id)).toMatchObject({ id: '1', kind: 'tournament', name: 'Event 1', roundNumber: 2, roundsCount: 2, startDate: '2026-10-05', endDate: '2026-10-06', course: 'Pine Hollow', status: 'ok', wdAfterHole: null });
  });
});

describe('buildTeamEvents: ranking', () => {
  it('ranks by total to par, shows a tie as T2 and skips the next place', () => {
    const t = T('1', { rounds_count: 1 });
    const rs = [round('ava', '2026-10-05', 70), round('ben', '2026-10-05', 72), round('cal', '2026-10-05', 72), round('dee', '2026-10-05', 75)];
    const [ev] = build(rs, rs.map((r) => link(r, t, 1)), []).events;
    expect(ev!.board.map((e) => [e.playerId, e.position, e.tied, entryPosition(e)])).toEqual([
      ['ava', 1, false, '1'],
      ['ben', 2, true, 'T2'],
      ['cal', 2, true, 'T2'],
      ['dee', 4, false, '4'],
    ]);
    expect(ev!.board[0]).toMatchObject({ total: 70, toPar: -2 });
  });

  it('puts a card a round short below the complete cards, even with a better to par', () => {
    const t = T('1');
    const a1 = round('ava', '2026-10-05', 71);
    const a2 = round('ava', '2026-10-06', 72);
    const b1 = round('ben', '2026-10-05', 66);
    const out = build([a1, a2, b1], [link(a1, t, 1), link(a2, t, 2), link(b1, t, 1)]);
    expect(out.events[0]!.board.map((e) => [e.playerId, e.position])).toEqual([['ava', 1], ['ben', 2]]);
    expect(out.events[0]!.roundsPlayed).toBe(2);
  });

  it('puts WD and DQ rows last and unranked, dq_pending as DQ, and keeps a WD with no score', () => {
    const t = T('1');
    const a1 = round('ava', '2026-10-05', 72);
    const a2 = round('ava', '2026-10-06', 72);
    const b1 = round('ben', '2026-10-05', 60);
    const b2 = round('ben', '2026-10-06', 38, { holes: 11 });
    const c1 = round('cal', '2026-10-05', 58);
    const out = build(
      [a1, a2, b1, b2, c1],
      [
        link(a1, t, 1),
        link(a2, t, 2),
        link(b1, t, 1),
        link(b2, t, 2, { status: 'wd', wd_after_hole: 11 }),
        link(c1, t, 1, { status: 'dq_pending' }),
        // Dee's card has no score, so there is no round to list: she still has her row.
        { round_id: 'unscored-1', player_id: 'dee', status: 'wd', wd_after_hole: 2, tround: { round_number: 1, tournament_id: '1', t } },
      ],
    );
    const board = out.events[0]!.board;
    expect(board.map((e) => [e.playerId, e.status, e.position])).toEqual([
      ['ava', 'ok', 1],
      ['ben', 'wd', null],
      ['cal', 'dq', null],
      ['dee', 'wd', null],
    ]);
    expect(board[1]).toMatchObject({ wdAfterHole: 11, total: 98, toPar: 98 - 144 });
    expect(board[3]).toMatchObject({ rounds: [], total: null, toPar: null, wdAfterHole: 2 });
    expect(entryPosition(board[1]!)).toBe('WD');
    expect(entryPosition(board[2]!)).toBe('DQ');
    expect(out.roundEvents.get(b2.id)).toMatchObject({ status: 'wd', wdAfterHole: 11 });
    expect(out.roundEvents.get(c1.id)?.status).toBe('dq');
  });

  it('keeps a coach-entered WD with no round at all, for this season only', () => {
    const t = T('1');
    const old = T('2', { start_date: '2026-03-01', end_date: '2026-03-02' });
    const a1 = round('ava', '2026-10-05', 72);
    const out = build(
      [a1],
      [
        link(a1, t, 1),
        { round_id: null, player_id: 'ben', status: 'wd', wd_after_hole: 7, tround: { round_number: 1, tournament_id: '1', t } },
        { round_id: null, player_id: 'cal', status: 'wd', wd_after_hole: 3, tround: { round_number: 1, tournament_id: '2', t: old } },
      ],
    );
    expect(out.events).toHaveLength(1);
    expect(out.events[0]!.board.map((e) => [e.playerId, e.status, e.wdAfterHole])).toEqual([
      ['ava', 'ok', null],
      ['ben', 'wd', 7],
    ]);
  });

  it('leaves out a round with no score (not in the list) and the player with no other card', () => {
    const t = T('1');
    const a1 = round('ava', '2026-10-05', 72);
    const out = build([a1], [link(a1, t, 1), { round_id: 'unscored-2', player_id: 'ben', status: 'ok', wd_after_hole: null, tround: { round_number: 1, tournament_id: '1', t } }]);
    expect(out.events[0]!.board.map((e) => e.playerId)).toEqual(['ava']);
  });

  it('breaks a tournament tie with the NCAA individual rule when the tournament says so', () => {
    const t = T('1', { tiebreak: 'ncaa' });
    const a1 = round('ava', '2026-10-05', 70);
    const a2 = round('ava', '2026-10-06', 74);
    const b1 = round('ben', '2026-10-05', 74);
    const b2 = round('ben', '2026-10-06', 70);
    const out = build([a1, a2, b1, b2], [link(a1, t, 1), link(a2, t, 2), link(b1, t, 1), link(b2, t, 2)]);
    expect(out.events[0]!.tiebreak).toBe('ncaa');
    expect(out.events[0]!.board.map((e) => [e.playerId, e.position, e.tied])).toEqual([['ben', 1, false], ['ava', 2, false]]);
  });

  it('orders a qualifier board exactly as buildBoard does on the same data', () => {
    const q = Q('q1', { num_rounds: 2, status: 'completed' });
    const rs = [
      round('ava', '2026-09-10', 71, { type: 'qualifier', qualifierId: 'q1', qualifierRound: 1 }),
      round('ava', '2026-09-11', 73, { type: 'qualifier', qualifierId: 'q1', qualifierRound: 2 }),
      round('ben', '2026-09-10', 70, { type: 'qualifier', qualifierId: 'q1', qualifierRound: 1 }),
      round('ben', '2026-09-11', 73, { type: 'qualifier', qualifierId: 'q1', qualifierRound: 2 }),
      // A card a round short, with the best score of the field.
      round('cal', '2026-09-10', 66, { type: 'qualifier', qualifierId: 'q1', qualifierRound: 1 }),
      round('dee', '2026-09-10', 75, { type: 'qualifier', qualifierId: 'q1', qualifierRound: 1 }),
      round('dee', '2026-09-11', 75, { type: 'qualifier', qualifierId: 'q1', qualifierRound: 2 }),
    ];
    const [ev] = build(rs, [], [q]).events;
    const entrants: ChQEntrant[] = ['ava', 'ben', 'cal', 'dee'].map((id) => ({ playerId: id, name: NAMES[id]!, classYear: null }));
    const expected = buildBoard({
      entrants,
      rounds: rs.map((r) =>
        roundOfRow({ id: r.id, player_id: r.playerId, qualifier_round_number: r.qualifierRound ?? null, total_score: r.score, score_to_par: r.toPar, round_date: r.date, course_name: r.course, holes_played: r.holes }),
      ),
      squad: 0,
      picks: 0,
      status: 'completed',
      selectionState: 'open',
      selections: null,
      numRounds: 2,
    });
    expect(ev!.kind).toBe('qualifier');
    expect(ev!.board.map((e) => e.playerId)).toEqual(expected.rows.map((r) => r.playerId));
    expect(ev!.board.map((e) => entryPosition(e))).toEqual(expected.rows.map((r) => positionLabel(r)));
    expect(ev!.board.map((e) => e.playerId)).toEqual(['ben', 'ava', 'dee', 'cal']);
    expect(ev!.board.at(-1)!.rounds).toHaveLength(1);
    expect(ev!.board[0]!.rounds.map((r) => r.n)).toEqual([1, 2]);
  });

  it('draws a round with no stored number in the first free slot, once', () => {
    const q = Q('q1', { num_rounds: 2 });
    const a = round('ava', '2026-09-10', 72, { type: 'qualifier', qualifierId: 'q1', qualifierRound: null });
    const [ev] = build([a], [], [q]).events;
    expect(ev!.board[0]!.rounds).toEqual([{ n: 1, roundId: a.id, score: 72, toPar: 0, holes: 18 }]);
  });
});

describe('season sections', () => {
  it('sends unlinked counted rounds to Other counted rounds and practice to Practice, never into a board', () => {
    const t = T('1');
    const inEvent = round('ava', '2026-10-05', 72);
    const unlinkedT = round('ben', '2026-10-04', 74, { type: 'tournament' });
    const unlinkedQ = round('cal', '2026-10-03', 75, { type: 'qualifier', qualifierId: 'gone', qualifierRound: 1 });
    const practice = round('ava', '2026-10-02', 70, { type: 'practice', averaged: false });
    // Practice with a tournament link still never joins the board.
    const practiceLinked = round('dee', '2026-10-05', 69, { type: 'practice', averaged: false });
    const out = build([inEvent, unlinkedT, unlinkedQ, practice, practiceLinked], [link(inEvent, t, 1), link(practiceLinked, t, 1)]);
    expect(out.events[0]!.board.map((e) => e.playerId)).toEqual(['ava']);
    expect(out.other.map((r) => r.id)).toEqual([unlinkedT.id, unlinkedQ.id]);
    expect(out.practice.map((r) => r.id)).toEqual([practice.id, practiceLinked.id]);
  });

  it('keeps a round on 1 August and drops 31 July, on the season start the team zone gives', () => {
    const t = T('1', { start_date: '2026-07-30', end_date: '2026-08-02' });
    const jul = round('ava', '2026-07-31', 70);
    const aug = round('ava', '2026-08-01', 71);
    const out = build([aug, jul], [link(jul, t, 1), link(aug, t, 2)]);
    expect(out.events[0]!.board[0]!.rounds.map((r) => r.roundId)).toEqual([aug.id]);
    expect(out.other).toHaveLength(0);
    // 31 July 23:30 in New York is already 1 August in UTC: the season is the zone's date, so it is still last season's.
    const edge = new Date('2026-08-01T03:30:00Z');
    expect(seasonStartDate(edge, 'America/New_York')).toBe('2025-08-01');
    expect(seasonStartDate(edge, 'UTC')).toBe('2026-08-01');
    expect(seasonStartDate(new Date('2026-08-01T05:00:00Z'), 'America/New_York')).toBe('2026-08-01');
  });

  it('counts a qualifier that started before 1 August and ended after', () => {
    const r = round('ava', '2026-08-02', 72, { type: 'qualifier', qualifierId: 'q1', qualifierRound: 1 });
    expect(build([r], [], [Q('q1', { start_date: '2026-07-30', end_date: '2026-08-02' })]).events).toHaveLength(1);
    expect(build([r], [], [Q('q1', { start_date: '2026-07-20', end_date: '2026-07-21' })]).events).toHaveLength(0);
  });
});

describe('a player who left the team', () => {
  it('is "Former member" on a qualifier’s board, as in every other list, though the qualifier still names them', () => {
    const stays = round('ava', '2026-09-10', 72, { type: 'qualifier', qualifierId: 'q1', qualifierRound: 1 });
    const gone = round('ben', '2026-09-10', 70, { type: 'qualifier', qualifierId: 'q1', qualifierRound: 1, player: FORMER_MEMBER, former: true });
    const entrants: ChQEntrant[] = [{ playerId: 'ava', name: 'Ava Brooks', classYear: null }, { playerId: 'ben', name: 'Ben Carter', classYear: null, out: 'left' }];
    const board = buildBoard({
      entrants,
      rounds: [stays, gone].map((r) => roundOfRow({ id: r.id, player_id: r.playerId, qualifier_round_number: 1, total_score: r.score, score_to_par: r.toPar, round_date: r.date, course_name: r.course, holes_played: 18 })),
      squad: 0,
      picks: 0,
      status: 'completed',
      selectionState: 'open',
      selections: null,
    });
    expect(build([stays, gone], [], [Q('q1', { board })]).events[0]!.board.map((e) => e.player)).toEqual(['Ava Brooks', FORMER_MEMBER]);
  });
});

describe('links', () => {
  it('builds the board header link the way TOUR_ROUTES does, or null where the page is not rebuilt', () => {
    const id = '3f2b6c1e-9a41-4d57-8e0b-6a1c2d3e4f50';
    expect(eventHref('tournament', id)).toBe(TOUR_ROUTES.desk(id));
    expect(eventHref('qualifier', id)).toBe(TOUR_ROUTES.qualifier(id));
    expect(eventHref('tournament', 'not-an-id')).toBeNull();
  });
});

describe('playerForm', () => {
  const counted = (n: number, toPar: (i: number) => number, id = 'ava') =>
    Array.from({ length: n }, (_, i) => round(id, `2026-09-${String(i + 1).padStart(2, '0')}`, 72 + toPar(i), { type: null }));

  it('returns the last n counted rounds newest first, and leaves practice and non-18-hole rounds out', () => {
    const list = [...counted(8, () => 0), round('ava', '2026-09-20', 40, { holes: 9 }), round('ava', '2026-09-21', 70, { type: 'practice', averaged: false }), round('ben', '2026-09-22', 70)];
    const f = playerForm(list, 'ava', 6);
    expect(f.plates.map((r) => r.date)).toEqual(['2026-09-08', '2026-09-07', '2026-09-06', '2026-09-05', '2026-09-04', '2026-09-03']);
    expect(f.counted).toBe(8);
    expect(isCountedRound(list[8]!)).toBe(false);
  });

  it('puts the later round of one day first', () => {
    const a = round('ava', '2026-09-01', 70, { type: 'qualifier' });
    const b = round('ava', '2026-09-01', 72, { type: 'qualifier' });
    expect(playerForm([a, b], 'ava', 2).plates.map((r) => r.id)).toEqual([b.id, a.id]);
  });

  it('has no trend under six counted rounds', () => {
    expect(playerForm(counted(5, () => 0), 'ava', 12).trend).toBeNull();
    expect(playerForm([], 'ava', 6)).toMatchObject({ plates: [], counted: 0, avgToPar: null, trend: null });
  });

  it('compares the newest 5 with the 5 before them, positive when better', () => {
    // 10 rounds oldest to newest: the first five at +4, the newest five at +1.
    const better = playerForm(counted(10, (i) => (i < 5 ? 4 : 1)), 'ava', 6);
    expect(better.trend).toEqual({ change: 3, direction: 'better', earlier: 5 });
    const worse = playerForm(counted(10, (i) => (i < 5 ? 1 : 4)), 'ava', 6);
    expect(worse.trend).toEqual({ change: -3, direction: 'worse', earlier: 5 });
    const same = playerForm(counted(10, (i) => (i < 5 ? 2 : i === 9 ? 2.2 : 2)), 'ava', 6);
    expect(same.trend?.direction).toBe('same');
  });

  it('uses the rounds before the newest 5 when there are fewer than 5 of them, with no overlap', () => {
    const f = playerForm(counted(7, (i) => (i < 2 ? 5 : 1)), 'ava', 6);
    expect(f.trend).toEqual({ change: 4, direction: 'better', earlier: 2 });
  });

  it('reads only rounds from `since` on', () => {
    const list = [...counted(6, () => 0), round('ava', '2026-07-30', 80)];
    expect(playerForm(list, 'ava', 6, SEASON).counted).toBe(6);
    expect(playerForm(list, 'ava', 6).counted).toBe(7);
  });
});
