import { clampRadius } from '../../../lib/chart-geometry';
import { TERMS } from '../../../lib/glossary';
import { SG_LEG_LABEL } from '../../../lib/sg';
import type { ChStation } from '../../../data/coachhelm-team-shape';

/** The page's `HOLE.v` and `HOLE.h` tables, as typed constants; the key names move to the app's stations (AC-HOLE-03). */
export interface HoleEllipse {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
}
export interface HoleStationPoint {
  x: number;
  y: number;
  lx: number;
  ly: number;
  a: 'start' | 'middle';
}
export interface HoleGeometry {
  w: number;
  h: number;
  path: string;
  fw: number;
  green: HoleEllipse;
  fringe: HoleEllipse;
  tee: { x: number; y: number; w: number; h: number };
  bunk: HoleEllipse[];
  flag: { x: number; y: number };
  st: Record<ChStation, HoleStationPoint>;
  coins: Record<ChStation, Array<[number, number]>>;
}

/** A station's halo: bigger with what's at stake, and held inside the hole however big the real figure is (TEAM-1). */
export function stationRadius(strokes: number | null | undefined): number {
  // AC-HOLE-04: 10 + 22 for every stroke, held at 28 so it stays inside the drawing (TEAM-1).
  return clampRadius(strokes, { min: 10, max: 28, full: 18 / 22 });
}

export const HOLE: Record<'v' | 'h', HoleGeometry> = {
  v: {
    w: 330,
    h: 400,
    path: 'M150 362 C 128 326 96 290 110 250 C 122 212 192 186 198 134 C 202 110 186 90 170 76',
    fw: 58,
    green: { cx: 172, cy: 70, rx: 66, ry: 38 },
    fringe: { cx: 172, cy: 72, rx: 80, ry: 50 },
    tee: { x: 134, y: 356, w: 32, h: 16 },
    bunk: [
      { cx: 110, cy: 100, rx: 14, ry: 8 },
      { cx: 62, cy: 236, rx: 12, ry: 7 },
    ],
    flag: { x: 170, y: 76 },
    st: {
      tee: { x: 150, y: 354, lx: 178, ly: 350, a: 'start' },
      approach: { x: 110, y: 250, lx: 146, ly: 256, a: 'start' },
      short_game: { x: 198, y: 134, lx: 234, ly: 134, a: 'start' },
      putting: { x: 170, y: 76, lx: 252, ly: 58, a: 'start' },
    },
    coins: {
      // L-030: tucked against the Approach mark (110, 250), not 80 units away at the drawing's edge.
      approach: [
        [72, 274],
        [70, 300],
        [96, 310],
      ],
      // L-030: an arc against the Putting mark's left (170, 76), clear of its largest halo (28), the flag and the bunker at
      // (110, 100), where a hollow coin read as a broken mark (TEAM-11). They stood 45 units below it, by Short game, and read
      // as stickers with no mark of their own.
      putting: [
        [128, 76],
        [134, 50],
        [136, 100],
      ],
      tee: [[200, 384], [176, 390], [224, 390]],
      short_game: [[160, 152], [136, 160], [112, 168]],
    },
  },
  h: {
    w: 760,
    h: 268,
    path: 'M70 168 C 150 180 230 198 300 184 C 380 168 470 110 552 102 C 600 98 634 106 664 120',
    fw: 74,
    green: { cx: 664, cy: 116, rx: 76, ry: 52 },
    fringe: { cx: 662, cy: 118, rx: 92, ry: 64 },
    tee: { x: 42, y: 160, w: 30, h: 16 },
    bunk: [
      { cx: 586, cy: 62, rx: 18, ry: 9 },
      { cx: 250, cy: 236, rx: 16, ry: 8 },
    ],
    flag: { x: 664, y: 120 },
    st: {
      tee: { x: 70, y: 168, lx: 70, ly: 214, a: 'middle' },
      approach: { x: 300, y: 184, lx: 300, ly: 232, a: 'middle' },
      short_game: { x: 552, y: 102, lx: 510, ly: 44, a: 'middle' },
      putting: { x: 664, y: 120, lx: 664, ly: 200, a: 'middle' },
    },
    coins: {
      approach: [
        [272, 140],
        [298, 140],
        [324, 140],
      ],
      putting: [
        [604, 152],
        [628, 166],
        [580, 152],
      ],
      tee: [[70, 128], [96, 128], [122, 128]],
      short_game: [[552, 148], [526, 148], [500, 148]],
    },
  },
};

/** A coin's ring (coachhelm-team.css `.scn circle`, stroke-width 1.5) and the clear gap kept between two rings, in drawing units. */
const COIN_RING = 1.5;
const COIN_GAP = 3;

/**
 * Where a station's first `drawn` coins stand when each is `r` in radius, in drawing units. The slots are placed by hand for a 22-unit
 * coin, 24 to 26 apart; a coin keeps its size on screen, so when the hole draws smaller than its own width it grows in the drawing
 * and the slots no longer held it: at Putting the "+2" coin covered the first coin's initials, leaving "B" beside "MR" (W9, staging,
 * 11 Nov). The slots fan out from the first one, by just enough that every two rings keep a gap, and the coins drawn are moved
 * together, never apart, so the whole group sits inside the drawing.
 */
// Only + - * / and sqrt below (exactly rounded in Node and Safari), so the server's coins match the client's: hypot differs in the last digit.
export function coinSlots(H: HoleGeometry, s: ChStation, r: number, drawn: number): Array<[number, number]> {
  const all = H.coins[s];
  const [ox, oy] = all[0] ?? [0, 0];
  let closest = Infinity;
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) closest = Math.min(closest, Math.sqrt((all[i]![0] - all[j]![0]) * (all[i]![0] - all[j]![0]) + (all[i]![1] - all[j]![1]) * (all[i]![1] - all[j]![1])));
  }
  const fan = Number.isFinite(closest) && closest > 0 ? Math.max(1, (2 * r + COIN_RING + COIN_GAP) / closest) : 1;
  const slots = all.slice(0, Math.max(0, drawn)).map(([x, y]): [number, number] => [ox + (x - ox) * fan, oy + (y - oy) * fan]);
  if (slots.length === 0) return slots;
  const edge = r + COIN_RING / 2;
  const xs = slots.map(([x]) => x);
  const ys = slots.map(([, y]) => y);
  const shift = (lo: number, hi: number, max: number) => (lo < edge ? edge - lo : hi > max - edge ? max - edge - hi : 0);
  const dx = shift(Math.min(...xs), Math.max(...xs), H.w);
  const dy = shift(Math.min(...ys), Math.max(...ys), H.h);
  return slots.map(([x, y]) => [x + dx, y + dy]);
}

/** Each part's glyph, one set across the board. */
export const STATION_GLYPH: Record<ChStation, 'tee' | 'target' | 'chip' | 'putt'> = { tee: 'tee', approach: 'target', short_game: 'chip', putting: 'putt' };

export const STATION_NAME: Record<ChStation, string> = { tee: SG_LEG_LABEL.tee, approach: SG_LEG_LABEL.approach, short_game: SG_LEG_LABEL.around, putting: SG_LEG_LABEL.putting };
// The worm's compact names (its drawing sizes to them, and the leg picker reads their first letters): `STATION_NAME` is the one full name.
export const STATION_SHORT: Record<ChStation, string> = { tee: 'Tee', approach: 'Approach', short_game: TERMS.shortGame.short, putting: 'Putting' };
