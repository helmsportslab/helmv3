'use client';

import { useClubhouseRole } from '../../../shell/context';
import { LargeTitle } from '../../../ui/LargeTitle';
import { PageLoading } from '../../../ui/PageLoading';
import { BackLink } from '../../../ui/Section';
import { Skeleton, SkelLine } from '../../../ui/States';
import '../../../styles/hours.css';

const DAYS = [0, 1, 2, 3, 4, 5, 6];

/** The desktop week in waiting: the table's head, then a row a player (who, the seven days, the week, the days off). */
function TableSkeleton() {
  return (
    <div className="ch-hrs-tbl" aria-hidden="true">
      <div className="ch-hrs-tr ch-hrs-tr--head">
        <span>Player</span>
        {DAYS.map((d) => (
          <span key={d} className="r">
            <Skeleton width={36} height={11} />
          </span>
        ))}
        <span className="r">Week</span>
        <span className="r">Days off</span>
      </div>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <div key={i} className="ch-hrs-tr">
          <span className="ch-hrs-who">
            <Skeleton width={28} height={28} radius={14} />
            <span className="ch-hrs-who__t">
              <SkelLine line={21} bar={13} width={[120, 96, 132, 110, 88, 124][i]!} />
              <SkelLine line={18} bar={10} width={52} />
            </span>
          </span>
          {DAYS.map((d) => (
            <span key={d} className="r ch-hrs-td">
              <Skeleton width={22} height={13} />
            </span>
          ))}
          <span className="r ch-hrs-td">
            <Skeleton width={40} height={13} />
          </span>
          <span className="r ch-hrs-td">
            <Skeleton width={14} height={13} />
          </span>
        </div>
      ))}
    </div>
  );
}

/** The phone week in waiting: a player a block, the name and the week's figure, then the seven days under it. */
function ListSkeleton() {
  return (
    <ul className="ch-hrs-pl" aria-hidden="true">
      {[0, 1, 2, 3, 4].map((i) => (
        <li key={i} className="ch-hrs-pc">
          <div className="ch-hrs-pc__h">
            <Skeleton width={28} height={28} radius={14} />
            <span className="ch-hrs-pc__n">
              <SkelLine line={22} bar={14} width={[130, 104, 140, 116, 96][i]!} />
            </span>
            <Skeleton width={44} height={14} />
          </div>
          <ol className="ch-hrs-pc__days">
            {DAYS.map((d) => (
              <li key={d}>
                <Skeleton width={8} height={10} radius={3} />
                <Skeleton width={18} height={13} />
              </li>
            ))}
          </ol>
        </li>
      ))}
    </ul>
  );
}

/**
 * Route loading for Practice hours (CH-6480): the head, the week's line, the week (the table on desktop, a block a player on the
 * phone, switched in CSS since this renders on the server), then What counted with its first days' events, in the page's own
 * classes. What is known already is said: the way back, the title, the table's fixed columns and "What counted"
 * (PageLoading's rule). On the phone the top bar holds the way back and the title, so the head draws neither.
 */
export function HoursSkeleton() {
  const player = useClubhouseRole() === 'player';
  return (
    <PageLoading
      name="practice hours"
      className="ch-hrs"
      code="CH-6480"
      head={
        <header className="ch-hrs-h" data-canopy-head="tight">
          <div className="ch-hrs-h__t">
            <span className="ch-hrs-sk-head">
              <BackLink data-ctl="CTL-P006-210" href="/golf/dashboard/calendar">
                Calendar
              </BackLink>
            </span>
            <span className="ch-hrs-k">
              <SkelLine line={18} bar={11} width={220} />
            </span>
            <span className="ch-hrs-sk-head">
              <LargeTitle>{player ? 'Your practice hours' : 'Practice hours'}</LargeTitle>
            </span>
            <SkelLine line={24} bar={15} width={190} />
            <SkelLine line={18} bar={11} width={320} />
          </div>
          <div className="ch-hrs-tools">
            <Skeleton width={250} height={36} radius={999} />
            <Skeleton width={96} height={36} radius={999} />
          </div>
        </header>
      }
    >
      <p className="ch-hrs-status" aria-hidden="true">
        <SkelLine line={21} bar={13} width={300} />
      </p>
      <div className="ch-hrs-sk-desk">
        <TableSkeleton />
      </div>
      <div className="ch-hrs-sk-phone">
        <ListSkeleton />
      </div>
      <section className="ch-sec" aria-hidden="true">
        <div className="ch-sec__head">
          <div className="ch-sec__titles">
            <h2 className="ch-sec__title">What counted</h2>
            <SkelLine line={18} bar={10} width={230} />
          </div>
        </div>
        <div className="ch-hrs-ev">
          {[2, 1].map((lines, i) => (
            <div key={i} className="ch-hrs-ev__day">
              <div className="ch-hrs-ev__dt">
                <SkelLine line={18} bar={11} width={80} />
              </div>
              <div className="ch-hrs-ev__l">
                {Array.from({ length: lines }, (_, j) => (
                  <div key={j} className="ch-hrs-ln">
                    <span className="ch-hrs-ln__main">
                      <SkelLine line={21} bar={13} width={[180, 150, 200][i + j]!} />
                      <SkelLine line={18} bar={10} width={120} />
                    </span>
                    <span className="ch-hrs-ln__h">
                      <Skeleton width={28} height={14} />
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>
    </PageLoading>
  );
}
