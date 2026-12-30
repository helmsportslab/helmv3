'use client';

import { TourLoading, useTourPhone, type ChTourView } from './parts';
import { TourBars } from './TourBars';

/** The routes whose loading.tsx names its own view; the event's other pages open on the desk's. */
export type TournamentsLoadingView = Extract<ChTourView, 'home' | 'desk' | 'form' | 'lineup' | 'live' | 'compare' | 'history' | 'links'>;

/** The class each screen gives its own loading state, so the route's fallback is the same page (GAP-S-15). */
const CLASS: Partial<Record<TournamentsLoadingView, string>> = {
  home: 'ch-tour-home',
  desk: 'ch-tour-desk',
  form: 'ch-tour-lu-form',
  lineup: 'ch-tour-lu',
  live: 'ch-tour-live',
  compare: 'ch-tour-cmp',
  history: 'ch-tour-rev-hist',
  links: 'ch-tour-rev',
};

/**
 * The Tournaments routes' Suspense fallback (each segment's loading.tsx): the page's loading state (CH-16401) at the
 * head's geometry, in the boxes of the view the route opens (GAP-S-15). Tournaments has no Fairway page, so there is no
 * other frame to fall back to.
 */
export function TournamentsLoading({ title, view = 'home' }: { title: string; view?: TournamentsLoadingView }) {
  const phone = useTourPhone();
  return (
    <TourLoading view={view} phone={phone} title={title} className={CLASS[view]}>
      <TourBars view={view} phone={phone} editing={title === 'Edit event'} />
    </TourLoading>
  );
}
