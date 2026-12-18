/**
 * How a card whose read failed draws: on its own with the full error body (`loud`, exactly one card failed), or as a quiet
 * "Didn’t load" line under its title while the page's banner carries Try again (`quiet`, two or more failed; I-4, call C-7).
 * False: the card's read answered.
 */
export type Fail = false | 'loud' | 'quiet';

/** Each failed card's mode from how many failed on the page. */
export const failMode = (failed: boolean, count: number): Fail => (!failed ? false : count > 1 ? 'quiet' : 'loud');
