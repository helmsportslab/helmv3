'use client';

import { Skeleton, SkelLine, SkelRows } from '../../ui/States';
import type { ChCalView } from './model';

/** The phone's view under its opening: Day's week strip and day, Month's grid and the chosen day, or List's days. */
function PhoneView({ view }: { view: ChCalView }) {
  const day = (
    <div className="ch-calm-skel__day">
      {/* The day's heading as it loads: its 18px line beside the week arrows' 30px box (drawn empty), then the
          day's counts on a line of their own, 64px in all, so the rows start where the day's do. */}
      <div className="ch-calm-dayk ch-calm-skel__dayk">
        <SkelLine line={18} bar={15} width={150} />
        <span className="ch-calm-skel__step" />
        <SkelLine line={15} bar={10} width={170} />
      </div>
      <SkelRows rows={4} lead />
    </div>
  );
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
        {day}
      </>
    );
  }
  if (view === 'agenda') {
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
  return (
    <>
      <div className="ch-calm-skel__week">
        {Array.from({ length: 7 }, (_, i) => (
          <span key={i} className="ch-calm-skel__d">
            <Skeleton width={8} height={10} radius={3} />
            <Skeleton width={18} height={15} radius={4} />
          </span>
        ))}
      </div>
      {day}
    </>
  );
}

/* The phone's shape, in the loaded page's own classes so nothing moves when it lands: the month's opening under its
   double rule with the view switch, the flush week, the day's heading on its own rule, and the day's rows on
   their seams. Switched in CSS, since this renders on the server. */
export function PhoneSkeleton({ view }: { view: ChCalView }) {
  return (
    <div className="ch-calm-skel">
      <div className="ch-intro ch-calm-head">
        {/* The eyebrow's line as the phone draws it (14.8px, WebKit 390), so the title row lands where it loads. */}
        <SkelLine line={14.8} bar={9} width={124} />
        <span className="ch-intro__row">
          <SkelLine line={37} bar={26} width={120} />
          <Skeleton width={213} height={42} radius={12} />
        </span>
      </div>
      <PhoneView view={view} />
    </div>
  );
}
