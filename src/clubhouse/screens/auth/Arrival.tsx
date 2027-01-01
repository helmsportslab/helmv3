'use client';

import { CalendarDays, CalendarPlus, Check, ChevronRight, CircleAlert, Flag, UserPlus, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { Component, use, useEffect, type MouseEvent, type ReactNode } from 'react';
import { changeWords, leafOf, type ChArrival, type ChArrivalNext, type ChArrivalRound, type ChArrivalWeek } from '../../data/arrival-shape';
import { formatToPar } from '../../lib/format';
import { plural } from '../../lib/plural';
import { chReport } from '../../lib/track';
import { useChClockText } from '../../lib/use-clock';
import { BrassSeat } from '../../ui/Brass';
import { Icon } from '../../ui/Icon';

/** Leaves the welcome for a page, through the same hand-over Continue uses. */
export type ArrivalGo = (to: string) => void;

/** A plain press hands over; a press that asks for a new tab is the browser's. */
export const handOver = (go: ArrivalGo, href: string) => (e: MouseEvent) => {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
  e.preventDefault();
  go(href);
};

const Opens = () => <Icon icon={ChevronRight} size={16} className="ch-au-wg__go" />;

/** A widget with no figure yet: it says what is true, never calls a failed read empty, and opens the page that settles it. */
function Quiet({ icon, feature, k, title, body, failed, code, href, go, 'data-ctl': ctl }: { icon: LucideIcon; /** It holds the green card's place: the board keeps its lead. */ feature?: boolean; k: string; title: string; body: string; failed?: boolean; code: string; href: string; go: ArrivalGo; 'data-ctl': string }) {
  return (
    <Link data-ctl={ctl} href={href} prefetch={false} className="ch-au-wg" data-quiet="" data-feature={feature ? '' : undefined} data-failed={failed ? '' : undefined} data-ch-code={code} data-ch-press-scale=".98" onClick={handOver(go, href)}>
      {failed ? (
        <span className="ch-au-wg__warn" aria-hidden="true">
          <Icon icon={CircleAlert} size={16} />
        </span>
      ) : (
        <BrassSeat icon={icon} tone={feature ? 'green' : 'wash'} size={feature ? 'lg' : 'md'} />
      )}
      <span className="ch-au-wg__main">
        <span className="ch-au-wg__k">{k}</span>
        <b className="ch-au-wg__t">{title}</b>
        <span className="ch-au-wg__s">{body}</span>
      </span>
      <Opens />
    </Link>
  );
}

export function NextUp({ next, role, go }: { next: ChArrivalNext; role: ChArrival['role']; go: ArrivalGo }) {
  const clock = useChClockText();
  if (next.status === 'failed') return <Quiet data-ctl="CTL-P015-113" icon={CalendarDays} go={go} href="/golf/dashboard/calendar" k="Next up" failed code="CH-15202" title="The calendar didn’t load" body="Open Calendar to try again." />;
  if (next.status === 'none') return <Quiet data-ctl="CTL-P015-114" icon={role === 'coach' ? CalendarPlus : CalendarDays} feature go={go} href={role === 'coach' ? '/golf/dashboard/calendar?new=1' : '/golf/dashboard/calendar'} k="Next up" code="CH-15304" title="Nothing coming up" body={role === 'coach' ? 'Add an event and it shows here.' : 'The next event your coach adds shows here.'} />;
  const leaf = leafOf(next.date);
  return (
    <Link data-ctl="CTL-P015-109" href={next.href} prefetch={false} className="ch-au-wg" data-feature="" data-ch-press-scale=".98" onClick={handOver(go, next.href)}>
      <span className="ch-au-wg__leaf" aria-hidden="true">
        <em>{leaf.month}</em>
        <b className="ch-num">{leaf.day}</b>
      </span>
      <span className="ch-au-wg__main">
        <span className="ch-au-wg__k">Next up · {next.kind}</span>
        <b className="ch-au-wg__t">{next.title}</b>
        <span className="ch-au-wg__s ch-num">{[next.when, next.time && clock(next.time)].filter(Boolean).join(' · ')}</span>
        {next.place && <span className="ch-au-wg__s">{next.place}</span>}
        {next.reply && (
          <span className="ch-au-wg__foot">
            <span className="ch-au-wg__reply" data-going={next.reply === 'going' ? '' : undefined}>
              <Icon icon={next.reply === 'needed' ? CircleAlert : Check} size={14} />
              {next.reply === 'needed' ? 'Needs your reply' : 'You’re going'}
            </span>
          </span>
        )}
      </span>
      <Opens />
    </Link>
  );
}

function LastRound({ round, go }: { round: ChArrivalRound; go: ArrivalGo }) {
  if (round.status === 'failed') return <Quiet data-ctl="CTL-P015-115" icon={Flag} go={go} href="/golf/dashboard/rounds" k="Your last round" failed code="CH-15203" title="Your rounds didn’t load" body="They’re safe. Open Rounds to try again." />;
  if (round.status === 'none') return <Quiet data-ctl="CTL-P015-116" icon={Flag} go={go} href="/golf/dashboard/rounds/new" k="Your last round" code="CH-15305" title="No rounds yet" body="Post your first one. It starts your stats." />;
  if (round.status === 'unscored') return <Quiet data-ctl="CTL-P015-119" icon={Flag} go={go} href="/golf/dashboard/rounds" k="Your last round" code="CH-15307" title="No score saved" body="Your finished rounds are in Rounds." />;
  const change = changeWords(round.change, round.holes);
  return (
    <Link data-ctl="CTL-P015-110" href={round.href} prefetch={false} className="ch-au-wg" data-ch-press-scale=".98" onClick={handOver(go, round.href)}>
      <span className="ch-au-wg__main">
        <span className="ch-au-wg__k">Your last round</span>
        <span className="ch-au-wg__fig">
          <b className="ch-num">{round.score}</b>
          {round.toPar !== null && <em className="ch-num">{formatToPar(round.toPar)}</em>}
          {round.holes !== 18 && <i>{plural(round.holes, 'hole')}</i>}
        </span>
        <span className="ch-au-wg__s">
          {round.course} · {round.day}
        </span>
        {change && (
          <span className="ch-au-wg__foot">
            <span className="ch-au-wg__s" data-good={round.change !== null && round.change < 0 ? '' : undefined}>
              {change}
            </span>
          </span>
        )}
      </span>
      <Opens />
    </Link>
  );
}

/** Columns for the week: the busiest day is full height, a day with no round is its own short mark. */
function WeekBars({ days }: { days: Extract<ChArrivalWeek, { status: 'week' }>['days'] }) {
  const top = Math.max(1, ...days.map((d) => d.rounds));
  return (
    <span className="ch-au-wg__bars" aria-hidden="true">
      {days.map((d) => (
        <span key={d.date} data-today={d.today ? '' : undefined} data-none={d.rounds === 0 ? '' : undefined}>
          <i style={{ ['--ch-au-bar' as string]: String(d.rounds / top) }} />
          <em>{d.letter}</em>
        </span>
      ))}
    </span>
  );
}

function TeamWeek({ week, go }: { week: ChArrivalWeek; go: ArrivalGo }) {
  if (week.status === 'failed') return <Quiet data-ctl="CTL-P015-117" icon={Flag} go={go} href="/golf/dashboard/rounds" k="Team rounds" failed code="CH-15204" title="Team rounds didn’t load" body="Open Rounds to try again." />;
  if (week.roster === 0) return <Quiet data-ctl="CTL-P015-118" icon={UserPlus} go={go} href="/golf/dashboard/roster" k="Team rounds" code="CH-15306" title="No players yet" body="Invite them from Roster and their rounds show here." />;
  return (
    <Link data-ctl="CTL-P015-111" href={week.href} prefetch={false} className="ch-au-wg" data-ch-press-scale=".98" onClick={handOver(go, week.href)}>
      <span className="ch-au-wg__main">
        <span className="ch-au-wg__k">Team rounds</span>
        <span className="ch-au-wg__fig">
          <b className="ch-num">{week.rounds}</b>
          <i>in 7 days</i>
        </span>
        <span className="ch-au-wg__s ch-num">
          {week.posted} of {plural(week.roster, 'player')} posted
        </span>
        <WeekBars days={week.days} />
      </span>
      <Opens />
    </Link>
  );
}

/**
 * The cards arrive in the same response as the greeting. If that response is cut off before they do, the page keeps its
 * greeting, its news and Continue, and only the cards go.
 */
export class ArrivalBoundary extends Component<{ children: ReactNode; onFailed?: (waiting: boolean) => void }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(error: unknown) {
    chReport(error, { surface: 'auth.welcome', action: 'arrival', severity: 'low' });
    this.props.onFailed?.(false);
  }
  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** The two widgets, once read. Null (no team, or the team couldn't be told) draws nothing and the greeting stands alone. */
export function Arrival({ load, go, onLanded }: { load: Promise<ChArrival | null> | ChArrival | null; go: ArrivalGo; /** Once, when the cards are on the page: whether one of them is waiting for an answer. */ onLanded?: (waiting: boolean) => void }): ReactNode {
  const arrival = load instanceof Promise ? use(load) : load;
  const waiting = arrival?.next.status === 'event' && arrival.next.reply === 'needed';
  useEffect(() => onLanded?.(waiting), [onLanded, waiting]);
  if (!arrival) return null;
  return (
    <>
      <NextUp next={arrival.next} role={arrival.role} go={go} />
      {arrival.role === 'player' ? <LastRound round={arrival.round} go={go} /> : <TeamWeek week={arrival.week} go={go} />}
    </>
  );
}

/** The green card before its event: the day's leaf and its lines, held at their own sizes. */
export const NextUpShape = () => (
  <span className="ch-au-wg" data-shape="" data-feature="" aria-hidden="true">
    <span className="ch-au-wg__leaf" />
    <span className="ch-au-wg__main">
      <i data-w="k" />
      <i data-w="t" />
      <i data-w="s" />
    </span>
  </span>
);

/** The same two cards, empty, while the reads are on their way: the size they will be, so nothing under them moves. */
export function ArrivalShapes() {
  return (
    <>
      <NextUpShape />
      <span className="ch-au-wg" data-shape="" aria-hidden="true">
        <span className="ch-au-wg__main">
          <i data-w="k" />
          <i data-w="fig" />
          <i data-w="s" />
          <i data-w="bars" />
        </span>
      </span>
    </>
  );
}
