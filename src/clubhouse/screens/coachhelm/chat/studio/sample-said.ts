import { createContext, useContext } from 'react';

/**
 * The sample the answer's own provenance line already says ("9 rounds", from "9 rounds · Sep 1 to Nov 30 · computed Dec 10"), or
 * null where there is no such line (a bare block). A block drops its own "9 rounds each" only when it is that same sample: a
 * composition can mix samples (a headline over 20 rounds, a ranking whose rows each cover 9), and the footer names
 * the largest, or both ends where players side by side differ ("6 to 8 rounds each").
 */
export const SampleSaid = createContext<string | null>(null);

export const useSampleSaid = (): string | null => useContext(SampleSaid);

/** The sample words a provenance line opens with, or null when it opens with something else. */
export const sampleOfProvenance = (line: string | null): string | null => {
  const first = line?.split(' · ')[0]?.trim() ?? '';
  return /^\d/.test(first) ? first : null;
};
