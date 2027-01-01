'use client';

// The cards under the iPhone's Day and Month, and the facts on a day's rows. Used by CalendarPhone.tsx.
import { Bus, CalendarDays, CalendarPlus, Check, ChevronRight, ClipboardList, Flag, GraduationCap, Lock, MessagesSquare, Sunset, Target, Trophy, UserX, UsersRound, type LucideIcon } from 'lucide-react';
import { Icon } from '../../ui/Icon';
import { SkelLine } from '../../ui/States';
import { useChClock } from '../../lib/use-clock';
import { plural, pluralWord } from '../../lib/plural';
import { acceptedOf, hoursWords, outOf, type ChNextComp, type ChWeekLoad } from './day-facts';
import { addDays, dayNum, dowOf, fmtHour, monthName, type ChCalEvent, type ChCalPerson, type ChCalType } from './model';
import type { ChNow } from './views';

const shortDay = (d: string) => `${dowOf(d)}, ${monthName(d).slice(0, 3)} ${dayNum(d)}`;

/** The picture each kind of event sits under on the day's rail. */
export const SEAT: Record<ChCalType, LucideIcon> = { practice: Target, qualifier: Flag, tournament: Trophy, meeting: MessagesSquare, travel: Bus, class: GraduationCap, other: CalendarDays, busy: Lock };

/* ---- The week's hours ---- */

/** The scale's top: an even number of hours the longest day fits under, never less than four. */
const topOf = (max: number) => Math.max(4, Math.ceil(max / 2) * 2);

/** Hours short enough to stand over a bar: "2 h", "2 h 15". Never "2:15", which reads as a time of day. */
const short = (h: number) => hoursWords(h).replace(/(h \d+) min$/, '$1');

/** How the week's hours stand against the week before, in words; null when that week wasn't read. */
function against(hours: number, last: number | null): string | null {
  if (last == null) return null;
  const d = Math.round((hours - last) * 4) / 4;
  return d === 0 ? 'The same as the week before' : `${hoursWords(Math.abs(d))} ${d > 0 ? 'more' : 'less'} than the week before`;
}

export function WeekHours({ week, last, chosen, now, coach, onDay }: { week: ChWeekLoad; /** The week before's hours, when it was read and all of them are known. */ last: number | null; chosen: string; now: ChNow; coach: boolean; onDay: (d: string) => void }) {
  // Hours are said for the events that have them, and never set against a week where some have none.
  const clocked = week.n - week.untimed;
  const own = !coach && week.classes > 0;
  const top = topOf(Math.max(...week.days.map((d) => d.hours + (own ? d.classes : 0))));
  /** How far down a bar of these hours starts; never so short that it can't be seen. */
  const down = (h: number) => Math.round((1 - Math.max(h / top, 0.05)) * 1000) / 10;
  const here = week.days.some((d) => d.date === now.date);
  const name = here ? 'This week' : `Week of ${monthName(week.days[0]!.date).slice(0, 3)} ${dayNum(week.days[0]!.date)}`;
  const trend = week.n && !week.untimed ? against(week.hours, last) : null;
  return (
    <section className="ch-pcard ch-pcard--week" aria-label={`${name}, hours with the team`}>
      <div className="ch-pcard__h">
        <h3>{name}</h3>
        <span className="ch-num">{plural(week.n, 'event')}{week.untimed > 0 && clocked > 0 ? `, hours for ${clocked}` : ''}</span>
      </div>
      <p className="ch-pcard__fig ch-num">
        {week.untimed > 0 && !clocked ? 'Lasting all day, with no hours to add up' : <><b>{hoursWords(week.hours)}</b> with the team</>}
      </p>
      {trend && <p className="ch-pcard__sub ch-num">{trend}</p>}
      <div className="ch-wh">
        <div className="ch-wh__y ch-num" aria-hidden="true">
          <span>{top} h</span>
          <span>{top / 2}</span>
          <span>0</span>
        </div>
        <ol>
          {week.days.map((d) => {
            const said = [d.major ? 'competition' : null, d.hours ? `${hoursWords(d.hours)} with the team` : null, d.whole ? 'all day' : null, own && d.classes ? `${hoursWords(d.classes)} of class` : null].filter(Boolean).join(', ') || (d.n ? plural(d.n, 'event') : 'nothing on');
            const on = d.date === chosen;
            return (
              // By its place in the week, so another week's bars move from these.
              <li key={dowOf(d.date)}>
                <button type="button" data-ctl="CTL-P006-251" aria-pressed={on} aria-label={`${dowOf(d.date).slice(0, 1)}, ${dowOf(d.date)} ${dayNum(d.date)}: ${said}`} className={d.date === now.date ? 'is-today' : undefined} onClick={() => onDay(d.date)}>
                  {/* The chosen day's hours, and a flag on a day of competition, over its bar. */}
                  <span className="ch-wh__v ch-num" style={{ transform: `translateY(${d.whole ? 0 : Math.round((1 - Math.min(1, (d.hours + (own ? d.classes : 0)) / top)) * 72)}px)` }} data-v={!d.major && on && d.hours > 0 ? short(d.hours) : undefined} aria-hidden="true">
                    {d.major && <Icon icon={Flag} size={12} />}
                  </span>
                  <span className="ch-wh__c" aria-hidden="true">
                    {d.whole && <i className="is-whole" />}
                    {/* Full height, slid down to its hours, so a new week's bars move and keep their round tops. Class stands on the team's hours. */}
                    {own && <i className="is-class" style={{ transform: `translateY(${d.classes ? down(d.hours + d.classes) : 101}%)` }} />}
                    <i className={`is-team${own && d.classes && d.hours ? ' is-under' : ''}`} style={{ transform: `translateY(${d.hours ? down(d.hours) : 101}%)` }} />
                  </span>
                  <span className="ch-wh__d" aria-hidden="true">{dowOf(d.date).slice(0, 1)}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
      {(own || week.days.some((d) => d.whole)) && (
        <div className="ch-wh__k" aria-hidden="true">
          <span><i className="is-team" />Team</span>
          {own && <span><i className="is-class" />Class</span>}
          {week.days.some((d) => d.whole) && <span><i className="is-whole" />All day</span>}
        </div>
      )}
    </section>
  );
}

/** The week's card in waiting. */
export function WeekHoursSkeleton() {
  return (
    <div className="ch-pcard ch-pcard--week">
      <div className="ch-pcard__h">
        <SkelLine line={23} bar={14} width={92} />
        <SkelLine line={19} bar={10} width={58} />
      </div>
      <div className="ch-pcard__fig">
        <SkelLine line={34} bar={22} width={156} />
      </div>
      <SkelLine line={19} bar={10} width={204} />
      <div className="ch-wh">
        <div className="ch-wh__y" />
        <ol>
          {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
            <li key={i}>
              <span className="ch-wh__c" />
              <span className="ch-wh__d">{d}</span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

/* ---- The next time nobody is busy ---- */

export function FreeNext({ at, known, of, today, onNew }: { at: { date: string; from: number; to: number } | null; /** Players whose classes are saved. */ known: number; of: number; today: string; onNew: (date: string, window: [number, number]) => void }) {
  const clock = useChClock();
  const day = at && (at.date === addDays(today, 1) ? 'Tomorrow' : shortDay(at.date));
  return (
    <section className="ch-pcard ch-pcard--free" aria-label="Next open time">
      <span className="ch-pcard__seat" aria-hidden="true">
        <Icon icon={UsersRound} size={19} />
      </span>
      <div>
        <h3>{at ? 'Next open time' : 'No open two hours in the next 7 days'}</h3>
        {at && (
          <p className="ch-pcard__fig ch-num">
            <b>{day}</b> {fmtHour(at.from, false, clock)} to {fmtHour(at.to, true, clock)}
          </p>
        )}
        {at && <p className="ch-pcard__sub ch-num">{known >= of ? `Nobody has a class or an event, all ${of} players checked` : known ? `Nobody is busy. Classes are saved for ${known} of ${of} players` : 'No team events. No class schedules saved yet'}</p>}
      </div>
      {at && (
        <button type="button" data-ctl="CTL-P006-252" className="ch-pcard__go" aria-label={`New event, ${day}, ${fmtHour(at.from, true, clock)}`} onClick={() => onNew(at.date, [at.from, at.to])}>
          <Icon icon={CalendarPlus} size={19} />
        </button>
      )}
    </section>
  );
}

/* ---- What the month builds toward ---- */

const LINEUP = { none: 'No lineup yet', draft: 'Lineup in draft', published: 'Lineup published', locked: 'Lineup locked' } as const;

export function NextComp({ next, coach, onOpen }: { next: ChNextComp; coach: boolean; onOpen: (id: string, date: string) => void }) {
  const { e, days, live } = next;
  const facts = [
    next.rounds ? plural(next.rounds, 'round') : null,
    !live ? (next.practices ? `${plural(next.practices, 'practice')} before it` : 'No practice before it') : null,
    coach && e.round ? LINEUP[e.round.lineup] : null,
  ].filter((x): x is string => !!x);
  const lead = live ? 'Under way' : days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : null;
  return (
    <button type="button" data-ctl="CTL-P006-253" className="ch-pcard ch-pcard--comp" onClick={() => onOpen(e.id, e.date)}>
      <span className="ch-pcard__count ch-num">
        {live ? (
          <Icon icon={Flag} size={22} />
        ) : lead ? (
          <>
            <b>{dayNum(e.date)}</b>
            <span>{dowOf(e.date)}</span>
          </>
        ) : (
          <>
            <b>{days}</b>
            <span>{pluralWord(days, 'day')}</span>
          </>
        )}
      </span>{' '}
      <span className="ch-pcard__b">
        <span className="ch-pcard__k">{lead ?? 'Next competition'}</span> <b>{next.name}</b>{' '}
        <span className="ch-num">{[shortDay(e.date), e.location].filter(Boolean).join(', ')}</span>{' '}
        {facts.length > 0 && <span className="ch-pcard__f ch-num">{facts.join(', ')}</span>}
      </span>
      <Icon icon={ChevronRight} size={17} />
    </button>
  );
}

/* ---- What stands on a day's row ---- */

/** Fills with brass as the yeses come in, green once everyone has said so. */
function Meter({ yes, of }: { yes: number; of: number }) {
  return (
    <i className="ch-rf__m" data-all={yes >= of ? '' : undefined}>
      <i style={{ transform: `scaleX(${of ? yes / of : 0})` }} />
    </i>
  );
}

const PLAN = { none: 'No plan yet', draft: 'Plan in draft', published: 'Plan ready', edited: 'Plan edits not published' } as const;

/** What a row still needs or already has: who is coming, and the practice's plan. For the eye; the row's hidden words say it too. */
export function rowFacts(e: ChCalEvent, { coach, replies, over, out = 0, dark }: { /** Replies still out. */ out?: number;  coach: boolean; /** The replies were read. */ replies: boolean; over: boolean; /** Hours it runs past sunset. */ dark?: number | null }): { accepted: { yes: number; of: number } | null; plan: string | null; dark: string | null; said: string } {
  const accepted = coach && replies && !over ? acceptedOf(e) : null;
  const plan = e.type === 'practice' && e.plan && !e.cancelled && !over && !e.planFailed && (coach || e.plan.state !== 'none') ? (coach ? PLAN[e.plan.state] : 'Plan ready') : null;
  const late = dark && !over ? `${hoursWords(dark)} past sunset` : null;
  // Replies still out are said by the row itself.
  const said = accepted && (accepted.yes >= accepted.of ? (accepted.of === 1 ? 'accepted' : `all ${accepted.of} accepted`) : !out ? `${accepted.yes} of ${accepted.of} accepted` : null);
  return { accepted, plan, dark: late, said: [said, late, plan && plan.charAt(0).toLowerCase() + plan.slice(1)].filter(Boolean).map((x) => `, ${x}`).join('') };
}

export function RowFacts({ facts, out, due }: { facts: ReturnType<typeof rowFacts>; /** Invited players who haven't accepted. */ out: number; /** It is the event's own day. */ due: boolean }) {
  const { accepted, plan, dark } = facts;
  if (!plan && !out && !accepted && !dark) return null;
  return (
    <span className="ch-rf" aria-hidden="true">
      {(accepted || out > 0) && (
        <span className={out ? 'ch-calm-ev__out ch-num' + (due ? ' is-due' : '') : 'ch-rf__ok ch-num'}>
          {accepted && <Meter {...accepted} />}
          {out ? `${out} not accepted` : accepted!.yes >= accepted!.of ? (accepted!.of === 1 ? 'Accepted' : `All ${accepted!.of} accepted`) : `${accepted!.yes} of ${accepted!.of} accepted`}
        </span>
      )}
      {dark && (
        <span>
          <Icon icon={Sunset} size={14} />
          {dark}
        </span>
      )}
      {plan && (
        <span className="ch-rf__p">
          <Icon icon={plan === 'Plan ready' ? Check : ClipboardList} size={14} />
          {plan}
        </span>
      )}
    </span>
  );
}

/** The card for the event that is on: how far through it is, and who can't be there. */
export function DeckRun({ e, now, people, phase }: { e: ChCalEvent; now: ChNow; people: ReadonlyMap<string, ChCalPerson>; phase: 'now' | 'next' | 'ended' }) {
  const out = outOf(e, people);
  const [a, b] = [e.start ?? 0, e.end ?? 0];
  const left = phase === 'now' && !e.noEnd ? `${hoursWords(Math.max(1 / 60, b - now.hour))} left` : phase === 'next' ? `Starts in ${hoursWords(Math.max(1 / 60, a - now.hour))}` : null;
  if (!left && !out) return null;
  return (
    <div className="ch-run">
      {phase === 'now' && !e.noEnd && (
        <i className="ch-run__l" aria-hidden="true">
          <i style={{ transform: `scaleX(${Math.min(1, Math.max(0, (now.hour - a) / (b - a || 1)))})` }} />
        </i>
      )}
      <p className="ch-num">
        {left && <b>{left}</b>}
        {out > 0 && (
          <span>
            <Icon icon={UserX} size={14} />
            {out} injured or away
          </span>
        )}
      </p>
    </div>
  );
}
