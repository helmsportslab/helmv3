'use client';

import { useEffect, useState } from 'react';
import { getCoachHistory, type CoachHistory } from '@/app/golf/actions/crm-timeline';
import { errorText } from '../error-text';

export interface HistoryState {
  /** Null until it loads, and null when it failed. */
  history: CoachHistory | null;
  error: string | null;
  retry: () => void;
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
