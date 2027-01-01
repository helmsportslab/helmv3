'use client';

import { CalendarOff, CalendarRange, Clock } from 'lucide-react';
import { useClubhouseRole } from '../../../shell/context';
import { LargeTitle } from '../../../ui/LargeTitle';
import { PageLoading } from '../../../ui/PageLoading';
import { BackLink } from '../../../ui/Section';
import { Skeleton, SkelLine } from '../../../ui/States';
import { Tile } from '../../../ui/Tile';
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

/** A chart in waiting: seven columns on their floor, the same box as the drawn one. Its bars are one height, so none reads as data. */
function ColumnsSkeleton({ weeks }: { weeks?: boolean }) {
  return (
    <div className={weeks ? 'ch-hrs-weeks' : 'ch-hrs-days'}>
      {DAYS.map((d) => (
        <span key={d} className={weeks ? 'ch-hrs-wk' : 'ch-hrs-day'}>
          {weeks && <span className="ch-hrs-wk__v" />}
          <span className={weeks ? 'ch-hrs-wk__plot' : 'ch-hrs-day__plot'}>
            <span className="ch-hrs-sk-bar">
              <Skeleton width={28} height={48} radius={6} />
            </span>
          </span>
          <span className={weeks ? 'ch-hrs-wk__d' : 'ch-hrs-day__d'}>
            <SkelLine line={18} bar={10} width={24} />
            <SkelLine line={20} bar={12} width={16} />
          </span>
          {!weeks && <span className="ch-hrs-day__c" />}
        </span>
      ))}
    </div>
  );
}

/** The three widgets in waiting, in the board's own columns; their names are known. */
function BoardSkeleton({ player }: { player: boolean }) {
  return (
    <div className="ch-hrs-board" aria-hidden="true">
      <Tile className="ch-hrs-w ch-hrs-w--days" icon={Clock} rank="rim" title={player ? 'Your week' : 'Day by day'}>
        <ColumnsSkeleton />
        <SkelLine line={18} bar={10} width={150} />
      </Tile>
      <Tile className="ch-hrs-w ch-hrs-w--off" icon={CalendarOff} title={player ? 'Your day off' : 'Days off'}>
        <div className="ch-br-fig">
          <SkelLine line={18} bar={11} width={130} />
          <SkelLine line={44} bar={28} width={96} />
        </div>
        <div className="ch-hrs-offs">
          {DAYS.map((d) => (
            <Skeleton key={d} width="100%" height={28} radius={14} />
          ))}
        </div>
        <SkelLine line={20} bar={11} width={130} />
      </Tile>
      <Tile className="ch-hrs-w ch-hrs-w--weeks" icon={CalendarRange} title="Week by week">
        <ColumnsSkeleton weeks />
        <SkelLine line={18} bar={10} width={170} />
      </Tile>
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
 * Route loading for Practice hours (CH-6480): the head with its lead figure, the week's line, the three widgets, a coach's week (the table on desktop, a block a player on the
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
          <div className="ch-hrs-lead ch-br-green" aria-hidden="true">
            <SkelLine line={20} bar={11} width={120} />
            {!player && <SkelLine line={28} bar={15} width={160} />}
            <SkelLine line={48} bar={34} width={110} />
            <span className="ch-br-meter ch-hrs-lead__bar" />
            <SkelLine line={20} bar={11} width={180} />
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
      <BoardSkeleton player={player} />
      {!player && (
        <>
          <div className="ch-hrs-sk-desk">
            <TableSkeleton />
          </div>
          <div className="ch-hrs-sk-phone">
            <ListSkeleton />
          </div>
        </>
      )}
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
                    <Skeleton width={30} height={30} radius={8} />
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
