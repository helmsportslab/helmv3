'use client';

import { useRouter } from 'next/navigation';
import { useChPhone } from '../../lib/use-phone';
import { PhoneTop } from '../../shell/phone-chrome';
import { LargeTitle } from '../../ui/LargeTitle';
import { EmptyState } from '../../ui/States';

const HOME = '/golf/dashboard/practice';

/**
 * A Practice page whose read failed keeps the page's own top (CH-C42): Practice home its title and the bell, a page pushed
 * from it its name and the way back. The failure used to stand alone, under a bar that named nothing. The danger EmptyState
 * brings PageRetry, so there is no action here.
 */
export function PracticeFailed({ what, body, className = 'ch-page' }: { what: string; body: string; className?: string }) {
  const phone = useChPhone();
  const router = useRouter();
  const drill = what === 'This drill';
  // A plan or a drill is a pushed page, whose bar is its heading on a phone; the rest carry the large title, and all but Insights are the section's roots.
  const pushed = drill || what === 'This plan';
  const root = !pushed && what !== 'Insights';
  const title = drill ? 'Drill' : pushed ? 'Plan' : what;
  const back = drill ? { label: 'Drills', onBack: () => router.push(`${HOME}/drills`) } : { label: 'Practice', onBack: () => router.push(HOME) };
  return (
    <main className={className + (phone ? ' is-phone' : '')} data-ch="practice" aria-labelledby={phone && pushed ? undefined : 'ch-prc-title'}>
      {phone && (root ? <PhoneTop start heading={false} title={title} /> : <PhoneTop heading={pushed} title={title} back={back} />)}
      {!(phone && pushed) && (
        <header className="ch-prc-h">
          <LargeTitle id="ch-prc-title">{title}</LargeTitle>
        </header>
      )}
      <EmptyState size="page" tone="danger" title={`${what} didn’t load`} body={body} />
    </main>
  );
}
