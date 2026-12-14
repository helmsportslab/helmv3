import type { DigestEventFigures, DigestPlayer, DigestWindowFigures } from '../types';

const noLegs = { tee: null, approach: null, around: null, putting: null };

export function win(over: Partial<DigestWindowFigures> = {}): DigestWindowFigures {
  return { rounds: 3, scoring: 74, sg: null, sgRounds: 0, legs: noLegs, ...over };
}

export function player(id: string, name: string, event: Partial<DigestWindowFigures>, season: Partial<DigestWindowFigures>): DigestPlayer {
  return { id, name, first: name.split(' ')[0]!, event: win(event), season: win({ rounds: 12, ...season }) };
}

/** A three-round tournament: Ava well above her season, Ben below his, Cal's strokes gained swung on approach. */
export function tournament(over: Partial<DigestEventFigures> = {}): DigestEventFigures {
  return {
    kind: 'tournament',
    eventId: '00000000-0000-0000-0000-0000000000e1',
    eventName: 'Spring Invitational',
    finishedAt: '2026-12-07T23:00:00.000Z',
    players: [
      player('p-ava', 'Ava Lee', { scoring: 71.5 }, { scoring: 73.8 }),
      player('p-ben', 'Ben Ortiz', { scoring: 77.0 }, { scoring: 74.2 }),
      player(
        'p-cal',
        'Cal Park',
        { scoring: 73.9, sg: 1.4, sgRounds: 3, legs: { tee: 0.2, approach: 1.0, around: 0.1, putting: 0.1 } },
        { scoring: 74.1, sg: -0.5, sgRounds: 10, legs: { tee: 0.1, approach: -0.2, around: -0.2, putting: -0.2 } },
      ),
    ],
    team: { event: 74.1, season: 74.0, players: 3 },
    bestRound: { playerId: 'p-ava', first: 'Ava', name: 'Ava Lee', round: 2, total: 68, toPar: -4 },
    swingHole: { hole: 14, toPar: 6 },
    qualifier: null,
    ...over,
  };
}

export function qualifierEvent(over: Partial<DigestEventFigures> = {}): DigestEventFigures {
  return tournament({
    kind: 'qualifier',
    eventId: '00000000-0000-0000-0000-0000000000q1',
    eventName: 'Fall qualifier',
    swingHole: null,
    qualifier: {
      confirmed: false,
      topScore: 3,
      picks: 2,
      inside: [
        { playerId: 'p-ava', first: 'Ava' },
        { playerId: 'p-cal', first: 'Cal' },
        { playerId: 'p-ben', first: 'Ben' },
      ],
      bubble: { playerId: 'p-dee', first: 'Dee', name: 'Dee Ray', strokes: 2 },
    },
    ...over,
  });
}
