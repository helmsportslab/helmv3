'use client';

import { Skeleton, SkelLine, SkelRows } from '../../ui/States';
import type { ChCalView } from './model';

/** The phone's view under its opening: Day's week strip and day, Month's grid and the chosen day, or List's days. */
function PhoneView({ view }: { view: ChCalView }) {
  if (view === 'month' || view === 'agenda') return <OtherView view={view} />;
  return (
    <>
      <div className="ch-calm-skel__week ch-calm-ground">
        {Array.from({ length: 7 }, (_, i) => (
          <span key={i} className="ch-calm-skel__d">
            <Skeleton width={10} height={10} radius={3} />
            <Skeleton width={20} height={16} radius={4} />
          </span>
        ))}
      </div>
      {/* The row under the strip: what comes first, and the day's arrows (drawn empty). */}
      <div className="ch-calm-needs">
        <span className="ch-calm-needs__ok">
          <Skeleton width={150} height={12} radius={4} />
        </span>
      </div>
      <div className="ch-calm-skel__day">
        <SkelRows rows={4} lead />
      </div>
    </>
  );
}

function OtherView({ view }: { view: 'month' | 'agenda' }) {
  if (view === 'month') {
    // The grid in react-day-picker's Clubhouse classes (month.tsx), the weekdays' rule over five weeks, then the chosen day.
    return (
      <>
        <section className="ch-calm-month" aria-hidden="true">
          <div className="ch-calm-month__h">
            {Array.from({ length: 7 }, (_, i) => (
              <span key={i}>
                <Skeleton width={10} height={10} radius={3} />
              </span>
            ))}
          </div>
          <div className="ch-calm-month__g">
            {Array.from({ length: 5 }, (_, w) => (
              <div key={w} className="ch-calm-month__w">
                {Array.from({ length: 7 }, (_, d) => (
                  <div key={d} className="ch-calm-month__d">
                    <span className="ch-calm-month__c" style={{ cursor: 'default' }}>
                      <Skeleton width={22} height={15} radius={4} />
                    </span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </section>
        <div className="ch-calm-skel__day">
          <div className="ch-calm-dayk ch-calm-skel__dayk">
            <SkelLine line={24} bar={15} width={150} />
            <SkelLine line={16} bar={10} width={120} />
          </div>
          <SkelRows rows={4} lead />
        </div>
      </>
    );
  }
  // List: the days one under another, each its heading and rows; no week strip.
  return (
    <>
      {[3, 2].map((rows, i) => (
        <div key={i} className="ch-calm-skel__day">
          <div className="ch-calm-dayk ch-calm-skel__dayk">
            <SkelLine line={18} bar={15} width={i ? 110 : 150} />
          </div>
          <SkelRows rows={rows} lead />
        </div>
      ))}
    </>
  );
}

/* The phone's shape, in the loaded page's own classes so nothing moves when it lands: the green head with the date, the
   view switch and More; Day's strip and first line; then the view. Switched in CSS, since this renders on the server. */
export function PhoneSkeleton({ view }: { view: ChCalView }) {
  const pv = view === 'month' ? 'month' : view === 'agenda' ? 'list' : 'day';
  return (
    <div className="ch-calm-skel">
      <div className="ch-calm-mast" data-pv={pv}>
        <div className="ch-calm-mast__row">
          <div className="ch-calm-mast__t">
            <SkelLine line={26} bar={18} width={104} />
            <SkelLine line={17} bar={10} width={84} />
          </div>
          <Skeleton width={164} height={32} radius={16} />
          <Skeleton width={28} height={28} radius={14} />
        </div>
        {pv !== 'day' && (
          <div className="ch-calm-lead">
            <span className="ch-calm-attn">
              <Skeleton width={26} height={26} radius={13} />
              <Skeleton width={170} height={12} radius={4} />
            </span>
          </div>
        )}
      </div>
      <PhoneView view={view} />
    </div>
  );
}
