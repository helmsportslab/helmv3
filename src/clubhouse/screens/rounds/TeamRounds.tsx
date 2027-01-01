'use client';

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type MouseEvent, type ReactElement, type ReactNode, type RefObject } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ArrowRight, ChevronDown, ChevronRight, Flag, ScrollText, Search, Trophy, UserPlus, Users, WifiOff, X, type LucideIcon } from 'lucide-react';
import { chReturning } from '../../lib/pop-mark';
import { chMotionModeNow } from '../../lib/reduced-motion';
import { countsTowardAverage } from '../../data/rounds-shape';
import { entryPosition, playerForm, TREND_SAME_BELOW } from '../../data/team-events';
import { behindTheScore, courseNamed, courseScoring, lowestRounds, movers, scoringRounds, seasonLine, weeksOut, type ChSeasonPoint } from '../../data/team-rounds-insight';
import { teamSeasonFrom, type ChTeamEvent, type ChTeamRound, type ChTeamRounds } from '../../data/team-rounds-shape';
import { changeTone, formatFixed, formatSigned, formatToPar, printedDelta, toParWords } from '../../lib/format';
import { formatClock } from '../../lib/dates';
import { localToday } from '../../ui/date-time';
import { NoData } from '../../ui/NoData';
import { useChSessionState } from '../../lib/session-state';
import { useLastGood } from '../../lib/use-last-good';
import { CH_PHONE_QUERY } from '../../lib/phone-query';
import { chFocusQuietly } from '../../lib/focus-quietly';
import { canvasScrollNow } from '../../lib/smooth-scroll';
import { useChPhone } from '../../lib/use-phone';
import { firstName } from '../../lib/names';
import { useNow } from '../../lib/use-now';
import { useRefresh } from '../../lib/use-refresh';
import { PhoneTop } from '../../shell/phone-chrome';
import { rebuiltHref } from '../../shell/nav';
import { Avatar } from '../../ui/Avatar';
import { useContextMenu } from '../../ui/ContextMenu';
import { Icon } from '../../ui/Icon';
import { Button } from '../../ui/Button';
import { SectionBoundary } from '../../ui/SectionBoundary';
import { EmptyState } from '../../ui/States';
import { Swap } from '../../ui/Swap';
import { Tile } from '../../ui/Tile';
import { monthLabel, shortDay, TYPE_LABEL } from './parts';
import { kickerDay } from './labels';
import { carryTo, type ChCarriedRound } from '../../lib/carry';
import { noteOpenedFromLibrary, takeOpenedRound } from './return-state';
import { ShowEarlier, useRoundWindow, windowGroups } from './round-window';
import { useArrivalPainted } from '../../lib/use-painted';
import { plural, pluralWord } from '../../lib/plural';
import { LiveNowCard } from '../home/LiveNowCard';
import { LiveEventCard, liveEventLanes, liveLaneScope } from './LiveEventCard';
import type { LiveLane, LiveSnapshot } from '../../live/model';
import { ExportRounds, LIVE_READ_ROUND_HOLES, type ChReadRoundHoles } from './ExportRounds';
import { CardFoot, CardSub, CutRows, EventBoard, eventWhen, Opens, plainClick, RoundMenu, RoundPlate, roundIds, useRoundRow, type BoardFilter, type RoundRef } from './EventBoard';
import { EventSuggestion } from './EventSuggestion';
import { NotSentIn } from './NotSentIn';
import { WaitingCorrections } from './WaitingCorrections';
import { FormChart, PlayerForm } from './PlayerForm';
import { Behind, BeenOut, Courses, Lowest, Moving, SeasonLine } from './TeamRoundsWidgets';
import { ALL_PLAYERS, FindRounds, ViewSwitch, type TeamView } from './TeamRoundsSkeleton';
import { DeskBar, useDeskKeys } from './frame/DeskBar';
import { RoundsBarTitle, RoundsHead } from './frame/RoundsHead';

export type { TeamView };

type Group = 'month' | 'player';

/** How many rows the phone's first frame of Rounds draws: a screen's worth under the title, figures and tools, with room to spare. */
export const FIRST_SCREEN_ROWS = 10;

/** The shown groups cut to their first `FIRST_SCREEN_ROWS` rows, in order: what the first frame of a switch to Rounds draws. */
export function firstScreenRows<G extends { rounds: readonly ChTeamRound[] }>(shown: ReadonlyArray<{ group: G; rows: readonly ChTeamRound[] }>, rows: number = FIRST_SCREEN_ROWS): Array<{ group: G; rows: readonly ChTeamRound[] }> {
  return windowGroups<ChTeamRound, { group: G; rounds: readonly ChTeamRound[] }>(
    shown.map((s) => ({ group: s.group, rounds: s.rows })),
    rows,
  ).shown.map(({ group, rows: cut }) => ({ group: group.group, rows: cut }));
}

/** Both reads landed: a list worth keeping while a later refresh of it fails (`useLastGood`). */
const landed = (d: ChTeamRounds) => !d.rounds.error && !d.rosterError;

/**
 * A round's review opens only once its screen is rebuilt for the coach (nav.rebuiltHref), so no dead rows. The link says
 * where it came from (`?from=rounds`), so the review names its Back "Rounds" on the server render too: first paint, reload
 * included.
 */
export const teamRoundsLinks = {
  review: (id: string) => rebuiltHref(`/golf/dashboard/rounds/${id}?from=rounds`, 'coach'),
  stats: (playerId: string) => rebuiltHref(`/golf/dashboard/stats?player=${playerId}&tab=rounds`, 'coach'),
  team: () => rebuiltHref('/golf/dashboard/stats', 'coach'),
};

/** Lower case with the accents taken off, so "Perez" finds "Pérez": how every tab matches its search. */
export const foldText = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Rounds that match the search (player, course or event) and the player filter, grouped in display order: months newest first, or players A to Z. */
export function groupTeamRounds(list: readonly ChTeamRound[], by: Group, q: string, player: string): Array<{ key: string; title: string; rounds: ChTeamRound[] }> {
  const needle = foldText(q.trim());
  const shown = list.filter((r) => (player === ALL_PLAYERS || r.playerId === player) && (!needle || foldText(r.player).includes(needle) || foldText(r.course).includes(needle) || (r.event != null && foldText(r.event.name).includes(needle))));
  // Players are keyed by id, so two with the same display name stay separate groups; the name is only the heading.
  const groups = new Map<string, { title: string; rounds: ChTeamRound[] }>();
  for (const r of shown) {
    const k = by === 'month' ? monthLabel(r.date) : r.playerId;
    const g = groups.get(k) ?? { title: by === 'month' ? k : r.player, rounds: [] };
    g.rounds.push(r);
    groups.set(k, g);
  }
  const out = [...groups].map(([key, g]) => ({ key, title: g.title, rounds: g.rounds }));
  return by === 'player' ? out.sort((a, b) => a.title.localeCompare(b.title) || a.key.localeCompare(b.key)) : out;
}

/** What a team round's row shows, as the review's hero writes it (E-1, lib/carry.ts): the player and day, the course, the tee, the score. */
export function carriedTeamRound(r: ChTeamRound): ChCarriedRound {
  return {
    kind: 'round',
    kicker: [r.player, kickerDay(r.date), r.type ? TYPE_LABEL[r.type] : null].filter(Boolean).join(' · '),
    course: r.course,
    score: String(r.score),
    toPar: formatToPar(r.toPar),
    under: r.toPar != null && r.toPar < 0,
    tee: r.tee,
    teeColor: r.teeColor,
    nine: r.holes === 9,
  };
}

/** What opening a round takes, for a phone row and a desktop table row alike. */
function useOpenRound(r: ChTeamRound) {
  const href = teamRoundsLinks.review(r.id);
  // The review is fetched whole as a finger lands on the row (A13), and the row has its menu, as the player's library does.
  const row = useRoundRow();
  return {
    href,
    press: row(href, r),
    // Opening a round is navigation, so it is silent (D-70, A14).
    onClick: href
      ? (e: MouseEvent<HTMLElement>) => {
          // Only a same-tab open leaves the note (a new-tab click would leave a stale one for a later deep link), as the player library does.
          if (plainClick(e)) {
            fromWaiting = false;
            noteOpenedFromLibrary(r.id);
            // What the row shows goes ahead into the review's skeleton, so the push lands on the round (E-1).
            carryTo(href, carriedTeamRound(r));
          }
        }
      : undefined,
    label: `${r.player}, ${shortDay(r.date)}, ${r.course}, ${r.score}${r.toPar != null ? ` (${formatToPar(r.toPar)})` : ''}`,
  };
}

/** A row's course, marked to fly into the review's title (scaled by its type, as the title may wrap). */
const COURSE_SHARE = { 'data-ch-share': 'round-course', 'data-ch-share-fit': 'type' } as const;

/** "Practice, 9 holes, not counted": what kind of round it was. */
function kindText(r: ChTeamRound, nine = true): string {
  const said = [r.type ? TYPE_LABEL[r.type] : null, nine && r.holes === 9 ? '9 holes' : null, r.countable ? null : 'not counted'].filter(Boolean).join(', ');
  return said.charAt(0).toUpperCase() + said.slice(1);
}

/** The score and its to par, as every rounds list reads (EAR-C86). The score travels into the review's masthead (lib/share-morph.ts). */
function Score({ r }: { r: ChTeamRound }) {
  return (
    <span className={'ch-trd-score' + (r.toPar != null && r.toPar < 0 ? ' is-under' : '')}>
      <b className="ch-num" data-ch-share="round-score">
        {r.score}
      </b>
      <em>{r.toPar == null ? <NoData /> : <RoundPlate toPar={r.toPar} />}</em>
      {r.toPar != null && <span className="ch-sr-only">{toParWords(r.toPar)}</span>}
    </span>
  );
}

/** One of the lowest rounds: opens as every other row does. */
function LowLink({ r, className, children, 'data-ctl': ctl }: { 'data-ctl': string; r: ChTeamRound; className: string; children: ReactNode }) {
  const open = useOpenRound(r);
  return open.href ? (
    <Link data-ctl={ctl} prefetch={false} href={open.href} className={className + ' is-link'} {...roundIds([r.id])} {...open.press} onClick={open.onClick}>
      {children}
    </Link>
  ) : (
    <div className={className}>{children}</div>
  );
}

/** The phone row: the day, whose round it was and where, what kind it was, the score. One player's own list leads with the course. */
function TeamRoundRow({ r, by }: { r: ChTeamRound; by: Group }) {
  const open = useOpenRound(r);
  const body = (
    <>
      <span className="ch-trl-row__day ch-num">{shortDay(r.date)}</span>{' '}
      <span className="ch-trl-row__txt">
        {by === 'month' ? (
          <>
            <b>{r.player}</b>{' '}
            <small {...COURSE_SHARE}>{r.course}</small>{' '}
          </>
        ) : (
          <>
            <b {...COURSE_SHARE}>{r.course}</b>{' '}
          </>
        )}
        <small>{kindText(r)}</small>
      </span>{' '}
      <Score r={r} />
    </>
  );
  const cls = 'ch-trl-row' + (r.former ? ' is-former' : '') + (by === 'player' ? ' is-own' : '');
  // F-0011 (WCAG 2.5.3): named by what the row shows, the day, the player, the course and the score, not by the desktop table's label.
  return open.href ? (
    <Link data-ctl="CTL-P011-058" prefetch={false} href={open.href} className={cls + ' is-link'} {...open.press} onClick={open.onClick}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

type RoundGroup = ReturnType<typeof groupTeamRounds>[number];

/**
 * A group's count and its average, as its heading's caption: the 18-hole countable rounds, practice left out, as the season's figures.
 * DF-C-14: when that is fewer than the group's rounds, the caption says how many the average is over, so "6 rounds · average 74.0" never
 * reads as the average of all six when it is of four.
 * A month leaves out players no longer on the team, as the season does; a player's own group is their average, on the team or not.
 */
export function groupMetaText(g: Pick<RoundGroup, 'rounds'>, by: Group): string {
  const full = g.rounds.filter((r) => r.holes === 18 && r.countable && countsTowardAverage(r) && !(by === 'month' && r.former));
  const avg = full.length ? full.reduce((a, r) => a + r.score, 0) / full.length : null;
  const count = `${g.rounds.length} ${pluralWord(g.rounds.length, 'round')}`;
  if (avg == null) return count;
  return `${count} · average ${formatFixed(avg, 1)}${full.length < g.rounds.length ? ` over ${full.length}` : ''}`;
}

function groupMeta(g: RoundGroup, by: Group) {
  return <span className="ch-num">{groupMetaText(g, by).replace(' · ', ', ')}</span>;
}

const groupId = (g: RoundGroup) => `ch-trd-${g.key.replace(/\W+/g, '-').toLowerCase()}`;

/** The figures are this season's and the list runs further back, so the page says where the season ends: at the first month before it. */
const EARLIER = 'Before this season, not in the figures above';
function earlierStartsAt(groups: readonly RoundGroup[], by: Group, seasonStart: string): number {
  // Months run newest first, so the first one before the season is where the line goes; by player there is no such place.
  return by === 'month' ? groups.findIndex((g) => g.rounds[0] != null && g.rounds[0].date < seasonStart) : -1;
}

/** The cells of one desktop row: the day, whose round (left out of one player's list), the course, tees, type, their event, the score. */
function RoundCells({ r, own, as }: { r: ChTeamRound; own: boolean; /** Null inside a list, whose rows are no table's. */ as: 'cell' | null }) {
  const open = useOpenRound(r);
  const cell = as ? { role: as } : {};
  const name = own ? r.course : r.player;
  const opener = open.href ? (
    <Link data-ctl="CTL-P011-059" prefetch={false} href={open.href} className="ch-trd-open" aria-label={open.label} {...open.press} onClick={open.onClick}>
      {name}
    </Link>
  ) : (
    <span className="ch-trd-open">{name}</span>
  );
  return (
    <>
      <span {...cell} className="ch-trd-td--date ch-num">
        {shortDay(r.date)}
      </span>
      {!own && (
        <span {...cell} className="ch-trd-td--who">
          {opener}
        </span>
      )}
      <span {...cell} className="ch-trd-td--course">
        {own ? opener : r.course}
      </span>
      {/* W32: under the Tees header a round with no tee recorded reads "—", not its length ("18 holes" is not a tee);
          a nine-hole round keeps its "9 holes" chip either way. */}
      <span {...cell} className="ch-trd-td--tee">
        {r.tee ? <span>{r.tee}</span> : <NoData />}
        {r.holes === 9 && <span className="ch-rd-pill is-nine">9 holes</span>}
      </span>
      <span {...cell} className="ch-trd-td--type">
        {r.type ? kindText(r, false) : r.countable ? <NoData /> : 'Not counted'}
      </span>
      {own && (
        <span {...cell} className="ch-trd-td--event">
          {r.event?.name}
        </span>
      )}
      <span {...cell} className="r ch-num ch-trd-td--part">
        {r.greens?.of ? `${r.greens.hit} of ${r.greens.of}` : <NoData />}
      </span>
      <span {...cell} className="r ch-num ch-trd-td--part">
        {r.putts ?? <NoData />}
      </span>
      <span {...cell} className="r ch-num ch-trd-td--score" data-ch-share="round-score">
        {r.score}
      </span>
      <span {...cell} className={'r ch-num ch-trd-td--par' + (r.toPar != null && r.toPar < 0 ? ' is-under' : '')}>
        {r.toPar == null ? <NoData /> : <RoundPlate toPar={r.toPar} label={toParWords(r.toPar)} />}
      </span>
    </>
  );
}

const rowClass = (r: ChTeamRound) => 'ch-trd-tr is-link' + (r.former ? ' is-former' : '');
const COLUMNS = ['Date', 'Player', 'Course', 'Tees', 'Type', 'Event', 'Greens', 'Putts', 'Score', 'To par'] as const;
/** Figures stand at the right of their column; greens and putts only where there is room for them. */
const headClass = (c: (typeof COLUMNS)[number]) => (c === 'Greens' || c === 'Putts' ? 'r ch-trd-td--part' : c === 'Score' || c === 'To par' ? 'r' : undefined);
const columnsFor = (own: boolean) => COLUMNS.filter((c) => c !== (own ? 'Player' : 'Event'));

/**
 * The desktop book: one table with a quiet label row, a band for each month (or player), and a row a round with every value in a
 * cell under its header (approved design A). `own`: one player's rounds, so the course leads and their event has a column.
 */
function TeamRoundsTable({ groups, by, own, earlierAt }: { groups: Array<{ group: RoundGroup; rows: readonly ChTeamRound[] }>; by: Group; own: boolean; earlierAt: number }) {
  const columns = columnsFor(own);
  return (
    <div className={'ch-trd-tbl' + (own ? ' is-own' : '')} role="table" aria-label="Team rounds">
      <div role="rowgroup">
        <div className="ch-trd-tr ch-trd-tr--head" role="row">
          {columns.map((c) => (
            <span key={c} role="columnheader" className={headClass(c)}>
              {c}
            </span>
          ))}
        </div>
      </div>
      {groups.map(({ group: g, rows }, i) => (
        <div key={g.key} role="rowgroup" aria-labelledby={`${groupId(g)}-t`} style={{ '--ch-trd-n': rows.length } as CSSProperties}>
          {i === earlierAt && (
            <div className="ch-trd-earlier" role="row">
              <span role="cell" aria-colspan={columns.length}>
                {EARLIER}
              </span>
            </div>
          )}
          <div className="ch-trd-grp" role="row">
            <div role="cell" aria-colspan={columns.length} className="ch-trd-grp__c">
              <h3 id={`${groupId(g)}-t`} className="ch-trd-grp__t">
                {g.title}
              </h3>
              <span className="ch-trd-grp__m">{groupMeta(g, by)}</span>
            </div>
          </div>
          {rows.map((r) => (
            <div key={r.id} className={rowClass(r)} role="row" data-rf-row="" {...roundIds([r.id])}>
              <RoundCells r={r} own={own} as="cell" />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/** A round the search keeps: its player, its course or its event's name matches (accents folded). */
const roundMatches = (r: ChTeamRound, needle: string) => !needle || foldText(r.player).includes(needle) || foldText(r.course).includes(needle) || (r.event != null && foldText(r.event.name).includes(needle));

/** The practice rounds of one day, newest day first (the design's Practice list is one row a day the team practised). */
function practiceDays(rounds: readonly ChTeamRound[]): Array<{ date: string; rounds: ChTeamRound[] }> {
  const days = new Map<string, ChTeamRound[]>();
  for (const r of rounds) days.set(r.date, [...(days.get(r.date) ?? []), r]);
  return [...days].map(([date, rs]) => ({ date, rounds: rs })).sort((a, b) => (a.date < b.date ? 1 : -1));
}

/** The best of some rounds: a full eighteen before a nine (1 under for nine holes doesn't beat even par for eighteen), then the lowest to par, else the lowest score. */
export function bestRound(rounds: readonly ChTeamRound[]): ChTeamRound | null {
  const full = rounds.filter((r) => r.holes >= 18);
  return (full.length ? full : rounds).reduce<ChTeamRound | null>((m, r) => (m == null || (r.toPar ?? Infinity) < (m.toPar ?? Infinity) || (r.toPar == null && m.toPar == null && r.score < m.score) ? r : m), null);
}

/** The day's players as first names, every one of them: "Cole, Dylan, Owen, Theo" (the row truncates, the names don't fold into "+1"). */
function namesOf(rounds: readonly ChTeamRound[]): string {
  return [...new Set(rounds.map((r) => firstName(r.player)))].join(', ');
}

/** The holes a day's rounds were: nothing said for eighteens, "9 holes", or "9 and 18 holes" when the day had both. */
function holesOf(rounds: readonly ChTeamRound[]): string {
  const nines = rounds.filter((r) => r.holes === 9).length;
  return !nines ? '' : nines === rounds.length ? ' · 9 holes' : ' · 9 and 18 holes';
}

/** Whether a row stands open, kept with the page, so Back from a round comes back to the same rows (I-24). */
const useRowOpen = (key: string) => useChSessionState<boolean>(`open:${key}`, false);

/** The link of a practice round: a day's one round, or one of several. `row` marks it for the list's arrow keys. */
function PracticeLink({ open, row = false, className, children, 'data-ctl': ctl }: { 'data-ctl': string; open: ReturnType<typeof useOpenRound>; row?: boolean; className: string; children: ReactNode }) {
  return (
    <Link data-ctl={ctl} prefetch={false} href={open.href!} className={className} {...(row ? { 'data-rf-row': '' } : null)} {...open.press} onClick={open.onClick}>
      {children}
    </Link>
  );
}

/** One round of an opened practice day: who, where (a day on two courses), its holes and the score; it opens the round. */
function PracticeDayRound({ r, courses }: { r: ChTeamRound; courses: number }) {
  const open = useOpenRound(r);
  const body = (
    <>
      <Avatar name={r.player} id={r.playerId} size="sm" />
      <span className="ch-trl-row__txt">
        <b>{r.player}</b> {courses > 1 ? <small>{`${r.course} · ${r.holes === 9 ? '9 holes' : '18 holes'}`}</small> : r.holes === 9 && <small>9 holes</small>}
      </span>{' '}
      <Score r={r} />
    </>
  );
  return (
    <li className="ch-trl-li" {...roundIds([r.id])}>
      {open.href ? (
        <PracticeLink data-ctl="CTL-P011-196" open={open} className={'ch-trl-dayr is-link' + (r.former ? ' is-former' : '')} row>
          {body}
        </PracticeLink>
      ) : (
        <div className={'ch-trl-dayr' + (r.former ? ' is-former' : '')}>{body}</div>
      )}
    </li>
  );
}

/** What a practice day's row says: how many played, where, who, their holes and the best round. */
function dayFacts(rounds: readonly ChTeamRound[]) {
  const players = plural(new Set(rounds.map((r) => r.playerId)).size, 'player');
  const courses = new Set(rounds.map((r) => r.course)).size;
  return { players, courses, title: courses > 1 ? `${players}, ${plural(courses, 'course')}` : rounds[0]!.course, names: `${namesOf(rounds)}${holesOf(rounds)}`, best: bestRound(rounds) };
}

const bestLabel = (best: ChTeamRound, rounds: number) => `${rounds > 1 ? 'best ' : ''}${best.score}${best.toPar == null ? '' : `, ${toParWords(best.toPar)}`}`;

/**
 * One practice day: its date, the course ("3 players, 2 courses" when they weren't all at one), who played, their holes and the best
 * round on its plate. A day of one round is that round's link; a longer day opens to its rounds, each a link (RND-C39).
 */
function PracticeDayRow({ date, rounds }: { date: string; rounds: ChTeamRound[] }) {
  const [expanded, setExpanded] = useRowOpen(`day:${date}`);
  const listId = useId();
  const open = useOpenRound(rounds[0]!);
  const { players, courses, title, names, best } = dayFacts(rounds);
  const one = rounds.length === 1;
  const body = (
    <>
      <span className="ch-trl-row__day ch-num">{shortDay(date)}</span>{' '}
      <span className="ch-trl-row__txt">
        {courses === 1 && <span className="ch-sr-only">{players} · </span>}
        <b>{title}</b> <small>{names}</small>
      </span>{' '}
      {best && <RoundPlate toPar={best.toPar} score={best.score} label={bestLabel(best, rounds.length)} share={one} />}
      <Icon icon={one ? ChevronRight : ChevronDown} size={16} className={'ch-trl-go' + (expanded && !one ? ' is-open' : '')} />
    </>
  );
  if (one && !open.href) return <li className="ch-trl-li"><div className="ch-trl-day">{body}</div></li>;
  if (one)
    return (
      <li className="ch-trl-li" {...roundIds([rounds[0]!.id])}>
        <PracticeLink data-ctl="CTL-P011-182" open={open} className="ch-trl-day is-link" row>
          {body}
        </PracticeLink>
      </li>
    );
  return (
    <li className="ch-trl-li">
      <button type="button" data-ctl="CTL-P011-195" className="ch-trl-day is-link" data-rf-row="" aria-expanded={expanded} aria-controls={expanded ? listId : undefined} onClick={() => setExpanded((v) => !v)}>
        {body}
      </button>
      <Opens open={expanded} id={listId}>
        <ul className="ch-trl-dayrs" aria-label={`Practice rounds on ${shortDay(date)}`}>
          {rounds.map((r) => (
            <PracticeDayRound key={r.id} r={r} courses={courses} />
          ))}
        </ul>
      </Opens>
    </li>
  );
}

/** Desktop's Practice tab, one round of a day: who and the score, beside the day's others. */
function PracticeCell({ r, only }: { r: ChTeamRound; /** The day's one round: its link says the day's own words too. */ only: boolean }) {
  const open = useOpenRound(r);
  const body = (
    <>
      <Avatar name={r.player} id={r.playerId} size="sm" />
      <span className="ch-trl-row__txt">
        {only && <span className="ch-sr-only">1 player · {r.course}, </span>}
        <b>{firstName(r.player)}</b> {r.holes === 9 && <small>9 holes</small>}
      </span>{' '}
      <Score r={r} />
    </>
  );
  const cls = 'ch-trl-pcell' + (r.former ? ' is-former' : '');
  return (
    <li {...roundIds([r.id])}>
      {open.href ? (
        <PracticeLink data-ctl="CTL-P011-254" open={open} className={cls + ' is-link'}>
          {body}
        </PracticeLink>
      ) : (
        <span className={cls}>{body}</span>
      )}
    </li>
  );
}

/** Best first, as `bestRound` picks: full eighteens before nines, then to par, then the score. */
const bestFirst = (rounds: readonly ChTeamRound[]) =>
  [...rounds].sort((a, b) => Number(b.holes >= 18) - Number(a.holes >= 18) || (a.toPar ?? Infinity) - (b.toPar ?? Infinity) || a.score - b.score);

/** Desktop's Practice tab: a day at one course shows every round flat, best first; a day at two or more opens to them. */
function PracticeDeskDay({ date, rounds }: { date: string; rounds: ChTeamRound[] }) {
  const { courses } = dayFacts(rounds);
  if (courses > 1) return <PracticeDayRow date={date} rounds={rounds} />;
  return (
    <li className="ch-trl-pday" data-rf-row="">
      <span className="ch-trl-row__day ch-num">{shortDay(date)}</span>
      <b className="ch-trl-pday__c">{rounds[0]!.course}</b>
      <ul className="ch-trl-pday__r" aria-label={`Practice rounds on ${shortDay(date)}, best first`}>
        {bestFirst(rounds).map((r) => (
          <PracticeCell key={r.id} r={r} only={rounds.length === 1} />
        ))}
      </ul>
    </li>
  );
}

/** One practice round when a player is picked: the day, the course, 9 or 18 holes and the score. */
function PracticeRoundRow({ r }: { r: ChTeamRound }) {
  const open = useOpenRound(r);
  const body = (
    <>
      <span className="ch-trl-row__day ch-num">{shortDay(r.date)}</span>{' '}
      <span className="ch-trl-row__txt">
        <b {...COURSE_SHARE}>{r.course}</b> <small>{r.holes === 9 ? '9 holes' : '18 holes'}</small>
      </span>{' '}
      <Score r={r} />
    </>
  );
  return (
    <li className="ch-trl-li" {...roundIds([r.id])}>
      {open.href ? (
        <Link data-ctl="CTL-P011-197" prefetch={false} href={open.href} className="ch-trl-row is-own is-link" data-rf-row="" {...open.press} onClick={open.onClick}>
          {body}
        </Link>
      ) : (
        <div className="ch-trl-row is-own">{body}</div>
      )}
    </li>
  );
}

/** Desktop: one earlier event, with its leading three across; it opens in place to its board. */
function EarlierEvent({ event, team, season, children }: { event: ChTeamEvent; /** The team's average there; absent with fewer than two counted rounds. */ team?: ChSeasonPoint; season: number | null; children: ReactNode }) {
  const better = team && season != null ? printedDelta(printedDelta(season, 1) - printedDelta(team.avg, 1), 1) : 0;
  // Under the page's own margin for a change it is the season's scoring, not a better or a worse event.
  const same = Math.abs(better) < TREND_SAME_BELOW;
  const [open, setOpen] = useRowOpen(`event:${event.key}`);
  const id = useId();
  return (
    <li className={'ch-trl-li' + (open ? ' is-open' : '')}>
      <button data-ctl="CTL-P011-255" type="button" className="ch-trl-ev is-link" data-rf-row="" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)}>
        <span className="ch-trl-row__txt">
          <b>{event.name}</b>{' '}
          <small className="ch-num">
            {eventWhen(event)}
            <span className="ch-sr-only">, {event.kind}</span>
          </small>
        </span>{' '}
        {[0, 1, 2].map((i) => {
          const e = event.board[i];
          return e ? (
            <span key={i} className={'ch-trl-ev__top' + (e.status !== 'ok' ? ' is-out' : '')}>
              <span className="ch-num">{entryPosition(e)}</span> <span className="ch-trl-ev__who">{e.player}</span>{' '}
              <b className={'ch-num' + (e.status === 'ok' && e.toPar != null && e.toPar < 0 ? ' is-under' : '')}>{e.toPar == null || e.status !== 'ok' ? '–' : formatToPar(e.toPar)}</b>{' '}
            </span>
          ) : (
            <span key={i} />
          );
        })}
        <span className="ch-trl-ev__team ch-num">
          {team && (
            <>
              <span className="ch-sr-only">team average </span>
              <b>{printedDelta(team.avg, 1) === 0 ? 'E' : formatSigned(team.avg, 1)}</b> <small className={same ? undefined : changeTone(better, false)}>{same ? 'About level' : `${formatFixed(Math.abs(better), 1)} ${better > 0 ? 'better' : 'worse'}`}</small>
            </>
          )}
        </span>
        <Icon icon={ChevronDown} size={16} className={'ch-trl-go' + (open ? ' is-open' : '')} />
      </button>
      <Opens open={open} id={id} keep>
        {children}
      </Opens>
    </li>
  );
}

/** An empty part of the page with nothing to press: the same white card the page's other empties stand in. */
function QuietEmpty({ action, ...state }: { code: string; kind: 'first-run' | 'filtered'; icon: LucideIcon; title: string; body: string; action?: ReactElement }) {
  return (
    <div className="ch-tile ch-trl-none-yet">
      <EmptyState {...state} action={action ?? null} />
    </div>
  );
}

/** Whether this visit to the app has already seen the list arrive. */
let seenArrive = false;
const noSubscribe = () => () => {};

/** How long each card waits for the one above it: the plan's times for the phone's column and the desk's wider page. */
const CARD_STAGGER = { phone: '30ms', desk: '16ms' } as const;
/** When the last card has risen (its wait and `--ch-dur-base`, with room to spare): a card that comes later is just there. */
const ARRIVED_MS = 700;

/** The cards rise one after the other on the first visit: never over a page the server drew, on Back, or with motion reduced. */
function useCardsArrive(page: RefObject<HTMLElement | null>) {
  const hydrating = useSyncExternalStore(noSubscribe, () => false, () => true);
  const first = useRef(true);
  useLayoutEffect(() => {
    if (!first.current) return;
    first.current = false;
    if (!hydrating && !seenArrive && !chReturning() && chMotionModeNow() === 'full') {
      page.current?.style.setProperty('--ch-trl-stagger', CARD_STAGGER[window.matchMedia?.(CH_PHONE_QUERY).matches ? 'phone' : 'desk']);
      const el = page.current;
      el?.setAttribute('data-arrive', '');
      setTimeout(() => el?.removeAttribute('data-arrive'), ARRIVED_MS);
    }
    seenArrive = true;
  }, [hydrating, page]);
}

/** How long a return to the team keeps its place while the cards come back: shorter than a person takes to scroll. */
const RETURN_MS = 150;
/** The page as it stood when a row turned it to a player or a course. */
type LeftAt = { row: string; view: TeamView; q: string; canvas: number; win: number };

/** How long the round a coach came back from stays marked, and how long the page looks for its row (I-24). */
const BACK_MARK_MS = 1100;
const BACK_LOOK_MS = 1000;

/** The round was opened from Corrections waiting for you: the same round can stand on a board too. */
let fromWaiting = false;

/** The row of the round just looked at is marked once and takes the focus, wherever the page brought the coach back to (I-24). */
function useCameBack(page: RefObject<HTMLElement | null>) {
  const taken = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (taken.current === undefined) {
      const opened = takeOpenedRound();
      taken.current = chReturning() ? opened : null;
    }
    const id = taken.current;
    if (!id) return;
    const from = performance.now();
    let frame = 0;
    let gone: ReturnType<typeof setTimeout> | undefined;
    let row: HTMLElement | undefined;
    const look = () => {
      const rows = Array.from(page.current?.querySelectorAll<HTMLElement>(`[data-ch-rounds~="${CSS.escape(id)}"]`) ?? []).filter((el) => !el.closest('[inert]'));
      row = rows.find((el) => (el.closest('.ch-trl-waiting') != null) === fromWaiting) ?? rows[0];
      if (!row) {
        if (performance.now() - from < BACK_LOOK_MS) frame = requestAnimationFrame(look);
        return;
      }
      taken.current = null;
      row.style.setProperty('--ch-trl-back', `${BACK_MARK_MS}ms`);
      row.setAttribute('data-ch-back', '');
      // Drawn at full strength first, so there is a fill to fade.
      void row.offsetHeight;
      row.setAttribute('data-ch-back', 'going');
      const links = Array.from(row.querySelectorAll<HTMLElement>('a[href], button'));
      (links.find((a) => a.getAttribute('href')?.toLowerCase().includes(id)) ?? links[0])?.focus({ preventScroll: true });
      gone = setTimeout(() => row?.removeAttribute('data-ch-back'), BACK_MARK_MS);
    };
    frame = requestAnimationFrame(look);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(gone);
      row?.removeAttribute('data-ch-back');
    };
  }, [page]);
}

/** The round of a live lane or one of the event's rounds is on the course now: which events the live card stands for. */
function liveEventIds(live: LiveSnapshot | undefined, lanes: readonly LiveLane[]): Set<string> {
  const ids = new Set<string>();
  if (!live) return ids;
  for (const e of live.events) ids.add(e.tournamentId);
  for (const l of lanes) if (l.qualifierId) ids.add(l.qualifierId);
  return ids;
}

/** The events a search and a picked player leave, each with the players its board keeps (null: all). */
export function eventsShown(events: readonly ChTeamEvent[], q: string, picked: string | null): Array<{ event: ChTeamEvent; filter: BoardFilter }> {
  const needle = foldText(q.trim());
  const out: Array<{ event: ChTeamEvent; filter: BoardFilter }> = [];
  for (const event of events) {
    if (picked && !event.board.some((b) => b.playerId === picked)) continue;
    if (!needle || foldText(event.name).includes(needle) || (event.course != null && foldText(event.course).includes(needle))) {
      out.push({ event, filter: null });
      continue;
    }
    const ids = new Set(event.board.filter((b) => foldText(b.player).includes(needle)).map((b) => b.playerId));
    if (!ids.size) continue;
    if (picked) ids.add(picked);
    out.push({ event, filter: ids });
  }
  return out;
}

const inviteHref = rebuiltHref('/golf/dashboard/roster?invite=1');
/** Practice days drawn on the Practice tab at first, and how many more each "Show earlier rounds" adds; the Events tab shows the newest few. */
const PRACTICE_DAYS = 8;
const PRACTICE_DAYS_EVENTS = { phone: 3, desk: 5 } as const;
/** Rows of Other counted rounds before "Show all". */
const OTHER_ROWS = 5;
/** Rows of a board before "All N players": the phone's later events show their top three. */
const BOARD_ROWS = 5;
const LATER_ROWS = 3;

/**
 * Team rounds (P011): the coach's view of the season (approved design A, 31 Dec 2026). The green masthead holds the season's
 * figures, the search, the player picker, the switch and Export. Under it: what waits for the coach, who is playing now, then
 * the chosen tab. Events: the latest event's board beside Practice, the earlier events, the counted rounds that belong to none.
 * Practice: practice rounds by day. All: every round ever posted, by month. A picked player or a search turns Events and All
 * into that list of rounds.
 */
export function TeamRounds({
  data: fresh,
  teamId,
  live: served,
  liveNow,
  readHoles = LIVE_READ_ROUND_HOLES,
  initial,
}: {
  data: ChTeamRounds;
  teamId: string;
  live?: LiveSnapshot;
  liveNow?: number;
  /** Export's one read (F-02): the holes of the rounds it holds. */
  readHoles?: ChReadRoundHoles;
  /** Where the page opens when nothing is kept for the tab: the preview's states set these. */
  initial?: { player?: string | null; view?: TeamView; q?: string };
}) {
  const phone = useChPhone();
  const page = useRef<HTMLElement | null>(null);
  const head = useRef<HTMLElement | null>(null);
  const { refresh, refreshing } = useRefresh();
  useDeskKeys({ root: page });
  useCameBack(page);
  useCardsArrive(page);
  // A refresh that fails keeps the list the coach was reading and says it may be out of date; a first load that fails is the error as it came.
  const { value: data, stale } = useLastGood(teamId, fresh, landed);
  // When the data on screen last landed whole: the stale notice names it ("Showing what loaded at 9:12 AM").
  const [loadedAt, setLoadedAt] = useState(() => new Date());
  useEffect(() => {
    if (!stale) setLoadedAt(new Date());
  }, [fresh, stale]);
  // The search, the player, the tab and the ledger's grouping come back with the page when the coach returns from a round (shell session state).
  const [q, setQ] = useChSessionState('q', initial?.q ?? '');
  const [player, setPlayer] = useChSessionState<string>('player', initial?.player ?? ALL_PLAYERS);
  const [view, setView] = useChSessionState<TeamView>('view', initial?.view ?? 'events');
  const [group] = useChSessionState<Group>('group', 'month');
  const [weeks, setWeeks] = useChSessionState<number>('weeks', PRACTICE_DAYS);
  const [answering, setAnswering] = useState<NonNullable<typeof data.suggestion> | null>(null);
  const router = useRouter();
  // A course opened from its row, by its key: the rounds the row counts, whatever name each was typed under. The search box shows its name.
  const [course, setCourse] = useChSessionState<string | null>('course', null);
  // The pick is kept in the address too (?player=<id>) so a link opens on the same player. The player menu replaces it. A row
  // that turns the page to a player or a course pushes its step, so Back returns to the page as it was, at that row.
  const pathname = usePathname();
  const search = useSearchParams();
  const [announces, setAnnounces] = useState(false);

  const list = data.rounds.list;
  // A kept filter for a player who has left the team shows everyone rather than an empty list with no way to see why.
  const playerId = data.players.some((p) => p.id === player) ? player : ALL_PLAYERS;
  const picked = playerId === ALL_PLAYERS ? null : playerId;
  const readAddress = (params: { get: (k: string) => string | null } | null) => {
    const id = params?.get('player');
    const key = params?.get('course');
    const named = key ? courseNamed(list, key) : null;
    return { player: id && data.players.some((p) => p.id === id) ? id : null, course: named && key ? { key, name: named.name } : null };
  };
  // On load a player or a course named in the address wins over the one kept for the tab; one the team doesn't have is ignored.
  // After that the page is ahead of its address, and only Back and Forward (below) read it again.
  const shownAt = useRef<string | null>(null);
  useEffect(() => {
    if (shownAt.current != null) return;
    shownAt.current = search?.toString() ?? '';
    const named = readAddress(search);
    if (named.player) setPlayer(named.player);
    if (named.course) {
      setCourse(named.course.key);
      setQ(named.course.name);
      setView('all');
    }
  });
  // Read straight from the browser, in the event itself: the router's own copy of the address arrives some frames later, so a
  // quick Back left the page on the player it had already left. What a row was pressed from travels on that step of the history.
  const onBack = useRef<(state: unknown) => void>(() => {});
  useEffect(() => {
    onBack.current = (state) => {
      const left = (state as { chRounds?: LeftAt } | null)?.chRounds;
      const now = new URLSearchParams(window.location.search).toString();
      // A pop-up taking its own step off the same address leaves the page alone.
      if (window.location.pathname !== pathname || (!left && now === shownAt.current)) return;
      shownAt.current = now;
      const named = readAddress(new URLSearchParams(now));
      setPlayer(named.player ?? ALL_PLAYERS);
      setCourse(named.course?.key ?? null);
      setQ(left?.q ?? named.course?.name ?? '');
      if (left) setView(left.view);
      else if (named.course) setView('all');
      if (!left) return;
      // Used once: a pop-up opened and closed here later never moves the page.
      window.history.replaceState({ ...window.history.state, chRounds: undefined }, '');
      // The canvas learns its new height a frame after the cards are back.
      const until = performance.now() + RETURN_MS;
      const settle = () => {
        if (Math.abs((document.getElementById('ch-canvas')?.scrollTop ?? left.canvas) - left.canvas) > 2) canvasScrollNow(left.canvas);
        if (Math.abs(window.scrollY - left.win) > 2) window.scrollTo({ top: left.win, behavior: 'instant' });
        if (performance.now() < until) requestAnimationFrame(settle);
      };
      requestAnimationFrame(() => {
        settle();
        const row = page.current?.querySelector<HTMLElement>(`[data-pick="${CSS.escape(left.row)}"]`);
        if (row) chFocusQuietly(row);
      });
    };
  });
  useEffect(() => {
    const onPop = (e: PopStateEvent) => onBack.current(e.state);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  /**
   * The page's own change to its address: in the browser at once, so Back works from the first moment, then told to the router.
   * Left untold, the step keeps the router's picture of the old address; coming back to it from another page the router found
   * they disagreed, loaded the page again and threw the coach to the top some two seconds later.
   */
  const address = (change: (next: URLSearchParams) => void, how: 'replace' | 'push' = 'replace') => {
    const next = new URLSearchParams(window.location.search);
    change(next);
    const qs = next.toString();
    if (how === 'replace' && qs === new URLSearchParams(window.location.search).toString()) return;
    shownAt.current = qs;
    const to = `${pathname}${qs ? `?${qs}` : ''}`;
    window.history[how === 'push' ? 'pushState' : 'replaceState'](null, '', to);
    router.replace(to, { scroll: false });
  };
  /** Pick a player (null: everyone): the session value, the address and the polite announcement. */
  const pick = (id: string | null, how: 'replace' | 'push' = 'replace') => {
    setPlayer(id ?? ALL_PLAYERS);
    address((next) => (id ? next.set('player', id) : next.delete('player')), how);
    setAnnounces(true);
  };
  /** A row is about to turn the page: the step it leaves keeps how the page stood, for Back. */
  const leave = (row: string) => {
    const left: LeftAt = { row, view, q, canvas: document.getElementById('ch-canvas')?.scrollTop ?? 0, win: window.scrollY };
    window.history.replaceState({ ...window.history.state, chRounds: left }, '');
  };
  /** The coach's own search lets go of an opened course. */
  const find = (next: string) => {
    setQ(next);
    setCourse(null);
    address((a) => a.delete('course'));
  };
  const pickedName = picked ? (data.players.find((p) => p.id === picked)?.name ?? null) : null;
  const needle = foldText(q.trim());
  const season = useMemo(() => list.filter((r) => r.date >= data.seasonStart), [list, data.seasonStart]);
  // Every round on All; on Events, a picked player's or a search's rounds of this season.
  const book = view === 'events' ? season : list;
  const atCourse = useMemo(() => (course ? (courseNamed(list, course)?.ids ?? null) : null), [list, course]);
  const found = useCallback((r: ChTeamRound) => (atCourse ? atCourse.has(r.id) : roundMatches(r, needle)), [atCourse, needle]);
  const groups = useMemo(() => (atCourse ? groupTeamRounds(book.filter((r) => atCourse.has(r.id)), group, '', playerId) : groupTeamRounds(book, group, q, playerId)), [book, group, q, playerId, atCourse]);
  // The ledger's rounds the search and the player filter leave, newest first whatever the grouping (F-02).
  const ledgerShown = useMemo(() => {
    const ids = new Set(groups.flatMap((g) => g.rounds.map((r) => r.id)));
    return book.filter((r) => ids.has(r.id));
  }, [groups, book]);
  // The newest two months draw at first; older ones wait for "Show earlier rounds" (MAC-01).
  const win = useRoundWindow<ChTeamRound, RoundGroup>(groups, group === 'month');
  const earlierAt = earlierStartsAt(
    win.shown.map((s) => s.group),
    group,
    data.seasonStart,
  );
  // The phone's switch to Rounds draws the rows of its first screen, and the rest a frame after that frame is on screen
  // (F-23, verify after merge 2026-11-19: 40 rows, 665 of the page's 848 nodes below the first screen and a half, made
  // the switch's worst frame 54–79 ms in WebKit). Hydration and a return by Back draw them all at once (useArrivalPainted).
  const below = useArrivalPainted();
  const drawn = below ? win.shown : firstScreenRows(win.shown);

  // This season's rounds, by where they go: practice, or counted with no event.
  const forPlayer = useMemo(() => (picked ? season.filter((r) => r.playerId === picked) : season), [season, picked]);
  const practice = useMemo(() => forPlayer.filter((r) => !countsTowardAverage(r) && found(r)), [forPlayer, found]);
  const other = useMemo(() => forPlayer.filter((r) => countsTowardAverage(r) && r.countable && !r.event && found(r)), [forPlayer, found]);

  // A live event takes the feature slot as the live card, so its board is not drawn; a picked player who is not on the course hides the card.
  // The page and the card read the same lanes against the same clock, so a lane gone quiet leaves both at once (RND-C38).
  // The card's own feed is newer than the page's read until the page is read again; a failed read never takes its place.
  const [heard, setHeard] = useState<{ after: LiveSnapshot; snapshot: LiveSnapshot } | null>(null);
  const live = heard && served && (heard.after === served || served.error) ? heard.snapshot : served;
  const onShown = useCallback((snapshot: LiveSnapshot) => setHeard(served ? { after: served, snapshot } : null), [served]);
  const ticking = useNow();
  const at = liveNow ?? ticking?.getTime() ?? (live ? Date.parse(live.fetchedAt) : 0);
  const eventLanes = useMemo(() => (live ? liveEventLanes(live, at) : []), [live, at]);
  const inProgress = eventLanes.length > 0;
  const liveIds = useMemo(() => liveEventIds(live, eventLanes), [live, eventLanes]);
  const pickedOnCourse = !picked || !!live?.lanes.some((l) => l.playerId === picked && l.phase === 'on_course');
  const liveInFeature = view === 'events' && inProgress && pickedOnCourse && !data.eventsError;
  const liveBand = !!live && !liveInFeature && pickedOnCourse;
  const liveScopes = useMemo(() => [...new Set(eventLanes.map(liveLaneScope))], [eventLanes]);
  const boards = useMemo(() => eventsShown(data.events.filter((e) => !(liveInFeature && liveIds.has(e.id))), '', null), [data.events, liveInFeature, liveIds]);
  const eventRounds = useMemo(() => {
    const kept = new Set(boards.map((b) => b.event.id));
    return season.filter((r) => r.event != null && kept.has(r.event.id));
  }, [boards, season]);
  /** A picked player or a search: Events and All list the rounds it leaves. Events that failed to load say so instead. */
  const listing = view === 'all' || (view === 'events' && !data.eventsError && (picked != null || needle !== ''));

  const s = useMemo(() => (picked ? teamSeasonFrom(list.filter((r) => r.playerId === picked), data.seasonStart) : data.season), [picked, list, data.seasonStart, data.season]);
  const unscored = data.rounds.error ? 0 : (data.rounds.unscored ?? 0);
  // With nobody on the roster but rounds in the book (everyone has left), the history still shows.
  const noRoster = !data.rosterError && !data.rounds.error && data.players.length === 0 && list.length === 0;
  const nothing = !noRoster && !data.rosterError && !data.rounds.error && list.length === 0 && unscored === 0;
  // Rounds started and never posted (RND-C19): the picked player's, and none under a search, which is over posted rounds.
  const unsent = data.rosterError || needle || data.unsent === undefined ? [] : data.unsent && data.unsent.filter((r) => !picked || r.playerId === picked);
  const corrections = data.rosterError || needle || data.corrections === undefined ? [] : data.corrections && data.corrections.filter((c) => !picked || c.playerId === picked);
  const whole = !data.rosterError && !data.rounds.error && !noRoster && !nothing;

  /** "Clear all filters": the search and the picked player. */
  const clearFilters = (byKey = false) => {
    setQ('');
    setCourse(null);
    setPlayer(ALL_PLAYERS);
    address((next) => {
      next.delete('player');
      next.delete('course');
    });
    if (picked) setAnnounces(true);
    // The button goes with what it cleared: from a keyboard or VoiceOver, the focus goes back to the search.
    if (byKey) page.current?.querySelector<HTMLInputElement>('input[type="search"]')?.focus();
  };
  const showAll = () => pick(null);
  /** What Export takes: the rounds on the shown tab, search and player applied (Events: the boards' rows plus Other counted rounds, no practice). */
  const exported = view === 'practice' ? practice : listing ? ledgerShown : [...eventRounds, ...other];
  const takesNone = exported.length === 0;
  // Desktop: with nothing to take, Export stays where it is, off, so the search box never moves under the caret.
  const exportKey = whole && (!takesNone || (!phone && list.length > 0)) && <ExportRounds rounds={exported} team name={[data.teamName, pickedName, 'rounds']} read={readHoles} icon={phone} look={phone ? 'quiet' : 'key'} />;
  const finder = <FindRounds phone={phone} q={q} onQ={find} player={playerId} players={data.players} onPlayer={(id) => pick(id === ALL_PLAYERS ? null : id)} />;

  /** Open a round from a board row: what the row shows goes ahead into the review's skeleton, as the ledger's rows do (E-1). */
  const rounds = useMemo(() => new Map(list.map((r) => [r.id, r])), [list]);
  const opened = (id: string, href: string) => {
    const r = rounds.get(id);
    if (!r) return;
    fromWaiting = false;
    noteOpenedFromLibrary(r.id);
    carryTo(href, carriedTeamRound(r));
  };
  /** Open a round from Corrections waiting for you: one that is not in the list still comes back to its row. */
  const openedWaiting = (id: string, href: string) => {
    opened(id, href);
    noteOpenedFromLibrary(id);
    fromWaiting = true;
  };
  /** Right click, or hold on the phone, on any row that opens a round. */
  const menu = useContextMenu<RoundRef>({
    touchHold: phone,
    label: (r) => `Actions for the round at ${r.course}`,
    items: (r) => {
      const href = teamRoundsLinks.review(r.id);
      if (!href) return [];
      const note = () => {
        fromWaiting = false;
        noteOpenedFromLibrary(r.id);
      };
      return [
        { label: 'Open round', icon: ArrowRight, href, onSelect: note },
        { label: 'Scorecard', icon: ScrollText, href: `${href}#ch-rcard`, onSelect: note },
      ];
    },
  });
  const form = useMemo(() => (picked ? playerForm(list, picked, phone ? 6 : 12, data.seasonStart) : null), [list, picked, phone, data.seasonStart]);
  // What the rounds already here say: the season event by event, who is moving and why (data/team-rounds-insight.ts).
  const line = useMemo(() => seasonLine(list, data.events, data.seasonStart), [list, data.events, data.seasonStart]);
  const moving = useMemo(() => movers(list, data.players, data.seasonStart), [list, data.players, data.seasonStart]);
  const scored = useMemo(() => scoringRounds(list, data.seasonStart), [list, data.seasonStart]);
  const counts = useMemo(() => new Set(scored.map((r) => r.id)), [scored]);
  const behind = useMemo(() => {
    const team = scored;
    if (picked) return behindTheScore(team.filter((r) => r.playerId === picked), team);
    const last = data.events.find((e) => e.key === line.points.at(-1)?.key);
    return last ? behindTheScore(team.filter((r) => r.event?.id === last.id && r.event.kind === last.kind), team) : [];
  }, [scored, data.events, picked, line]);
  const courses = useMemo(() => courseScoring(list, data.seasonStart, picked), [list, data.seasonStart, picked]);
  const lowest = useMemo(() => lowestRounds(picked ? list.filter((r) => r.playerId === picked) : list, data.seasonStart, phone ? 3 : 5), [list, data.seasonStart, picked, phone]);
  const today = liveNow != null ? localToday(new Date(liveNow)) : ticking ? localToday(ticking) : null;
  const clearAll = (
    <Button data-ctl="CTL-P011-060" variant="secondary" leftIcon={X} onClick={(e) => clearFilters(e.detail === 0)}>
      Clear all filters
    </Button>
  );
  const nothingMatches = (
    <EmptyState
      size="page"
      code="CH-11324"
      kind="filtered"
      icon={Search}
      title={`No rounds for “${q.trim()}”`}
      body="Check the spelling, or search part of a name or course."
      action={clearAll}
    />
  );

  const roundsFailed = <EmptyState size="page" tone="danger" code="CH-11221" title="The team’s rounds didn’t load" body="Try again. Nothing you posted is lost." />;

  /** The Practice card: one row a day the team practised. On Events the newest few; on its own tab all of them, windowed. */
  const practiceCard = (days: number | null) => {
    if (!practice.length) return null;
    const byDay = practiceDays(practice);
    const shownDays = byDay.slice(0, days ?? weeks);
    const hidden = days == null ? byDay.slice(weeks).reduce((n, d) => n + d.rounds.length, 0) : 0;
    const flat = !phone && days == null && !picked;
    const partial = days == null && practice.some((r) => r.former || !r.countable || r.holes !== 18);
    return (
      <Tile flush list code="CH-11929" className={'ch-trl-card ch-trl-practice' + (flat ? ' is-flat' : '')} title="Practice">
        <CardSub end={flat || picked ? undefined : 'Best'}>
          {plural(byDay.length, 'day')}, {plural(practice.length, 'round')}, excluded from averages
        </CardSub>
        {flat && (
          <div className="ch-trl-pday is-head" aria-hidden="true">
            <span>Date</span>
            <span>Course</span>
            <span>Rounds, best first</span>
          </div>
        )}
        <ul className="ch-trl-rows" aria-label={`Practice, ${practice.length} rounds`}>
          {picked
            ? shownDays.flatMap((d) => d.rounds).map((r) => <PracticeRoundRow key={r.id} r={r} />)
            : shownDays.map((d) => (flat ? <PracticeDeskDay key={d.date} date={d.date} rounds={d.rounds} /> : <PracticeDayRow key={d.date} date={d.date} rounds={d.rounds} />))}
        </ul>
        {days == null && <ShowEarlier className="ch-trd-more" hidden={hidden} onMore={() => setWeeks((n) => n + PRACTICE_DAYS)} />}
        {partial && <CardFoot note={<>Season totals only include complete <span className="ch-nowrap">18-hole</span> scores from the current roster.</>} />}
        {days != null && byDay.length > days && (
          <CardFoot>
            <button data-ctl="CTL-P011-256" type="button" className="ch-trl-more" onClick={() => openTab('practice')}>
              All {byDay.length} days
              <Icon icon={ChevronRight} size={14} />
            </button>
          </CardFoot>
        )}
      </Tile>
    );
  };

  /** A tab opened from inside the page: from its top, with the focus on the switch that now says where the coach is. */
  const openTab = (to: TeamView) => {
    setView(to);
    requestAnimationFrame(() => {
      const on = Array.from(head.current?.querySelectorAll<HTMLElement>('[role="radio"]') ?? []).find((el) => el.textContent?.trim().toLowerCase() === to);
      on?.focus({ preventScroll: true });
      head.current?.scrollIntoView?.({ block: 'start' });
    });
  };

  /** A course's row: every round there, on the All tab. */
  const openCourse = (key: string) => {
    leave(key);
    setCourse(key);
    setQ(courseNamed(list, key)?.name ?? '');
    address((next) => next.set('course', key), 'push');
    openTab('all');
  };
  /** A player's row: the same page, theirs. The frame opens an address with another player from its top. */
  const openPlayer = (id: string) => {
    leave(id);
    // The ring follows a keyboard here; after a tap the menu takes the focus without it.
    const ring = !!document.activeElement?.matches(':focus-visible');
    pick(id, 'push');
    requestAnimationFrame(() => {
      const menu = page.current?.querySelector<HTMLElement>('select');
      menu?.focus({ preventScroll: true, focusVisible: ring });
    });
  };
  const behindCard = (
    <Behind
      data-ctl="CTL-P011-323"
      parts={behind}
      sub={picked ? `${firstName(pickedName ?? '')} against the team, a round, since August 1` : `${line.points.at(-1)?.name ?? ''} against the season, a round`}
      against={picked ? 'Team' : 'Season'}
      href={picked ? teamRoundsLinks.stats(picked) : teamRoundsLinks.team()}
      hrefLabel={picked ? `${firstName(pickedName ?? '')}’s stats` : 'Team stats'}
    />
  );
  const coursesCard = <Courses rows={courses} name={picked ? firstName(pickedName ?? '') : null} onCourse={openCourse} />;
  const movingCard = <Moving rows={moving} phone={phone} onPick={openPlayer} />;

  /** Rounds as one card: a player's, a search's or every one, by month. */
  const roundsCard = () => {
    const own = picked != null;
    const since = groups.reduce((n, g) => n + g.rounds.filter((r) => r.date >= data.seasonStart).length, 0);
    const title = needle ? `Rounds for “${q.trim()}”` : own ? `${firstName(pickedName ?? '')}’s rounds` : 'Every round';
    const by: Group = own ? 'player' : 'month';
    return (
      <Tile flush list className="ch-trl-card ch-trl-book" title={title}>
        <CardSub>
          <span className="ch-num">{since}</span> posted since August 1
        </CardSub>
        {phone ? (
          drawn.map(({ group: g, rows }, i) => (
            <section key={g.key} className="ch-trl-month" aria-labelledby={groupId(g)}>
              {i === earlierAt && <p className="ch-trd-earlier">{EARLIER}</p>}
              <header className="ch-trl-month__h">
                <h3 id={groupId(g)}>{g.title}</h3>
                {groupMeta(g, group)}
              </header>
              <ul className="ch-trl-rows" aria-label={`${g.title}, ${g.rounds.length} rounds`}>
                {rows.map((r) => (
                  <li key={r.id} className="ch-trl-li" {...roundIds([r.id])}>
                    <TeamRoundRow r={r} by={by} />
                  </li>
                ))}
              </ul>
            </section>
          ))
        ) : (
          <TeamRoundsTable groups={win.shown} by={group} own={own} earlierAt={earlierAt} />
        )}
        {(below || !phone) && <ShowEarlier className="ch-trd-more" hidden={win.hidden} onMore={win.more} />}
      </Tile>
    );
  };

  /** Counted rounds that belong to no event, by month: the same rows as the book's, in one list. */
  const otherCard = () => {
    const months = groupTeamRounds(other, 'month', '', ALL_PLAYERS);
    const monthOf = new Map(months.flatMap((g) => (g.rounds[0] ? [[g.rounds[0].id, g] as const] : [])));
    const monthHead = (r: ChTeamRound) => {
      const g = monthOf.get(r.id);
      if (!g) return null;
      return phone ? (
        <span className="ch-trl-month__h">
          <b>{g.title}</b>
          {groupMeta(g, 'month')}
        </span>
      ) : (
        <span className="ch-trd-grp">
          <span className="ch-trd-grp__c">
            <b className="ch-trd-grp__t">{g.title}</b>
            <span className="ch-trd-grp__m">{groupMeta(g, 'month')}</span>
          </span>
        </span>
      );
    };
    return (
      <Tile flush list className="ch-trl-card" title="Other counted rounds">
        <CardSub>
          <span className="ch-num" data-ch-code="CH-11928">
            {plural(other.length, 'round')}
          </span>{' '}
          with no event
        </CardSub>
        <CutRows
          data-ctl="CTL-P011-186"
          name="other"
          label={`Other counted rounds, ${other.length}`}
          limit={OTHER_ROWS}
          head={
            !phone && (
              <div className="ch-trd-tr ch-trd-tr--head" aria-hidden="true">
                {columnsFor(false).map((c) => (
                  <span key={c} className={headClass(c)}>
                    {c}
                  </span>
                ))}
              </div>
            )
          }
          rows={other.map((r) => (
            <li key={r.id} className="ch-trl-li" {...roundIds([r.id])}>
              {monthHead(r)}
              {phone ? (
                <TeamRoundRow r={r} by="month" />
              ) : (
                <div className={rowClass(r)} data-rf-row="">
                  <RoundCells r={r} own={false} as={null} />
                </div>
              )}
            </li>
          ))}
        />
      </Tile>
    );
  };

  /** The events on the course now, each as its live card, above everything else on the Events tab. */
  const liveCards =
    liveInFeature && served && live
      ? liveScopes.map((sc) => {
          // One card per event on the course: a qualifier by its id, the tournament by the one the snapshot tracks.
          const ev = data.events.find((e) => e.id === (sc === 'tournament' ? live.events[0]?.tournamentId : sc)) ?? null;
          return (
            <SectionBoundary key={sc} surface="rounds.team.live" label="Live now" code="CH-16630">
              <LiveEventCard initial={served} latest={live} onShown={onShown} phone={phone} frozen={liveNow != null} now={at} scope={sc} eventName={ev?.name} eventKind={ev?.kind} course={ev?.course} round={ev ? ev.roundsPlayed + 1 : null} rounds={ev?.roundsPlanned} />
            </SectionBoundary>
          );
        })
      : null;

  /** The Events tab: the latest event with Practice beside it (desktop) or after the second event (phone), the earlier events, Other counted rounds. */
  const eventsTab = () => {
    // Beside a taller card on desktop, a board and Practice show as many rows as the card has room for.
    const beside = !phone && behind.length > 0;
    const prac = practiceCard(phone ? PRACTICE_DAYS_EVENTS.phone : beside ? Math.max(PRACTICE_DAYS_EVENTS.desk, Math.min(7, moving.length)) : PRACTICE_DAYS_EVENTS.desk);
    if (data.eventsError)
      return (
        <div className="ch-tiles">
          {roundsFailed}
          {prac}
        </div>
      );
    const single = data.events.length === 1;
    // One card leads: the event on the course now, or the latest one.
    const leads = !liveInFeature;
    const [first, ...rest] = boards;
    const board = (event: ChTeamEvent, extra: Partial<Parameters<typeof EventBoard>[0]> = {}) => (
      <EventBoard key={event.key} event={event} limit={BOARD_ROWS} desk={!phone} folded={Math.max(event.roundsPlanned ?? 0, event.roundsPlayed) >= 5} counted={counts} rowHref={teamRoundsLinks.review} onOpen={opened} {...extra} />
    );
    const latest = first && (single ? board(first.event, { leads }) : <div className="ch-trb-feat ch-trl-latest">{board(first.event, { as: 'latest', leads, limit: beside ? 7 : BOARD_ROWS })}</div>);
    const firstLine = single && first && (
      <p className="ch-trl-line" data-ch-code="CH-11925">
        {season.length === 1 ? 'The first round of the season. Boards fill in as the team plays.' : 'The first event of the season. Boards fill in as the team plays.'}
      </p>
    );
    const none = !data.events.length && !liveInFeature && !other.length && (
      <QuietEmpty code="CH-11326" kind="first-run" icon={Trophy} title="No events yet this season" body="Tournaments and qualifiers get their own leaderboard here once a round is posted." />
    );
    if (phone)
      return (
        <div className="ch-tiles">
          {latest}
          {firstLine}
          {none}
          {behindCard}
          {movingCard}
          {rest[0] && board(rest[0].event, { limit: LATER_ROWS })}
          {prac}
          {rest.slice(1).map((b) => board(b.event, { limit: LATER_ROWS }))}
          {coursesCard}
          {other.length > 0 && otherCard()}
        </div>
      );
    // Desktop: what made the score stands beside the latest event, and Practice beside who is moving. With nothing to say about the
    // score, Practice stands beside the event; with no event it has the row.
    const why = behind.length > 0 ? behindCard : prac;
    return (
      <div className="ch-tiles">
        {latest && why ? (
          <div className="ch-trb-top">
            {latest}
            {why}
          </div>
        ) : (
          latest
        )}
        {firstLine}
        {none}
        {!latest && behind.length > 0 && behindCard}
        {!none && (
          <div className="ch-trw-pair">
            {movingCard}
            {why !== prac || !latest ? prac : null}
          </div>
        )}
        {none && prac}
        {rest.length > 0 && (
          <Tile flush list className="ch-trl-card" title="Earlier events">
            <CardSub>
              <span className="ch-num">{rest.length}</span> since August 1, newest first
            </CardSub>
            <div className="ch-trl-ev is-head" aria-hidden="true">
              <span>Event</span>
              <span className="ch-trl-ev__lead">Leading three</span>
              <span className="ch-trl-ev__team">Team average</span>
            </div>
            <ul className="ch-trl-rows" aria-label="Earlier events">
              {rest.map((b) => (
                <EarlierEvent key={b.event.key} event={b.event} team={line.points.find((p) => p.key === b.event.key)} season={line.avg}>
                  {board(b.event, { as: 'inside' })}
                </EarlierEvent>
              ))}
            </ul>
          </Tile>
        )}
        {coursesCard}
        {other.length > 0 && otherCard()}
      </div>
    );
  };

  /** A picked player or a search on Events and All, or every round on All. */
  const roundsTab = () => {
    const who = firstName(pickedName ?? '');
    const noEvent = view === 'events' && picked && !needle && !data.eventsError && !liveInFeature && eventsShown(data.events, '', picked).length === 0;
    if (groups.length === 0 && needle && view === 'events') return nothingMatches;
    return (
      <div className="ch-tiles">
        {phone && view !== 'all' && pickedName && form && !needle && <PlayerForm name={pickedName} form={form} />}
        {noEvent && (
          <EmptyState
            size="page"
            code="CH-11323"
            kind="filtered"
            icon={Trophy}
            title={`${who} hasn’t played an event this season`}
            body="Tournaments and qualifiers show up here once a round is posted."
            action={
              <Button data-ctl="CTL-P011-061" variant="secondary" onClick={showAll}>
                Show all players
              </Button>
            }
          />
        )}
        {picked && view === 'events' && !needle && groups.length > 0 && (phone ? behindCard : <div className="ch-trw-pair is-even">{behindCard}{coursesCard}</div>)}
        {view === 'all' && !needle && <Lowest rounds={lowest} name={picked ? firstName(pickedName ?? '') : null} link={(r, cls, face) => <LowLink data-ctl="CTL-P011-328" r={r} className={cls}>{face}</LowLink>} />}
        {groups.length > 0
          ? roundsCard()
          : !noEvent && (
              <QuietEmpty kind="filtered" code="CH-11321" icon={Search} title={needle ? `No rounds for “${q.trim()}”` : 'No rounds for this player'} body={needle ? 'Check the spelling, or search part of a name or course.' : 'They haven’t posted a round yet.'} action={needle ? clearAll : undefined} />
            )}
        {phone && picked && view === 'events' && !needle && coursesCard}
      </div>
    );
  };

  /** The Practice tab: practice rounds only, by day (one row per round when a player is picked), the newest 8 days. */
  const practiceTab = () => {
    if (!practice.length)
      return needle ? nothingMatches : <QuietEmpty code="CH-11325" kind="first-run" icon={Flag} title={picked ? `No practice rounds for ${firstName(pickedName ?? '')}` : 'No practice rounds yet'} body="Practice rounds show up here by day. They do not affect scoring averages." />;
    return (
      <div className="ch-tiles">
        {phone && pickedName && form && !needle && <PlayerForm name={pickedName} form={form} />}
        {!picked && !needle && today && <BeenOut {...weeksOut(list, data.players, today, phone ? 6 : 8)} since={data.seasonStart} phone={phone} onPick={openPlayer} />}
        {practiceCard(null)}
      </div>
    );
  };

  const loadedTime = formatClock(loadedAt);
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;

  // The masthead. The season's figures, or the picked player's: 18-hole counted rounds since August 1, practice left out.
  const since = 'since August 1';
  const title = phone ? (whole && pickedName ? pickedName : 'This season') : 'Rounds';
  const counted = plural(s.scored, 'counted round');
  const avg = s.avg == null ? null : formatFixed(s.avg, 1);
  const statsHref = picked ? teamRoundsLinks.stats(picked) : null;
  const lowRound = lowestRounds(list, data.seasonStart, 1)[0];
  // Everyone who shares the season's low has a part in it.
  const lowBy = [...new Set(lowestRounds(list, data.seasonStart, 50).filter((r) => r.score === s.best?.score && r.toPar === s.best.toPar).map((r) => firstName(r.player)))];
  const lowNames = lowBy.length > 2 ? plural(lowBy.length, 'player') : lowBy.length === 2 ? lowBy.join(' and ') : s.best ? firstName(s.best.player) : '';
  const lowHref = lowRound && s.best && lowRound.score === s.best.score && lowRound.toPar === s.best.toPar ? teamRoundsLinks.review(lowRound.id) : null;
  const low = s.best ? `${s.best.score} by ${lowNames}` : null;
  const underPct = (100 * s.underPar) / Math.max(1, s.scored);
  const underShare = underPct > 0 && underPct < 1 ? 'under 1%' : `${Math.round(underPct)}%`;
  const lead = !whole
    ? undefined
    : avg == null
      ? { value: '0', line: 'counted rounds', note: 'Practice rounds do not affect scoring averages.' }
      : {
          value: avg,
          countTo: s.avg ?? undefined,
          line: picked ? 'average' : 'team average',
          note: (
            <span className="ch-num">
              {picked ? `${counted}, 18 holes` : !phone ? 'Counted 18-hole rounds' : `${counted}. ${s.underPar ? `${s.underPar}\u00a0under\u00a0par, low` : 'Low'} ${low ?? ''}`}
            </span>
          ),
        };
  const chart = !whole ? undefined : picked ? (
    !phone && form && form.plates.length > 0 ? <FormChart key={playerId} form={form} /> : undefined
  ) : line.points.length > 1 && line.avg != null ? (
    <SeasonLine points={line.points} avg={line.avg} limit={phone ? 6 : 10} phone={phone} />
  ) : undefined;
  const masthead = (
    <RoundsHead
      headRef={head}
      titleId="ch-trd-title"
      title={title}
      code="CH-11319"
      layout={chart ? 'side' : 'row'}
      sub={
        <span className="ch-trl-mastsub">
          {!whole ? 'Since August 1' : pickedName ? (phone ? 'Since August 1' : `${pickedName}, ${since}`) : <span className="ch-num">{`${data.players.length} current ${pluralWord(data.players.length, 'player')}, ${since}`}</span>}
          {whole && statsHref && (
            <Link data-ctl="CTL-P011-257" prefetch={false} href={statsHref} className="ch-trl-stats" aria-label={`${pickedName}, stats`}>
              Stats
              <Icon icon={ChevronRight} size={14} />
            </Link>
          )}
          <span className="ch-trl-upd" role="status" data-ch-code={refreshing ? 'CH-11412' : undefined}>
            {refreshing ? 'Updating…' : ''}
          </span>
        </span>
      }
      lead={lead}
      figures={
        whole && !phone && !picked && avg != null
          ? [
              { label: 'Counted rounds', value: s.scored },
              { label: s.underPar ? `Under par, ${underShare}` : 'Under par', value: s.underPar },
              ...(s.best ? [{ label: `Low, ${lowNames}`, value: s.best.score, ...(lowHref && lowRound ? { href: lowHref, onPick: () => opened(lowRound.id, lowHref) } : null) }] : []),
            ]
          : undefined
      }
      chart={chart}
      actions={phone && exportKey ? <span className="ch-trl-export">{exportKey}</span> : undefined}
      view={phone && whole ? <ViewSwitch view={view} onView={setView} block /> : undefined}
      tools={
        whole ? (
          <div role="group" aria-label="Find and filter team rounds" className={'ch-trb-tools ch-trl-tools' + (phone ? '' : ' is-desk ch-br-seg')}>
            {finder}
            {!phone && <ViewSwitch view={view} onView={setView} />}
            {!phone && exportKey && <span className="ch-trl-export" inert={takesNone}>{exportKey}</span>}
          </div>
        ) : undefined
      }
    />
  );
  const waiting = (
    <>
      <WaitingCorrections corrections={corrections} roundHref={teamRoundsLinks.review} onOpen={openedWaiting} onRetry={refresh} retrying={refreshing} />
      <NotSentIn rounds={unsent} onRetry={refresh} retrying={refreshing} />
    </>
  );
  // Making the event reads the page again, and the question is gone from it: the card stays until it has said so and folded.
  const asks = answering ?? (view === 'events' && !needle && !picked ? data.suggestion : null);
  const waits = (corrections === null || corrections.length > 0 ? 1 : 0) + (unsent === null || unsent.length > 0 ? 1 : 0);

  return (
    <main ref={page} className="ch-tiles-page ch-trl" aria-labelledby="ch-trd-title" aria-busy={refreshing || undefined} data-canopy="">
      {phone && <PhoneTop start heading={false} title={<RoundsBarTitle rest="Rounds" title={title} head={head} />} />}
      <SectionBoundary surface="rounds.team.season" label="This season" code="CH-11203">
        {masthead}
      </SectionBoundary>
      <DeskBar head={head} title={whole && pickedName ? pickedName : 'Rounds'} sub="Since August 1" figure={whole ? (avg ?? undefined) : undefined} action={whole ? <ViewSwitch view={view} onView={setView} /> : undefined} />

      <div className="ch-tiles ch-trl-page">
        {stale && (
          <div className="ch-trl-stale" role="status" data-ch-code="CH-11219">
            <span className="ch-trl-stale__ic" aria-hidden="true">
              <Icon icon={WifiOff} size={18} />
            </span>
            <div className="ch-trl-stale__txt">
              <p className="ch-trl-stale__t">The team’s rounds may be out of date</p>
              <p>
                {offline ? 'You’re offline. ' : 'We couldn’t refresh them just now. '}Showing what loaded at {loadedTime}.
              </p>
            </div>
            <Button data-ctl="CTL-P011-192" variant="secondary" onClick={refresh} busy={refreshing}>
              {refreshing ? 'Refreshing…' : 'Refresh'}
            </Button>
          </div>
        )}

        {/* "Live now" (P-6, CH-16630): who is out, above the book, when no event is the one in progress. It is its own read: a failed one says so in the band (CH-2222) and the page stays whole. */}
        {liveBand && live && (
          <SectionBoundary surface="rounds.team.live" label="Live now" code="CH-16630">
            <LiveNowCard variant="band" initial={live} phone={phone} now={liveNow} frozen={liveNow != null} />
          </SectionBoundary>
        )}

        {data.rosterError ? (
          <EmptyState size="page" tone="danger" code="CH-11220" title="Your roster didn’t load" body="Nothing is lost. The team’s rounds are still saved; try again." />
        ) : data.rounds.error ? (
          roundsFailed
        ) : noRoster ? (
          <EmptyState
            size="page"
            code="CH-11317"
            icon={Users}
            title="No players on the team yet"
            body="Rounds your players post show up here once they join the roster."
            // The next step, as Home's empty team offers (F-0030).
            action={
              inviteHref ? (
                <Button data-ctl="CTL-P011-183" variant="primary" leftIcon={UserPlus} href={inviteHref}>
                  Invite players
                </Button>
              ) : undefined
            }
          />
        ) : nothing ? (
          <>
            <NotSentIn rounds={unsent} onRetry={refresh} retrying={refreshing} />
            <EmptyState
              size="page"
              code="CH-11320"
              icon={Flag}
              title="No rounds yet"
              body="Rounds show up here as soon as a player posts one. Everything since August 1 counts toward the season."
              action={
                inviteHref ? (
                  <Button data-ctl="CTL-P011-193" variant="primary" leftIcon={UserPlus} href={inviteHref}>
                    Invite players
                  </Button>
                ) : undefined
              }
            />
          </>
        ) : (
          <SectionBoundary surface="rounds.team.book" label="Team rounds" code="CH-11203">
            <RoundMenu.Provider value={menu.bind}>
              {(waits > 0 || asks) && (
                <div className={'ch-trl-waits' + (waits > 1 ? ' is-two' : '')}>
                  {waiting}
                  {asks && <EventSuggestion key={asks.key} suggestion={asks} onAnswering={setAnswering} onMade={refresh} />}
                </div>
              )}
              {liveCards}
              <div className="ch-trb-main">
                {/* A player picked or cleared, then a tab changed: what is below the masthead settles; the masthead keeps the focus. */}
                <Swap swapKey={playerId}>
                  <Swap swapKey={view}>{view === 'practice' ? practiceTab() : listing ? roundsTab() : eventsTab()}</Swap>
                </Swap>
              </div>
              {unscored > 0 && (
                <p className="ch-trl-line" data-ch-code="CH-11322">
                  {unscored === 1 ? '1 posted round has no score recorded, so it isn’t listed here.' : `${unscored} posted rounds have no score recorded, so they aren’t listed here.`}
                </p>
              )}
            </RoundMenu.Provider>
            {/* After a pick, focus stays where it was (the select); this says what the page now shows. */}
            <p className="ch-sr-only" role="status" aria-live="polite" data-ch-code="CH-11414">
              {announces && (pickedName ? `Showing ${pickedName}: ${plural(exported.length, 'round')}.` : 'Showing all players.')}
            </p>
            {menu.menu}
          </SectionBoundary>
        )}
      </div>
    </main>
  );
}
