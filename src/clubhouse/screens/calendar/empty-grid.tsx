'use client';

import { CalendarDays, Plus } from 'lucide-react';
import type { CSSProperties } from 'react';
import { Button } from '../../ui/Button';
import { EMPTY_COPY } from '../../ui/Notices';
import { EmptyState } from '../../ui/States';
import type { ChCalView } from './model';

const RANGE = { day: 'on this day', week: 'this week', month: 'this month', agenda: 'coming up' } as const;
const PLAN = 'Plan something for the team.';

/**
 * CH-6301: nothing on in the days on show. Over the hours (Day, Week) or as a strip over the third week (Month), and
 * nothing in it but its button takes the pointer, so a press or a drag to draw an event goes to the grid under it. The
 * List has no grid, so there it is the card in its place.
 */
export function EmptyGrid({
  view,
  at = 3,
  filtered,
  onEveryone,
  onNew,
}: {
  view: ChCalView;
  /** Week: the column it stands over, today's or Wednesday's. */
  at?: number;
  /** The coach chose some players, so others may have events. */
  filtered: boolean;
  onEveryone: () => void;
  /** Absent for a player, who can't add team events. */
  onNew?: () => void;
}) {
  const body = filtered
    ? 'Other players may have some.'
    : !onNew
      ? 'Events your coach invites you to will show up here.'
      : view === 'day' || view === 'week'
        ? 'Plan something for the team, or draw a time on the grid.'
        : PLAN;
  return (
    <div className={view === 'agenda' ? 'ch-cal-gridempty ch-cal-surface' : 'ch-cal-gridempty'} data-view={view} style={{ '--ch-cal-at': at } as CSSProperties}>
      <EmptyState
        kind={filtered ? 'filtered' : 'first-run'}
        code="CH-6301"
        icon={CalendarDays}
        title={`${EMPTY_COPY.noEvents(RANGE[view])}${filtered ? ' for these players' : ''}`}
        body={body}
        action={
          filtered ? (
            <Button data-ctl="CTL-P006-208" variant="secondary" onClick={onEveryone}>
              Show everyone
            </Button>
          ) : onNew ? (
            view === 'agenda' ? (
              <Button data-ctl="CTL-P006-179" variant="primary" leftIcon={Plus} onClick={onNew}>
                New event
              </Button>
            ) : (
              <Button data-ctl="CTL-P006-209" variant="primary" leftIcon={Plus} onClick={onNew}>
                New event
              </Button>
            )
          ) : undefined
        }
      />
    </div>
  );
}
