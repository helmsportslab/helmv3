'use client';

import { Plane } from 'lucide-react';
import { Icon } from '../../ui/Icon';
import { LedgerList, LedgerRow } from '../../ui/Ledger';
import { TourCard } from './parts';
import type { ChTourTrip } from './types';

/** The event's trip (TRN-C19): one row that opens it in Team Hub's Travel, for the coach and the player alike. */
export function TripSection({ trip, className }: { trip: ChTourTrip; className?: string }) {
  return (
    <TourCard id="ch-tour-trip" title="Travel">
      <LedgerList label="The trip" className={'ch-tour-marked' + (className ? ` ${className}` : '')}>
        <LedgerRow
          data-ctl="CTL-P016-164"
          href={`/golf/dashboard/team-hub?tab=travel&trip=${encodeURIComponent(trip.id)}`}
          lead={<Icon icon={Plane} size={18} />}
          title={trip.title}
          meta={[trip.dates, trip.place].filter(Boolean).join(' · ') || 'Open the itinerary'}
        />
      </LedgerList>
    </TourCard>
  );
}
