'use client';

import { PLAYER_HELM_HREF } from '../../../data/coachhelm-views-shape';
import { useBackTo } from '../../../lib/back-to';
import { useChPhone } from '../../../lib/use-phone';
import { PhoneTop } from '../../../shell/phone-chrome';
import { EntityHeader } from '../../../ui/Header';
import { Segmented } from '../../../ui/Segmented';
import { SkelLine, Skeleton } from '../../../ui/States';
import { TileLoading } from '../../../ui/Tile';
import { useWide } from './use-wide';
import { FeatureWaiting, FieldWaiting, FormWaiting, IntentWaiting, PlanWaiting, ReadsWaiting, StrokesWaiting, TrackWaiting } from './WaitingCards';

/**
 * The coach's file in waiting, on the loaded page's own frame: the rail, the head, the view switch (drawn but off) and the cards in
 * their order, two columns at the width the file takes them. No tap opens a sheet (06 §13). `chained`: the route's Suspense
 * draws it after `loading.tsx` in the same place, so its bars do not wait a second time.
 */
export function FileSkeleton({ first, name = first, chained = false }: { first: string | null; /** The name the bar will say, so it does not change under the coach. */ name?: string | null; chained?: boolean }) {
  const label = first ? `Loading ${first}’s file` : 'Loading this player’s file';
  const phone = useChPhone();
  const wide = useWide();
  const goBack = useBackTo(PLAYER_HELM_HREF.board);
  const lens = (
    <div className="ch-br-seg">
    <Segmented
      label={`Whose view of ${first ? `${first}’s` : 'this player’s'} file`}
      value="coach"
      onChange={() => {}}
      block={phone}
      options={[
        { value: 'coach', label: 'Coach view', disabled: true },
        { value: 'player', label: first ? `As ${first} sees it` : 'As they see it', disabled: true },
      ]}
    />
    </div>
  );
  const plan = <PlanWaiting title={first ? `${first}’s plan` : 'Plan'} coach />;
  const reads = <ReadsWaiting title="All reads" rows={4} />;
  const intent = <IntentWaiting title={first ? `Your plan for ${first}` : 'Your plan'} />;
  const track = <TrackWaiting title={first ? `${first}’s track record` : 'Track record'} />;
  return (
    // The `Loading` label is how the shell knows a page is a route's loading state (RouteFrame's arrival fade, the top bar's hidden
    // actions, the sign-in curtain's wait): a busy page without it was none of those.
    <main className={'ch-hf is-loading ' + (phone ? 'is-phone' : 'is-desk')} aria-busy="true" aria-label={label} data-skel={chained ? 'chained' : undefined} data-canopy={phone ? undefined : ''}>
      {phone && <PhoneTop back={{ label: 'CoachHelm', onBack: goBack }} title={name ?? 'CoachHelm'} />}
      <div className="dmain" aria-hidden="true" inert>
        <aside className="ch-hf-rail">
          <TileLoading title="By player" flush>
            <div className="rows">
              {Array.from({ length: 6 }, (_, i) => (
                <div className="r static" key={i}>
                  <Skeleton width={38} height={38} radius={999} />
                  <span className="r__t">
                    <SkelLine line={22} bar={13} width={`${72 - (i % 3) * 12}%`} />
                    <SkelLine line={20} bar={11} width="48%" />
                  </span>
                </div>
              ))}
            </div>
          </TileLoading>
        </aside>
        <div className="dfile">
          {/* The view switch stands where the file draws it, off, so nothing under it drops. */}
          {phone ? (
            <div className="sticky-seg">{lens}</div>
          ) : (
            <EntityHeader
              className="ch-head--home ch-hf-head"
              lead={<Skeleton width={64} height={64} radius={999} shape="solid" />}
              title={<SkelLine line={41} bar={26} width={210} />}
              meta={<SkelLine line={20} bar={12} width={240} />}
              toolbar={
                <>
                  {lens}
                  <span className="ib" />
                </>
              }
            />
          )}
          <div className="ch-hf-flow">
            {wide ? (
              <>
              <FeatureWaiting coach />
              <div className="grid2">
                <div className="col">
                  {plan}
                  <FormWaiting />
                  <StrokesWaiting team />
                </div>
                <div className="col">
                  <FieldWaiting />
                  {reads}
                  {intent}
                  {track}
                </div>
              </div>
              </>
            ) : (
              <>
                <FeatureWaiting coach />
                {plan}
                {reads}
                <FieldWaiting />
                <FormWaiting />
                <StrokesWaiting team />
                {intent}
                {track}
              </>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
