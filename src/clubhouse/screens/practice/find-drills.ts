import type { PlanArea } from '@/lib/coachhelm/v3/practice-plan/model';
import type { ChDrillDetail } from '../../data/practice-library-shape';

/** Finding a drill (PRAC-C38): the words, the area, how long it runs, and whether it takes a score. */
export type DrillLength = 'any' | 'short' | 'mid' | 'long';
export const DRILL_LENGTHS: ReadonlyArray<{ value: DrillLength; label: string }> = [
  { value: 'any', label: 'Any length' },
  { value: 'short', label: '15 min or less' },
  { value: 'mid', label: '16 to 30 min' },
  { value: 'long', label: 'Over 30 min' },
];
export interface DrillFind {
  q: string;
  area: PlanArea | 'all';
  length: DrillLength;
  scored: boolean;
}

const fits = (minutes: number | null, length: DrillLength): boolean => {
  if (length === 'any') return true;
  if (minutes == null) return false;
  if (length === 'short') return minutes <= 15;
  return length === 'mid' ? minutes > 15 && minutes <= 30 : minutes > 30;
};

/** 0 when the name has the words, 1 when its set-up, area or tags do, null when nothing does. */
const rank = (d: ChDrillDetail, words: string): 0 | 1 | null => {
  if (!words || d.name.toLowerCase().includes(words)) return 0;
  return [d.setup, d.areaLabel, ...d.tags].some((t) => t.toLowerCase().includes(words)) ? 1 : null;
};

/** The drills that fit, in the list's own order, the ones named for the words first. */
export function findDrills(list: readonly ChDrillDetail[], { q, area, length, scored }: DrillFind): ChDrillDetail[] {
  const words = q.trim().toLowerCase();
  const kept = list.flatMap((d) => {
    if ((area !== 'all' && d.area !== area) || !fits(d.minutes, length) || (scored && !d.scored)) return [];
    const at = rank(d, words);
    return at === null ? [] : [{ d, at }];
  });
  return [...kept.filter((k) => k.at === 0), ...kept.filter((k) => k.at === 1)].map((k) => k.d);
}
