'use client';

import { useSyncExternalStore } from 'react';

/** From here the file takes two columns: the one width for the page and for the page in waiting. */
const WIDE = '(min-width: 1180px)';

export const useWide = () =>
  useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(WIDE);
      m.addEventListener('change', cb);
      return () => m.removeEventListener('change', cb);
    },
    () => window.matchMedia(WIDE).matches,
    () => false,
  );
