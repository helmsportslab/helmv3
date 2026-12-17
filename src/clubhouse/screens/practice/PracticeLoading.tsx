'use client';

import { useRouter } from 'next/navigation';
import { useChPhone } from '../../lib/use-phone';
import { useClubhouseRole, useInClubhouse } from '../../shell/context';
import { DeskTop, PhoneTop } from '../../shell/phone-chrome';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { Ellipsis, Plus } from 'lucide-react';
import { SkelRows } from '../../ui/States';
import { LIBRARY_HEAD, BuilderSkeleton, PlayerPracticeHomeSkeleton, PlayerPracticePlanSkeleton, PracticeDrillSkeleton, PracticeHomeSkeleton, PracticeLibrarySkeleton, PracticePlanSkeleton, PrintStudioSkeleton } from './PracticeSkeletons';
import { LegacyBuilderSkeleton } from './LegacyBuilderSkeleton';

/**
 * A Practice route in waiting, as the page that is coming is shaped: the coach's or the player's (the shell's role is read from
 * context, so this is a client component). Outside the Clubhouse shell the page is on its way to a redirect (practice-gate), and
 * the plain rows it always drew stand in.
 */
export function PracticeLoading({ page }: { page: 'home' | 'drills' | 'groups' | 'templates' | 'plan' | 'drill' | 'builder' | 'builder-legacy' | 'print' }) {
  const inClubhouse = useInClubhouse();
  const player = useClubhouseRole() === 'player';
  const phone = useChPhone();
  const router = useRouter();
  if (!inClubhouse) return <SkelRows rows={8} />;
  if (page === 'drill') {
    // The drill's bar is the loaded page's (LibraryPages DrillPage), so the push shows it from its first frame (MAC-04).
    return (
      <>
        {phone && <PhoneTop title="Drill" back={{ label: 'Drills', onBack: () => router.push('/golf/dashboard/practice/drills') }} />}
        <PracticeDrillSkeleton />
      </>
    );
  }
  // The builder and the print studio, the coach's pages: the builder's Mac and phone are different pages, so it takes the
  // width; the studio's columns fold in CSS. The builder's own bars stand through the wait: Back, and a Publish that waits.
  // Today's step builder, while clubhouse_practice_call_sheet is off: its skeleton as it was on main.
  if (page === 'builder-legacy') return <LegacyBuilderSkeleton phone={phone} />;
  if (page === 'builder') {
    const publish = (
      <span className="ch-prb-pub">
        <Button data-ctl="CTL-P017-174" variant="primary" size="sm" disabled>
          Publish
        </Button>
      </span>
    );
    return (
      <>
        {phone ? (
          <PhoneTop
            lead
            back={{ label: 'Practice', ariaLabel: 'Back to Practice', onBack: () => router.push('/golf/dashboard/practice') }}
            title={null}
            action={
              <>
                {/* More stands in its well through the wait, as the loaded bar has it (A_p_loading); it opens nothing yet. */}
                <span className="ch-pbar__icon ch-prb-more" aria-hidden="true">
                  <Icon icon={Ellipsis} size={20} />
                </span>
                {publish}
              </>
            }
          />
        ) : (
          <DeskTop>{publish}</DeskTop>
        )}
        <BuilderSkeleton phone={phone} />
      </>
    );
  }
  if (page === 'print') return <PrintStudioSkeleton />;
  if (page === 'home') return player ? <PlayerPracticeHomeSkeleton /> : <PracticeHomeSkeleton />;
  if (page === 'plan') return player ? <PlayerPracticePlanSkeleton /> : <PracticePlanSkeleton />;
  // The library tabs keep their bar: the title and the tab's key stand through a switch (LibraryHead draws the same).
  const head = LIBRARY_HEAD[page];
  return (
    <>
      {phone && <PhoneTop start heading={false} title={head.title} action={head.action ? <span className="ch-pbar__icon" aria-hidden="true">
              <Icon icon={Plus} size={20} />
            </span> : undefined} />}
      <PracticeLibrarySkeleton tab={page} />
    </>
  );
}
