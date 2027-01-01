/** The spot card's one ruler, shared with the player panel's four parts. */
const LOSS_SCALE = 1.3;
const GAIN_SCALE = 0.25;

/** How much of its own side of Tour a bar fills. The side is as wide as its largest figure on the card's one ruler (`zeroAt`). */
export const barScale = (v: number, lossScale = LOSS_SCALE, gainScale = GAIN_SCALE): number => (v < 0 ? Math.min(Math.abs(v) / lossScale, 1) : Math.min(v / gainScale, 1));

/**
 * The strokes the track has to hold on each side of Tour: the card's largest loss and gain, team average included, never less than
 * the design's 1.30 and 0.25. With a fixed 1.30, a real team at −2.0 to −4.4 drew every bar the same length (owner's preview, 11 Nov 2026).
 */
export function spotScales(values: number[]): { loss: number; gain: number } {
  return { loss: Math.max(LOSS_SCALE, ...values.map((v) => -v)), gain: Math.max(GAIN_SCALE, ...values) };
}

/**
 * Where Tour sits along the track, in percent. One stroke is one length on both sides (CH-C44): the line stands where the largest
 * loss and the largest gain both fit, as the roster's fingerprints do. At the design's 1.30 and 0.25 that is its 84% (AC-SPOT-03).
 */
export const zeroAt = (scales: { loss: number; gain: number }): number => (100 * scales.loss) / (scales.loss + scales.gain);
