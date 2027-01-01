'use client';

import { useSearchParams } from 'next/navigation';
import { ChevronDown, ChevronLeft, ChevronRight, Ellipsis, Plus } from 'lucide-react';
import { clockHourLabel } from '../../lib/clock-format';
import { useChClock } from '../../lib/use-clock';
import { useHydrated } from '../../lib/use-hydrated';
import { useClubhouseRole } from '../../shell/context';
import { Button, IconButton } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { Segmented } from '../../ui/Segmented';
import { SkelLine, Skeleton } from '../../ui/States';
import { CAL_END, CAL_HH, CAL_START, dayNum, dowOf, homeView, monthCells, monthName, viewTitle, weekDates, type ChCalView } from './model';
import { useBand } from './use-band';
import { PhoneSkeleton } from './CalendarPhoneSkeleton';
import '../../styles/calendar.css';
import '../../styles/calendar-widgets.css';

/** `?view=` as the route reads it (data/calendar.ts parseView, which is server-only): day, month and agenda, else the week. */
export function skeletonView(v: string | null | undefined): ChCalView {
  return v === 'day' || v === 'month' || v === 'agenda' ? v : 'week';
}

/**
 * The route's loading.tsx: the address already names the view, so the skeleton draws that view, never the week first
 * (GAP-S-17). An address that names nothing opens on the role's own view, a player's on the List (data/calendar.ts).
 */
export function CalendarRouteSkeleton() {
  const q = useSearchParams();
  const role = useClubhouseRole();
  const [view, date, event] = [q.get('view'), q.get('date'), q.get('event')];
  return <CalendarSkeleton view={view || date || event || !role ? skeletonView(view) : homeView(role)} date={date && /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date)) ? date : event ? null : undefined} />;
}

/** The day this device is on, once there is one to ask: the server's own first paint can't know it, and says bars. */
function useDeviceToday(): string | null {
  const here = useHydrated();
  if (!here) return null;
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Stand-ins on the hours: where a team's day usually has something. Column, first hour, last hour. */
const BLOCKS: Record<'day' | 'week', readonly (readonly [number, number, number])[]> = {
  day: [[0, 15.5, 17]],
  week: [
    [1, 11, 12.5],
    [4, 13.5, 14.5],
    [6, 13, 14],
  ],
};

/**
 * The week's and the day's time grid in waiting (views.tsx TimeGrid), in its own classes and at its own size: the pinned
 * head with the days it will show, the all-day row, the hours and the day columns with their hour rules, from the
 * calendar's first hour to its last.
 */
function TimeGridSkeleton({ days, dates, today }: { days: 1 | 7; dates: string[] | null; today: string | null }) {
  const hours = CAL_END - CAL_START;
  const dayRow = useBand();
  const clock = useChClock();
  const cols = Array.from({ length: days }, (_, i) => dates?.[i] ?? null);
  return (
    <div className="ch-wk ch-cal-surface" style={{ ['--ch-cols' as string]: days, ['--ch-hours' as string]: hours, ['--ch-hh' as string]: `${CAL_HH}px` }} aria-hidden="true">
      <div className="ch-wk__top">
        <div className="ch-wk__head" ref={dayRow}>
          <div />
          {cols.map((d, i) => (
            <div key={i} className={'ch-wk__day' + (d && d === today ? ' is-today' : '')} style={{ cursor: 'default' }}>
              <span className="ch-wk__d">{d ? dowOf(d) : <SkelLine line={18} bar={10} width={24} />}</span>
              <span className="ch-wk__n">{d ? dayNum(d) : <Skeleton width={18} height={15} radius={4} />}</span>
            </div>
          ))}
        </div>
        <div className="ch-wk__allday" style={{ gridTemplateRows: 'minmax(26px, auto)' }}>
          <span>All day</span>
        </div>
      </div>
      <div className="ch-wk__grid">
        <div className="ch-wk__rail">
          {Array.from({ length: hours - 1 }, (_, i) => (
            <span key={i} style={{ top: (i + 1) * CAL_HH }}>
              {clockHourLabel(CAL_START + i + 1, clock)}
            </span>
          ))}
        </div>
        {cols.map((d, i) => (
          <div key={i} className={'ch-wk__col' + (d && d === today ? ' is-today' : '')}>
            {BLOCKS[days === 1 ? 'day' : 'week']
              .filter(([c]) => c === i)
              .map(([, a, b]) => (
                <i key={a} className="ch-cal-block" style={{ top: (a - CAL_START) * CAL_HH, height: (b - a) * CAL_HH }} />
              ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/** The month's days are known; whether they hold anything is not. */
function MonthSkeleton({ anchor, today }: { anchor: string | null; today: string | null }) {
  const cells = anchor ? monthCells(anchor) : null;
  const weeks = cells ? cells.length / 7 : 5;
  return (
    <div className="ch-mo ch-cal-surface" aria-hidden="true">
      <div className="ch-mo__dow">
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <div className="ch-mo__grid">
        {Array.from({ length: weeks }, (_, w) => (
          <div key={w} className="ch-mo__week">
            {Array.from({ length: 7 }, (_, d) => {
              const c = cells?.[w * 7 + d];
              return (
                <div key={d} className="ch-mo__gc">
                  <div className={'ch-mo__cell' + (c && anchor && c.date.slice(0, 7) !== anchor.slice(0, 7) ? ' is-out' : '') + (c && c.date === today ? ' is-today' : '')} style={{ cursor: 'default' }}>
                    <span className="ch-mo__n">{c ? dayNum(c.date) : <Skeleton width={18} height={14} radius={4} />}</span>
                    {(d === 1 || d === 4) && <Skeleton width="70%" height={12} />}
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

function ListSkeleton({ today }: { today: string | null }) {
  return (
    <div className="ch-ag" aria-hidden="true">
      <div className="ch-ag__earlier">
        <span className="ch-btn">
          <Skeleton width={132} height={11} radius={5.5} />
        </span>
      </div>
      {[4, 3, 3].map((rows, i) => (
        <div key={i} className="ch-ag__day">
          <div className={'ch-ag__when' + (i === 0 ? ' is-today' : '')}>
            {i === 0 && today ? (
              <>
                <b>Today</b>
                <span>
                  {dowOf(today)}, {monthName(today)} {dayNum(today)}
                </span>
              </>
            ) : (
              <>
                <SkelLine line={24} bar={15} width={88} />
                <SkelLine line={18} bar={12} width={70} />
              </>
            )}
          </div>
          <div className="ch-ag__list ch-cal-surface">
            {Array.from({ length: rows }, (_, n) => (
              <div key={n} className="ch-ag__row" style={{ cursor: 'default' }}>
                <span className="ch-ag__t">
                  <SkelLine line={18} bar={11} width={50} />
                  <SkelLine line={18} bar={11} width={42} />
                </span>
                <span className="ch-ag__dot ch-cal-blank" />
                <span>
                  <SkelLine line={20} bar={12} width={[150, 120, 176, 132][n % 4]!} />
                  <SkelLine line={18} bar={11} width={[110, 136, 120, 148][n % 4]!} />
                </span>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** The side panel, or the week's summary under it: its own headings, and bars for what it will say. */
function PanelSkeleton({ player, today }: { player: boolean; today: string | null }) {
  const words = (i: number) => (
    <>
      <SkelLine line={20} bar={12} width={[126, 104, 120, 98, 116][i % 5]!} />
      <SkelLine line={19} bar={11} width={[160, 148, 132, 150, 140][i % 5]!} />
    </>
  );
  // A coach's row is the attention list's (summary.tsx), a player's the one with its answer beside it (my-tasks.tsx).
  const row = (i: number) =>
    player ? (
      <div key={i} className="ch-mt__li">
        <div>
          <div className="ch-mt__row">
            <span style={{ flex: 1 }}>{words(i)}</span>
            <Skeleton width={85} height={44} radius={22} />
          </div>
        </div>
      </div>
    ) : (
      <div key={i} className="ch-in__need" style={{ cursor: 'default' }}>
        <Skeleton width={28} height={28} radius={8} />
        <span>{words(i)}</span>
        <span />
      </div>
    );
  return (
    <div className="ch-in ch-in--sum" aria-hidden="true">
      <div className={'ch-in__today' + (player ? ' ch-mynext' : '')}>
        <div className="ch-in__kick">
          {!player && today ? (
            <span>
              Today · {dowOf(today)} {dayNum(today)}
            </span>
          ) : (
            <SkelLine line={18} bar={10} width={40} />
          )}
          <SkelLine line={18} bar={10} width={58} />
        </div>
        <SkelLine line={player ? 31 : 28} bar={17} width={player ? 190 : 174} />
        {player ? (
          <>
            <SkelLine line={24} bar={12} width={122} />
            <SkelLine line={24} bar={12} width={104} />
            {/* The answer, after the gap the card gives it. */}
            <SkelLine line={47} bar={12} width={86} />
          </>
        ) : (
          <div className="ch-in__next" style={{ cursor: 'default' }}>
            <Skeleton width={42} height={22} radius={8} />
            <span>
              <SkelLine line={20} bar={11} width={112} />
              <SkelLine line={18} bar={10} width={132} />
              <SkelLine line={18} bar={10} width={56} />
            </span>
          </div>
        )}
      </div>
      <div className="ch-in__sec">
        <div className="ch-in__sechead">
          <b>{player ? 'Needs you' : 'Needs attention'}</b>
          {player ? <SkelLine line={18} bar={10} width={62} /> : <span>Next 7 days</span>}
        </div>
        <div>{Array.from({ length: 3 }, (_, i) => row(i))}</div>
      </div>
      <div className="ch-cw-row" data-of={player ? 'player' : 'coach'}>
        {[player ? 'Your hours' : 'Team hours', 'Next competition', ...(player ? [] : ['Open for everyone'])].map((title, i) => (
          <div key={title} className={'ch-cw' + (i ? '' : ' ch-cw-hours')}>
            <div className="ch-cw__head">
              <Skeleton width={24} height={24} radius={8} />
              <h3>{title}</h3>
              {i > 0 && <SkelLine line={18} bar={10} width={76} />}
            </div>
            <div className="ch-br-fig">
              <Skeleton width={i ? 200 : 96} height={i ? 56 : 64} radius={10} />
            </div>
            {i === 0 && (
              <span className="ch-cw-hours__skel">
                {[0, 46, 24, 0, 62, 46, 24].map((h, n) => (
                  <Skeleton key={n} width={26} height={Math.max(2, h)} radius={3} />
                ))}
              </span>
            )}
          </div>
        ))}
      </div>
      <div className="ch-in__sec ch-in__src">
        <div className="ch-in__sechead">
          <b>Sources</b>
          <SkelLine line={18} bar={10} width={86} />
        </div>
        <div className="ch-in__facts">
          {(player ? [134, 188] : [134, 168, 182]).map((w) => (
            <div key={w} className="ch-in__fact">
              <Skeleton width={28} height={28} radius={8} />
              <SkelLine line={19} bar={11} width={w} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

const LEGEND = [
  ['practice', 'Practice'],
  ['qualifier', 'Competition'],
  ['meeting', 'Meeting'],
] as const;

const still = () => {};

/**
 * Route loading for Calendar (CH-6401): the finished page with only its words missing. The masthead, the view the address
 * names and the panel stand in the loaded page's own classes, so nothing moves when it lands. What is known already is
 * drawn: the dates, the views, the hours, each card's heading. The controls show and can't be pressed yet.
 */
export function CalendarSkeleton({ view = 'week', date }: { view?: ChCalView; /** The address's day; null when it names an event, whose day isn't known. */ date?: string | null } = {}) {
  const today = useDeviceToday();
  const player = useClubhouseRole() === 'player';
  const anchor = date === undefined ? today : date;
  const title = anchor ? viewTitle(view === 'agenda' ? 'month' : view, anchor) : null;
  const stepped = view !== 'agenda';
  return (
    <main className="ch-cal ch-cal--skel" aria-busy="true" aria-label="Loading the calendar" data-ch-code="CH-6401" data-canopy="" data-view={view}>
      <div className="ch-cal-notes" />
      <div className="ch-cal-head" inert>
        <header className="ch-cal-mast" data-canopy-head="tight">
          <div className="ch-cal-mast__l">
            <div className="ch-cal-title">
              <h1>{title ? title.main : <Skeleton width={186} height={26} radius={10} />}</h1>
              {title?.year && <span className="ch-cal-title__yr">{title.year}</span>}
              <Icon icon={ChevronDown} size={16} />
            </div>
            <div className="ch-cal-sub">
              <SkelLine line={18} bar={11} width={226} />
            </div>
          </div>
          <div className="ch-cal-date-nav">
            {stepped && (
              <span className="ch-cal-step">
                <IconButton data-ctl="CTL-P006-204" icon={ChevronLeft} label="Previous" onClick={still} />
                <IconButton data-ctl="CTL-P006-205" icon={ChevronRight} label="Next" onClick={still} />
              </span>
            )}
          </div>
          <div className="ch-cal-tools">
            <IconButton data-ctl="CTL-P006-206" icon={Ellipsis} variant="secondary" label="More" onClick={still} />
            {!player && (
              <Button data-ctl="CTL-P006-207" variant="primary" leftIcon={Plus} kbd="N" onClick={still}>
                New event
              </Button>
            )}
          </div>
        </header>
        <div className="ch-cal-bar">
          <div className="ch-cal-viewctl ch-br-seg">
            <Segmented<ChCalView>
              on="green"
              label="View"
              value={view}
              onChange={still}
              options={[
                { value: 'day', label: 'Day' },
                { value: 'week', label: 'Week' },
                { value: 'month', label: 'Month' },
                { value: 'agenda', label: 'List' },
              ]}
            />
          </div>
          {!player && (
            <div className="ch-pp">
              <div className="ch-pp__trigger">
                <span className="ch-pp__stack">
                  {[0, 1, 2, 3, 4].map((i) => (
                    <Skeleton key={i} width={26} height={26} radius={13} />
                  ))}
                </span>
                <span className="ch-pp__txt">
                  <SkelLine line={18} bar={11} width={64} />
                  <SkelLine line={16} bar={10} width={140} />
                </span>
              </div>
            </div>
          )}
        </div>
        {view === 'week' && (
          <div className="ch-cw-brief">
            {[42, 104, 42].map((w, i) => (
              <span key={i} className="ch-cw-brief__c">
                <Skeleton width={w} height={42} radius={10} />
                <span className="ch-cw-brief__t">
                  <SkelLine line={21} bar={12} width={128} />
                  <SkelLine line={18} bar={10} width={96} />
                </span>
              </span>
            ))}
          </div>
        )}
      </div>
      <div className="ch-cal-body" data-view={view}>
        <div style={{ minWidth: 0 }}>
          {view === 'week' && <TimeGridSkeleton days={7} dates={anchor ? weekDates(anchor) : null} today={today} />}
          {view === 'day' && <TimeGridSkeleton days={1} dates={anchor ? [anchor] : null} today={today} />}
          {view === 'month' && <MonthSkeleton anchor={anchor} today={today} />}
          {view === 'agenda' && <ListSkeleton today={today} />}
          {view !== 'agenda' && (
            <div className="ch-cal-foot" aria-hidden="true">
              <div className="ch-cal-legend">
                {[...LEGEND, ...(view === 'month' ? [] : [['class', 'Classes'] as const]), ...(view !== 'day' ? [['travel', 'Travel'] as const] : []), ...(view === 'week' && !player ? [['busy', 'Busy'] as const] : [])].map(([kind, word]) => (
                  <span key={kind}>
                    <i className={`ch-dot-${kind}`} />
                    {word}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
        <div className="ch-in-wrap ch-cal-surface" data-under={view === 'week' ? '' : undefined}>
          <PanelSkeleton player={player} today={today} />
        </div>
      </div>
      <PhoneSkeleton view={view} />
    </main>
  );
}
