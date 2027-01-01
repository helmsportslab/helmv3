'use client';

import { Bell, CalendarDays, Check, ChevronRight, ClipboardList, Megaphone, MessageSquare, Smartphone, Sparkle, Users, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useId, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { noticeRowsFor } from '@/lib/coachhelm/v3/notifications/notice-rows';
import { routeNotification, type NotificationCategory } from '@/lib/coachhelm/v3/notifications/router';
import { yardsToDisplay } from '@/lib/golf/distance-units';
import { zoneLabel } from '@/lib/golf/team-zone-options';
import type { ChClassTerm } from '@/lib/golf/class-day-shape';
import type { ChTeamBreak } from '../../data/class-day';
import { playerFileHref } from '../../data/coachhelm-views-shape';
import { initials } from '../../lib/names';
import { formatClock, formatWith, isoDay } from '../../lib/dates';
import { plural } from '../../lib/plural';
import { sunTimes } from '../../lib/sun';
import { useChClock } from '../../lib/use-clock';
import { useHydrated } from '../../lib/use-hydrated';
import { useLightPlace } from '../../shell/light';
import { Avatar } from '../../ui/Avatar';
import { BrassSeat, StatFigure } from '../../ui/Brass';
import { Icon } from '../../ui/Icon';
import { InlineNotice } from '../../ui/Notices';
import { SkelLine } from '../../ui/States';
import { Tile } from '../../ui/Tile';
import { coverage, reminderTimes, schoolYear, setUpItems, type ChEventFact, type ChFact, type ChInboxFact, type ChPhoneFact, type ChReminderEventFact, type ChRoundsFact, type ChSetUpItem } from './facts';
import { ROUTING_GROUPS, shownHandicapIndex, viewerRoleLabel, type ChGolfDetails, type ChReminders, type ChSettingsData, type ChSettingsSection } from './model';
import { revealCard } from './reveal';
import { CARD_ICON } from './section-look';
import '../../styles/settings-widgets.css';

/**
 * The cards that say what a section's settings are doing. Each section opens with one green lead (`Lead`): the answer to why
 * someone came, from facts the app stores (facts.ts), with the forms that change it around it. Desktop and iPhone draw the
 * same ones. A fact that didn't load says so in its own card; the forms below never wait for it.
 */

const CALENDAR = '/golf/dashboard/calendar';
export const ROSTER = '/golf/dashboard/roster';

// ── The parts ──

/** Two columns on a wide page: what you set, and what it touches. One column when there is no room. */
export function Columns({ main, side }: { main: ReactNode; side: ReactNode }) {
  return (
    <div className="ch-set-cols">
      <div className="ch-set-col">{main}</div>
      <div className="ch-set-col is-side">{side}</div>
    </div>
  );
}

/** A section's one green card: a brass seat with its mark, what it is about, then the answer. */
export function Lead({ icon, title, go, children, className, code }: { icon: LucideIcon; title: string; go?: ReactNode; children: ReactNode; className?: string; code?: string }) {
  const id = useId();
  return (
    <section className={'ch-feat ch-set-lead ch-br-green ch-br-frame' + (className ? ` ${className}` : '')} aria-labelledby={id} data-ch-code={code} data-on-green="">
      <div className="ch-set-lead__k">
        <BrassSeat icon={icon} tone="foil" />
        <h2 id={id} className="ch-set-lead__t">
          {title}
        </h2>
        {go}
      </div>
      {children}
    </section>
  );
}

/** Where a lead opens: brass words at the end of its title line. */
export function LeadLink({ children, ...link }: { href: string; children: ReactNode; 'data-ctl': string }) {
  return (
    <Link className="ch-set-lead__go" {...link} data-ctl={link['data-ctl']}>
      {children}
      <Icon icon={ChevronRight} size={14} />
    </Link>
  );
}

export interface ChFigure {
  k: string;
  v: string | number | null;
  /** Beside the number: what it is out of, or when. */
  unit?: string;
  /** An answer in words, drawn smaller than a number. */
  words?: boolean;
  /** Takes a line of its own where there is little room. */
  wide?: boolean;
}

/** Two to four of the shared figures in a row on the green, each ruled off from the one before it. */
export function Figures({ items }: { items: ReadonlyArray<ChFigure | null | false | undefined> }) {
  const shown = items.filter((i) => !!i);
  const beside = shown.filter((i) => !i.wide).length;
  return (
    <div className="ch-set-figs" style={{ '--ch-set-n': beside > 3 ? 2 : Math.max(1, beside) } as CSSProperties}>
      {shown.map((i) => (
        <div key={i.k} className={[i.wide && 'is-wide', i.words && 'is-words'].filter(Boolean).join(' ') || undefined}>
          <StatFigure label={i.k} value={i.v} unit={i.unit} />
        </div>
      ))}
    </div>
  );
}

/** A lead whose facts didn't load: its own title, the notice and Try again, on paper. */
function LeadFailed({ title, what, onRetry }: { title: string; what: string; onRetry: () => void }) {
  return (
    <Tile title={title} className="ch-set-card">
      <Missed what={what} onRetry={onRetry} />
    </Tile>
  );
}

function Missed({ what, onRetry }: { what: string; onRetry: () => void }) {
  return <InlineNotice title={`${what} didn’t load`} body="Your settings are not affected." onRetry={onRetry} />;
}

const dayIn = (at: number | string, timeZone: string, year = false) => formatWith(new Date(at), { month: 'short', day: 'numeric', timeZone, ...(year && { year: 'numeric' }) });
const weekdayIn = (at: number | string, timeZone: string) => formatWith(new Date(at), { weekday: 'short', month: 'short', day: 'numeric', timeZone });

/** "Today", "Yesterday", "6 days ago", then the date: counted from when the page was read, on the team's calendar. */
export function sinceWords(iso: string, now: number, timeZone: string): string {
  const days = Math.round((Date.parse(isoDay(now, timeZone)) - Date.parse(isoDay(iso, timeZone))) / 86_400_000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  return dayIn(iso, timeZone, isoDay(iso, timeZone).slice(0, 4) !== isoDay(now, timeZone).slice(0, 4));
}

// ── The section bar and the iPhone's list: what each section holds now ──

/** One short line of live state for a section, or null where its read failed or it has none to give. A section whose data
 *  can't be read shows its own error when it is opened (CH-8212); its line in the list never takes the others down. */
export function sectionNow(id: ChSettingsSection, d: ChSettingsData): string | null {
  try {
    return nowOf(id, d);
  } catch {
    return null;
  }
}

function nowOf(id: ChSettingsSection, d: ChSettingsData): string | null {
  switch (id) {
    case 'account':
      return d.profile.error ? null : d.profile.value.title || d.email;
    case 'notifications': {
      if (d.delivery.error) return null;
      const p = d.delivery.value;
      if (p.quiet_mode) return 'Quiet mode on';
      const rows = noticeRowsFor(d.role);
      const on = rows.filter((g) => (g.emailKey && !d.emailPaused && p[g.emailKey]) || (g.pushKey && p[g.pushKey])).length;
      // A player has CoachHelm's own table as well, so this line names the ones it counts.
      const what = d.role === 'player' ? 'team updates' : 'updates';
      return on === rows.length ? `All ${what} on` : on === 0 ? `All ${what} off` : `${on} of ${rows.length} ${what} on`;
    }
    case 'team': {
      const r = d.facts?.roster;
      return r && !r.error ? plural(r.value.players, 'player') : d.teamName;
    }
    case 'coachhelm': {
      if (!d.coachhelm || d.coachhelm.error) return null;
      const c = d.coachhelm.value;
      return c.team && !c.team.enabled ? 'Paused for the team' : c.coach.enabled ? 'On' : 'Off for you';
    }
    case 'golf': {
      const h = d.golf && !d.golf.error ? shownHandicapIndex(d.golf.value) : '';
      return h ? `Handicap ${h}` : d.teamName;
    }
    default:
      return null;
  }
}

/** The iPhone list's three figures: the team for a coach, their own game for a player. Only what loaded is drawn. */
export function GlanceFigures({ data }: { data: ChSettingsData }) {
  const f = data.facts;
  if (!f) return null;
  const notices = !f.inbox.error && { k: 'Notices in 4 weeks', v: f.inbox.value.total };
  if (data.role === 'player') {
    const team = data.membership && !data.membership.error ? data.membership.value.team : null;
    const hcp = data.golf && !data.golf.error ? shownHandicapIndex(data.golf.value) : '';
    return <Figures items={[{ k: 'Handicap', v: hcp || null }, team?.rounds != null && { k: 'Rounds posted', v: team.rounds }, notices]} />;
  }
  const p = data.coachhelm && !data.coachhelm.error ? data.coachhelm.value.philosophy : null;
  const c = p && f.rounds && !f.rounds.error ? coverage(f.rounds.value, p.minRoundsForSignal, p.patternLookbackDays) : null;
  const roster = f.roster && !f.roster.error ? f.roster.value : null;
  return <Figures items={[roster && { k: roster.players === 1 ? 'Player' : 'Players', v: roster.players }, c && c.players.length > 0 && { k: 'Ready for patterns', v: c.ready, unit: `of ${c.players.length}` }, notices]} />;
}

// ── Team ──

/** What the team pass says beside the code: who is on, and who came last. */
export function TeamFigures({ data }: { data: ChSettingsData }) {
  const { timeZone } = useLightPlace();
  const f = data.facts;
  if (!f?.roster || f.roster.error) return <Figures items={[{ k: 'Season', v: data.seasonLabel, words: true }]} />;
  const { players, latest } = f.roster.value;
  return (
    <Figures
      items={[
        { k: players === 1 ? 'Player' : 'Players', v: players },
        { k: 'Season', v: data.seasonLabel, words: true },
        latest && { k: 'Latest to join', v: latest.name, unit: sinceWords(latest.at, f.at, timeZone), words: true, wide: true },
      ]}
    />
  );
}

function Ring({ done, of }: { done: number; of: number }) {
  const r = 24;
  const round = 2 * Math.PI * r;
  return (
    <span className="ch-set-ring" role="img" aria-label={`${done} of ${of} done`}>
      <svg viewBox="0 0 56 56" aria-hidden="true">
        <circle cx="28" cy="28" r={r} />
        <circle className="is-done" cx="28" cy="28" r={r} pathLength={round} strokeDasharray={round} strokeDashoffset={round * (1 - done / of)} />
      </svg>
      <b className="ch-num" aria-hidden="true">
        {done}
        <small>/{of}</small>
      </b>
    </span>
  );
}

/** The set-up list: what GolfHelm still needs from the coach. Each line goes to the card that settles it. */
export function SetUpCard({ data, onSection, onRetry }: { data: ChSettingsData; onSection: (s: ChSettingsSection) => void; onRetry: () => void }) {
  const items = setUpItems(data);
  const f = data.facts;
  if (!f) return null;
  if (!items) return f.setUp?.error || f.roster?.error ? <Tile title="Team set-up" className="ch-set-card"><Missed what="Your set-up list" onRetry={onRetry} /></Tile> : null;
  const done = items.filter((i) => i.done).length;
  // What is left comes first; what is done keeps its own order under it.
  const ordered = [...items.filter((i) => !i.done), ...items.filter((i) => i.done)];
  const inner = (i: ChSetUpItem) => (
    <>
      <span className={'ch-set-tick' + (i.done ? ' is-done' : '')} aria-hidden="true">
        {i.done && <Icon icon={Check} size={12} />}
      </span>
      <span className="ch-set-todo__l">{i.label}</span>
      <span className="ch-set-todo__s">{i.state}</span>
      <Icon icon={ChevronRight} size={14} />
    </>
  );
  return (
    <Tile title="Team set-up" icon={CARD_ICON['Team set-up']} rank="rim" className="ch-set-card ch-set-setup">
      <div className="ch-set-setup__p">
        <Ring done={done} of={items.length} />
        <p>{done === items.length ? 'Everything GolfHelm needs is in place.' : `${plural(items.length - done, 'thing')} left to set up.`}</p>
      </div>
      <ul className="ch-set-todo">
        {ordered.map((i) => (
          <li key={i.id}>
            {'href' in i.to ? (
              <Link href={i.to.href} data-ctl="CTL-P008-151">
                {inner(i)}
              </Link>
            ) : (
              <button
                type="button"
                data-ctl="CTL-P008-152"
                onClick={() => {
                  if ('section' in i.to) onSection(i.to.section);
                  else if ('card' in i.to) revealCard(i.to.card);
                }}
              >
                {inner(i)}
              </button>
            )}
          </li>
        ))}
      </ul>
    </Tile>
  );
}

/** "23 hours", "1 day", "2 days 4 hours", "90 minutes": the wait between two stops. */
export function spanWords(ms: number): string {
  const mins = Math.round(ms / 60_000);
  if (mins % 60 !== 0) return mins < 120 ? plural(mins, 'minute') : `${Math.floor(mins / 60)} h ${mins % 60} min`;
  const hours = mins / 60;
  const days = Math.floor(hours / 24);
  return [days > 0 && plural(days, 'day'), hours % 24 > 0 && plural(hours % 24, 'hour')].filter(Boolean).join(' ') || '0 minutes';
}

/** When the next event's reminders go out, moving with the two times as they are changed. */
export function ReminderLine({ fact, reminders, at, teamZone, onRetry }: { /** The team's zone as it is set on this page. */ teamZone: string | null; fact: ChFact<ChReminderEventFact | null> | undefined; reminders: ChReminders; at: number; onRetry: () => void }) {
  const clock = useChClock();
  const place = useLightPlace();
  const timeZone = teamZone ?? place.timeZone;
  if (!fact) return null;
  if (fact.error) return <Missed what="Your next event" onRetry={onRetry} />;
  const e = fact.value;
  if (!e)
    return (
      <p className="ch-set-hint">
        Nothing to remind players about yet. Reminders go out for events that ask players to accept.{' '}
        <Link href={CALENDAR} data-ctl="CTL-P008-153">
          Open Calendar
        </Link>
      </p>
    );
  const t = reminderTimes(e.start, reminders);
  const when = (ms: number) => `${weekdayIn(ms, timeZone)}, ${formatClock(ms, timeZone, clock)}`;
  const stops = [
    { k: 'First', ms: t.first, then: t.final > t.first ? spanWords(t.final - t.first) : null },
    { k: 'Final', ms: t.final, then: spanWords(t.start - t.final) },
    { k: 'Starts', ms: t.start, then: null },
  ];
  return (
    <div className={'ch-set-line' + (reminders.enabled ? '' : ' is-off')}>
      <Link className="ch-set-line__e" href={`${CALENDAR}?event=${e.id}`} data-ctl="CTL-P008-154">
        <span>
          <b>{e.title}</b>
          <span>
            {!reminders.enabled
              ? 'Reminders are off, so nothing goes out for it.'
              : e.reminded === 0
                ? 'No one is invited yet.'
                : `Reminds ${plural(e.reminded, 'player')}${e.waiting > 0 ? `, ${e.waiting} still to answer` : ', all have answered'}.`}
          </span>
        </span>
        <Icon icon={ChevronRight} size={16} />
      </Link>
      <ol className="ch-set-line__t">
        {stops.map((s) => (
          <li key={s.k} className={'is-' + s.k.toLowerCase() + (s.ms <= at ? ' is-past' : '')}>
            <i aria-hidden="true" />
            {s.then && <em className="ch-num">{s.then}</em>}
            <span>{s.k}{s.k !== 'Starts' && s.ms <= at && ' (passed)'}</span>
            <b className="ch-num">{when(s.ms)}</b>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** August to July with the team's terms, its days off and today. */
export function SchoolYearBar({ terms, breaks, today, waiting = false }: { terms: readonly ChClassTerm[]; breaks: readonly ChTeamBreak[]; today: string; /** The dates are still on the way: the year is drawn, its words wait. */ waiting?: boolean }) {
  const y = schoolYear(today);
  const shown = terms.filter((t) => y.inside(t.classesStart, t.examsEnd));
  const off = breaks.filter((b) => y.inside(b.startsOn, b.endsOn));
  const box = (from: string, to: string) => ({ '--ch-set-x': `${y.at(from) * 100}%`, '--ch-set-w': `${(y.at(to, true) - y.at(from)) * 100}%` }) as CSSProperties;
  const now = [...shown].find((t) => t.classesStart <= today && today <= t.examsEnd);
  const next = [...shown].sort((a, b) => a.classesStart.localeCompare(b.classesStart)).find((t) => t.classesStart > today);
  const words = now ? `In ${now.label}` : next ? `Between terms. ${next.label} starts ${dayIn(`${next.classesStart}T12:00:00Z`, 'UTC')}` : shown.length ? 'No term under way' : 'No terms set for this year';
  return (
    <figure className="ch-set-year">
      <figcaption>
        <b>{waiting ? <SkelLine line={20} bar={12} width={110} /> : words}</b>
        <span className="ch-num">{y.label}</span>
      </figcaption>
      <div className="ch-set-year__b" aria-hidden="true">
        {shown.map((t) => (
          <span key={t.id} className="is-term" style={box(t.classesStart, t.examsEnd)}>
            <em>{t.label}</em>
          </span>
        ))}
        {off.map((b) => (
          <span key={b.id} className="is-off" style={box(b.startsOn, b.endsOn)} />
        ))}
        <i style={{ '--ch-set-x': `${y.at(today) * 100}%` } as CSSProperties} />
      </div>
      <div className="ch-set-year__m" aria-hidden="true">
        {y.months.map((m, i) => (
          <span key={m.label} className={i % 2 ? 'is-odd' : undefined} style={{ '--ch-set-x': `${m.at * 100}%` } as CSSProperties}>
            {m.label}
          </span>
        ))}
      </div>
      {off.length > 0 && <p>Brass marks the days with no classes.</p>}
    </figure>
  );
}

const ARC = 'M16 58 A84 48 0 0 1 184 58';

/** Today's light where the app thinks the team is: what setting a course location changes. Drawn in the browser, where "now" is. */
export function SunArc() {
  const { place, timeZone, fromCourse } = useLightPlace();
  const clock = useChClock();
  const live = useHydrated();
  const now = live ? Date.now() : 0;
  const day = live ? isoDay(now, timeZone) : null;
  const t = useMemo(() => (day ? sunTimes(day, place, timeZone) : null), [day, place, timeZone]);
  // Until the browser says what time it is, the drawing holds its place.
  if (!live)
    return (
      <figure className="ch-set-sun">
        <svg viewBox="0 0 200 68" aria-hidden="true">
          <path d={ARC} />
          <line x1="6" x2="194" y1="58" y2="58" />
        </svg>
        <figcaption>
          <SkelLine line={18} bar={11} width={92} />
          <SkelLine line={18} bar={11} width={92} />
        </figcaption>
        <p>
          <SkelLine line={18} bar={11} width={180} />
        </p>
      </figure>
    );
  if (!t?.sunrise || !t.sunset) return null;
  const length = t.sunset - t.sunrise;
  const along = Math.min(1, Math.max(0, (now - t.sunrise) / length));
  const up = now > t.sunrise && now < t.sunset;
  const angle = Math.PI * (1 - along);
  const x = 100 + 84 * Math.cos(angle);
  const yy = 58 - 48 * Math.sin(angle);
  const left = Math.round((t.sunset - now) / 60_000);
  const span = (mins: number) => `${Math.floor(mins / 60)} h ${mins % 60} min`;
  const words = up ? `${span(left)} of light left` : `${span(Math.round(length / 60_000))} of daylight today`;
  return (
    <figure className="ch-set-sun">
      <svg viewBox="0 0 200 68" aria-hidden="true">
        <path d={ARC} />
        {along > 0 && <path className="is-gone" d={ARC} pathLength={1} strokeDasharray={`${along} 1`} />}
        <line x1="6" x2="194" y1="58" y2="58" />
        <circle cx={x} cy={yy} r="6" />
      </svg>
      <figcaption>
        <span>
          Sunrise <b className="ch-num">{formatClock(t.sunrise, timeZone, clock)}</b>
        </span>
        <span>
          Sunset <b className="ch-num">{formatClock(t.sunset, timeZone, clock)}</b>
        </span>
      </figcaption>
      <p>{words}{fromCourse ? '' : `. Worked out for the ${zoneLabel(timeZone)} zone until your course is set`}.</p>
    </figure>
  );
}

// ── CoachHelm ──

const MAX_BARS = 30;
/** The most bars with a name and a count under each: on a desktop, and on a phone. */
const NAMED_BARS = 16;
const NAMED_BARS_PHONE = 10;
const COVER_TITLE = 'Ready for patterns';

/** Whose rounds CoachHelm can find patterns in, moving with Minimum rounds and Pattern lookback. */
export function CoverageLead({ fact, minRounds, lookbackDays, sure, paused, onRetry }: { fact: ChFact<ChRoundsFact> | undefined; minRounds: number; lookbackDays: number; /** The confidence in effect, 0 to 1. */ sure: number; paused: string | null; onRetry: () => void }) {
  if (!fact) return null;
  if (fact.error) return <LeadFailed title={COVER_TITLE} what="Your players’ rounds" onRetry={onRetry} />;
  const c = coverage(fact.value, minRounds, lookbackDays);
  const { runsOn } = fact.value;
  // The line sits at half height at the least; one player with a hundred rounds never flattens everyone else.
  const top = Math.max(c.need * 2, ...c.players.map((p) => Math.min(p.rounds, c.need * 4)));
  // In the order of a whole year's rounds, so nobody changes places while Pattern lookback is being moved.
  const year = coverage({ ...fact.value, runsOn: null }, 1, 365).players.map((p) => p.id);
  const bars = [...c.players].sort((a, b) => year.indexOf(a.id) - year.indexOf(b.id)).slice(0, MAX_BARS);
  return (
    <Lead icon={Sparkle} title={COVER_TITLE} go={<LeadLink href="/golf/dashboard/coachhelm" data-ctl="CTL-P008-155">Open CoachHelm</LeadLink>} className="is-cover">
      {c.players.length === 0 ? (
        <p className="ch-set-lead__p">No players have joined yet. Each one appears here with the rounds they have posted.</p>
      ) : (
        <>
          <p className="ch-set-lead__big">
            <b className="ch-num">{c.ready}</b>
            <span>
              of {plural(c.players.length, 'player')} {c.players.length === 1 ? 'has' : 'have'} {plural(c.need, 'round')} in the last {c.lookbackDays} days
            </span>
          </p>
          <div className={`ch-set-cover${bars.length <= NAMED_BARS ? ` is-named${bars.length > NAMED_BARS_PHONE ? ' is-many' : ''}` : ''}`} aria-hidden="true" style={{ '--ch-set-need': `${(c.need / top) * 100}%` } as CSSProperties}>
            {bars.map((p) => (
              <span key={p.id} title={`${p.name}: ${plural(p.rounds, 'round')}`} className={p.rounds >= c.need ? 'is-ready' : undefined}>
                <i style={{ transform: `scaleY(${Math.max(0.025, Math.min(1, p.rounds / top))})` }} />
                <small>
                  <b className="ch-num">{p.rounds}</b>
                  {initials(p.name)}
                </small>
              </span>
            ))}
            <em>
              <span className="ch-num">{plural(c.need, 'round')}</span>
            </em>
          </div>
          <p className="ch-sr-only">{c.players.map((p) => `${p.name}, ${plural(p.rounds, 'round')}`).join('; ')}</p>
          {c.closest ? (
            <Link className="ch-set-lead__row" href={playerFileHref(c.closest.id)} data-ctl="CTL-P008-156">
              <span>
                Closest: <b>{c.closest.name}</b>, {plural(c.closest.more, 'more round')} to go
              </span>
              <Icon icon={ChevronRight} size={16} />
            </Link>
          ) : (
            <p className="ch-set-lead__p">Everyone on the roster has enough rounds.</p>
          )}
        </>
      )}
      {paused && <p className="ch-set-lead__p">{paused} right now. This is what it would have to go on.</p>}
      {!runsOn && <p className="ch-set-lead__f">It speaks only when it is at least {Math.round(sure * 100)}% sure.</p>}
      {/* The miner has a floor of its own; a first note only needs Minimum rounds, whenever they were played. */}
      {c.minRounds < c.need && <p className="ch-set-lead__f">A first note needs {plural(c.minRounds, 'round')} of any age. Patterns need {c.need}.</p>}
      {runsOn && <p className="ch-set-lead__f">CoachHelm runs on {runsOn.name ? `${runsOn.name}’s` : 'another coach’s'} settings for this team, so yours don’t change these numbers.</p>}
    </Lead>
  );
}

// ── Notifications ──

type Kind = ChInboxFact['kinds'][number]['id'];
const KIND: Record<Kind, { label: string; icon: LucideIcon; href: Record<'coach' | 'player', string | null> }> = {
  messages: { label: 'Messages', icon: MessageSquare, href: { coach: '/golf/dashboard/messages', player: '/golf/dashboard/messages' } },
  events: { label: 'Events and rounds', icon: CalendarDays, href: { coach: CALENDAR, player: CALENDAR } },
  announcements: { label: 'Announcements', icon: Megaphone, href: { coach: '/golf/dashboard/team-hub', player: '/golf/dashboard/team-hub' } },
  tasks: { label: 'Tasks', icon: ClipboardList, href: { coach: '/golf/dashboard/team-hub?tab=tasks', player: '/golf/dashboard/team-hub?tab=tasks' } },
  coachhelm: { label: 'CoachHelm', icon: Sparkle, href: { coach: '/golf/dashboard/coachhelm', player: '/golf/dashboard/coachhelm' } },
  pipeline: { label: 'Joining the team', icon: Users, href: { coach: ROSTER, player: ROSTER } },
  profile_views: { label: 'Profile views', icon: Users, href: { coach: null, player: null } },
};

/** How a kind reaches this person now, by the switches on this page. The bell always has it. */
export function reachWords(id: Kind, d: ChSettingsData): string {
  const on: string[] = [];
  const noPhone = !!d.facts && !d.facts.phones.error && d.facts.phones.value.length === 0;
  const add = (email: boolean, push: boolean) => {
    if (email && !d.emailPaused) on.push('Email');
    // Push has nowhere to go until a phone is set up.
    if (push && !noPhone) on.push(on.length ? 'push' : 'Push');
  };
  if (id === 'coachhelm' && d.playerRouting && !d.playerRouting.error) {
    const { prefs, quiet } = d.playerRouting.value;
    // The sender's own rule: quiet mode for CoachHelm lets reviews and the coach's goals through, and the page's quiet mode
    // holds back every email and push.
    if (quiet) return 'Quiet mode: reviews and your coach’s goals only';
    const hushed = !d.delivery.error && d.delivery.value.quiet_mode;
    const sent = hushed ? [] : ROUTING_GROUPS.flatMap((g) => g.categories).map((c: NotificationCategory) => routeNotification(c, { prefs, quiet_mode: quiet }));
    add(sent.some((r) => r.email), sent.some((r) => r.push));
  } else if (!d.delivery.error) {
    const p = d.delivery.value;
    const row = noticeRowsFor(d.role).find((g) => g.id === id);
    if (row && (!p.quiet_mode || row.quietExempt)) add(!!row.emailKey && !!p[row.emailKey], !!row.pushKey && !!p[row.pushKey]);
  }
  return on.length ? `${on.join(' and ')}, and the bell` : 'The bell only';
}

/** What reached this person over four weeks, by kind, beside how each kind reaches them now. */
export function InboxLead({ data, onRetry }: { data: ChSettingsData; onRetry: () => void }) {
  const f = data.facts;
  if (!f) return null;
  if (f.inbox.error) return <LeadFailed title="What reached you" what="Your last four weeks" onRetry={onRetry} />;
  const v = f.inbox.value;
  const most = Math.max(1, ...v.kinds.flatMap((k) => k.weeks));
  return (
    <Lead icon={Bell} title="What reached you">
      {v.total === 0 ? (
        <p className="ch-set-lead__p">Nothing in the last four weeks. When something does, it is counted here beside how it reached you.</p>
      ) : (
        <>
          <p className="ch-set-lead__big">
            <b className="ch-num">{v.total}</b>
            <span>{v.total === 1 ? 'notice' : 'notices'} sent to you over the last 4 weeks</span>
          </p>
          <ul className="ch-set-kinds">
            {v.kinds.map((k) => {
              const kind = KIND[k.id];
              const n = k.weeks.reduce((a, b) => a + b, 0);
              const inner = (
                <>
                  <BrassSeat icon={kind.icon} tone="green" />
                  <span className="ch-set-kinds__l">
                    <b>{kind.label}</b>
                    <span>{reachWords(k.id, data)}</span>
                  </span>
                  <span className="ch-set-kinds__w" aria-hidden="true">
                    {k.weeks.map((w, i) => (
                      <i key={i} className={i === k.weeks.length - 1 ? 'is-now' : undefined} style={{ transform: `scaleY(${w ? Math.max(0.16, w / most) : 0.06})` }} />
                    ))}
                  </span>
                  <span className="ch-set-kinds__n ch-num">{n}</span>
                </>
              );
              const href = kind.href[data.role];
              return (
                <li key={k.id}>
                  {href ? (
                    <Link href={href} data-ctl="CTL-P008-157">
                      {inner}
                    </Link>
                  ) : (
                    <div>{inner}</div>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="ch-set-lead__f">Each bar is 7 days. The brass one is the last 7.</p>
        </>
      )}
    </Lead>
  );
}

/** The phones push is sent to. */
export function PhonesCard({ fact, at, onRetry }: { fact: ChFact<ChPhoneFact[]> | undefined; at: number; onRetry: () => void }) {
  const { timeZone } = useLightPlace();
  if (!fact) return null;
  return (
    <Tile title="Your phones" icon={CARD_ICON['Your phones']} className="ch-set-card">
      {fact.error ? (
        <Missed what="Your phones" onRetry={onRetry} />
      ) : fact.value.length === 0 ? (
        <p className="ch-set-hint">No phone set up yet. Sign in to GolfHelm on your phone and allow notifications, and it shows up here.</p>
      ) : (
        <ul className="ch-set-phones">
          {fact.value.map((p) => (
            <li key={p.id}>
              <BrassSeat icon={Smartphone} />
              <span>
                <b>{p.name}</b>
                <span>{p.lastPushAt ? `Last push ${sinceWords(p.lastPushAt, at, timeZone).replace(/^(Today|Yesterday)$/, (w) => w.toLowerCase())}` : 'No push sent yet'}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Tile>
  );
}

// ── Golf profile, Account ──

/** A photo that doesn't load falls back to the initials. */
function Face({ name, url, busy, code }: { name: string; url: string | null; busy?: boolean; code?: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  return (
    <span className={`ch-set-face${busy ? ' is-busy' : ''}`} data-ch-code={url ? undefined : code} aria-hidden="true">
      {url && url !== broken ? <img src={url} alt="" width={64} height={64} onError={() => setBroken(url)} /> : <Avatar name={name || 'You'} size="xl" />}
    </span>
  );
}

/** The player as the roster shows them, changing as the form below is typed. */
export function PlayerLead({ data, details, onAdd }: { data: ChSettingsData; details: ChGolfDetails; /** Opens where the first missing thing is filled in. */ onAdd: (what: 'details' | 'photo') => void }) {
  const p = data.profile.error ? null : data.profile.value;
  const team = data.membership && !data.membership.error ? data.membership.value.team : null;
  const hcp = shownHandicapIndex(details);
  const from = [details.hometown.trim(), details.state.trim()].filter(Boolean).join(', ');
  const line = [/^\d{4}$/.test(details.graduationYear.trim()) && `Class of ${details.graduationYear.trim()}`, from].filter(Boolean).join(' · ');
  const missing = [!hcp && 'your handicap', !details.graduationYear.trim() && 'your class', !details.hometown.trim() && 'your hometown', p && !p.avatarUrl && 'a photo'].filter((m): m is string => !!m);
  return (
    <Lead icon={Users} title="How your team sees you" go={<LeadLink href="/golf/dashboard/stats" data-ctl="CTL-P008-158">My stats</LeadLink>}>
      <div className="ch-set-who">
        <Face name={p?.fullName ?? ''} url={p?.avatarUrl ?? null} />
        <span>
          <b>{p?.fullName || 'Your name'}</b>
          <span>{line || 'No class or hometown yet'}</span>
        </span>
      </div>
      <Figures
        items={[
          { k: 'Handicap', v: hcp || null },
          team && team.rounds != null && { k: 'Rounds posted', v: team.rounds },
          { k: 'Team', v: team?.name ?? 'None yet', words: true, wide: true },
        ]}
      />
      {missing.length > 0 && (
        <button data-ctl="CTL-P008-160" type="button" className="ch-set-lead__row" onClick={() => onAdd(missing[0] === 'a photo' ? 'photo' : 'details')}>
          <span>
            Still to add: <b>{missing.length > 1 ? `${missing.slice(0, -1).join(', ')} and ${missing.at(-1)}` : missing[0]}</b>
          </span>
          <Icon icon={ChevronRight} size={16} />
        </button>
      )}
    </Lead>
  );
}

/** Whose account this is, and the sign-in record behind it. */
export interface ChLiveFace {
  name: string;
  url: string | null;
  busy: boolean;
}
export function AccountLead({ data, icon, live }: { data: ChSettingsData; icon: LucideIcon; /** The name and photo as they are typed in the Profile card, where it has no photo of its own. */ live?: ChLiveFace | null }) {
  const { timeZone } = useLightPlace();
  const p = data.profile.error ? null : data.profile.value;
  const f = data.facts;
  if (!f) return null;
  const a = f.account;
  const phones = f.phones.error ? null : f.phones.value.length;
  const role = viewerRoleLabel(data);
  return (
    <Lead icon={icon} title="Your account">
      <div className="ch-set-who">
        <Face name={live?.name || p?.fullName || data.email || ''} url={live ? live.url : (p?.avatarUrl ?? null)} busy={live?.busy} code={live ? 'CH-8304' : undefined} />
        <span>
          <b>{live?.name || p?.fullName || data.email || 'Your profile'}</b>
          <span>{[role, data.teamName].filter(Boolean).join(' · ')}</span>
        </span>
      </div>
      <Figures
        items={[
          !!a?.lastSignIn && { k: 'Last sign in', v: sinceWords(a.lastSignIn, f.at, timeZone) },
          !!a?.since && { k: 'Member since', v: formatWith(new Date(a.since), { month: 'short', year: 'numeric', timeZone }) },
          phones != null && { k: phones === 1 ? 'Phone set up' : 'Phones set up', v: phones },
          !!a && { k: 'Email', v: a.confirmed ? 'Confirmed' : 'Not confirmed', words: true },
        ]}
      />
    </Lead>
  );
}

// ── Preferences ──

/** The choices on this page, read back: a real event in the chosen clock, and a yardage in the chosen unit. */
export function ReadsLead({ next, clock, distance, icon }: { next: ChFact<ChEventFact | null> | null | undefined; clock: '12' | '24'; distance: 'yards' | 'meters'; icon: LucideIcon }) {
  const { timeZone } = useLightPlace();
  const e = next && !next.error ? next.value : null;
  const timed = e && !e.allDay ? e : null;
  return (
    <Lead icon={icon} title="How it reads on this device" go={timed && <LeadLink href={`${CALENDAR}?event=${timed.id}`} data-ctl="CTL-P008-159">Open event</LeadLink>}>
      <p className="ch-set-lead__big">
        <b className="ch-num">{timed ? formatClock(timed.start, timeZone, clock) : formatClock('2026-01-01T15:30:00Z', 'UTC', clock)}</b>
        <span>{timed ? `${timed.title}, ${weekdayIn(timed.start, timeZone)}` : 'How a 3:30 start reads'}</span>
      </p>
      <Figures
        items={[
          { k: '150 yards, in shot entry', v: distance === 'meters' ? `${Math.round(yardsToDisplay(150, 'meters') ?? 0)} m` : '150 yd' },
          { k: 'Times shown in', v: zoneLabel(timeZone), words: true },
        ]}
      />
      {next?.error && <p className="ch-set-lead__f">Your next event didn’t load, so this is a sample time.</p>}
    </Lead>
  );
}
