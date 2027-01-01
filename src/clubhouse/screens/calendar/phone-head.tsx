'use client';

// The iPhone page's green head, and the parts that open and close its cards. Used only by CalendarPhone.tsx.
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { CalendarCheck, ChevronLeft, ChevronRight, Ellipsis, TriangleAlert } from 'lucide-react';
import { Icon } from '../../ui/Icon';
import { IconButton } from '../../ui/Button';
import { Menu, type MenuItem } from '../../ui/Menu';
import { Segmented } from '../../ui/Segmented';
import { DigitRoll } from '../../ui/DigitRoll';
import { plural, pluralWord } from '../../lib/plural';
import { useChReducedMotion } from '../../lib/reduced-motion';
import { dayNum, dowOf, monthKey, monthName, yearOf, type ChCalEvent } from './model';

/** The phone's three views (board: Day, Month, List); the desktop's week is the phone's Day. */
export type ChCalPhoneView = 'day' | 'month' | 'list';

const isTeam = (e: ChCalEvent) => e.type !== 'class' && e.type !== 'busy' && !e.cancelled && !e.notInvited;
const shortDay = (d: string) => `${dowOf(d)}, ${monthName(d).slice(0, 3)} ${dayNum(d)}`;

/** A line whose figures roll when they change. */
const Rolled = ({ line }: { line: string }) => <>{line.split(/(\d+)/).map((p, i) => (/^\d+$/.test(p) ? <DigitRoll key={i} value={p} /> : p))}</>;

/** The coach's line: what needs them this week (`attentionLine`). It fades when nothing is left, with its last words. */
export function Attn({ line, onOpen, week: say }: { line?: string | null; onOpen?: () => void; /** The strip shows another week, so the line names its own. */ week?: boolean }) {
  const [held, setHeld] = useState(line ?? null);
  if (line && line !== held) setHeld(line);
  const full = (line ?? held)?.replace(' · ', ', ');
  // The strip above shows which week it is, so the line leaves "this week" to VoiceOver.
  const week = !say && full?.endsWith(' this week');
  // Shown, the two words stay together when the line wraps.
  const said = week ? full!.slice(0, -' this week'.length) : full?.replace(/ this week$/, ' this\u00a0week');
  if (!said || !onOpen) return null;
  return (
    <div className="ch-calm-fold" data-off={line ? undefined : ''} inert={!line}>
      {/* Opening it is navigation, so it is silent (D-70). */}
      <button data-ctl="CTL-P006-173" type="button" className="ch-calm-attn ch-num" onClick={onOpen}>
        <span className="ch-calm-attn__ic">
          <Icon icon={TriangleAlert} size={15} />
        </span>
        <span>
          <Rolled line={said} />
          {week && <span className="ch-sr-only"> this week</span>}
        </span>
        <Icon icon={ChevronRight} size={16} />
      </button>
    </div>
  );
}

/** The top bar's title: "Calendar", then the date once the big date has scrolled under the bar. */
export function BarTitle({ anchor, pv }: { anchor: string; pv: ChCalPhoneView }) {
  return (
    <span className="ch-calm-bartitle">
      <span>Calendar</span>
      {pv === 'day' ? (
        // Written date first and drawn weekday first: where both don't fit, the weekday goes and the date stays whole.
        <span className="ch-calm-bartitle__day" aria-hidden="true">
          <span>{shortDay(anchor).split(', ')[1]}</span>
          <span>{dowOf(anchor)},&nbsp;</span>
        </span>
      ) : (
        <span aria-hidden="true">{monthName(anchor)}</span>
      )}
    </span>
  );
}

/** How far the big date fades over, in px of the page's scroll, and how far along it the bar takes the date. */
const FADE_PX = 44;
const UNDER = 0.4;
/** Stopped part way for this long, the date goes on to the nearer end. */
const REST_MS = 140;

/** Writes how far the big date has gone (0 to 1) on the date itself, and marks the page once the bar should say it. */
function useSettle(date: RefObject<HTMLElement | null>) {
  const reduced = useChReducedMotion();
  useEffect(() => {
    let raf = 0;
    let rest = 0;
    let held = false;
    let last = '';
    const root = document.documentElement;
    const read = () => {
      raf = 0;
      const y = Math.max(0, window.scrollY);
      const s = Math.min(1, y / FADE_PX);
      if (String(s) !== last) date.current?.style.setProperty('--ch-calm-s', (last = String(s)));
      root.toggleAttribute('data-ch-calm-under', s > UNDER);
    };
    const settle = () => {
      const y = window.scrollY;
      if (held || y <= 0 || y >= FADE_PX) return;
      window.scrollTo({ top: y < FADE_PX / 2 ? 0 : FADE_PX, behavior: reduced ? 'auto' : 'smooth' });
    };
    const wait = () => {
      window.clearTimeout(rest);
      rest = window.setTimeout(settle, REST_MS);
    };
    const on = () => {
      raf ||= requestAnimationFrame(read);
      wait();
    };
    const down = () => void (held = true);
    const up = (e: TouchEvent) => {
      held = e.touches.length > 0;
      wait();
    };
    const page = { passive: true } as const;
    window.addEventListener('scroll', on, page);
    window.addEventListener('touchstart', down, page);
    window.addEventListener('touchend', up, page);
    window.addEventListener('touchcancel', up, page);
    read();
    return () => {
      window.removeEventListener('scroll', on);
      window.removeEventListener('touchstart', down);
      window.removeEventListener('touchend', up);
      window.removeEventListener('touchcancel', up);
      window.clearTimeout(rest);
      cancelAnimationFrame(raf);
      root.removeAttribute('data-ch-calm-under');
    };
  }, [date, reduced]);
}

/** The date, its year and the team's zone, the view switch and More; under them on Month and List what comes first (`lead`). */
export function PhoneHead({
  pv,
  setPv,
  anchor,
  away,
  goToday,
  more,
  zone,
  zoneGap,
  lead,
  said,
}: {
  pv: ChCalPhoneView;
  setPv: (v: ChCalPhoneView) => void;
  anchor: string;
  /** The page is on another day (another month on Month): the floating Today key shows. */
  away: boolean;
  goToday: () => void;
  more?: MenuItem[];
  zone: string;
  /** CAL-11: the device is in another zone; worked out for the day on show, so a DST change is right. */
  zoneGap: string | null;
  /** The coach's line or the player's next event; Day shows it under the week strip instead (`DayTop`). */
  lead?: ReactNode;
  /** A quiet line when nothing leads, as on Day. */
  said?: string | null;
}) {
  const date = useRef<HTMLDivElement | null>(null);
  const title = useRef<HTMLHeadingElement | null>(null);
  useSettle(date);
  return (
    <>
      <header className="ch-calm-mast" data-pv={pv}>
        <div className="ch-calm-mast__row ch-br-seg">
          <div className="ch-calm-mast__t" ref={date}>
            <h2 ref={title} tabIndex={-1}>{pv === 'day' ? shortDay(anchor) : monthName(anchor)}</h2>
            <p>
              {yearOf(anchor)}, {zone.replace(/ time$/i, '')}
              {zoneGap && <span className="ch-zone-gap"> ({zoneGap})</span>}
            </p>
          </div>
          <Segmented<ChCalPhoneView>
            redraws
            on="green"
            size="sm"
            label="View"
            value={pv}
            onChange={setPv}
            options={[
              { value: 'day', label: 'Day' },
              { value: 'month', label: 'Month' },
              { value: 'list', label: 'List' },
            ]}
          />
          {/* Row 81: More beside the view switch; the top bar keeps its one action (B10.1). A menu anchored to the key, not a
              sheet with a title, a grab and a Close (CALMORE-03, S3.5). */}
          {!!more?.length && <Menu label="More" items={more} trigger={(t) => <IconButton data-ctl="CTL-P006-023" icon={Ellipsis} label="More" className="ch-calm-more" menu={t} />} />}
        </div>
        {/* Always there, empty when nothing can be said, so the first card never moves. */}
        {pv !== 'day' && (
          <div className="ch-calm-lead">
            {lead}
            {said && <span className="ch-calm-needs__ok">{said}</span>}
          </div>
        )}
      </header>
      {/* B10.4: floats at the foot while the page is away from today, and fades when it is back. */}
      <button data-ctl="CTL-P006-020" type="button" className="ch-calm-today" data-on={away ? '' : undefined} inert={!away} aria-hidden={!away || undefined} onClick={(e) => {
          // The key goes inert as the page comes back, so the date takes the keyboard's place.
          if (document.activeElement === e.currentTarget) title.current?.focus({ preventScroll: true });
          goToday();
        }}>
        <Icon icon={CalendarCheck} size={17} />
        Today
      </button>
    </>
  );
}

/** Day, under the week strip: what comes first and the two day arrows, then the notices for reads that failed. */
export function DayTop({
  light,
  lead,
  said,
  onStep,
  notices,
}: {
  /** The sun's path over the day's events (`DayLight`). */
  light?: ReactNode;
  /** The coach's line or the player's next event. */
  lead?: ReactNode;
  /** A quiet line when nothing leads ("Nothing needs you this week"). */
  said?: string | null;
  onStep: (dir: 1 | -1) => void;
  notices?: ReactNode;
}) {
  return (
    <>
      {light}
      <div className="ch-calm-needs">
        {lead}
        {said && <span className="ch-calm-needs__ok">{said}</span>}
        {/* P006 D5, B2, EAR-C46: the day before and after, the step a swipe gives, for VoiceOver and the keyboard. */}
        <span className="ch-calm-needs__n">
          <IconButton data-ctl="CTL-P006-024" icon={ChevronLeft} label="Previous day" size="sm" onClick={() => onStep(-1)} />
          <IconButton data-ctl="CTL-P006-025" icon={ChevronRight} label="Next day" size="sm" onClick={() => onStep(1)} />
        </span>
      </div>
      {notices && <div className="ch-calm-notes">{notices}</div>}
    </>
  );
}

/** Month: the card round `MonthGrid`, headed by the month's team events and its arrows (AX-4: a button path beside the swipe). */
export function MonthCard({ anchor, events, onStep, failed, children }: { anchor: string; events: ChCalEvent[]; onStep: (dir: 1 | -1) => unknown; /** The events didn't load: no count to give, but the month can still be left. */ failed?: boolean; children: ReactNode }) {
  // A run of days is one event.
  const n = new Set(events.filter((e) => monthKey(e.date) === monthKey(anchor) && isTeam(e)).map((e) => e.id)).size;
  return (
    <div className="ch-calm-mcard">
      <div className="ch-calm-mcard__h">
        <b className="ch-num">{failed ? monthName(anchor) : n ? `${n} team ${pluralWord(n, 'event')}` : 'No team events'}</b>
        <span>
          <IconButton data-ctl="CTL-P006-021" icon={ChevronLeft} label="Previous month" size="sm" onClick={() => onStep(-1)} />
          <IconButton data-ctl="CTL-P006-022" icon={ChevronRight} label="Next month" size="sm" onClick={() => onStep(1)} />
        </span>
      </div>
      {children}
    </div>
  );
}

/** What a day holds, in parts: "4 events", "2 classes or busy blocks". A cancelled event is listed but not counted, as the desk's. */
export function dayCounts(list: ChCalEvent[], coach: boolean): string[] {
  const blocks = list.filter((e) => (e.type === 'class' || (e.type === 'busy' && !e.prospect)) && !e.cancelled).length;
  const prospects = list.filter((e) => e.prospect).length;
  const notMine = list.filter((e) => e.notInvited && !e.cancelled).length;
  const called = list.filter((e) => e.cancelled).length;
  return [
    plural(list.filter(isTeam).length, 'event'),
    blocks > 0 && `${blocks} ${coach ? pluralWord(blocks, 'class or busy block', 'classes or busy blocks') : pluralWord(blocks, 'class', 'classes')}`,
    prospects > 0 && plural(prospects, 'prospect'),
    notMine > 0 && `${notMine} not yours`,
    called > 0 && `${called} cancelled`,
  ].filter((x): x is string => !!x);
}

/** The day card's last line. The day's heading already says it to VoiceOver, so this one is for the eye. */
export function DayAfter({ counts }: { counts: string[] }) {
  return (
    <p className="ch-calm-count ch-num" aria-hidden="true">
      {counts.join(', ')}
    </p>
  );
}
