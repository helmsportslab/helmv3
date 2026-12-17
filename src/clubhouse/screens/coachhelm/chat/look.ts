'use client';

import { createContext, useContext } from 'react';

/** Ask's look. `a` is option A (docs/clubhouse/coachhelm-ask), behind `clubhouse_coachhelm_ask_v2`; unset is today's look. */
export type ChAskLook = 'a';

/** The look the Ask that holds this part is drawn in, for the parts deep in the thread whose behaviour (not only style) differs. */
export const AskLook = createContext<ChAskLook | undefined>(undefined);

export const useAskLook = (): ChAskLook | undefined => useContext(AskLook);
