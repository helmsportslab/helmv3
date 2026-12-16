import { createContext, useContext } from 'react';

/**
 * True where the answer's own provenance line already says the sample ("9 rounds · Sep 1 to Nov 30 · computed Dec 10"), so a
 * block's head does not say "9 rounds each" a second time on the same card. Outside a composition (a bare block) it is false and
 * the head keeps its sample.
 */
export const SampleSaid = createContext(false);

export const useSampleSaid = (): boolean => useContext(SampleSaid);
