'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { errorText } from '../error-text';

export interface Loaded<T> {
  /** Undefined until the first load. Kept while a newer one runs. */
  data: T | undefined;
  /** Set when the last load failed: nothing on the card can be trusted, so the card says so. */
  error: string | null;
  loading: boolean;
  reload: () => void;
}

/** Runs `load` now and whenever it changes. Wrap it in useCallback, or it never settles. */
export function useLoad<T>(load: () => Promise<T>): Loaded<T> {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    let live = true;
    setLoading(true);
    load()
      .then((next) => { if (live) { setData(next); setError(null); } })
      .catch((err: unknown) => { if (live) setError(errorText(err)); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [load, turn]);
  const reload = useCallback(() => setTurn((n) => n + 1), []);
  return useMemo(() => ({ data, error, loading, reload }), [data, error, loading, reload]);
}
