import { describe, expect, it } from 'vitest';
import type { ChHubAnnouncement, ChHubDay, ChHubLedgerRow, ChHubRsvp, ChHubTrip } from '../../../../data/hub';
import type { ChHubRound } from '../../../../data/hub-rounds-shape';
import { alsoLine, alsoWaiting, eventsAfterNext, isNewFile, namesLine, notAcceptedCount, parSpread, quietPlayers, tripWaiting, waitingLine, waitingOn } from '../model';

const round = (id: string, toPar: number | null, over: Partial<ChHubRound> = {}): ChHubRound => ({
  id, playerId: 'p', player: 'Theo Lind', date: '2026-10-14', course: 'Finley', tee: null, teeColor: null, holes: 18,
  score: toPar == null ? null : 72 + toPar, toPar, greensStrip: null, greens: null, putts: null, sg: null, posted: 1, ...over,
});
const row = (id: string, name: string, over: Partial<ChHubLedgerRow> = {}): ChHubLedgerRow => ({ id, name, replies: [], posts: [], tasks: [], rounds: null, ...over });

describe('parSpread', () => {
  it('draws the newest eight full rounds oldest first, with par between the best and the worst', () => {
    const s = parSpread([round('a', 4, { greens: { hit: 9, of: 18 } }), round('b', -4), round('c', 0)], true)!;
    expect(s.bars.map((b) => [b.id, b.label, b.newest])).toEqual([['c', 'E', false], ['b', '−4', false], ['a', '+4', true]]);
    expect(s.par).toBe(0.5);
    expect(s.bars.map((b) => b.size)).toEqual([0, 0.5, 0.5]);
    expect([s.average, s.under, s.greens]).toEqual(['E', 1, 50]);
    expect(s.bars[0]!.tag).toBe('TL');
    expect(parSpread(Array.from({ length: 12 }, (_, i) => round(String(i), i)), true)!.bars).toHaveLength(8);
  });
  it('leaves out nines and rounds with no score, and needs three', () => {
    expect(parSpread([round('a', 1), round('b', 2), round('n', 1, { holes: 9 }), round('x', null)], false)).toBeNull();
  });
  it('a player’s bar carries its day, and a run all over par hangs from the top', () => {
    const s = parSpread([round('a', 1), round('b', 2), round('c', 3)], false)!;
    expect(s.bars[0]!.tag).toBe('10/14');
    expect([s.par, s.greens, s.average]).toEqual([1, null, '+2.0']);
  });
});

describe('waitingOn', () => {
  const ledger = [
    row('1', 'Ann Reed'),
    row('2', 'Bo Park', { tasks: [{ id: 't', title: 'Form', late: true }, { id: 'u', title: 'Log', late: false }], replies: [{ id: 'e', title: 'Range' }] }),
    row('3', 'Cy Dunn', { posts: [{ id: 'a', title: 'Bus' }] }),
  ];
  it('lists who owes most first, late work at the head of their items', () => {
    const w = waitingOn(ledger)!;
    expect(w.rows.map((r) => [r.name, r.line])).toEqual([['Bo Park', '2 tasks, 1 late · 1 event to accept'], ['Cy Dunn', '1 post to sign']]);
    expect(w.rows[0]!.items.map((i) => i.id)).toEqual(['t', 'e', 'u']);
    expect([w.clear, w.players]).toEqual([1, 3]);
    expect(waitingLine(w, 'player')).toBe('2 of 3 players have something open');
  });
  it('says what is open when it is one kind for everyone', () => {
    const posts = [{ id: 'a', title: 'Bus' }];
    expect(waitingLine(waitingOn([row('1', 'Ann Reed', { posts }), row('2', 'Bo Park', { posts })]), 'player')).toBe('2 of 2 players have a post to sign');
  });
  it('a list that did not load is named, and no count is claimed from it', () => {
    const w = waitingOn([row('1', 'Ann Reed', { tasks: null })])!;
    expect(w.missing).toEqual(['tasks']);
    expect(waitingLine(w, 'player')).toBeNull();
  });
  it('covers a trip’s travelers alone, and nobody once it has left', () => {
    const trip = { phase: 'before', wholeTeam: false, travelerIds: ['1', '3'] } as unknown as ChHubTrip;
    expect(tripWaiting(ledger, trip)!.rows.map((r) => r.id)).toEqual(['3']);
    expect(tripWaiting(ledger, { ...trip, phase: 'away' } as ChHubTrip)).toBeNull();
    expect(tripWaiting(ledger, { ...trip, travelerIds: null } as unknown as ChHubTrip)).toBeNull();
    expect(tripWaiting(ledger, { ...trip, wholeTeam: true } as ChHubTrip)!.players).toBe(3);
  });
  it('counts an old Maybe or Can’t as not accepted, and says nothing when nobody was asked', () => {
    expect(notAcceptedCount({ going: 4, maybe: 1, no: 2, none: 0 })).toBe(3);
    expect(notAcceptedCount({ going: 4, maybe: 0, no: 0, none: 0 })).toBe(0);
    expect(notAcceptedCount({ going: 0, maybe: 0, no: 0, none: 0 })).toBeNull();
    expect(notAcceptedCount(null)).toBeNull();
  });
});

it('quietPlayers says nothing when the rounds did not load', () => {
  expect(quietPlayers(null)).toBeNull();
  expect(quietPlayers({ rounds30: 1, active14: 1, players: 2, byPlayer: [{ id: '1', name: 'A', rounds: 1, recent: true }, { id: '2', name: 'B', rounds: 0, recent: false }] })!.quiet).toEqual(['B']);
});

it('alsoWaiting keeps an answered row and drops it from the count', () => {
  const rsvps = [{ eventId: 'e', mine: 'pending' }, { eventId: 'f', mine: 'accepted' }] as unknown as ChHubRsvp[];
  const anns = [{ id: 'a', needAck: true, acked: false }, { id: 'b', needAck: false, acked: false }] as unknown as ChHubAnnouncement[];
  const open = alsoWaiting({ rsvps, replies: new Map(), anns, isAcked: () => false });
  expect(alsoLine(open)).toBe('1 event to accept · 1 post to sign');
  const done = alsoWaiting({ rsvps, replies: new Map([['e', 'accepted']]), anns, isAcked: () => true });
  expect([done.events.length, done.posts.length, alsoLine(done)]).toEqual([1, 1, null]);
});

it('eventsAfterNext passes over finished events', () => {
  const days = [{ date: 'd1', events: [{ id: '1', phase: 'over' }, { id: '2' }] }, { date: 'd2', events: [{ id: '3' }, { id: '4' }, { id: '5' }] }] as unknown as ChHubDay[];
  expect(eventsAfterNext(days).map((x) => x.event.id)).toEqual(['3', '4']);
});

it('isNewFile is seven days by the team’s today', () => {
  expect(isNewFile('2026-10-08T12:00:00Z', '2026-10-14')).toBe(true);
  expect(isNewFile('2026-10-07T12:00:00Z', '2026-10-14')).toBe(false);
  expect(isNewFile(null, '2026-10-14')).toBe(false);
});

it('namesLine', () => {
  expect(namesLine(['Ann Reed', 'Bo Park', 'Cy Dunn'])).toBe('Ann R., Bo P. and 1 more');
  expect(namesLine(['Ann Reed', 'Bo Park'])).toBe('Ann R. and Bo P.');
});
