'use client';

import { useEffect, useState } from 'react';
import { getCoachHistory, type CoachHistory } from '@/app/golf/actions/crm-timeline';
import { daysAgo } from '../coaches/coach-words';
import { errorText } from '../error-text';

export interface HistoryState {
  /** Null until it loads, and null when it failed. */
  history: CoachHistory | null;
  error: string | null;
  retry: () => void;
}

/** "Never" is only said when everything was read. A part that didn't load may hold the date. */
export function lastWords(state: HistoryState, iso: string | null): string {
  if (iso) return daysAgo(iso);
  if (state.error || (state.history?.failedSources.length ?? 0) > 0) return 'Unknown';
  return state.history ? daysAgo(null) : 'Loading';
}

/** Every contact with these coaches, newest first. Bump `refreshKey` after logging something. */
export function useHistory(coachIds: readonly string[], refreshKey?: number): HistoryState {
  const ids = coachIds.join(',');
  const [history, setHistory] = useState<CoachHistory | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tries, setTries] = useState(0);

  useEffect(() => setHistory(null), [ids]);
  useEffect(() => {
    let cancelled = false;
    setError(null);
    getCoachHistory(ids.split(',').filter(Boolean)).then(
      (result) => { if (!cancelled) setHistory(result); },
      (err) => { if (!cancelled) setError(errorText(err)); },
    );
    return () => { cancelled = true; };
  }, [ids, refreshKey, tries]);

  return { history, error, retry: () => setTries((n) => n + 1) };
}
