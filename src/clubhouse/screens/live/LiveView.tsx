'use client';

import { House, X } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { LIVE_COPY } from '../../live/copy';
import { Button, IconButton } from '../../ui/Button';
import { NoTeam } from '../../ui/NoTeam';
import { EmptyState } from '../../ui/States';
import { FreshnessChip } from '../../live/FreshnessChip';
import { LiveAnnouncer } from '../../live/LiveAnnouncer';
import type { LiveSnapshot } from '../../live/model';
import type { QuietDay } from '../../live/quiet-day';
import type { LiveScope } from '../../live/scope';
import { RovingRows } from '../../ui/RovingRows';
import { SectionBoundary } from '../../ui/SectionBoundary';
import { useChPhone } from '../../lib/use-phone';
import { PageHeader } from '../../ui/Header';
import { Tile } from '../../ui/Tile';
import { usePageKeys, type ChPageKey } from '../../shell/command/page-keys';
import { PlayerLiveBody, PlayerLiveSheet, PlayerPanelHead } from './PlayerLiveSheet';
import { LiveViewPhone } from './LiveViewPhone';
import { LiveEmpty, LiveEvents, LiveFailed, LiveFilter, LiveGroupsList, LiveNarrowed, LiveSortMenu, LiveWidget, UpdatedPill } from './live-parts';
import { CourseNowTile, LastScores, QualifierNowTile, WorthALook } from './live-widgets';
import { useLiveView, type LiveViewState } from './use-live-view';
import '../../styles/live.css';

/** Live's own key, as the shortcuts sheet lists it (B11). */
const LIVE_KEYS: readonly ChPageKey[] = [{ label: 'Refresh now', keys: ['R'] }];

/**
 * The live view (4.3, /golf/dashboard/live): every player who is out, in groups, with the feed's freshness, a sort, and
 * the player's round one tap away. Phone: a pushed screen with sheets. Wide: the lanes on the left and a panel on the
 * right (a sheet below 1080 px, or whenever the desk itself is narrower than the split needs). Server data first; the
 * polls change only what changed.
 */
export function LiveView({ initial, scope, denied = false, frozen = false, now, qualifierNames, quiet = null }: { initial: LiveSnapshot; scope?: LiveScope; denied?: boolean; frozen?: boolean; now?: number; qualifierNames?: Record<string, string>; quiet?: QuietDay | null }) {
  const v = useLiveView(initial, scope, frozen, now, qualifierNames);
  const phone = useChPhone();
  if (denied) return <LiveDenied />;
  if (phone) return <LiveViewPhone v={v} quiet={quiet} />;
  return <LiveViewDesk v={v} quiet={quiet} />;
}

/**
 * A coach whose team Live may not read (CH-16609, GAP-S-12): the restricted page state with the way back to Home. A coach
 * with no team at all gets `LiveNoTeam` instead, as every other screen does.
 */
export function LiveDenied() {
  return (
    <main className="ch-lv ch-lv--denied">
      <EmptyState
        size="page"
        kind="restricted"
        code="CH-16609"
        title={LIVE_COPY.noAccess}
        body="Live shows the players of the team you coach. Your team, rounds and stats are on Home."
        action={
          <Button data-ctl="CTL-P011-006" variant="primary" leftIcon={House} href="/golf/dashboard">
            Back to Home
          </Button>
        }
      />
    </main>
  );
}

/** A coach with no active team (CH-16609): the one "not on a team" state, as every other screen draws it. */
export function LiveNoTeam() {
  return (
    <main className="ch-lv ch-lv--denied">
      <NoTeam code="CH-16609" coach body="Once your team is set up, the players out on the course show here." />
    </main>
  );
}

function LiveViewDesk({ v, quiet }: { v: LiveViewState; quiet: QuietDay | null }) {
  // The desk's own content width goes to the shared state from a layout effect: a state update there re-renders before
  // the browser paints, so a desk too narrow for the split never draws the panel and then folds it, and the live hold
  // reads the same value.
  const { narrow, setDeskWidth } = v;
  const root = useRef<HTMLElement>(null);
  const { failed, total } = v;

  // The split needs SPLIT_MIN_PX of the desk's own width; measured before paint so the panel never draws and then folds.
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    // A desk that is not laid out (hidden, or a test DOM) measures 0: it reports nothing, so the viewport decides.
    const report = (width: number) => setDeskWidth(width > 0 ? width : null);
    report(el.clientWidth - paddingX(el));
    if (typeof ResizeObserver === 'undefined') return () => setDeskWidth(null);
    const ro = new ResizeObserver(([entry]) => {
      if (entry) report(entry.contentRect.width);
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      setDeskWidth(null);
    };
  }, [setDeskWidth]);

  // Closing the round (Escape, or its own key) shows everyone again and hands focus back to the lane (6).
  const { selectedId, select, openFromCard } = v;
  // The first paint draws the panel at rest; coming back to it from a round is a change of view, and fades in.
  const [returned, setReturned] = useState(false);
  // A card beside the board gives its place to the round it opens, so focus goes to that player's row, where Escape also leaves it.
  const beside = {
    ...v,
    select: (id: string | null) => {
      if (!id) return select(null);
      openFromCard(id);
      if (id) window.requestAnimationFrame(() => root.current?.querySelector<HTMLElement>(`[data-round="${CSS.escape(id)}"] .ch-lv-hit`)?.focus({ preventScroll: true }));
    },
  };
  const close = useCallback(() => {
    if (!selectedId) return;
    select(null);
    setReturned(true);
    window.requestAnimationFrame(() => root.current?.querySelector<HTMLElement>(`[data-round="${CSS.escape(selectedId)}"] .ch-lv-hit`)?.focus());
  }, [selectedId, select]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.metaKey || e.ctrlKey) return;
      const t = e.target as HTMLElement | null;
      if (t?.matches?.('input, textarea, select, [contenteditable="true"]')) return;
      // A pop-up over the page closes itself, and only itself.
      if (t?.closest?.('dialog[open]')) return;
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close]);
  // R reads now (6): a page letter, through the shell's one guard (never with focus in a dialog, #2874) and desk gate.
  usePageKeys('Live', LIVE_KEYS, {
    r: () => {
      if (v.selected) return false;
      void v.live.refresh();
      return true;
    },
  });

  return (
    <main ref={root} className="ch-lv ch-lv--desk" aria-labelledby="ch-lv-title" data-canopy="">
      <PageHeader
        look="home"
        className="ch-lv-head"
        titleId="ch-lv-title"
        eyebrow="Today"
        title={<span data-ch-code="CH-16610">{LIVE_COPY.viewTitle}</span>}
        toolbar={<FreshnessChip feed={v.live.feed} failed={failed} idle={total === 0 && !v.events.length} updatedAt={v.live.updatedAt} onRefresh={v.live.refresh} />}
      />
      <LiveNarrowed v={v} />
      <div className="ch-lv-tools">
        <LiveFilter v={v} />
        {total > 1 && <LiveSortMenu v={v} keys />}
        <UpdatedPill v={v} />
      </div>
      {failed ? (
        <LiveFailed />
      ) : total === 0 ? (
        v.events.length ? <LiveEvents v={v} /> : <LiveEmpty v={v} quiet={quiet} />
      ) : (
        <div className="ch-lv-split" data-panel={narrow ? 'sheet' : 'side'}>
          {/* The lanes and the panel are sections (GAP-S-10): one that throws is named in place, and the other keeps working. */}
          <SectionBoundary surface="live.lanes" label="Players on the course" code="CH-16294">
            {/* One column of the split, whatever it holds. */}
            <div className="ch-lv-main">
              <LiveEvents v={v} />
              <LiveGroupsList v={v} density="full" onOpen={(l) => v.select(l.roundId)} after={
                  <>
                    {/* With no room for a second column they come straight after the board: who to go and see is never far down. */}
                    {narrow && (
                      <div className="ch-tiles ch-lv-side" data-row="">
                        <SideWidgets v={v} />
                      </div>
                    )}
                    <LiveWidget name={LIVE_COPY.courseTitle}>
                      <CourseNowTile v={v} />
                    </LiveWidget>
                  </>
                }
              />
            </div>
            {/* Inside the boundary, so the rows it walks are the ones drawn; the loaded desk, never its skeleton (live/loading.tsx). */}
            <RovingRows selector=".ch-lv-hit" within=".ch-lv--desk[aria-labelledby]" />
          </SectionBoundary>
          {!narrow && (
            <aside className="ch-lv-panel" data-lenis-prevent="" aria-label={v.selected ? `${v.selected.name}, round` : LIVE_COPY.lookTitle}>
              {v.selected ? (
                <Tile
                  key={v.selected.roundId}
                  title={v.selected.name}
                  action={<IconButton data-ctl="CTL-P011-226" icon={X} label={`Close ${v.selected.name}’s round`} onClick={close} />}
                  className="ch-lv-panel__round"
                >
                  <SectionBoundary surface="live.panel" label={`${v.selected.name}’s round`} code="CH-16294">
                    <PlayerPanelHead lane={v.selected} />
                    <PlayerLiveBody lane={v.selected} moments={v.moments} now={v.now} coach hours={v.hours} />
                  </SectionBoundary>
                </Tile>
              ) : (
                <div className={'ch-tiles ch-lv-side' + (returned ? ' ch-lv-panel__round' : '')} {...v.holdProps}>
                  <SideWidgets v={beside} />
                </div>
              )}
            </aside>
          )}
        </div>
      )}
      <LiveAnnouncer moments={v.live.moments} enabled={v.announce} />
      {narrow && <PlayerLiveSheet lane={v.selected} moments={v.moments} now={v.now} coach hours={v.hours} onClose={() => v.select(null)} />}
    </main>
  );
}

/** The cards beside the board: each is its own section, so one that throws is named in place. */
function SideWidgets({ v }: { v: LiveViewState }) {
  return (
    <>
      <LiveWidget name={LIVE_COPY.lookTitle}>
        <WorthALook v={v} />
      </LiveWidget>
      <LiveWidget name={LIVE_COPY.lastTitle}>
        <LastScores v={v} rows={6} />
      </LiveWidget>
      <LiveWidget name={LIVE_COPY.qualifierTitle(1)}>
        <QualifierNowTile v={v} />
      </LiveWidget>
    </>
  );
}

function paddingX(el: HTMLElement): number {
  const cs = window.getComputedStyle(el);
  return (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
}
