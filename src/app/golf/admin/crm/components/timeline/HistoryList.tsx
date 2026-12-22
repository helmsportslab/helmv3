'use client';

import { useState, type ReactNode } from 'react';
import { format } from 'date-fns';
import { SkeletonList } from '@/components/fairway';
import { Button } from '@/components/ui/button';
import type { TimelineItem as Item } from '../../types/foundations';
import { CRM_SECONDARY_ACTION_CLASS } from '../../page-contracts';
import { monthsOf, type HistoryEntry } from './build-history';
import { TimelineItem } from './TimelineItem';
import type { HistoryState } from './use-history';
import { CrmNotice } from '../shell/CrmNotice';

/** The rows of a history, inside a card. A part that failed to load is named, so a gap never reads as "never contacted". */
export function HistoryList({ state, entries, names, empty, initialRows = 10, actionFor }: {
  state: HistoryState;
  entries: readonly HistoryEntry[];
  /** Set for a whole school: each row then says which coach it was with. */
  names?: ReadonlyMap<string, string>;
  empty: string;
  initialRows?: number;
  actionFor?: (item: Item) => ReactNode;
}) {
  const [all, setAll] = useState(false);
  const { history, error, retry } = state;
  const tryAgain = <Button variant="ghost" onClick={retry} className={CRM_SECONDARY_ACTION_CLASS}>Try again</Button>;

  if (error) {
    return <div className="px-4 pb-4"><CrmNotice tone="danger" title="Couldn’t load the history" action={tryAgain}>{error}</CrmNotice></div>;
  }
  if (!history) return <div className="px-4 pb-4"><SkeletonList rows={3} label="Loading the history" /></div>;

  const shown = all ? entries : entries.slice(0, initialRows);
  const months = monthsOf(shown, (at) => format(at, 'MMMM yyyy'));
  return (
    <>
      {history.failedSources.length > 0 && (
        <div className="px-4 pb-3">
          <CrmNotice tone="warning" title="Part of this history is missing" action={tryAgain}>
            Couldn&rsquo;t load {history.failedSources.join(', ')}.
          </CrmNotice>
        </div>
      )}
      {entries.length === 0 && history.failedSources.length === 0 && <p className="crm-card__empty">{empty}</p>}
      {entries.length > 0 && (
        <ul className="crm-timeline">
          {shown.map(({ item, outcome, led }, i) => (
            <TimelineItem key={item.id} item={item} outcome={outcome} led={led} month={months[i]} who={item.coach_id ? names?.get(item.coach_id) : undefined} action={actionFor?.(item)} />
          ))}
        </ul>
      )}
      {entries.length > initialRows && (
        <Button variant="ghost" aria-expanded={all} onClick={() => setAll((v) => !v)} className="crm-more">
          {all ? 'Show fewer' : `Show all ${entries.length}`}
        </Button>
      )}
    </>
  );
}
