import type { PlanArea, PlanBlock } from '@/lib/coachhelm/v3/practice-plan/model';
import { statedArea } from '../../data/practice-insights-shape';
import type { PathKind } from './PathBar';
import { AREA_WORDS } from './starters';

/** What a template's card draws from its body: no clock yet, so a block starts a length into the session ("0:20"). */
export function clockOffsets(blocks: ReadonlyArray<Pick<PlanBlock, 'len'>>): string[] {
  let at = 0;
  return blocks.map((b) => {
    const words = `${Math.floor(at / 60)}:${String(at % 60).padStart(2, '0')}`;
    at += b.len;
    return words;
  });
}

export const pathKind = (kind: PlanBlock['kind']): PathKind => (kind === 'stations' ? 'group' : kind);

/** A place that is for one part of the game. The range is for several, so it says nothing. */
const PLACE_AREA: Record<string, PlanArea> = { 'putting green': 'putting', 'short game area': 'short_game', bunker: 'bunker', 'practice bunker': 'bunker' };
const AREAS = Object.keys(AREA_WORDS) as PlanArea[];
const areaOfPlace = (place: string): PlanArea | null => PLACE_AREA[place.trim().toLowerCase()] ?? null;

/** A template has no drills read with it, so a block's mark is the area written on it, else the one its place is for, else the one it is named for ("Tee" on the range). */
export function templateArea(b: PlanBlock): PlanArea | null {
  return statedArea(b) ?? ('place' in b && typeof b.place === 'string' ? areaOfPlace(b.place) : null) ?? (AREAS.find((x) => AREA_WORDS[x] === b.title.trim()) ?? null);
}

/** A template's card lists its first blocks, then says how many more. */
export const GLANCE_BLOCKS = 4;
