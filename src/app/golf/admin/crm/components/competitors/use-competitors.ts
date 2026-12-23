'use client';

import { useCallback, useMemo } from 'react';
import { getCompetitors } from '@/app/golf/actions/crm-competitors';
import { indexCompetitors, type CompetitorIndex, type Competitors } from '@/lib/crm/competitors';
import { useLoad, type Loaded } from '../results/use-load';

/** The products and what schools use, loaded once for the whole CRM. `index` is null until it is in. */
export interface CompetitorState extends Loaded<Competitors> {
  index: CompetitorIndex | null;
}

export function useCompetitors(): CompetitorState {
  const loaded = useLoad(useCallback(() => getCompetitors(), []));
  const index = useMemo(() => (loaded.data ? indexCompetitors(loaded.data) : null), [loaded.data]);
  return useMemo(() => ({ ...loaded, index }), [loaded, index]);
}
