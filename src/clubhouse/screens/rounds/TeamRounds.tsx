'use client';

import { Fragment, useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ChevronDown, ChevronRight, Flag, Search, Trophy, UserPlus, Users, WifiOff, X } from 'lucide-react';
import { countsTowardAverage } from '../../data/rounds-shape';
import { teamSeasonFrom, type ChTeamEvent, type ChTeamRound, type ChTeamRounds } from '../../data/team-rounds-shape';
import { formatFixed, formatToPar } from '../../lib/format';
import { formatClock } from '../../lib/dates';
import { NoData } from '../../ui/NoData';
import { useChSessionState } from '../../lib/session-state';
import { useLastGood } from '../../lib/use-last-good';
import { useChPhone } from '../../lib/use-phone';
import { firstName } from '../../lib/names';
import { useNow } from '../../lib/use-now';
import { useRefresh } from '../../lib/use-refresh';
import { PhoneTop } from '../../shell/phone-chrome';
import { rebuiltHref } from '../../shell/nav';
import { usePressPrefetch } from '../../shell/use-prefetch-tabs';
import { Avatar } from '../../ui/Avatar';
import { Icon } from '../../ui/Icon';
import { FigureRow, LedgerList, LedgerRow } from '../../ui/Ledger';
import { InlineNotice } from '../../ui/Notices';
import { Button } from '../../ui/Button';
import { SearchField } from '../../ui/SearchField';
import { Section } from '../../ui/Section';
import { SectionBoundary } from '../../ui/SectionBoundary';
import { Segmented } from '../../ui/Segmented';
import { Select } from '../../ui/Select';
import { EmptyState } from '../../ui/States';
import { monthLabel, shortDay, TeeSwatch, TYPE_LABEL, TypePill } from './parts';
import { kickerDay } from './labels';
import { carryTo, type ChCarriedRound } from '../../lib/carry';
import { noteOpenedFromLibrary } from './return-state';
import { ShowEarlier, useRoundWindow, windowGroups } from './round-window';
import { useArrivalPainted } from '../../lib/use-painted';
import { plural, pluralWord } from '../../lib/plural';
import { LargeTitle } from '../../ui/LargeTitle';
import { LiveNowCard } from '../home/LiveNowCard';
import { LiveEventCard, liveEventLanes, liveLaneScope } from './LiveEventCard';
import type { LiveLane, LiveSnapshot } from '../../live/model';
import { ExportRounds, LIVE_READ_ROUND_HOLES, type ChReadRoundHoles } from './ExportRounds';
import { playerForm } from '../../data/team-events';
import { EventBoard, Plate, type BoardFilter } from './EventBoard';
import { EventSuggestion } from './EventSuggestion';
import { NotSentIn } from './NotSentIn';
import { WaitingCorrections } from './WaitingCorrections';
import { PlayerForm } from './PlayerForm';
import { RovingRows } from '../../ui/RovingRows';
import { Swap } from '../../ui/Swap';
import { HeroCount } from '../../ui/HeroCount';

type Group = 'month' | 'player';

/** The page's tabs (session key `view`): event boards, practice by week, or every round ever posted (today's ledger). */
export type TeamView = 'events' | 'practice' | 'all';

const ALL_PLAYERS = 'all';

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

/** What opening a round takes, for the phone row and the desktop table row alike. */
function useOpenRound(r: ChTeamRound) {
  const href = teamRoundsLinks.review(r.id);
  // The review is fetched whole as a finger lands on the row (A13), as the player's library does.
  const press = usePressPrefetch();
  return {
    href,
    press: press(href),
    // Opening a round is navigation, so it is silent (D-70, A14).
    onClick: href
      ? (e: MouseEvent<HTMLElement>) => {
          // Only a same-tab open leaves the note (a new-tab click would leave a stale one for a later deep link), as the player library does.
          if (e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
            noteOpenedFromLibrary(r.id);
            // What the row shows goes ahead into the review's skeleton, so the push lands on the round (E-1).
            carryTo(href, carriedTeamRound(r));
          }
        }
      : undefined,
    label: `${r.player}, ${shortDay(r.date)}, ${r.course}, ${r.score}${r.toPar != null ? ` (${formatToPar(r.toPar)})` : ''}`,
  };
}

/** The tee a round was played from, or its length when no tee was recorded. */
function TeeCell({ r }: { r: ChTeamRound }) {
  return (
    <span className="ch-trd-meta__tee">
      <TeeSwatch color={r.teeColor} slot />
      <span className="ch-trd-meta__teen">{r.tee ?? `${r.holes} holes`}</span>
    </span>
  );
}

/** A row's course, marked to fly into the review's title (scaled by its type, as the title may wrap). */
const COURSE_SHARE = { 'data-ch-share': 'round-course', 'data-ch-share-fit': 'type' } as const;

/** The phone row: one structure for every round (name, the course, then the tee and what kind of round it was). */
function TeamRoundRow({ r, by }: { r: ChTeamRound; by: Group }) {
  const open = useOpenRound(r);
  const under = r.toPar != null && r.toPar < 0;
  return (
    <LedgerRow data-ctl="CTL-P011-058"
      lead={shortDay(r.date)}
      // The course rides the push into the review's title with the score (lib/share-morph.ts; continuity pass, 2026-12-16).
      title={by === 'month' ? r.player : <span {...COURSE_SHARE}>{r.course}</span>}
      meta={
        <span className="ch-trd-meta">
          {by === 'month' && (
            <span className="ch-trd-meta__course" {...COURSE_SHARE}>
              {r.course}
            </span>
          )}
          <span className="ch-trd-meta__kind">
            <TeeCell r={r} />
            {r.tee && r.holes === 9 && <span className="ch-rd-pill is-nine">9 holes</span>}
            <TypePill type={r.type} />
            {!r.countable && <span className="ch-rd-pill is-nc">Not counted</span>}
          </span>
        </span>
      }
      trail={
        <span className={'ch-trd-score' + (under ? ' is-under' : '')}>
          {/* The score leads, to par under it, as every other rounds list reads (EAR-C86). It travels into the review's hero over the
              push (E-6, lib/share-morph.ts). */}
          <b className="ch-num" data-ch-share="round-score">
            {r.score}
          </b>
          <em className="ch-num">{r.toPar == null ? <NoData /> : formatToPar(r.toPar)}</em>
        </span>
      }
      href={open.href ?? undefined}
      {...open.press}
      onClick={open.onClick}
      // F-0011 (WCAG 2.5.3): named by what the row shows, the day, the player, the course and the score, not by the
      // desktop table's label, which reads them in another order.
    />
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
  return <span className="ch-num">{groupMetaText(g, by)}</span>;
}

const groupId = (g: RoundGroup) => `ch-trd-${g.key.replace(/\W+/g, '-').toLowerCase()}`;

/** The figures are this season's and the list runs further back, so the page says where the season ends: at the first month before it. */
const EARLIER = 'Before this season, not in the figures above';
function earlierStartsAt(groups: readonly RoundGroup[], by: Group, seasonStart: string): number {
  // Months run newest first, so the first one before the season is where the line goes; by player there is no such place.
  return by === 'month' ? groups.findIndex((g) => g.rounds[0] != null && g.rounds[0].date < seasonStart) : -1;
}

/** One round in the desktop table. The round's name cell holds the link, which covers the row. */
function TeamRoundTableRow({ r, by }: { r: ChTeamRound; by: Group }) {
  const open = useOpenRound(r);
  const under = r.toPar != null && r.toPar < 0;
  const name = by === 'month' ? r.player : r.course;
  const opener = open.href ? (
    <Link data-ctl="CTL-P011-059" href={open.href} className="ch-trd-open" aria-label={open.label} onClick={open.onClick} {...open.press}>
      {name}
    </Link>
  ) : (
    <span className="ch-trd-open">{name}</span>
  );
  return (
    <div className={'ch-trd-tr' + (open.href ? ' is-link' : '')} role="row">
      <span role="cell" className="ch-trd-td--date ch-num">
        {shortDay(r.date)}
      </span>
      {by === 'month' ? (
        <span role="cell" className="ch-trd-td--who">
          <Avatar name={r.player} id={r.playerId} size="sm" />
          {opener}
        </span>
      ) : null}
      <span role="cell" className="ch-trd-td--course">
        {by === 'month' ? r.course : opener}
      </span>
      {/* W32: under the Tees header a round with no tee recorded reads "—", not its length ("18 holes" is not a tee);
          a nine-hole round keeps its "9 holes" chip either way. */}
      <span role="cell" className="ch-trd-td--tee">
        {r.tee ? <TeeCell r={r} /> : <NoData />}
        {r.holes === 9 && <span className="ch-rd-pill is-nine">9 holes</span>}
      </span>
      <span role="cell" className="ch-trd-td--type">
        {r.type ? <TypePill type={r.type} /> : <NoData />}
        {!r.countable && <span className="ch-rd-pill is-nc">Not counted</span>}
      </span>
      <span role="cell" className="r ch-num ch-trd-td--score">
        {r.score}
      </span>
      <span role="cell" className={'r ch-num ch-trd-td--par' + (under ? ' is-under' : '')}>
        {r.toPar == null ? <NoData /> : formatToPar(r.toPar)}
      </span>
      <span className="ch-trd-td--go" aria-hidden="true">
        {open.href && <Icon icon={ChevronRight} size={16} />}
      </span>
    </div>
  );
}

/**
 * The desktop book (design review, 10 Nov 2026: the phone's list stretched across the page left 700px of nothing
 * between a name and its score). One table in the pattern of the Roster table: a quiet label row, a band for each
 * month or player, and a row a round with every value in a cell under its header.
 */
function TeamRoundsTable({ groups, by, earlierAt }: { groups: Array<{ group: RoundGroup; rows: readonly ChTeamRound[] }>; by: Group; earlierAt: number }) {
  return (
    <div className={'ch-trd-tbl' + (by === 'player' ? ' is-by-player' : '')} role="table" aria-label="Team rounds">
      <div role="rowgroup">
        <div className="ch-trd-tr ch-trd-tr--head" role="row">
          <span role="columnheader">Date</span>
          {by === 'month' && <span role="columnheader">Player</span>}
          <span role="columnheader">Course</span>
          <span role="columnheader" className="ch-trd-td--tee">
            Tees
          </span>
          <span role="columnheader">Type</span>
          <span role="columnheader" className="r">
            Score
          </span>
          <span role="columnheader" className="r">
            To par
          </span>
          <span aria-hidden="true" />
        </div>
      </div>
      {groups.map(({ group: g, rows }, i) => (
        <div key={g.key} role="rowgroup" aria-labelledby={`${groupId(g)}-t`} style={{ '--ch-trd-n': rows.length } as CSSProperties}>
          {i === earlierAt && (
            <div className="ch-trd-earlier" role="row">
              <span role="cell" aria-colspan={by === 'month' ? 7 : 6}>
                {EARLIER}
              </span>
            </div>
          )}
          <div className="ch-trd-grp" role="row">
            <div role="cell" aria-colspan={by === 'month' ? 7 : 6} className="ch-trd-grp__c">
              {by === 'player' && g.rounds[0] && <Avatar name={g.title} id={g.rounds[0].playerId} size="sm" />}
              <h2 id={`${groupId(g)}-t`} className="ch-trd-grp__t">
                {g.title}
              </h2>
              <span className="ch-trd-grp__m">{groupMeta(g, by)}</span>
            </div>
          </div>
          {rows.map((r) => (
            <TeamRoundTableRow key={r.id} r={r} by={by} />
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

/** One round of an opened practice day: who, where, its holes and the score; it opens the round. */
function PracticeDayRound({ r }: { r: ChTeamRound }) {
  const open = useOpenRound(r);
  return (
    <LedgerRow
      data-ctl="CTL-P011-196"
      title={r.player}
      meta={`${r.course} · ${r.holes === 9 ? '9 holes' : '18 holes'}`}
      trail={
        <span className="ch-trb-best">
          <Plate toPar={r.toPar} text={r.toPar == null ? String(r.score) : undefined} />
          {r.toPar != null && <em className="ch-num">{r.score}</em>}
        </span>
      }
      href={open.href ?? undefined}
      {...open.press}
      onClick={open.onClick}
    />
  );
}

/**
 * One practice day: its date, "N players · course" ("3 players, 2 courses" when they weren't all at one), who played, their holes and
 * the best round as a plate. A day of one round is that round's link; a longer day opens to its rounds, each a link (RND-C39).
 */
function PracticeDayRow({ date, rounds }: { date: string; rounds: ChTeamRound[] }) {
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  const open = useOpenRound(rounds[0]!);
  const players = plural(new Set(rounds.map((r) => r.playerId)).size, 'player');
  const courses = new Set(rounds.map((r) => r.course)).size;
  const title = courses > 1 ? `${players}, ${plural(courses, 'course')}` : `${players} · ${rounds[0]!.course}`;
  const meta = `${namesOf(rounds)}${holesOf(rounds)}`;
  const best = bestRound(rounds);
  const trail = best && (
    <span className="ch-trb-best">
      {rounds.length > 1 && <small>Best</small>}
      <Plate toPar={best.toPar} text={best.toPar == null ? String(best.score) : undefined} />
      {rounds.length === 1 && best.toPar != null && <em className="ch-num">{best.score}</em>}
    </span>
  );
  if (rounds.length === 1) return <LedgerRow data-ctl="CTL-P011-182" lead={shortDay(date)} title={title} meta={meta} trail={trail} href={open.href ?? undefined} {...open.press} onClick={open.onClick} />;
  return (
    <li className="ch-lgr__item">
      <button type="button" data-ctl="CTL-P011-195" className="ch-lgr__row is-link" aria-expanded={expanded} aria-controls={expanded ? listId : undefined} onClick={() => setExpanded((v) => !v)}>
        <span className="ch-lgr__lead">{shortDay(date)}</span>{' '}
        <span className="ch-lgr__txt">
          <span className="ch-lgr__title">{title}</span> <span className="ch-lgr__meta">{meta}</span>
        </span>{' '}
        <span className="ch-lgr__trail ch-num">{trail}</span>
        <Icon icon={ChevronDown} className={'ch-lgr__go ch-trb-day__go' + (expanded ? ' is-open' : '')} size={16} />
      </button>
      {expanded && (
        <ul id={listId} className="ch-lgr ch-trb-day" aria-label={`Practice rounds on ${shortDay(date)}`}>
          {rounds.map((r) => (
            <PracticeDayRound key={r.id} r={r} />
          ))}
        </ul>
      )}
    </li>
  );
}

/** One practice round when a player is picked: the day, the course, 9 or 18 holes and the score. */
function PracticeRoundRow({ r }: { r: ChTeamRound }) {
  const open = useOpenRound(r);
  return (
    <LedgerRow data-ctl="CTL-P011-197"
      lead={shortDay(r.date)}
      title={r.course}
      meta={r.holes === 9 ? '9 holes' : '18 holes'}
      trail={
        <span className="ch-trb-best">
          <Plate toPar={r.toPar} text={r.toPar == null ? String(r.score) : undefined} />
          <em className="ch-num">{r.score}</em>
        </span>
      }
      href={open.href ?? undefined}
      {...open.press}
      onClick={open.onClick}
    />
  );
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
const rosterHref = rebuiltHref('/golf/dashboard/roster');
/** Practice days drawn on the Practice tab at first, and how many more each "Show earlier rounds" adds; the Events tab shows the newest few. */
const PRACTICE_DAYS = 8;
const PRACTICE_DAYS_EVENTS = 4;
/** Rows of Other counted rounds before "Show all". */
const OTHER_ROWS = 5;

/**
 * Team rounds (P011): the coach's view of the season. Events (default): one leaderboard per tournament or qualifier, the
 * latest on the green, then the counted rounds that belong to none. Practice: practice rounds by week. All: every round
 * ever posted, as the ledger always listed them (by month or by player, search and player filter). Season figures on
 * top, search, a player and the tab above; the picked player's form card and the desktop Players rail follow (RD-004
 * step 6).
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
  const { refresh, refreshing } = useRefresh();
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
  const [otherAll, setOtherAll] = useState(false);
  // The pick is kept in the address too (?player=<id>, replaced, never pushed) so a link opens on the same player.
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const [announce, setAnnounce] = useState('');

  const list = data.rounds.list;
  // A kept filter for a player who has left the team shows everyone rather than an empty list with no way to see why.
  const playerId = data.players.some((p) => p.id === player) ? player : ALL_PLAYERS;
  const picked = playerId === ALL_PLAYERS ? null : playerId;
  // On load a player named in the address wins over the one kept for the tab; an id that is not on the roster is ignored.
  const urlRead = useRef(false);
  useEffect(() => {
    if (urlRead.current) return;
    urlRead.current = true;
    const fromUrl = search?.get('player');
    if (fromUrl && data.players.some((p) => p.id === fromUrl)) setPlayer(fromUrl);
  }, [search, data.players, setPlayer]);
  /** Pick a player (null: everyone): the session value, the address (replace) and the polite announcement. */
  const pick = (id: string | null) => {
    setPlayer(id ?? ALL_PLAYERS);
    const next = new URLSearchParams(search?.toString() ?? '');
    if (id) next.set('player', id);
    else next.delete('player');
    const qs = next.toString();
    router.replace(`${pathname}${qs ? `?${qs}` : ''}`, { scroll: false });
    const who = id ? data.players.find((p) => p.id === id) : null;
    setAnnounce(who ? `Showing ${who.name}: ${plural(data.events.filter((e) => e.board.some((b) => b.playerId === id)).length, 'event')}.` : 'Showing all players.');
  };
  const pickedName = picked ? (data.players.find((p) => p.id === picked)?.name ?? null) : null;
  const needle = foldText(q.trim());
  const groups = useMemo(() => groupTeamRounds(list, group, q, playerId), [list, group, q, playerId]);
  // The ledger's rounds the search and the player filter leave, newest first whatever the grouping (F-02).
  const ledgerShown = useMemo(() => {
    const ids = new Set(groups.flatMap((g) => g.rounds.map((r) => r.id)));
    return list.filter((r) => ids.has(r.id));
  }, [groups, list]);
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

  // This season's rounds, by where they go: practice, a board, or counted with no event.
  const season = useMemo(() => list.filter((r) => r.date >= data.seasonStart), [list, data.seasonStart]);
  const forPlayer = useMemo(() => (picked ? season.filter((r) => r.playerId === picked) : season), [season, picked]);
  const practice = useMemo(() => forPlayer.filter((r) => !countsTowardAverage(r) && roundMatches(r, needle)), [forPlayer, needle]);
  const other = useMemo(() => forPlayer.filter((r) => countsTowardAverage(r) && r.countable && !r.event && roundMatches(r, needle)), [forPlayer, needle]);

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
  const boards = useMemo(() => eventsShown(data.events.filter((e) => !(liveInFeature && liveIds.has(e.id))), q, picked), [data.events, liveInFeature, liveIds, q, picked]);
  const eventRounds = useMemo(() => {
    const kept = new Map(boards.map((b) => [b.event.id, b.filter]));
    return season.filter((r) => r.event != null && kept.has(r.event.id) && (!picked || r.playerId === picked) && (kept.get(r.event.id)?.has(r.playerId) ?? true));
  }, [boards, season, picked]);

  const s = useMemo(() => (picked ? teamSeasonFrom(list.filter((r) => r.playerId === picked), data.seasonStart) : data.season), [picked, list, data.seasonStart, data.season]);
  const unscored = data.rounds.error ? 0 : (data.rounds.unscored ?? 0);
  // With nobody on the roster but rounds in the book (everyone has left), the history still shows.
  const noRoster = !data.rosterError && !data.rounds.error && data.players.length === 0 && list.length === 0;
  const nothing = !noRoster && !data.rosterError && !data.rounds.error && list.length === 0 && unscored === 0;
  const best = s.best;
  // Rounds started and never posted (RND-C19): the picked player's, and none under a search, which is over posted rounds.
  const unsent = data.rosterError || needle || data.unsent === undefined ? [] : data.unsent && data.unsent.filter((r) => !picked || r.playerId === picked);
  const corrections = data.rosterError || needle || data.corrections === undefined ? [] : data.corrections && data.corrections.filter((c) => !picked || c.playerId === picked);
  /** A figure's caption, in the figures' own tabular numerals. */
  const note = (words: string) => <span className="ch-num">{words}</span>;
  const book = !data.rosterError && !data.rounds.error && !noRoster && !nothing;
  // The season's figures: under the title on the phone, beside it on desktop (design review, 10 Nov 2026: a strip as
  // wide as the page held four small figures in wide cells, under an empty band between two rules). The wrapper folds them
  // two by two in CSS when a quarter of the row can't hold one (.ch-trb-figs).
  const figures = book && (
    <SectionBoundary surface="rounds.team.season" label="This season" code="CH-11203">
      <div className="ch-trb-figs">
        {/* A player picked or cleared: the figures settle with the form and the boards (one swap key, below). */}
        <Swap swapKey={playerId}>
        <FigureRow
          label="The team this season"
          code="CH-11319"
          items={[
            // Practice is listed and counted, and left out of the three figures beside it, as Stats leaves it out; the captions say so.
            // A quarter of a phone holds one short caption a figure (the four share 358px on one line), so there the average alone says it.
            { label: 'Rounds', value: s.rounds ? <HeroCount value={String(s.rounds)} screen="team-rounds" /> : <NoData />, note: s.players ? note(`${plural(s.players, 'player')}${s.practice && !phone ? ` · ${s.practice} practice` : ''}`) : undefined },
            { label: 'Average', value: s.avg == null ? <NoData /> : <HeroCount value={formatFixed(s.avg, 1)} point screen="team-rounds" />, note: s.avg == null ? undefined : note(!s.practice ? '18 holes' : phone ? 'no practice' : '18 holes, no practice') },
            { label: 'Under par', value: s.scored ? <HeroCount value={String(s.underPar)} screen="team-rounds" /> : <NoData />, tone: s.underPar ? ('under' as const) : undefined, note: s.scored ? note(`of ${s.scored}`) : undefined },
            // W30: the low round leaves practice out, as the average does, and says so where there is practice to leave out
            // ("Low round 70, Cole −2" sat over a 68 practice round). The phone's quarter holds the name and score only; its
            // average caption already reads "no practice".
            { label: 'Low round', value: best ? <HeroCount value={String(best.score)} screen="team-rounds" /> : <NoData />, note: best ? note(`${firstName(best.player)} · ${shortDay(best.date)}`) : undefined },
            // Nick, 20 Nov 2026, on the phone's four figures: "Get rid of these words, the page is way too busy". The phone shows
            // the label and the figure alone; desktop keeps its captions.
          ].map((f) => (phone ? { ...f, note: undefined } : f))}
        />
        </Swap>
      </div>
    </SectionBoundary>
  );

  /** "Clear all filters": the search and the picked player. */
  const clearFilters = () => {
    setQ('');
    if (picked) pick(null);
  };
  const showAll = () => pick(null);
  /** What Export takes: the rounds on the shown tab, search and player applied (Events: the boards' rows plus Other counted rounds, no practice). */
  const exported = view === 'events' ? [...eventRounds, ...other] : view === 'practice' ? practice : ledgerShown;
  const tab = (
    <Segmented<TeamView>
      redraws
      label="Show"
      size={phone ? 'lg' : 'md'}
      value={view}
      onChange={setView}
      options={[
        { value: 'events', label: 'Events' },
        { value: 'practice', label: 'Practice' },
        { value: 'all', label: 'All' },
      ]}
    />
  );
  const pickPlayer = (
    <span className={'ch-trb-psel' + (picked ? ' is-set' : '')}>
      <Select<string>
        label="Show rounds for"
        value={playerId}
        onChange={(v) => pick(v === ALL_PLAYERS ? null : v)}
        options={[{ value: ALL_PLAYERS, label: 'All players' }, ...data.players.map((p) => ({ value: p.id, label: p.name }))]}
      />
    </span>
  );

  /** Open a round from a board row: what the row shows goes ahead into the review's skeleton, as the ledger's rows do (E-1). */
  const rounds = useMemo(() => new Map(list.map((r) => [r.id, r])), [list]);
  const opened = (id: string, href: string) => {
    const r = rounds.get(id);
    if (!r) return;
    noteOpenedFromLibrary(r.id);
    carryTo(href, carriedTeamRound(r));
  };
  const hasEvents = data.events.length > 0;
  const pickedPlayer = picked ? data.players.find((p) => p.id === picked) : undefined;
  const formWindow = phone ? 6 : 12;
  const form = useMemo(() => (picked ? playerForm(list, picked, formWindow, data.seasonStart) : null), [list, picked, formWindow, data.seasonStart]);
  /** The picked player's form: a card under the tools on the phone, a panel heading the main column on desktop. Not on the ledger (All). */
  const formBlock = pickedPlayer && form && view !== 'all' && (
    <PlayerForm id={pickedPlayer.id} name={pickedPlayer.name} graduationYear={pickedPlayer.graduationYear} seasonStart={data.seasonStart} form={form} desk={!phone} onClear={() => pick(null)} />
  );
  const otherShown = otherAll ? other : other.slice(0, OTHER_ROWS);
  const nothingMatches = (
    <EmptyState
      compact
      code="CH-11324"
      kind="filtered"
      icon={Search}
      title={`No rounds for “${q.trim()}”`}
      body="Check the spelling, or search part of a name or course."
      action={
        <Button data-ctl="CTL-P011-060" variant="secondary" leftIcon={X} onClick={clearFilters}>
          Clear all filters
        </Button>
      }
    />
  );

  const roundsFailed = (
    <InlineNotice code="CH-11221" title="The team’s rounds didn’t load" body="Try again. Nothing you posted is lost." onRetry={refresh} retrying={refreshing} />
  );

  /** The Practice section: one row a day the team practised, the newest `days` (all of them, windowed, on the Practice tab). */
  const practiceSection = (days: number | null) => {
    if (!practice.length) return null;
    const byDay = practiceDays(practice);
    const shownDays = byDay.slice(0, days ?? weeks);
    const hidden = days == null ? byDay.slice(weeks).reduce((n, d) => n + d.rounds.length, 0) : 0;
    return (
      <Section
        id="ch-trb-practice"
        className="ch-trb-prac"
        title="Practice"
        meta={
          <span className="ch-num" data-ch-code="CH-11929">
            {plural(byDay.length, 'day')} · {plural(practice.length, 'round')} · excluded from averages
            {practice.some((r) => r.former || !r.countable || r.holes !== 18) && (
              <>. Season totals only include complete 18-hole scores from the current roster.</>
            )}
          </span>
        }
      >
        <LedgerList label={`Practice, ${practice.length} rounds`}>
          {picked ? shownDays.flatMap((d) => d.rounds).map((r) => <PracticeRoundRow key={r.id} r={r} />) : shownDays.map((d) => <PracticeDayRow key={d.date} date={d.date} rounds={d.rounds} />)}
        </LedgerList>
        {days == null && <ShowEarlier className="ch-trd-more" hidden={hidden} onMore={() => setWeeks((n) => n + PRACTICE_DAYS)} />}
      </Section>
    );
  };

  /** The Events tab: the latest event on the green with Practice beside it (desktop), the other events as boards, Other counted rounds, and on the phone Practice last. */
  const eventsTab = () => {
    if (data.eventsError) return roundsFailed;
    const single = data.events.length === 1;
    const featureRows = phone ? 3 : 5;
    const lone = boards.length === 0 && !liveInFeature;
    const prac = practiceSection(PRACTICE_DAYS_EVENTS);
    if (lone && needle && !prac && !other.length) return nothingMatches;
    const first = !single && !liveInFeature ? boards[0] : undefined;
    const rest = first ? boards.slice(1) : boards;
    const board = (b: (typeof boards)[number], extra: Partial<Parameters<typeof EventBoard>[0]> = {}) => (
      <EventBoard key={b.event.key} event={b.event} picked={picked} filter={b.filter} limit={5} desk={!phone} folded={Math.max(b.event.roundsPlanned ?? 0, b.event.roundsPlayed) >= 5} rowHref={teamRoundsLinks.review} onOpen={opened} {...extra} />
    );
    const feature =
      liveInFeature && served && live ? (
        <>
          {liveScopes.map((sc) => {
            // One card per event on the course: a qualifier by its id, the tournament by the one the snapshot tracks.
            const ev = data.events.find((e) => e.id === (sc === 'tournament' ? live.events[0]?.tournamentId : sc)) ?? null;
            return (
              <SectionBoundary key={sc} surface="rounds.team.live" label="Live now" code="CH-16630">
                <LiveEventCard
                  initial={served}
                  latest={live}
                  onShown={onShown}
                  phone={phone}
                  frozen={liveNow != null}
                  now={at}
                  scope={sc}
                  eventName={ev?.name}
                  eventKind={ev?.kind}
                  course={ev?.course}
                  round={ev ? ev.roundsPlayed + 1 : null}
                  rounds={ev?.roundsPlanned}
                />
              </SectionBoundary>
            );
          })}
        </>
      ) : first ? (
        board(first, { flat: true, limit: picked ? undefined : featureRows, kicker: picked ? `Latest event for ${firstName(pickedName ?? '')}` : 'Latest event' })
      ) : null;
    // Desktop: Practice stands beside the feature card (the design's top row); with no feature it follows the boards, as on the phone,
    // and with no practice the feature card has the whole row (EAR-C31).
    const beside = !phone && feature != null && prac != null;
    return (
      <>
        {beside ? (
          <div className="ch-trb-top">
            {feature}
            {prac}
          </div>
        ) : (
          feature
        )}
        {rest.length > 0 && <div className="ch-trb-grid">{rest.map((b) => board(b))}</div>}
        {single && boards[0] && (
          <p className="ch-trb-note is-block" data-ch-code="CH-11925">
            {season.length === 1 ? 'The first round of the season. Boards fill in as the team plays.' : 'The first event of the season. Boards fill in as the team plays.'}
          </p>
        )}
        {lone && !other.length && picked && !needle && (
          <EmptyState
            compact
            code="CH-11323"
            kind="filtered"
            icon={Trophy}
            title={`${firstName(pickedName ?? '')} hasn’t played an event this season`}
            body="Tournaments and qualifiers show up here once a round is posted."
            action={
              <Button data-ctl="CTL-P011-061" variant="secondary" onClick={showAll}>
                Show all players
              </Button>
            }
          />
        )}
        {lone && !other.length && !picked && !needle && !hasEvents && (
          <EmptyState compact code="CH-11326" kind="first-run" icon={Trophy} title="No events yet this season" body="Tournaments and qualifiers get their own leaderboard here once a round is posted." />
        )}
        {other.length > 0 && (
          <Section id="ch-trb-other" title="Other counted rounds" meta={<span className="ch-num" data-ch-code="CH-11928">{plural(other.length, 'round')}</span>}>
            <LedgerList label={`Other counted rounds, ${other.length}`}>
              {otherShown.map((r) => (
                <TeamRoundRow key={r.id} r={r} by="month" />
              ))}
            </LedgerList>
            {other.length > OTHER_ROWS && !otherAll && (
              <div className="ch-trd-more">
                <Button data-ctl="CTL-P011-186" variant="secondary" size="sm" onClick={() => setOtherAll(true)}>
                  Show all {other.length}
                </Button>
              </div>
            )}
          </Section>
        )}
        {!beside && prac}
      </>
    );
  };

  /** The Practice tab: practice rounds only, by day (one row per round when a player is picked), the newest 8 days. */
  const practiceTab = () => {
    if (!practice.length) {
      return needle ? nothingMatches : <EmptyState compact code="CH-11325" kind="first-run" icon={Flag} title={picked ? `No practice rounds for ${firstName(pickedName ?? '')}` : 'No practice rounds yet'} body="Practice rounds show up here by day. They do not affect scoring averages." />;
    }
    return practiceSection(null);
  };

  /** The All tab: today's ledger exactly. */
  const allTab = () => (
    <>
      {groups.length === 0 ? (
        <EmptyState code="CH-11321" compact title={q.trim() ? `No rounds for “${q.trim()}”` : 'No rounds for this player'} body={q.trim() ? 'Check the spelling, or search part of a name or course.' : 'They haven’t posted a round yet.'} />
      ) : phone ? (
        drawn.map(({ group: g, rows }, i) => (
          <Fragment key={g.key}>
            {i === earlierAt && <p className="ch-trd-earlier">{EARLIER}</p>}
            <Section id={groupId(g)} title={g.title} meta={groupMeta(g, group)}>
              <LedgerList label={`${g.title}, ${g.rounds.length} rounds`}>
                {rows.map((r) => (
                  <TeamRoundRow key={r.id} r={r} by={group} />
                ))}
              </LedgerList>
            </Section>
          </Fragment>
        ))
      ) : (
        <TeamRoundsTable groups={win.shown} by={group} earlierAt={earlierAt} />
      )}
      {groups.length > 0 && (below || !phone) && <ShowEarlier className="ch-trd-more" hidden={win.hidden} onMore={win.more} />}
    </>
  );

  /** Search, the player filter (a Select, phone and desktop), the tab, and on desktop Export: one row on desktop, three stacked on the phone. */
  // The design's no-match phone: the search and the player stay, and the figures and the tabs step aside until something matches.
  const noHits = phone && !!needle && view === 'events' && !liveInFeature && boards.length === 0 && practice.length === 0 && other.length === 0;
  const tools = (
    <div role="group" aria-label="Find and filter team rounds" className={'ch-trb-tools' + (phone ? ' is-phone' : '')}>
      <SearchField value={q} onChange={setQ} placeholder="Search event, player or course…" label="Search events, players or courses" />
      {pickPlayer}
      {phone ? (
        noHits ? null : tab
      ) : (
        <>
          <span className="ch-trb-tools__sp" />
          {tab}
          {exported.length > 0 && <ExportRounds rounds={exported} team name={[data.teamName, pickedName, 'rounds']} read={readHoles} />}
        </>
      )}
    </div>
  );

  const loadedTime = formatClock(loadedAt);
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;

  return (
    <main ref={page} className={'ch-rd ch-trd' + (phone ? ' is-phone' : '')} aria-labelledby="ch-trd-title" aria-busy={refreshing || undefined} data-canopy={phone ? undefined : ''}>
      {phone && <PhoneTop start heading={false} title="Rounds" />}
      <header className="ch-rd-h" data-canopy-head={phone ? undefined : 'tight'}>
        <div>
          <span className="ch-rd-k ch-num">
            {data.teamName ? `${data.teamName} · ` : ''}
            {pickedName ? `${pickedName} · Since August 1` : data.season.scored ? `Since August 1 · ${data.season.scored} counted ${pluralWord(data.season.scored, 'round')}` : 'Since August 1'}
          </span>
          <span className="ch-rd-upd" role="status" data-ch-code={refreshing ? 'CH-11412' : undefined}>
            {refreshing ? 'Updating…' : ''}
          </span>
          <LargeTitle id="ch-trd-title">Rounds</LargeTitle>
        </div>
        {!phone && figures}
        {phone && book && exported.length > 0 && <ExportRounds rounds={exported} team name={[data.teamName, pickedName, 'rounds']} read={readHoles} icon />}
      </header>

      {stale && (
        <div className="ch-notice ch-trb-stale" role="status" data-ch-code="CH-11219">
          <div className="ch-notice__in">
            <Icon icon={WifiOff} size={18} className="ch-notice__icon" />
            <div className="ch-notice__txt">
              <p className="ch-notice__title">The team’s rounds may be out of date</p>
              <p className="ch-notice__body">
                {offline ? 'You’re offline. ' : 'We couldn’t refresh them just now. '}Showing what loaded at {loadedTime}.
              </p>
            </div>
            <div className="ch-notice__act">
              <Button data-ctl="CTL-P011-192" variant="secondary" onClick={refresh} busy={refreshing}>
                {refreshing ? 'Refreshing…' : 'Refresh'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* "Live now" (P-6, CH-16630): who is out, above the book, when no event is the one in progress. It is its own read: a failed one says so in the band (CH-2222) and the page stays whole. */}
      {liveBand && live && (
        <SectionBoundary surface="rounds.team.live" label="Live now" code="CH-16630">
          <LiveNowCard variant="band" initial={live} phone={phone} now={liveNow} frozen={liveNow != null} />
        </SectionBoundary>
      )}

      {data.rosterError ? (
        <InlineNotice code="CH-11220" title="Your roster didn’t load" body="Nothing is lost. The team’s rounds are still saved; try again." onRetry={refresh} retrying={refreshing} />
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
            rosterHref || inviteHref ? (
              <>
                {rosterHref && (
                  <Button data-ctl="CTL-P011-184" variant="primary" leftIcon={Users} href={rosterHref}>
                    Open roster
                  </Button>
                )}
                {inviteHref && (
                  <Button data-ctl="CTL-P011-193" variant="secondary" leftIcon={UserPlus} href={inviteHref}>
                    Invite players
                  </Button>
                )}
              </>
            ) : undefined
          }
        />
        </>
      ) : (
        <>
          {phone && !noHits && figures}

          <SectionBoundary surface="rounds.team.book" label="Team rounds" code="CH-11203">
            {view === 'events' && !needle && !picked && data.suggestion && <EventSuggestion key={data.suggestion.key} suggestion={data.suggestion} onMade={refresh} />}
            <WaitingCorrections corrections={corrections} roundHref={teamRoundsLinks.review} onRetry={refresh} retrying={refreshing} />
            <NotSentIn rounds={unsent} onRetry={refresh} retrying={refreshing} />
            {tools}
            {unscored > 0 && (
              <p className="ch-rd-unscored" data-ch-code="CH-11322">
                {unscored === 1 ? '1 posted round has no score recorded, so it isn’t listed here.' : `${unscored} posted rounds have no score recorded, so they aren’t listed here.`}
              </p>
            )}
            <div className="ch-trb-main">
              {/* A player picked or cleared: the form and the boards settle together, keyed on the player (not the tools, so focus stays in the Select); a tab change settles what is below the tools. */}
              <Swap swapKey={playerId}>
                {formBlock}
                <Swap swapKey={view}>{view === 'events' ? eventsTab() : view === 'practice' ? practiceTab() : allTab()}</Swap>
              </Swap>
            </div>
            {/* After a pick, focus stays where it was (the select); this says what the page now shows. */}
            <p className="ch-sr-only" role="status" aria-live="polite" data-ch-code="CH-11414">
              {announce}
            </p>
            <RovingRows selector=".ch-trb-r.is-link, .ch-trb-hl" within=".ch-trd" />
          </SectionBoundary>
        </>
      )}
    </main>
  );
}
