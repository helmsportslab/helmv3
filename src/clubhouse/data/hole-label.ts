/**
 * The number to print for a saved hole. Saved numbers never change: keys, links, lookups and saves keep them.
 *
 * A nine played on the back is saved as holes 1 to 9. `nineStart` is 1 everywhere for now; the job that corrects those rounds
 * passes 10. It is not a round's `startHole`, which is where an 18-hole round teed off.
 */
export const holeLabel = (n: number, nineStart: 1 | 10 = 1): number => n > 9 ? n : n + nineStart - 1;
