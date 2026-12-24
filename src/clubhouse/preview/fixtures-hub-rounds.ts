import type { ChGreensStrip, ChHubRound, ChHubRounds } from '../data/hub-rounds-shape';
import { teeColorFor } from '../data/rounds-shape';

/**
 * Team Hub's Recent rounds sample data (RD-003): Varsity's season so far, as `loadHubRounds` would return it. The coach's board
 * is the team's 14 rounds, the player's (Theo) are his own three. A strip is a string, one letter a hole: h green hit, m miss,
 * - no GIR recorded.
 */

const NAMES: Record<string, string> = {
  theo: 'Theo Marchetti',
  sofia: 'Sofia Alvarez',
  ava: 'Ava Lindqvist',
  jonah: 'Jonah Okafor',
  eli: 'Eli Brandt',
  priya: 'Priya Natarajan',
};

const strip = (s: string): ChGreensStrip => [...s].map((c) => (c === 'h' ? true : c === 'm' ? false : null));

/** [id, player, date, course, tees, score, to par, strip (null = posted as a total), putts, strokes gained] */
type Raw = [string, string, string, string, string, number, number, string | null, number | null, number | null];

const FINLEY = 'Finley GC';
const PINE = 'Pine Needles';
const GREENVILLE = 'Greenville CC';

/** Newest first. */
const RAW: Raw[] = [
  ['hr14', 'jonah', '2026-10-13', FINLEY, 'Blue', 74, 2, 'hhmhhhmhhhhmhhhhmh', 31, -0.8],
  ['hr13', 'sofia', '2026-10-12', FINLEY, 'Blue', 69, -3, 'hhhhmhhhhhmhhhhhhm', 28, 2.4],
  ['hr12', 'theo', '2026-10-11', PINE, 'White', 71, 0, 'hmhhhhmhhhhmhhhhmh', 29, 0.6],
  ['hr11', 'priya', '2026-10-10', FINLEY, 'White', 76, 4, 'mhmhhmmhhmhhmhhmmh', 32, -2.1],
  ['hr10', 'eli', '2026-10-09', FINLEY, 'Blue', 73, 1, 'hhmhmhhhmhhhmhhhhm', 30, -0.2],
  ['hr9', 'ava', '2026-10-07', GREENVILLE, 'Blue', 70, -2, 'hhhhhmhhhhhhmhhhhh', 28, 1.9],
  ['hr8', 'theo', '2026-10-05', FINLEY, 'Blue', 72, 0, 'hmhhhh-hhhmhhhhmhh', 30, 0.1],
  ['hr7', 'sofia', '2026-10-03', PINE, 'White', 71, 0, 'hhmhhhhhmhhhhmhhhm', 29, 0.9],
  ['hr6', 'jonah', '2026-10-01', FINLEY, 'Blue', 77, 5, 'mmhhmhhmhhmhmhhmhh', 33, -3.0],
  ['hr5', 'priya', '2026-09-28', FINLEY, 'White', 75, 3, null, null, null],
  ['hr4', 'eli', '2026-09-26', GREENVILLE, 'Blue', 74, 2, 'hmhhmhhhmhmhhhhmhh', 31, -0.9],
  ['hr3', 'ava', '2026-09-23', FINLEY, 'Blue', 71, -1, 'hhhmhhhhhmhhhhhmhh', 29, 1.2],
  ['hr2', 'theo', '2026-09-20', PINE, 'White', 73, 2, 'hmmhhhhmhhhmhhhhmh', 31, -0.5],
  ['hr1', 'jonah', '2026-09-17', FINLEY, 'Blue', 75, 3, null, null, null],
];

/** Greens hit and possible from a strip: a hole with no GIR recorded is not a green possible. */
const greensOf = (s: ChGreensStrip) => ({ hit: s.filter((g) => g === true).length, of: s.filter((g) => g != null).length });

function build(raw: readonly Raw[]): ChHubRound[] {
  const posted = new Map<string, number>();
  for (const r of raw) posted.set(r[1], (posted.get(r[1]) ?? 0) + 1);
  return raw.map(([id, playerId, date, course, tee, score, toPar, holes, putts, sg]) => {
    const greensStrip = holes ? strip(holes) : null;
    return {
      id,
      playerId,
      player: NAMES[playerId] ?? 'Player',
      date,
      course,
      tee: `${tee} tees`,
      teeColor: teeColorFor(tee),
      holes: 18,
      score,
      toPar,
      greensStrip,
      greens: greensStrip ? greensOf(greensStrip) : null,
      putts,
      sg,
      posted: posted.get(playerId) ?? 1,
    };
  });
}

/** The team's 14 rounds this season. */
export const HUB_ROUNDS_COACH: ChHubRounds = { rows: build(RAW), total: RAW.length, error: false };

/** Theo's own three (his posted count is the three, as the head line says). */
export const HUB_ROUNDS_PLAYER: ChHubRounds = { rows: build(RAW.filter((r) => r[1] === 'theo')), total: 3, error: false };

/** One round, so the tile has no peeking slips and the head line says "1 round". */
export const HUB_ROUNDS_ONE: ChHubRounds = { rows: build(RAW.slice(0, 1)), total: 1, error: false };

export const HUB_ROUNDS_EMPTY: ChHubRounds = { rows: [], total: 0, error: false };

/** The read failed: no rows, flagged. */
export const HUB_ROUNDS_FAILED_SAMPLE: ChHubRounds = { rows: [], total: 0, error: true };

/**
 * Twenty-five posted, twenty shown ("5 more in Team rounds"), the names and courses at their limits (40-character names, a
 * 60-character course) so the slip's wrapping is seen at its worst.
 */
/** 60 characters and 39: one word with no break, the case that overflows. */
export const HUB_LONG_COURSE = 'The Preserve at Pine Needles Golf Club and Resort, Southern'.slice(0, 60);
export const HUB_LONG_NAME = 'Alexandria Montgomery-Featherstonehaugh';
export const HUB_ROUNDS_LONG: ChHubRounds = (() => {
  const rows = Array.from({ length: 20 }, (_, i) => {
    const base = build(RAW)[i % RAW.length]!;
    const d = new Date(Date.UTC(2026, 9, 13 - i * 2));
    return { ...base, id: `hl${i}`, date: d.toISOString().slice(0, 10), course: HUB_LONG_COURSE, player: i % 2 ? HUB_LONG_NAME : base.player, posted: 1 + (i % 7) };
  });
  return { rows, total: 25, error: false };
})();
