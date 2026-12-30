'use client';

import { useSearchParams } from 'next/navigation';
import { Skeleton, SkelRows } from '../../ui/States';
import { CAL_END, CAL_HH, CAL_START, type ChCalView } from './model';
import { useBand } from './use-band';
import { PhoneSkeleton } from './CalendarPhoneSkeleton';
import '../../styles/calendar.css';

/** `?view=` as the route reads it (data/calendar.ts parseView, which is server-only): day, month and agenda, else the week. */
export function skeletonView(v: string | null | undefined): ChCalView {
  return v === 'day' || v === 'month' || v === 'agenda' ? v : 'week';
}

/** The route's loading.tsx: the address already names the view, so the skeleton draws that view, never the week first (GAP-S-17). */
export function CalendarRouteSkeleton() {
  return <CalendarSkeleton view={skeletonView(useSearchParams().get('view'))} />;
}

/**
 * The week's and the day's time grid in waiting (views.tsx TimeGrid), in its own classes and at its own size: the pinned head
 * (each day's name and number, the all-day row), then the hours' rail and the day columns with their hour
 * rules, from the calendar's first hour to its last. It was one 820px block, a little taller than the grid and nothing like it.
 */
function TimeGridSkeleton({ cols }: { cols: number }) {
  const hours = CAL_END - CAL_START;
  const dayRow = useBand();
  return (
    <div className="ch-wk ch-cal-surface" style={{ ['--ch-cols' as string]: cols, ['--ch-hours' as string]: hours, ['--ch-hh' as string]: `${CAL_HH}px` }} aria-hidden="true">
      <div className="ch-wk__top">
        <div className="ch-wk__head" ref={dayRow}>
          <div />
          {Array.from({ length: cols }, (_, i) => (
            <div key={i} className="ch-wk__day" style={{ cursor: 'default' }}>
              <span className="ch-wk__d" style={{ display: 'grid', alignContent: 'center', height: '1lh' }}>
                <Skeleton width={24} height={10} />
              </span>
              <span className="ch-wk__n">
                <Skeleton width={18} height={15} radius={4} />
              </span>
            </div>
          ))}
        </div>
        <div className="ch-wk__allday" style={{ gridTemplateRows: 'minmax(26px, auto)' }}>
          <span>
            <Skeleton width={40} height={10} />
          </span>
        </div>
      </div>
      <div className="ch-wk__grid">
        <div className="ch-wk__rail">
          {Array.from({ length: hours - 1 }, (_, i) => (
            <span key={i} style={{ top: (i + 1) * CAL_HH }}>
              <Skeleton width={26} height={9} />
            </span>
          ))}
        </div>
        {Array.from({ length: cols }, (_, i) => (
          <div key={i} className="ch-wk__col" />
        ))}
      </div>
    </div>
  );
}

/** The legend's row under the grid (Day, Week and Month). */
function LegendSkeleton() {
  return (
    <div className="ch-cal-foot" aria-hidden="true">
      <Skeleton width={333} height={16} radius={8} />
    </div>
  );
}

/** The desktop's day, month and list in their loaded classes, the panel beside them as those views keep it. */
function DeskView({ view }: { view: Exclude<ChCalView, 'week'> }) {
  return (
    <div className="ch-cal-body" data-view={view}>
      <div style={{ minWidth: 0 }}>
        {view === 'day' && <TimeGridSkeleton cols={1} />}
        {view === 'month' && (
          <div className="ch-mo ch-cal-surface">
            <div className="ch-mo__dow" aria-hidden="true">
              {Array.from({ length: 7 }, (_, i) => (
                <span key={i}>
                  <Skeleton width={24} height={10} />
                </span>
              ))}
            </div>
            <div className="ch-mo__grid" aria-hidden="true">
              {Array.from({ length: 5 }, (_, w) => (
                <div key={w} className="ch-mo__week">
                  {Array.from({ length: 7 }, (_, d) => (
                    <div key={d} className="ch-mo__gc">
                      <div className="ch-mo__cell" style={{ cursor: 'default' }}>
                        <Skeleton width={18} height={14} radius={4} />
                      </div>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        )}
        {view !== 'agenda' && <LegendSkeleton />}
        {view === 'agenda' && (
          <div className="ch-ag" aria-hidden="true">
            {[3, 2, 2].map((rows, i) => (
              <div key={i} className="ch-ag__day">
                <div className="ch-ag__when">
                  <Skeleton width={70} height={15} />
                  <Skeleton width={90} height={12} />
                </div>
                <div className="ch-ag__list ch-cal-surface">
                  <SkelRows rows={rows} lead />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="ch-in-wrap ch-cal-surface">
        <div className="ch-in">
          <Skeleton width={120} height={12} />
          <Skeleton width={220} height={24} radius={8} />
          <Skeleton width="100%" height={56} radius={12} />
          <Skeleton width="100%" height={120} radius={12} />
        </div>
      </div>
    </div>
  );
}

/** Route loading for Calendar: masthead, toolbar, the view the address names (the week by default) and the panel, in place. */
export function CalendarSkeleton({ view = 'week' }: { view?: ChCalView } = {}) {
  return (
    <main className="ch-cal ch-cal--skel" aria-busy="true" aria-label="Loading the calendar" data-ch-code="CH-6401" data-canopy="" data-view={view}>
      <div className="ch-cal-head">
      <header className="ch-cal-mast" data-canopy-head="tight">
        <div>
          <Skeleton width={200} height={41} radius={10} />
          <div style={{ height: 10 }} />
          <Skeleton width={240} height={14} />
        </div>
        <div className="ch-cal-tools">
          <Skeleton width={36} height={36} radius={11} />
          <Skeleton width={145} height={36} radius={11} />
        </div>
      </header>
      <div className="ch-cal-bar">
        <Skeleton width={272} height={36} radius={18} />
        <Skeleton width={328} height={48} radius={14} />
      </div>
      </div>
      {/* The view and the panel in the loaded page’s own classes, so they sit flush on the Ledger like it does. Calendar
          opens on the week, whose panel lies under it on the desktop (owner, 2026-11-11), so the skeleton waits that way. */}
      {view === 'week' ? (
        <div className="ch-cal-body" data-view="week">
          <div style={{ minWidth: 0 }}>
            <TimeGridSkeleton cols={7} />
            <LegendSkeleton />
          </div>
          <div className="ch-in-wrap ch-cal-surface" data-under="">
            <div className="ch-in">
              <Skeleton width={120} height={12} />
              <Skeleton width={220} height={24} radius={8} />
              <Skeleton width="100%" height={56} radius={12} />
              <Skeleton width="100%" height={120} radius={12} />
            </div>
          </div>
        </div>
      ) : (
        <DeskView view={view} />
      )}
      <PhoneSkeleton view={view} />
    </main>
  );
}
