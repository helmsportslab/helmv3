'use client';

import { CalendarDays, Plus } from 'lucide-react';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/States';
import { CalendarPageHead } from './CalendarNoTeam';
import { EMPTY_COPY } from '../../ui/Notices';

/**
 * CH-6309 (D-71): the team has never scheduled anything, so the whole page is
 * the v2 first-run empty under the page's framed head, with New event (the
 * verb everywhere else) as its one action (the editor). Once anything exists,
 * an empty range keeps CH-6301 in the grid.
 */
export function CalendarFirstRun({ onNew }: { onNew: () => void }) {
  return (
    <main className="ch-cal ch-cal--page" aria-labelledby="ch-cal-page-title" data-canopy="">
      <CalendarPageHead />
      <div className="ch-cal-surface ch-cal-page">
        <EmptyState
          size="page"
          code="CH-6309"
          icon={CalendarDays}
          title={EMPTY_COPY.noEvents('yet')}
          body="Add practices, qualifiers and trips. Players see them on their calendar, and accept when you ask them to."
          action={
            <Button data-ctl="CTL-P006-017" variant="primary" leftIcon={Plus} onClick={onNew}>
              New event
            </Button>
          }
        />
      </div>
    </main>
  );
}
