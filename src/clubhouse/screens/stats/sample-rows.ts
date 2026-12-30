import { plural } from '../../lib/plural';
import { FLOORS, floorRate, sampleState, type FloorKind } from '../../lib/stats-signal';

type SampleUnit = 'approach' | 'attempt' | 'shot' | 'chance' | 'putt' | 'missed green';

/** A rate from one lie or one distance with the shots behind it (A7), so "100%" from one shot is never drawn as a rate. */
export interface SampledRate {
  /** Null under the floor, and with no shots. */
  value: number | null;
  n: number;
  /** Between the floors: drawn as an outline, never graded. */
  early: boolean;
  /** "4 shots, needs 10": there are shots, too few to read. */
  needs: string | null;
}

export function lieRate(kind: FloorKind, value: number | null | undefined, n: number, unit: SampleUnit = 'shot'): SampledRate {
  const f = floorRate(kind, n, value ?? null);
  return { value: f.value, n, early: f.early != null, needs: f.needs ? `${lieNote(n, unit)}, needs ${FLOORS[kind].show}` : null };
}

/** The count beside a rate: "14 attempts", "1 approach". */
export function lieNote(n: number, unit: SampleUnit): string {
  return unit === 'approach' ? plural(n, 'approach', 'approaches') : plural(n, unit);
}

/**
 * What the missed greens say. Club advice only from the steady floor: one green missed short used to tell a player to take more club.
 * Between the floors the lean is named as an early read, and under them the panel says how many it needs instead.
 */
export function missAdvice(total: number, short: number, long: number): string | undefined {
  const state = sampleState('miss', total);
  if (state === 'none') return undefined;
  if (short === long) return `Misses finish short as often as long${state === 'early' ? ` so far. Early read from ${total} missed greens.` : '.'}`;
  const side = short > long ? 'short' : 'long';
  if (state === 'early') return `Most misses so far finish ${side}. Early read from ${total} missed greens.`;
  return `Most misses finish ${side}. ${side === 'short' ? 'Taking one more club is the simplest change.' : 'Clubbing down is worth a look.'}`;
}
