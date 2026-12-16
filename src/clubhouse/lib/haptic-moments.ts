import type { ChHaptic } from './haptics';

/**
 * Which kind a moment plays, chosen from what the moment is (no runtime of its own, so a screen's test that mocks
 * lib/haptics still renders). Haptics never judge a bad moment; only a better-than-usual one gets its bright tap.
 */

/** The holing putt's signature: `holedUnder` for a hole finished under par (a birdie or better), else `holed`. */
export function holedHaptic(score: number, par: number | null | undefined): ChHaptic {
  return typeof par === 'number' && par > 0 && score > 0 && score < par ? 'holedUnder' : 'holed';
}
