'use client';

import { ArrowRight, CalendarDays, ChartColumn, ChevronRight, Flag, ListOrdered, MapPin, Trophy, Users } from 'lucide-react';
import Link from 'next/link';
import type { CSSProperties, ReactNode } from 'react';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { costliest, holeAverages, holeRows } from './desk-model';
import { StatFigure } from '../../ui/Brass';
import { formatFixed } from '../../lib/format';
import { pluralWord } from '../../lib/plural';
import { daysUntil, finishTeams, firstTeeLabel, formatToPar, inDays, plural, teamToday, tourDay, tourDayTime, tourTime } from './format';
import { LeadFigure, ParChart } from './ParChart';
import { ToPar, TourCard } from './parts';
import { useTourPaths } from './paths';
import { roundCounted, scoreCounts } from './scoring';
import { eventFacts, fieldAround, holeMix, type EventFact } from './season-model';
import type { ChTourCourse, ChTourEvent, ChTourFieldTeam, ChTourHoleLedger, ChTourLivePlayer, ChTourPlayer } from './types';
import '../../styles/tournaments-live.css';
import '../../styles/tournaments-season.css';

/**
 * What an event's Overview adds around Who counted. Played: where the team finished, round by round, and how the holes
 * played. Before it: the lineup, the days and the course. All of it is the event's own rows, already on the page.
 */

const gap = (a: number, b: number) => plural(Math.abs(a - b), 'stroke');

/** What the finish means in strokes: to the winner, or over the next team when it is ours. */
function finishLine(rows: readonly ChTourFieldTeam[]): string | null {
  const i = rows.findIndex((t) => t.us);
  const us = rows[i];
  if (!us || us.total == null) return null;
  if (us.placeN === 1) {
    const next = rows.find((t) => !t.us && t.total != null);
    return next ? (next.total === us.total ? `Level on strokes with ${next.name}` : `${gap(next.total!, us.total)} ahead of ${next.name}`) : null;
  }
  const first = rows[0]!;
  // Level totals with different places were settled by the host, in a playoff or on a card.
  if (first.total === us.total) return `Level on strokes with ${first.name}`;
  return `${gap(us.total, first.total!)} behind ${first.name}`;
}

/** Whether the field has anything to show: our place, drawn with its gaps or on its own. */
export const fieldCardShows = (e: ChTourEvent) => e.finish != null;

export function FieldCard({ event: e, onAdd }: { event: ChTourEvent; /** Opens the field sheet; absent when the results are settled. */ onAdd?: () => void }) {
  const title = e.status === 'complete' ? 'Where we finished' : 'Where we stand';
  const around = e.field ? fieldAround(e.field.teams) : null;
  if (e.finish && !around) {
    // The host's place is in, but our total or the others' isn't, so there is nothing to draw the gaps from.
    return (
      <TourCard id="ch-tour-desk-place" icon={Trophy} title={title}>
        <LeadFigure value={e.finish.place} unit={e.finish.placeN > e.finish.of ? (e.finish.field ? `of ${plural(e.finish.field, 'team')}` : 'In the field') : finishTeams(e.finish)}>
          The strokes between teams show once the totals are in
        </LeadFigure>
      </TourCard>
    );
  }
  if (!around || !e.finish) {
    if (!onAdd || e.status !== 'complete') return null;
    return (
      <TourCard id="ch-tour-desk-place" icon={Trophy} title={title}>
        <FinishBlank />
        <p className="ch-tour-quiet">Add the other teams’ totals and our place shows here, with the strokes to the teams around us.</p>
        <Button data-ctl="CTL-P016-204" size="sm" leftIcon={ListOrdered} onClick={onAdd}>
          Add the field
        </Button>
      </TourCard>
    );
  }
  const us = around.rows.find((t) => t.us)!;
  // Every team behind us, whatever its division: said only when the whole field is placed.
  const placed = e.field!.teams.filter((t) => t.placeN != null);
  const behind = placed.filter((t) => t.placeN! > us.placeN!).length;
  const whole = placed.length >= Math.max(e.finish.field ?? 0, e.field!.teams.length);
  return (
    <TourCard id="ch-tour-desk-place" icon={Trophy} title={title} count={finishTeams(e.finish)}>
      <LeadFigure value={e.finish.place} unit="Our place">
        {[finishLine(around.rows) ?? 'In the field', whole && behind > 0 && `ahead of ${plural(behind, 'team')}`].filter(Boolean).join(', ')}
      </LeadFigure>
      <ol className="ch-tour-stand">
        {around.rows.map((t, i) => (
          <li key={t.id} className={'ch-tour-stand__row' + (t.us ? ' is-us' : '') + (i === 1 && around.gapAfterFirst ? ' is-cut' : '')} aria-current={t.us || undefined}>
            <span className="ch-num ch-tour-stand__p">{t.place}</span>
            <span className="ch-tour-stand__n">{t.name}</span>
            <span className="ch-num ch-tour-stand__g">{t.us || t.total == null || us.total == null ? '' : t.total === us.total ? 'level' : `${Math.abs(t.total - us.total)} ${t.total < us.total ? 'ahead' : 'back'}`}</span>
            <b className="ch-num">{t.total}</b>
            <ToPar value={t.toPar} />
          </li>
        ))}
      </ol>
    </TourCard>
  );
}

/** The track a finish is drawn on, with no finish on it yet. */
const FinishBlank = () => (
  <span className="ch-tour-track is-blank" aria-hidden="true">
    {Array.from({ length: 12 }, (_, i) => (
      <i key={i} style={{ left: `${(i / 11) * 100}%` }} />
    ))}
  </span>
);

/** The team rounds that are finished, with a score and a par to read it against. */
export const teamRoundsIn = (e: ChTourEvent) => e.team.rounds.filter((r) => r.kind === 'complete' && r.total != null && r.toPar != null);

export function RoundsCard({ event: e, to, phone }: { event: ChTourEvent; to: (round: number) => string; phone: boolean }) {
  const rounds = teamRoundsIn(e);
  if (rounds.length < 2) return null;
  const best = rounds.reduce((a, r) => (r.toPar! < a.toPar! ? r : a));
  const worst = rounds.reduce((a, r) => (r.toPar! > a.toPar! ? r : a));
  const spread = worst.toPar! - best.toPar!;
  return (
    <TourCard id="ch-tour-desk-rounds" icon={ChartColumn} title="Round by round">
      <LeadFigure value={best.total} unit={`Best team round, round ${best.roundNumber}`}>
        {spread ? `${gap(spread, 0)} between our best and our highest` : 'Every round the same against par'}
      </LeadFigure>
      <ParChart
        label="Team score to par, round by round"
        height={phone ? 132 : 140}
        groups={rounds.map((r) => ({
          key: r.roundEventId,
          name: phone ? `R${r.roundNumber}` : `Round ${r.roundNumber}`,
          sub: String(r.total),
          ctl: 'CTL-P016-205',
          href: to(r.roundNumber),
          label: `Round ${r.roundNumber}: ${r.total}, ${formatToPar(r.toPar)}. See who counted`,
          bars: [{ key: r.roundEventId, value: r.toPar!, text: formatToPar(r.toPar), mark: r === best }],
        }))}
      />
    </TourCard>
  );
}

/** One team round has no round by round, so its scores stand in: each player against par, best first, the best in brass. */
export function ScoresCard({ event: e, players, to, phone }: { event: ChTourEvent; players: readonly ChTourPlayer[]; to: (round: number) => string; phone: boolean }) {
  const rounds = teamRoundsIn(e);
  const team = rounds[0];
  if (!team || rounds.length > 1) return null;
  const round = e.rounds.find((r) => r.number === team.roundNumber);
  const rows = e.playerRounds
    .filter((p) => p.roundNumber === team.roundNumber && p.role === 'lineup' && p.toPar != null && scoreCounts(p, round))
    .sort((a, b) => a.total! - b.total! || Number(roundCounted(b.count)) - Number(roundCounted(a.count)));
  if (!rows.length) return null;
  const counted = rows.filter((p) => roundCounted(p.count)).length;
  return (
    <TourCard id="ch-tour-rev-scores" icon={ChartColumn} title="The team score" count={`Round ${team.roundNumber}`}>
      <LeadFigure value={team.total} unit={`Lowest ${counted} of ${plural(rows.length, 'score')}`}>
        {team.toPar === 0 ? 'Level with par' : `${plural(Math.abs(team.toPar!), 'stroke')} ${team.toPar! > 0 ? 'over' : 'under'} par as a team`}
      </LeadFigure>
      <ParChart
        label="Each player’s score to par"
        height={phone ? 132 : 140}
        groups={rows.map((p, i) => {
          const who = players.find((x) => x.id === p.playerId);
          const nc = !roundCounted(p.count);
          return {
            key: p.playerId,
            name: who?.first ?? 'Player',
            sub: `${p.total}${nc ? ' NC' : ''}`,
            ctl: 'CTL-P016-205',
            href: to(team.roundNumber),
            label: `${who?.name ?? 'Player'}: ${p.total}, ${formatToPar(p.toPar)}, ${nc ? 'not counted' : 'counted'}. See who counted`,
            bars: [{ key: p.playerId, value: p.toPar!, text: formatToPar(p.toPar), mark: i === 0 }],
          };
        })}
      />
      {counted < rows.length && <p className="ch-tour-quiet">NC is a score the team total left out.</p>}
    </TourCard>
  );
}

/** What the scores say by themselves, each opening the round behind it. */
export function EventFacts({ event: e, players, to }: { event: ChTourEvent; players: readonly ChTourPlayer[]; to: (round: number | 'all') => string }) {
  const facts = eventFacts(e);
  if (!facts.length) return null;
  const who = (f: EventFact) => `${players.find((p) => p.id === f.playerId)?.name ?? 'A player'}${f.n > 1 ? ` and ${plural(f.n - 1, 'other')}` : ''}`;
  const words = (f: EventFact): [string, string] =>
    f.key === 'low-round'
      ? ['Low round', `${who(f)}, round ${f.round}`]
      : f.key === 'low-total'
        ? ['Low total', who(f)]
        : f.key === 'spread'
          ? ['Widest counting scores', `Strokes from our best to our last counting score, round ${f.round}`]
          : ['Closest count', f.value === 0 ? `Level for the last counting score, round ${f.round}` : `${pluralWord(f.value, 'Stroke')} between the last score in and the first one out, round ${f.round}`];
  return (
    <ul className="ch-tour-factlist">
      {facts.map((f) => {
        const [title, line] = words(f);
        return (
          <li key={f.key}>
            <Link data-ctl="CTL-P016-212" prefetch={false} href={to(f.round ?? 'all')} className="ch-tour-factlist__row">
              <b className="ch-num">{f.value}</b>
              <span>
                <b>{title}</b>
                <span>{line}</span>
              </span>
              <Icon icon={ChevronRight} size={16} />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

const MIX = [
  { key: 'under', word: 'Under par' },
  { key: 'par', word: 'Par' },
  { key: 'bogey', word: 'Bogey' },
  { key: 'worse', word: 'Double or more' },
] as const;

/** Every hole by its result, as one bar and its figures, then the average on each par. */
function MixFigures({ mix }: { mix: NonNullable<ReturnType<typeof holeMix>> }) {
  const share = (n: number) => Math.round((n / mix.holes) * 100);
  return (
    <>
      <div className="ch-tour-mix__part is-wide">
        <div className="ch-tour-mix__bar" aria-hidden="true">
          {MIX.map((m) => mix[m.key] > 0 && <i key={m.key} data-mix={m.key} style={{ flexGrow: mix[m.key] }} />)}
        </div>
        <dl className="ch-tour-mix__key">
          {MIX.map((m) => (
            <div key={m.key}>
              <dt>
                <i data-mix={m.key} aria-hidden="true" />
                {m.word}
              </dt>
              <dd className="ch-num">
                <b>{mix[m.key]}</b> {share(mix[m.key])}%
              </dd>
            </div>
          ))}
        </dl>
      </div>
      <dl className="ch-tour-mix__part ch-tour-mix__figs" aria-label="Average to par by kind of hole">
        {mix.byPar.map((p) => (
          <div key={p.par}>
            <dt>{`Par ${p.par}s`}</dt>
            <dd className="ch-num">{signed(p.toPar)}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

export function HolesCard({ event: e, ledger, to, wide = false }: { event: ChTourEvent; ledger: ChTourHoleLedger | null; to: string; /** The card has the page's whole width. */ wide?: boolean }) {
  if (!ledger) return null;
  const rows = e.rounds.filter((r) => !r.cancelled).flatMap((r) => holeRows(e, ledger, r.number).filter((x) => x.count !== 'individual' && x.count !== 'none'));
  const mix = holeMix(rows.map((r) => r.card));
  if (!mix) return null;
  // Holes are read by their number only while every round was on one course.
  const oneCourse = new Set(e.rounds.filter((r) => !r.cancelled).map((r) => r.courseId)).size <= 1;
  const averages = oneCourse ? holeAverages(rows, ledger.pars) : [];
  const worst = costliest(averages, 3);
  return (
    <TourCard id="ch-tour-desk-mix" icon={Flag} title="How the holes played" count={`${plural(rows.length, 'card')}, ${mix.holes} holes`}>
      <div className={'ch-tour-mix' + (wide ? '' : ' is-narrow')}>
        <MixFigures mix={mix} />
        {worst.length > 0 && (
          <dl className="ch-tour-mix__part ch-tour-mix__figs" aria-label="The holes that cost the most, average to par">
            {worst.map((i, k) => (
              <div key={i}>
                <dt>{`Hole ${i + 1}, par ${ledger.pars[i]}`}</dt>
                <dd className="ch-num">
                  {k === 0 && <i className="ch-br-pt ch-br-pt--key" aria-hidden="true" />}
                  {signed(averages[i]!)}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </div>
      <Link data-ctl="CTL-P016-206" href={to} className="ch-tour-open">
        Hole analysis
        <Icon icon={ArrowRight} size={14} />
      </Link>
    </TourCard>
  );
}

/** A round in play: how the lineup's holes have gone so far, from the rounds they are keeping in GolfHelm. */
export function HolesSoFar({ lanes }: { lanes: readonly ChTourLivePlayer[] }) {
  const mix = holeMix(lanes.filter((l) => l.role === 'lineup'));
  if (!mix) return null;
  return (
    <TourCard id="ch-tour-live-mix" icon={Flag} title="The holes so far" count={plural(mix.holes, 'hole')}>
      <div className="ch-tour-mix is-narrow">
        <MixFigures mix={mix} />
      </div>
    </TourCard>
  );
}

/** Two places, because a hole's average moves in hundredths: "+0.35", "E". */
const signed = (v: number) => (Math.abs(v) < 0.005 ? 'E' : `${v > 0 ? '+' : '−'}${formatFixed(Math.abs(v), 2)}`);

// ── Before it is played ────────────────────────────────────────────────────────────────────────────────────────

/** The event's days to go, or null once its first day has passed. */
export function daysToGo(e: ChTourEvent, now: string, timezone: string): number | null {
  const days = daysUntil(teamToday(now, timezone), e.startDate);
  return days >= 0 && e.show === 'upcoming' && !e.cancelled ? days : null;
}

/**
 * What an event still to come opens on: how long is left, when the lineup locks and when the first group goes. The lock is
 * the coach's deadline, so a player reads the last round there instead.
 */
export function RunIn({ event: e, now, timezone, player = false }: { event: ChTourEvent; now: string; timezone: string; player?: boolean }) {
  const days = daysToGo(e, now, timezone);
  if (days == null) return null;
  const first = e.rounds.find((r) => !r.cancelled);
  const last = player ? e.rounds.filter((r) => !r.cancelled && r !== first).at(-1) : undefined;
  const open = e.lineup.status === 'none' || e.lineup.status === 'draft';
  const short = (iso: string) => tourDay(iso, { weekday: 'short', month: 'short', day: 'numeric' });
  const start = (r: ChTourEvent['rounds'][number]) => ({
    k: r.startType === 'shotgun' ? 'Shotgun start' : 'First group',
    v: firstTeeLabel(r.startType, r.firstTeeAt, timezone) ? tourTime(r.firstTeeAt!, timezone) : 'Not set',
    s: `${short(r.date)}, round ${r.number}`,
  });
  const facts = [
    !player && open && e.lineup.locksAt && { k: 'Lineup locks', v: tourTime(e.lineup.locksAt, timezone), s: short(teamToday(e.lineup.locksAt, timezone)) },
    first && start(first),
    last && { ...start(last), k: 'Last round' },
  ].filter((x): x is { k: string; v: string; s: string } => !!x);
  return (
    <section className="ch-tour-live-team ch-br-green" aria-label="Time to go">
      <StatFigure size="lg" label={days > 1 ? 'Days to go' : 'It starts'} value={days > 1 ? days : inDays(teamToday(now, timezone), e.startDate)} context={days > 1 ? `Starts ${tourDay(e.startDate, { weekday: 'long' })}` : undefined} />
      <dl className="ch-tour-live-facts">
        {facts.map((f) => (
          <div key={f.k}>
            <dt>{f.k}</dt>
            <dd>
              <b className="ch-num">{f.v}</b>
              <span>{f.s}</span>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function LineupCard({ event: e, players, timezone }: { event: ChTourEvent; players: readonly ChTourPlayer[]; timezone: string }) {
  const paths = useTourPaths();
  const l = e.lineup;
  const solo = e.format.kind === 'individual';
  const name = (id: string) => players.find((p) => p.id === id);
  const team = e.entries.filter((x) => x.role === 'lineup' || (solo && x.role === 'individual')).sort((a, b) => (a.slot ?? 99) - (b.slot ?? 99));
  const others = e.entries.filter((x) => !team.includes(x));
  const size = solo ? team.length : Math.max(e.format.players, ...team.map((x) => x.slot ?? 0));
  const spots = solo ? team : Array.from({ length: size }, (_, i) => team.find((x) => x.slot === i + 1) ?? null);
  const state = l.status === 'none' || l.status === 'draft' ? (l.locksAt ? `Locks ${tourDayTime(l.locksAt, timezone)}` : 'Not published yet') : l.status === 'locked' ? 'Locked' : `Published${l.seen ? `, seen by ${l.seen.by} of ${l.seen.of}` : ''}`;
  return (
    <TourCard id="ch-tour-desk-lineup" icon={Users} title={solo ? 'Players' : 'Lineup'} count={solo ? plural(team.length, 'player') : `${team.length} of ${size} set`} note={state}>
      <ol className="ch-tour-spots">
        {spots.map((x, i) => {
          const p = x && name(x.playerId);
          return (
            <li key={x?.playerId ?? `open-${i}`} className={p ? '' : 'is-open'}>
              {!solo && <span className="ch-num ch-tour-spots__n">{i + 1}</span>}
              {p ? <Avatar name={p.name} id={p.id} size="sm" /> : <i aria-hidden="true" />}
              <span>{p ? p.name : 'Open spot'}</span>
              {p && <em>{p.year}</em>}
            </li>
          );
        })}
        {others.map((x) => {
          const p = name(x.playerId);
          return p ? (
            <li key={x.playerId} className="is-other">
              <span className="ch-num ch-tour-spots__n" />
              <Avatar name={p.name} id={p.id} size="sm" />
              <span>{p.name}</span>
              <em>{x.role === 'alternate' ? 'Alternate' : 'Individual'}</em>
            </li>
          ) : null;
        })}
      </ol>
      {l.status !== 'locked' && !e.cancelled && (
        <Button data-ctl="CTL-P016-207" size="sm" leftIcon={Users} href={paths.lineup(e.id)}>
          {`${team.length ? 'Change' : 'Pick'} the ${solo ? 'players' : 'lineup'}`}
        </Button>
      )}
    </TourCard>
  );
}

export function DaysCard({ event: e, courses, timezone }: { event: ChTourEvent; courses: Record<string, ChTourCourse>; timezone: string }) {
  const many = e.courseIds.length > 1;
  return (
    <TourCard id="ch-tour-desk-days" icon={CalendarDays} title="The days" count={plural(e.rounds.length, 'round')}>
      <ol className="ch-tour-daylist">
        {e.rounds.map((r) => {
          const tee = firstTeeLabel(r.startType, r.firstTeeAt, timezone);
          return (
            <li key={r.roundEventId}>
              <span className="ch-tour-daylist__d">
                <b className="ch-num">{tourDay(r.date, { day: 'numeric' })}</b>
                <span>{tourDay(r.date, { month: 'short' })}</span>
              </span>
              <span>
                <b>{`Round ${r.number}`}</b>
                <em>{[tourDay(r.date, { weekday: 'long' }), many ? courses[r.courseId]?.name : null].filter(Boolean).join(', ')}</em>
              </span>
              <span className={'ch-num ch-tour-daylist__t' + (tee ? '' : ' is-open')}>{r.cancelled ? 'Cancelled' : (tee ?? 'Tee time not set')}</span>
            </li>
          );
        })}
      </ol>
    </TourCard>
  );
}

/** The course hole by hole: a bar a hole at its length, the hardest hole by the card's own handicap in brass. */
export function CourseCard({ course }: { course: ChTourCourse }) {
  const holes = course.holes;
  if (holes.length < 9) return null;
  const long = Math.max(...holes.map((h) => h.yards ?? 0));
  const yards = holes.every((h) => h.yards) ? holes.reduce((s, h) => s + h.yards!, 0) : null;
  const hardest = holes.find((h) => h.handicap === 1)?.n ?? null;
  const facts: Array<[string, ReactNode]> = [['Par', course.par], ...(course.rating != null ? [['Rating', formatFixed(course.rating)] as [string, ReactNode]] : []), ...(yards ? [['Yards', new Intl.NumberFormat('en-US').format(yards)] as [string, ReactNode]] : [])];
  const nines = [holes.slice(0, 9), holes.slice(9, 18)].filter((n) => n.length);
  return (
    <TourCard id="ch-tour-desk-course" icon={MapPin} title={course.name} count={course.tees || undefined}>
      <dl className="ch-tour-facts">
        {facts.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd className="ch-num">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="ch-tour-holes" data-drawn={yards ? '' : undefined}>
        {nines.map((nine, k) => (
          <ol key={k} aria-label={k ? 'Back nine' : 'Front nine'}>
            {nine.map((h) => (
              <li key={h.n} className={h.n === hardest ? 'is-hard' : ''} data-par={h.par}>
                <span className="ch-sr-only">{`Hole ${h.n}, par ${h.par}${h.yards ? `, ${h.yards} yards` : ''}${h.n === hardest ? ', the hardest hole' : ''}`}</span>
                {yards && <i aria-hidden="true" style={{ '--ch-tour-long': Math.round((h.yards! / long) * 100) / 100 } as CSSProperties} />}
                <b className="ch-num" aria-hidden="true">
                  {h.par}
                </b>
                <span className="ch-num" aria-hidden="true">
                  {h.n}
                </span>
              </li>
            ))}
          </ol>
        ))}
      </div>
      <p className="ch-tour-quiet">{`${yards ? 'Each bar is a hole at its length, with its par over its number' : 'Each hole’s par over its number'}${hardest ? `. Hole ${hardest} is the card’s hardest` : ''}.`}</p>
    </TourCard>
  );
}
