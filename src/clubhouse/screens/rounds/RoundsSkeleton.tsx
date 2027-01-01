'use client';

import { Download, Plus } from 'lucide-react';
import { useRef } from 'react';
import { useChPhone } from '../../lib/use-phone';
import { PhoneTop } from '../../shell/phone-chrome';
import { Button, IconButton } from '../../ui/Button';
import { SearchField } from '../../ui/SearchField';
import { Segmented } from '../../ui/Segmented';
import { Skeleton } from '../../ui/States';
import '../../styles/rounds.css';
import '../../styles/rounds-recover.css';
import '../../styles/rounds-track.css';
import { RoundsBarTitle, RoundsHead } from './frame/RoundsHead';
import { rebuiltHref } from '../../shell/nav';
import { groupSeen, openRoundSeen, RoundsTableHead } from './parts';
import { PartsSkeleton, storySeen, StorySkeleton } from './SeasonStory';

export { CourseHistorySkeleton } from './CourseHistorySkeleton';
export { RoundReviewSkeleton } from './RoundReviewSkeleton';

const bar = (w: number | string, h: number, r?: string) => ({ width: w, height: h, borderRadius: r }) as const;

/** The panel of a round in progress: the course, how far it is, the holes, then Continue and who can watch. */
function PanelBars() {
  return (
    <div className="ch-rd-sk-unf" aria-hidden="true">
      <i style={bar(96, 16)} />
      <i style={bar(148, 12)} />
      <div className="ch-rd-strip">
        {Array.from({ length: 18 }, (_, i) => (
          <i key={i} />
        ))}
      </div>
      <span className="ch-rd-sk-keys">
        <i style={bar(168, 40, 'var(--ch-radius-md)')} />
        <i style={bar(96, 12)} />
      </span>
    </div>
  );
}

/** Nine bars where the season's rounds will hang, at heights that say nothing about them. */
const CHART_BARS = [30, 18, 40, 24, 34, 14, 28, 20, 36];
const ROW_BARS = [
  [112, 64],
  [128, 84],
  [104, 58],
  [136, 72],
  [96, 90],
  [120, 66],
];

/**
 * Route loading for the player's Rounds (CH-11401; approved design A): the page's own boxes, with bars where words and
 * numbers land. The title, New round, the search, the switch and the table's head are the real ones, so nothing moves or
 * changes as the page arrives. `idle` is the page with no round in progress; left out, it is the way the page last stood.
 */
export function RoundsSkeleton({ idle = !openRoundSeen.current }: { idle?: boolean } = {}) {
  const phone = useChPhone();
  const headRef = useRef<HTMLElement>(null);
  const newHref = rebuiltHref('/golf/dashboard/rounds/new', 'player');
  const rows = (n: number, from = 0) =>
    Array.from({ length: n }, (_, i) => ROW_BARS[(i + from) % ROW_BARS.length]!).map(([c, k], i) => (
      <div key={i} className="ch-rd-sc">
        <span className="ch-rd-sc__date">
          <Skeleton width={42} height={12} />
        </span>
        <span className="ch-rd-sc__c">
          <Skeleton width={c} height={14} />
          <Skeleton width={k} height={10} />
        </span>
        <span className="ch-rd-sc__nines">
          <Skeleton width={42} height={12} />
        </span>
        <span className="ch-rd-sc__m">
          <Skeleton width={30} height={4} />
          <Skeleton width={30} height={4} />
          <Skeleton width={30} height={4} />
        </span>
        <span className="ch-rd-sc__s">
          <Skeleton width={24} height={16} />
          <Skeleton width={38} height={30} radius={8} />
        </span>
      </div>
    ));
  const band = (w: number) => (
    <div className="ch-rd-grp__band">
      <div className="ch-rd-grp__h">
        <Skeleton width={w} height={12} />
        <span className="ch-rd-grp__sum">
          <Skeleton width={52} height={10} />
        </span>
      </div>
    </div>
  );
  return (
    <main className={'ch-rd ch-rd-lib' + (phone ? ' is-phone' : '')} aria-busy="true" aria-label="Loading your rounds" data-ch-code="CH-11401">
      {phone && <PhoneTop start heading={false} title={<RoundsBarTitle rest="Rounds" title="Rounds" head={headRef} />} />}
      <RoundsHead
        headRef={headRef}
        title="Rounds"
        titleId="ch-rd-title"
        sub="Since August 1"
        loading
        actions={
          newHref && (
            <Button data-ctl="CTL-P011-251" variant={idle ? 'primary' : 'secondary'} leftIcon={Plus} href={newHref}>
              New round
            </Button>
          )
        }
        panel={idle ? undefined : <PanelBars />}
        figures={['Fairways', 'Greens', 'Putts'].map((label) => ({ label, value: '' }))}
        chart={
          <div className={'ch-rd-par ch-rd-sk-par' + (idle ? '' : ' has-panel')} aria-hidden="true">
            {CHART_BARS.map((h, i) => (
              <i key={i} style={{ height: h }} />
            ))}
          </div>
        }
      />
      {storySeen.current !== 'none' && <StorySkeleton />}
      {storySeen.current === 'many' && !phone && <PartsSkeleton />}
      <div className="ch-rd-list" aria-hidden="true" inert>
        {!idle && (
          <div className="ch-rd-more">
            <span className="ch-rd-more__k">
              <Skeleton width={164} height={12} />
            </span>
          </div>
        )}
        <div className="ch-rd-tools">
          <SearchField value="" onChange={() => {}} placeholder={phone ? 'Search' : 'Search course'} label="Search rounds by course" />
          <div className="ch-rd-tools__r ch-br-seg">
            <Segmented
              label="Group rounds"
              size="md"
              value={groupSeen.current}
              onChange={() => {}}
              options={[
                { value: 'month', label: phone ? 'Month' : 'By month' },
                { value: 'course', label: phone ? 'Course' : 'By course' },
              ]}
            />
            {phone ? <IconButton data-ctl="CTL-P011-252" icon={Download} label="Export" /> : <Button data-ctl="CTL-P011-253" variant="secondary" leftIcon={Download}>Export</Button>}
          </div>
        </div>
        <RoundsTableHead by={groupSeen.current} />
        <div className="ch-rd-grp">
          {band(78)}
          <div className="ch-rd-book">{rows(6)}</div>
        </div>
        <div className="ch-rd-grp">
          {band(56)}
          <div className="ch-rd-book">{rows(3)}</div>
        </div>
      </div>
    </main>
  );
}

/**
 * Route loading for a round to continue (CH-11407, GAP-S-18): the tracking screen's own boxes (RoundTracking), so the round
 * opens in place instead of over the round-entry form: the top bar, the hole strip, the hole and its map, the shot card and
 * the bar of keys.
 */
export function RoundRuntimeSkeleton() {
  return (
    <div className="ch-rt-q">
      <main className="ch-rt" data-ui="clubhouse" aria-busy="true" aria-label="Loading your round" data-ch-code="CH-11407">
        <header className="ch-rt-top">
          <Skeleton width={76} height={36} radius={18} />
          <div className="ch-rt-top__c">
            <Skeleton width={160} height={17} />
            <Skeleton width={110} height={12} />
          </div>
          <Skeleton width={76} height={36} radius={18} />
        </header>
        {/* The hole strip's height, not its grid: the strip's columns are laid out for the round's own holes. */}
        <div aria-hidden="true" style={{ marginTop: 16 }}>
          <Skeleton width="100%" height={56} radius={16} />
        </div>
        <div className="ch-rt-body" aria-hidden="true">
          <section className="ch-rt-hero">
            <Skeleton width="100%" height={220} radius={20} />
            <Skeleton width="60%" height={20} />
          </section>
          <section className="ch-rt-panel">
            <div className="ch-rt-card">
              <Skeleton width="45%" height={17} />
              <Skeleton width="100%" height={48} radius={12} />
              <Skeleton width="100%" height={48} radius={12} />
            </div>
            <div className="ch-rt-bar">
              <div className="ch-rt-bar__row">
                {[0, 1, 2, 3].map((i) => (
                  <Skeleton key={i} width="100%" height={44} radius={12} />
                ))}
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}

/** Route loading for round recovery (CH-11408): the header and two saved rounds, in place. */
export function RoundRecoverSkeleton() {
  return (
    <main className="ch-rcv" aria-busy="true" aria-label="Loading saved rounds" data-ch-code="CH-11408">
      <header className="ch-rcv-h">
        <div>
          <Skeleton width={150} height={13} />
          <div style={{ height: 10 }} />
          <Skeleton width={260} height={36} radius={10} />
        </div>
      </header>
      <ul className="ch-rcv-list" aria-hidden="true">
        {[0, 1].map((i) => (
          <li key={i}>
            <Skeleton width="100%" height={140} radius={16} />
          </li>
        ))}
      </ul>
    </main>
  );
}
