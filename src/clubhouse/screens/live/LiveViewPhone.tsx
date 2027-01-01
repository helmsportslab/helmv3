'use client';

import { useBackTo } from '../../lib/back-to';
import { LIVE_COPY } from '../../live/copy';
import type { QuietDay } from '../../live/quiet-day';
import { FreshnessChip } from '../../live/FreshnessChip';
import { LiveAnnouncer } from '../../live/LiveAnnouncer';
import { PhoneTop } from '../../shell/phone-chrome';
import { SectionBoundary } from '../../ui/SectionBoundary';
import { PlayerLiveSheet } from './PlayerLiveSheet';
import { LiveEmpty, LiveEvents, LiveFailed, LiveFilter, LiveGroupsList, LiveNarrowed, LiveSortMenu, LiveWidget } from './live-parts';
import { CourseNowTile, LastScores, QualifierNowTile, WorthALook } from './live-widgets';
import type { LiveViewState } from './use-live-view';
import '../../styles/live.css';

/**
 * The live view on a phone (4.3): a pushed screen, the feed chip on its own line under the bar, one card per group, a
 * sheet per player. The chip was the bar's action, where the CoachHelm key sat on top of it (design review, 10 Nov 2026):
 * the bar's right holds 44pt keys, and "Live · updated 4:12 PM" is no key.
 */
export function LiveViewPhone({ v, quiet = null }: { v: LiveViewState; quiet?: QuietDay | null }) {
  // The key says Home, so it goes Home, whichever page opened this one.
  const back = useBackTo('/golf/dashboard');
  const { total } = v;
  return (
    <main className="ch-lv ch-lv--phone" aria-labelledby="ch-lv-title">
      <PhoneTop back={{ label: 'Home', onBack: back }} title={<span data-ch-code="CH-16610">{LIVE_COPY.viewTitle}</span>} titleId="ch-lv-title" />
      <div className="ch-lv-feed">
        <FreshnessChip feed={v.live.feed} failed={v.failed} idle={total === 0 && !v.events.length} updatedAt={v.live.updatedAt} onRefresh={v.live.refresh} />
      </div>
      <LiveNarrowed v={v} />
      <div className="ch-lv-tools">
        <LiveFilter v={v} />
        {total > 1 && <LiveSortMenu v={v} />}
      </div>
      {v.failed ? (
        <LiveFailed />
      ) : total === 0 && !v.events.length ? (
        <LiveEmpty v={v} quiet={quiet} />
      ) : (
        // One lane that throws takes the list, not the page: the feed, the tools and the sheet keep working (GAP-S-10).
        <SectionBoundary surface="live.lanes" label="Players on the course" code="CH-16294">
          <LiveEvents v={v} />
          <LiveGroupsList v={v} density="full" onOpen={(l) => v.select(l.roundId)} after={<PhoneWidgets v={v} />} />
        </SectionBoundary>
      )}
      <LiveAnnouncer moments={v.live.moments} enabled={v.announce} />
      <PlayerLiveSheet lane={v.selected} moments={v.moments} now={v.now} coach hours={v.hours} onClose={() => v.select(null)} />
    </main>
  );
}

/** What follows the board on a phone, in the order a coach needs it. */
function PhoneWidgets({ v }: { v: LiveViewState }) {
  return (
    <>
      <LiveWidget name={LIVE_COPY.lookTitle}>
        <WorthALook v={v} />
      </LiveWidget>
      <LiveWidget name={LIVE_COPY.lastTitle}>
        <LastScores v={v} rows={4} />
      </LiveWidget>
      <LiveWidget name={LIVE_COPY.courseTitle}>
        <CourseNowTile v={v} />
      </LiveWidget>
      <LiveWidget name={LIVE_COPY.qualifierTitle(1)}>
        <QualifierNowTile v={v} />
      </LiveWidget>
    </>
  );
}
