'use client';

import { useMemo } from 'react';
import { daysAgo } from '../coaches/coach-words';
import { buildHistory, pickHistory, summarizeHistory, totals } from './build-history';
import { HistoryList } from './HistoryList';
import { useHistory } from './use-history';

/** One coach's history inside the Inbox, which is already a card, so its rows sit straight on it. */
export function CoachHistory({ coachId, refreshKey }: { coachId: string; refreshKey?: number }) {
  const ids = useMemo(() => [coachId], [coachId]);
  const state = useHistory(ids, refreshKey);
  const items = state.history?.items;
  const entries = useMemo(() => pickHistory(buildHistory(items ?? []), 'all'), [items]);
  const summary = useMemo(() => summarizeHistory(items ?? []), [items]);
  return (
    <section aria-label="History">
      <h3 className="crm-section">History</h3>
      {items && items.length > 0 && (
        <p className="crm-card__note">{[`Last contacted ${daysAgo(summary.lastContactAt).toLowerCase()}`, totals(summary)].filter(Boolean).join('. ')}</p>
      )}
      <div className="-mx-4 mt-2">
        <HistoryList state={state} entries={entries} initialRows={8} empty="Never contacted. No email, call, reply or demo visit is on record." />
      </div>
    </section>
  );
}
