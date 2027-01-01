'use client';

import { useSyncExternalStore } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, Ellipsis } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useClubhouseRole } from '../../shell/context';
import { Icon } from '../../ui/Icon';
import { Segmented } from '../../ui/Segmented';
import { Skeleton, SkelLine } from '../../ui/States';
import { WeekStrip } from '../../ui/WeekStrip';
import { dayNum, dowOf, monthName, weekDates, yearOf, type ChCalView } from './model';
import { DayLightSkeleton } from './day-light';
import { dateOfDay, dayOfDate, MonthGrid } from './month';
import { WeekHoursSkeleton } from './phone-widgets';
import type { ChCalPhoneView } from './phone-head';

const none = () => () => {};
const noop = () => {};
const FIVE_WEEKS = '2026-10-01';
const ELSEWHERE = '2026-01-01';
/** This device's day. The server has no way to know it, so it is null there and in the page's first draw. */
const useDeviceDay = () => useSyncExternalStore(none, () => dayOfDate(new Date()), () => null);

/** Rows in waiting on the day's own rail: a time over its end, the dot, a title over its place. */
function Rows({ n }: { n: number }) {
  return (
    <ol className="ch-calm-agenda">
      {Array.from({ length: n }, (_, i) => (
        <li key={i}>
          <div className="ch-calm-ev">
            <span className="ch-calm-ev__t">
              <SkelLine line={20} bar={12} width={36} />
              <SkelLine line={16} bar={10} width={52} />
            </span>
            <span className="ch-calm-ev__rail">
              <i className="ch-calm-ev__seat" />
            </span>
            <span className="ch-calm-ev__b">
              <SkelLine line={20} bar={13} width={`${[66, 46, 76, 56, 68][i % 5]}%`} />
              <SkelLine line={18} bar={10} width={`${[42, 58, 38, 50, 44][i % 5]}%`} />
            </span>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** One of List's day cards: today's is named, the next is not known yet. */
function ListDay({ today, rows }: { today?: string; rows: number }) {
  return (
    <div className="ch-ag__day">
      <div className={'ch-ag__when' + (today ? ' is-today' : '')}>
        {today ? <b>Today</b> : <SkelLine line={26} bar={15} width={92} />}
        {today ? <span>{`${dowOf(today)}, ${monthName(today)} ${dayNum(today)}`}</span> : <SkelLine line={16} bar={10} width={104} />}
      </div>
      <div className="ch-ag__list ch-cal-surface">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="ch-ag__row">
            <span className="ch-ag__t">
              <SkelLine line={20} bar={11} width={48} />
              <SkelLine line={18} bar={10} width={44} />
            </span>
            <Skeleton width={8} height={8} radius={4} />
            <span>
              <SkelLine line={21} bar={13} width={`${[66, 46, 76, 56][i % 4]}%`} />
              <SkelLine line={18} bar={10} width={`${[42, 58, 38, 50][i % 4]}%`} />
            </span>
            <span />
          </div>
        ))}
      </div>
    </div>
  );
}

/** A player's List opens on what they still have to accept. */
function Needs() {
  return (
    <div className="ch-mt">
      <div className="ch-mt__h">
        <h3>Needs you</h3>
        <SkelLine line={18} bar={11} width={64} />
      </div>
      <ul>
        {[56, 44, 62].map((w) => (
          <li key={w} className="ch-mt__li">
            <div>
              <div className="ch-mt__row">
                <span className="ch-mt__open">
                  <SkelLine line={21} bar={13} width={`${w}%`} />
                  <SkelLine line={19} bar={10} width={`${w + 10}%`} />
                </span>
                <Skeleton width={84} height={44} radius={22} />
              </div>
            </div>
          </li>
        ))}
      </ul>
      <div className="ch-mt__more">
        <Skeleton width={148} height={12} />
      </div>
    </div>
  );
}

const Arrows = () => (
  <span className="ch-calm-skel__n">
    <Icon icon={ChevronLeft} size={17} />
    <Icon icon={ChevronRight} size={17} />
  </span>
);

/** The line on the green: what needs them, or what is next. */
const Line = () => (
  <span className="ch-calm-attn">
    <Skeleton width={26} height={26} radius={13} />
    <SkelLine line={20} bar={12} width={172} />
  </span>
);

function View({ pv, day, player }: { pv: ChCalPhoneView; day: string | null; player: boolean }) {
  if (pv === 'list')
    return (
      <>
        {player && <Needs />}
        <div className="ch-ag">
          <div className="ch-ag__earlier">
            <span className="ch-btn ch-btn--ghost ch-btn--sm">
              <Icon icon={ChevronDown} size={16} />
              <Skeleton width={112} height={11} />
            </span>
          </div>
          {/* Today's card, whatever day the address names: List opens on today. */}
          <ListDay today={day ?? undefined} rows={4} />
          <ListDay rows={3} />
        </div>
      </>
    );
  if (pv === 'month')
    return (
      <>
        <div className="ch-calm-mcard">
          <div className="ch-calm-mcard__h">
            <Skeleton width={124} height={14} />
            <Arrows />
          </div>
          {/* Before the day is known, any five week month stands in with its numbers hidden. */}
          <MonthGrid anchor={day ?? FIVE_WEEKS} events={[]} now={{ date: day ?? ELSEWHERE, hour: 0 }} onPick={noop} onStep={() => false} onMonth={noop} />
        </div>
        <div className="ch-calm-monthday">
          <div className="ch-calm-dayk">
            {day ? <h3>{`${dowOf(day)}, ${monthName(day)} ${dayNum(day)}`}</h3> : <SkelLine line={24} bar={15} width={150} />}
            <SkelLine line={16} bar={10} width={170} />
          </div>
          <Rows n={4} />
        </div>
        <div className="ch-calm-under">
          <WeekHoursSkeleton />
        </div>
      </>
    );
  // The strip's days are known before anything loads: no dots until the events say so.
  const days = day ? weekDates(day) : [];
  return (
    <>
    <div className="ch-calm-dayv">
      <div className="ch-wks-pager">
        <div className="ch-wks-page">
          <WeekStrip
            label="This week"
            selected={day}
            days={['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((top, i) => ({ date: days[i] ?? String(i), top, num: days[i] ? dayNum(days[i]!) : 0, dots: 0, label: '' }))}
          />
        </div>
      </div>
      <DayLightSkeleton />
      <div className="ch-calm-needs">
        <Line />
        <Arrows />
      </div>
      <div className="ch-calm-skel__day">
        <Rows n={4} />
      </div>
    </div>
    <div className="ch-calm-under">
      <WeekHoursSkeleton />
    </div>
    </>
  );
}

/**
 * The iPhone page as it loads, in the loaded page's own classes, so nothing moves when it lands. What is already known is
 * real: the date, the view switch, the week strip and the month's days. The rest are bars where the words go. Switched in
 * CSS, since this renders on the server. It is a picture: the page's `main` says "Loading the calendar".
 */
export function PhoneSkeleton({ view }: { view: ChCalView }) {
  const q = useSearchParams();
  const [asked, event] = [q?.get('date'), q?.get('event')];
  const player = useClubhouseRole() === 'player';
  // A player with nothing in the address lands on List (`viewFromAddress`).
  const home = player && !q?.get('view') && !asked && !event;
  const pv: ChCalPhoneView = home ? 'list' : view === 'month' ? 'month' : view === 'agenda' ? 'list' : 'day';
  const today = useDeviceDay();
  // The address may name another day, or an event whose day isn't known yet; until it is, nothing is drawn as chosen.
  const real = !!asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) && dayOfDate(dateOfDay(asked)) === asked;
  const day = today && (real ? asked : event ? null : today);
  return (
    <div className="ch-calm ch-calm-skel" aria-hidden="true" inert data-blank={day ? undefined : ''}>
      <div className="ch-calm-mast" data-pv={pv}>
        <div className="ch-calm-mast__row ch-br-seg">
          <div className="ch-calm-mast__t">
            {day ? <h2>{pv === 'day' ? `${dowOf(day)}, ${monthName(day).slice(0, 3)} ${dayNum(day)}` : monthName(day)}</h2> : <SkelLine line={26} bar={16} width={104} />}
            <p>
              {day && yearOf(day)}
              <Skeleton width={46} height={9} />
            </p>
          </div>
          <Segmented<ChCalPhoneView> on="green" size="sm" label="View" value={pv} onChange={noop} options={[{ value: 'day', label: 'Day' }, { value: 'month', label: 'Month' }, { value: 'list', label: 'List' }]} />
          <span className="ch-btn ch-btn--ghost ch-iconbtn ch-calm-more">
            <Icon icon={Ellipsis} size={18} />
          </span>
        </div>
        {pv !== 'day' && (
          <div className="ch-calm-lead">
            <Line />
          </div>
        )}
      </div>
      {/* The loaded page's own boxes round a view (ui/Swap.tsx): its cards keep their places by them. */}
      <div className="ch-swap">
        <div className="ch-swap__item">
          <div className="ch-swap__body">
            <View pv={pv} day={pv === 'list' ? today : day} player={player} />
          </div>
        </div>
      </div>
    </div>
  );
}
