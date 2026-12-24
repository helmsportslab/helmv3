'use client';

import { useRouter } from 'next/navigation';
import { PLAYER_HELM_HREF } from '../../../data/coachhelm-views-shape';
import { useChPhone } from '../../../lib/use-phone';
import { PhoneTop } from '../../../shell/phone-chrome';
import { Segmented } from '../../../ui/Segmented';

const Lines = () => (
  <div className="sk">
    <i className="ch-skel" style={{ width: '82%' }} />
    <i className="ch-skel" style={{ width: '64%' }} />
    <i className="ch-skel" style={{ width: '74%' }} />
  </div>
);

const Card = ({ title }: { title: string }) => (
  <section className="card" aria-busy="true">
    <div className="card__h">
      <h4>{title}</h4>
    </div>
    <Lines />
  </section>
);

/**
 * Each card keeps its head; the lens control is drawn but off; no tap opens a sheet (06 §13). `chained`: the route's Suspense
 * draws it after `loading.tsx` in the same place, so its bars do not wait a second time.
 */
export function FileSkeleton({ first, chained = false }: { first: string | null; chained?: boolean }) {
  const who = first ?? 'This player';
  const label = first ? `Loading ${first}’s file` : 'Loading this player’s file';
  const phone = useChPhone();
  const router = useRouter();
  return (
    // The `Loading` label is how the shell knows a page is a route's loading state (RouteFrame's arrival fade, the top bar's hidden
    // actions, the sign-in curtain's wait): a busy page without it was none of those.
    <main className={'ch-hf is-loading ' + (phone ? 'is-phone' : 'is-desk')} aria-busy="true" aria-label={label} data-skel={chained ? 'chained' : undefined}>
      {/* The phone's back bar and view switch stand where the file draws them, so the feature card does not drop. */}
      {phone && (
        <>
          <PhoneTop back={{ label: 'CoachHelm', onBack: () => (window.history.length > 1 ? router.back() : router.push(PLAYER_HELM_HREF.board)) }} title={first ?? 'CoachHelm'} />
          <div className="sticky-seg">
            <Segmented
              label={`Whose view of ${first ? `${first}’s` : 'this player’s'} file`}
              value="coach"
              onChange={() => {}}
              block
              options={[
                { value: 'coach', label: 'Coach view', disabled: true },
                { value: 'player', label: first ? `As ${first} sees it` : 'As they see it', disabled: true },
              ]}
            />
          </div>
        </>
      )}
      <div className="ch-hf-flow">
        <section className="feat" aria-busy="true">
          <div className="sk">
            <i className="ch-skel t" style={{ width: '44%' }} />
            <i className="ch-skel t" style={{ width: '70%' }} />
            <i className="ch-skel" style={{ width: '92%' }} />
            <i className="ch-skel" style={{ width: '70%' }} />
          </div>
        </section>
        <Card title={first ? `${who}’s plan` : 'Plan'} />
        <Card title="Last round in context" />
        <Card title="All reads" />
        <Card title="Where the strokes go" />
      </div>
    </main>
  );
}
