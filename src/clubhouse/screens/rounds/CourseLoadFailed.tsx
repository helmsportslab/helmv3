'use client';

import { useRef } from 'react';
import { useBackTo } from '../../lib/back-to';
import { PhoneTop } from '../../shell/phone-chrome';
import { EmptyState } from '../../ui/States';
import { RoundsBarTitle, RoundsHead } from './frame/RoundsHead';

const BACK = '/golf/dashboard/rounds';

/**
 * CH-11421: the course history didn't load. The page keeps its masthead and its way back (I-19). The block's own
 * Try again asks the server again, and offline it says so.
 */
export function CourseLoadFailed() {
  const onBack = useBackTo(BACK);
  const head = useRef<HTMLElement>(null);
  return (
    <main className="ch-ch" data-canopy="" aria-labelledby="ch-ch-title">
      <PhoneTop heading={false} title={<RoundsBarTitle rest="Course" title="Course history" head={head} />} back={{ label: 'Rounds', onBack }} />
      <RoundsHead titleId="ch-ch-title" headRef={head} layout="wide" title="Course history" back={{ label: 'Rounds', href: BACK, onBack }} />
      <EmptyState size="page" tone="danger" code="CH-11421" title="Your history here didn’t load" body="Nothing you saved is lost. Try again." />
    </main>
  );
}
