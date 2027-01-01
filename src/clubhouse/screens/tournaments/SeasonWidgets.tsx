'use client';

import { ChartColumn, ChevronRight, History, ListChecks, MapPin, Trophy, Users } from 'lucide-react';
import { formatFixed } from '../../lib/format';
import Link from 'next/link';
import { useState } from 'react';
import { Avatar } from '../../ui/Avatar';
import { Icon } from '../../ui/Icon';
import { printScope } from './compare/scope';
import { eventShortName, formatSigned, formatToPar, plural, recordText, tourDay } from './format';
import { LeadFigure, ParChart } from './ParChart';
import { TourCard } from './parts';
import { useTourPaths } from './paths';
import { carryRows, myFigures, myRounds, pointsAverage, seasonLines, seasonBefore, seasonField, seasonPoints } from './season-model';
import type { ChTourEvent, ChTourHistoryData, ChTourPlayer, ChTourPlayerData } from './types';
import '../../styles/tournaments-season.css';

/**
 * The season at a glance on Events: how the team is scoring, who the score rests on, and how it finishes against the field.
 * Every figure is worked out from the finished events the page already holds (season-model.ts), and every one opens the event
 * or the player behind it. A widget with nothing behind it is not drawn.
 */
export const years = (id: string) => `${id.slice(0, 4)}–${id.slice(5)}`;
/** "+1.0", "−0.5", and "E" for level par. */
export const perRound = (v: number) => (Math.abs(v) < 0.05 ? 'E' : formatSigned(v, 1));

/** "0.7 better than last season", "level with last season". Lower is better. */
export function against(now: number, then: number, what: string): string {
  const d = Math.round((now - then) * 10) / 10;
  return d === 0 ? `Level with ${what}` : `${formatFixed(Math.abs(d))} ${d < 0 ? 'better' : 'worse'} than ${what}`;
}

export function SeasonScoring({ events, seasonId, current, phone }: { events: readonly ChTourEvent[]; seasonId: string; current: boolean; phone: boolean }) {
  const paths = useTourPaths();
  const points = seasonPoints(events, seasonId);
  const average = pointsAverage(points);
  if (average == null) return null;
  const before = pointsAverage(seasonPoints(events, seasonBefore(seasonId)));
  const then = current ? 'last season' : years(seasonBefore(seasonId));
  const shown = points.slice(phone ? -5 : -9);
  return (
    <TourCard id="ch-tour-home-score" icon={ChartColumn} rank="rim" title="Team scoring" count={current ? 'This season' : years(seasonId)}>
      <LeadFigure value={perRound(average)} unit="To par, each team round">
        {before == null ? `Over ${plural(points.length, 'event')}` : against(average, before, then)}
      </LeadFigure>
      <ParChart
        label={`Team score to par, each round, by event${current ? ' this season' : ` in ${years(seasonId)}`}`}
        height={phone ? 160 : 196}
        groups={shown.map((p, i) => ({
          key: p.event.id,
          name: p.event.short,
          sub: tourDay(p.event.startDate),
          href: paths.desk(p.event.id),
          ctl: 'CTL-P016-200',
          label: `${p.event.name}: ${perRound(p.value)} a round over ${plural(p.rounds, 'round')}`,
          bars: [{ key: p.event.id, value: p.value, text: perRound(p.value), mark: i === shown.length - 1 }],
        }))}
        average={before == null ? null : { value: before, label: `${current ? 'Last season' : years(seasonBefore(seasonId))}, ${perRound(before)} a round` }}
      />
    </TourCard>
  );
}

/** How many rows stand before "Show all". */
const CARRY = 6;
/** The rounds a row can hold as marks; the figure beside them counts every one. */
const MARKS = 12;

export function SeasonCarry({ events, players, seasonId, current }: { events: readonly ChTourEvent[]; players: readonly ChTourPlayer[]; seasonId: string; current: boolean }) {
  const paths = useTourPaths();
  const [all, setAll] = useState(false);
  const rows = carryRows(events, players, seasonId);
  if (!rows.length) return null;
  // The season's own dates: "this season" in Compare is the newest one with an event, which may be the one to come.
  const from = Number(seasonId.slice(0, 4));
  const period = { kind: 'range' as const, from: `${from}-08-01`, to: `${from + 1}-07-31` };
  const href = (playerId: string) => {
    const side = (kind: 'events' | 'qual') => printScope({ subject: { kind: 'player', id: playerId }, context: { kind }, period, refine: [] });
    const base = paths.compare();
    return `${base}${base.includes('?') ? '&' : '?'}${new URLSearchParams({ a: side('events'), b: side('qual') })}`;
  };
  const shown = all ? rows : rows.slice(0, CARRY);
  return (
    <TourCard id="ch-tour-home-carry" icon={ListChecks} title="Who counts" count={current ? 'This season' : years(seasonId)} note={`A filled mark is a round that made the team score${rows.some((r) => r.played > MARKS) ? `. The last ${MARKS} are drawn` : ''}`}>
      <ul className="ch-tour-carry">
        {shown.map((r) => (
          <li key={r.player.id}>
            <Link data-ctl="CTL-P016-201" prefetch={false} href={href(r.player.id)} className="ch-tour-carry__row" aria-label={`${r.player.name}: ${r.counted} of ${plural(r.played, 'round')} counted. Compare their tournaments and qualifiers`}>
              <Avatar name={r.player.name} id={r.player.id} size="sm" />
              <span className="ch-tour-carry__n">{r.player.name}</span>
              <span className="ch-tour-carry__m" aria-hidden="true">
                {r.marks.slice(-MARKS).map((m, i, shownMarks) => (
                  <i key={m.key} className={(m.counted ? 'is-in' : '') + (i > 0 && shownMarks[i - 1]!.eventId !== m.eventId ? ' is-next' : '')} />
                ))}
              </span>
              <span className="ch-tour-carry__v ch-num" aria-hidden="true">
                <b>{r.counted}</b> of {r.played}
              </span>
              <Icon icon={ChevronRight} size={16} className="ch-tour-carry__go" />
            </Link>
          </li>
        ))}
      </ul>
      {rows.length > CARRY && (
        <button data-ctl="CTL-P016-202" type="button" className="ch-tour-more" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show all ${rows.length}`}
        </button>
      )}
    </TourCard>
  );
}

export function SeasonAgainstField({ events, seasonId, current, phone }: { events: readonly ChTourEvent[]; seasonId: string; current: boolean; phone: boolean }) {
  const paths = useTourPaths();
  const season = seasonField(events, seasonId);
  if (!season) return null;
  const { w, l, t } = season.record;
  const before = seasonField(events, seasonBefore(seasonId));
  const then = current ? 'last season' : years(seasonBefore(seasonId));
  const shown = season.finishes.slice(phone ? -4 : -6).reverse();
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  return (
    <TourCard id="ch-tour-home-field" icon={Trophy} title="Against the field" count={current ? 'This season' : years(seasonId)}>
      <LeadFigure value={recordText(season.record)} unit="Won, lost and tied against other teams">
        {`Winning ${pct(season.pct)}${before ? `, ${pct(before.pct)} ${current ? 'last season' : `in ${then}`}` : ''}`}
      </LeadFigure>
      <ul className="ch-tour-finish" aria-label={`Finishes, ${w + l + t} results`}>
        {shown.map((f) => (
          <li key={f.event.id}>
            <Link data-ctl="CTL-P016-203" prefetch={false} href={paths.desk(f.event.id)} className="ch-tour-finish__row" aria-label={`${f.event.name}: finished ${f.place} ${f.words}`}>
              <span className="ch-tour-finish__n">{f.event.short}</span>
              <FinishTrack at={f.at} of={f.of} />
              <span className="ch-tour-finish__v ch-num" aria-hidden="true">
                <b>{f.place}</b> {f.words}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="ch-tour-finish__key" aria-hidden="true">
        <span>First</span>
        <span>Last</span>
      </p>
    </TourCard>
  );
}

/** A finish on its field: a notch a team from first to last, ours in brass. */
export function FinishTrack({ at, of }: { at: number; of: number }) {
  return (
    <span className="ch-tour-track" aria-hidden="true">
      {of <= 30 && Array.from({ length: of }, (_, i) => <i key={i} style={{ left: `${(i / (of - 1)) * 100}%` }} />)}
      <b className="ch-br-pt ch-br-pt--key" style={{ left: `${at * 100}%` }} />
    </span>
  );
}

/** "In 6 days", the number in brass at the size of the card's figure: how long the coach has. */
export function DaysOut({ days }: { days: number }) {
  return (
    <span className="ch-tour-days">
      In <b className="ch-num">{days}</b> days
    </span>
  );
}


// ── History ────────────────────────────────────────────────────────────────────────────────────────────────────

/** Each season in a line, newest first; the line opens the season's best finish. */
export function SeasonsSideBySide({ data, phone }: { data: ChTourHistoryData; phone: boolean }) {
  const paths = useTourPaths();
  const lines = seasonLines(data.events, data.seasons.map((x) => x.id)).slice(0, 4);
  if (lines.length < 2) return null;
  const name = (id: string) => data.seasons.find((x) => x.id === id)?.label ?? years(id);
  return (
    <TourCard id="ch-tour-hist-seasons" icon={History} title="Season by season" note="Strokes to par each team round, and how each season finished against other teams">
      <ul className={'ch-tour-seasons' + (phone ? ' is-phone' : '')}>
        {lines.map((x, i) => {
          const body = (
            <>
              <span className="ch-tour-seasons__n">
                <b className="ch-num">{name(x.id)}</b>
                <span>{plural(x.events, 'event')}</span>
              </span>
              <b className="ch-num ch-tour-seasons__v">{perRound(x.average)}</b>
              <span className="ch-tour-seasons__f">
                {x.best && x.field ? (
                  <>
                    <FinishTrack at={x.best.at} of={x.best.of} />
                    <span>{`Best finish ${x.best.place} ${x.best.words}, ${x.best.event.short}`}</span>
                    <span>{`${recordText(x.field.record)} against other teams`}</span>
                  </>
                ) : (
                  <span>No field entered</span>
                )}
              </span>
            </>
          );
          return (
            <li key={x.id} className={i === 0 ? 'is-now' : undefined}>
              {x.best ? (
                <Link data-ctl="CTL-P016-208" prefetch={false} href={paths.desk(x.best.event.id)} className="ch-tour-seasons__row is-link" aria-label={`${name(x.id)}: ${perRound(x.average)} a round over ${plural(x.events, 'event')}. Open the best finish, ${x.best.place} ${x.best.words} at ${x.best.event.name}`}>
                  {body}
                </Link>
              ) : (
                <span className="ch-tour-seasons__row">{body}</span>
              )}
            </li>
          );
        })}
      </ul>
    </TourCard>
  );
}

const TEAMS = 6;

/** The teams met this season, most often first: the record and the strokes between us, each opening the last event together. */
export function TeamsWeMeet({ data }: { data: ChTourHistoryData }) {
  const paths = useTourPaths();
  const [all, setAll] = useState(false);
  const teams = data.headToHead;
  if (!teams.length || data.errors.headToHead) return null;
  const when = (id: string) => data.events.find((e) => e.id === id)?.startDate ?? '';
  return (
    <TourCard id="ch-tour-hist-teams" icon={Users} title="Teams we meet" count="This season" note="Won, lost and tied against each, and the strokes between us">
      <ul className="ch-tour-finish">
        {(all ? teams : teams.slice(0, TEAMS)).map((x) => {
          const last = [...x.events].sort((a, b) => when(b.eventId).localeCompare(when(a.eventId)))[0];
          const diff = x.strokeDiff;
          const gap = diff == null ? '' : diff === 0 ? 'Level on strokes' : `${plural(Math.abs(diff), 'stroke')} ${diff < 0 ? 'better' : 'behind'}`;
          return last ? (
            <li key={x.team}>
              <Link data-ctl="CTL-P016-209" prefetch={false} href={paths.desk(last.eventId)} className="ch-tour-finish__row ch-tour-met" aria-label={`${x.team}: ${recordText(x.record)} over ${plural(x.events.length, 'event')}${gap ? `, ${gap}` : ''}. Open the last event together`}>
                <span className="ch-tour-finish__n">{x.team}</span>
                <span className="ch-tour-met__g">{gap}</span>
                <span className="ch-tour-finish__v ch-num">
                  <b>{recordText(x.record)}</b>
                </span>
              </Link>
            </li>
          ) : null;
        })}
      </ul>
      {teams.length > TEAMS && (
        <button data-ctl="CTL-P016-210" type="button" className="ch-tour-more" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show all ${teams.length}`}
        </button>
      )}
    </TourCard>
  );
}

// ── A player's own ─────────────────────────────────────────────────────────────────────────────────────────────

/** What the player has shot on this course at earlier events: the rounds to beat when they go back. */
export function MyCourse({ rows, course, phone }: { /** Their rows at earlier events (`past`). */ rows: ChTourPlayerData['list']; course: { id: string; name: string }; phone: boolean }) {
  const paths = useTourPaths();
  const rounds = myRounds(rows.filter((x) => x.courseId === course.id));
  const { average, best } = myFigures(rounds);
  if (average == null || !best) return null;
  const events = [...new Set(rounds.map((r) => r.eventId))].slice(phone ? -3 : -4);
  const shown = rounds.filter((r) => events.includes(r.eventId));
  return (
    <TourCard id="ch-tour-pl-here" icon={MapPin} title="My rounds here" count={plural(rounds.length, 'round')}>
      <LeadFigure value={best.total} unit={`My best at ${course.name}`}>
        {rounds.length > 1 ? `Averaging ${perRound(average)} to par` : undefined}
      </LeadFigure>
      <ParChart
        label={`My rounds to par at ${course.name}`}
        height={phone ? 120 : 132}
        figures={shown.length <= (phone ? 9 : 12)}
        groups={events.map((id) => {
          const mine = shown.filter((r) => r.eventId === id);
          return {
            key: id,
            name: eventShortName(mine[0]!.eventName),
            sub: tourDay(mine[0]!.startDate, { month: 'short', year: 'numeric' }),
            href: paths.player(id),
            ctl: 'CTL-P016-213',
            label: `${mine[0]!.eventName}: ${mine.map((r) => `round ${r.roundNumber}, ${r.total}, ${formatToPar(r.toPar)}`).join('; ')}`,
            bars: mine.map((r) => ({ key: r.key, value: r.toPar, text: formatToPar(r.toPar), mark: r.key === best.key })),
          };
        })}
      />
    </TourCard>
  );
}

/** A player's own tournament rounds of one season, to par, an event at a time. Only their own scores (D-85). */
export function MyScoring({ rows, before, beforeName, season, phone }: { rows: ChTourPlayerData['list']; /** The events of the season listed before this one, to read the average against, and that season's name. */ before: ChTourPlayerData['list']; beforeName: string; season: string; phone: boolean }) {
  const paths = useTourPaths();
  const rounds = myRounds(rows);
  const { average, best, byRound } = myFigures(rounds);
  if (average == null || !best) return null;
  const then = myFigures(myRounds(before)).average;
  const events = [...new Set(rounds.map((r) => r.eventId))].slice(phone ? -3 : -5);
  const shown = rounds.filter((r) => events.includes(r.eventId));
  return (
    <TourCard id="ch-tour-pl-score" icon={ChartColumn} rank="rim" title="My scoring" count={season}>
      <LeadFigure value={perRound(average)} unit={`To par, over ${plural(rounds.length, 'tournament round')}`}>
        {then != null ? against(average, then, beforeName) : undefined}
      </LeadFigure>
      <ParChart
        label={`My tournament rounds to par, ${season}`}
        height={phone ? 148 : 168}
        figures={shown.length <= (phone ? 9 : 15)}
        groups={events.map((id) => {
          const mine = shown.filter((r) => r.eventId === id);
          return {
            key: id,
            name: eventShortName(mine[0]!.eventName),
            sub: tourDay(mine[0]!.startDate),
            href: paths.player(id),
            ctl: 'CTL-P016-211',
            label: `${mine[0]!.eventName}: ${mine.map((r) => `round ${r.roundNumber}, ${r.total}, ${formatToPar(r.toPar)}`).join('; ')}`,
            bars: mine.map((r) => ({ key: r.key, value: r.toPar, text: formatToPar(r.toPar), mark: r.key === best.key })),
          };
        })}
      />
      <dl className="ch-tour-facts ch-tour-facts--foot">
        <div>
          <dt>Best round</dt>
          <dd className="ch-num">
            <i className="ch-br-pt ch-br-pt--key" aria-hidden="true" />
            {best.total}
          </dd>
        </div>
        {byRound.length > 1 &&
          byRound.map((r) => (
            <div key={r.round}>
              <dt>{`R${r.round} average`}</dt>
              <dd className="ch-num">{perRound(r.average)}</dd>
            </div>
          ))}
      </dl>
    </TourCard>
  );
}
