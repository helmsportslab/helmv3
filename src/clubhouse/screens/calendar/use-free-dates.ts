'use client';

import { useEffect, useState } from 'react';
import { checkFreeDates } from '../../data/free-dates';
import { chReport } from '../../lib/track';
import type { ChFreeCheck } from './free-check';

/** Long enough that dragging a time or tapping through invitees asks once, not once a step. */
const WAIT = 500;

/**
 * The invite check for dates the calendar has not loaded (CAL-C09). An answer belongs to the exact question asked, so a
 * changed time or invite list never shows the last one's result; a date the server left out counts as not checked.
 */
export function useFreeDates(dates: readonly string[], invited: readonly string[], win: [number, number], ignoreId?: string, check: typeof checkFreeDates = checkFreeDates) {
  const key = dates.length ? JSON.stringify([dates, invited, win, ignoreId ?? null]) : '';
  const [got, setGot] = useState<{ key: string; checks: ChFreeCheck[] } | null>(null);
  useEffect(() => {
    if (!key) return;
    let live = true;
    const t = setTimeout(async () => {
      const [d, i, w, ignore] = JSON.parse(key) as [string[], string[], [number, number], string | null];
      let checks: ChFreeCheck[] = [];
      try {
        checks = await check({ dates: d, invited: i, win: w, ...(ignore ? { ignoreId: ignore } : {}) });
      } catch (err) {
        chReport(err, { surface: 'calendar.freeDates', severity: 'low' });
      }
      if (live) setGot({ key, checks });
    }, WAIT);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [key, check]);
  const answer = key && got?.key === key ? got.checks : null;
  return { checks: answer ?? [], pending: !!key && !answer, failed: !!answer && answer.length < dates.length };
}
