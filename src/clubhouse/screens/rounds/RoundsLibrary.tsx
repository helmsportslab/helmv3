'use client';

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowRight, ChevronDown, ChevronRight, Flag, Plus, ScrollText, Trash2 } from 'lucide-react';
import type { ChLibraryRound, ChRoundsLibrary, ChUnfinishedRound } from '../../data/rounds-shape';
import { holeLabel } from '../../data/hole-label';
import { formatFixed, formatToPar } from '../../lib/format';
import { CH_DUR_MS, CH_EASE_IOS_CSS } from '../../lib/motion';
import { chReturning } from '../../lib/pop-mark';
import { chMotionModeNow } from '../../lib/reduced-motion';
import { carryTo } from '../../lib/carry';
import { useChSessionState } from '../../lib/session-state';
import { useLastGood } from '../../lib/use-last-good';
import { useChPhone } from '../../lib/use-phone';
import { normalise } from '../../lib/use-action';
import { RovingRows } from '../../ui/RovingRows';
import { usePageKeys, type ChPageKey } from '../../shell/command/page-keys';
import { useRefresh } from '../../lib/use-refresh';
import { PhoneTop } from '../../shell/phone-chrome';
import { rebuiltHref } from '../../shell/nav';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { useContextMenu } from '../../ui/ContextMenu';
import { ListPresence, PresenceRow } from '../../ui/ListPresence';
import { SwipeRow } from '../../ui/SwipeRow';
import { Modal } from '../../ui/Modal';
import { InlineNotice } from '../../ui/Notices';
import { ScoreMark } from '../../ui/ScoreMark';
import { SearchField } from '../../ui/SearchField';
import { SectionBoundary } from '../../ui/SectionBoundary';
import { Segmented } from '../../ui/Segmented';
import { EmptyState } from '../../ui/States';
import { Swap } from '../../ui/Swap';
import { Tooltip } from '../../ui/Tooltip';
import { fairwayPct, groupSeen, inSeasonFigures, monthLabel, MonthSpark, openRoundSeen, ParChart, parBars, RoundRow, RoundsTableHead, seasonFigures, shortDay, UnfinishedCard } from './parts';
import { LowMark, RecentRounds, SeasonLow, SeasonParts, StoryFault, storySeen, useSeasonStory } from './SeasonStory';
import { noteOpenedFromLibrary, takeOpenedRound } from './return-state';
import { COUNTED_ROLL_DELAY_MS, useCountedRise, useNewCounted } from './counted-rise';
import { DigitRoll } from '../../ui/DigitRoll';
import { ShowEarlier, useRoundWindow } from './round-window';
import { LIVE_ROUNDS_WRITES, type ChRoundsWrites } from './writes';
import { plural, pluralWord } from '../../lib/plural';
import { roundsPageSharePorts, type LiveSharePorts } from '../../live/share-ports';
import { useRoundSharing } from './track/LiveShareSheet';
import { courseHref, groupCourseRounds } from '../../data/course-key';
import { ExportRounds, LIVE_READ_ROUND_HOLES, type ChReadRoundHoles } from './ExportRounds';
import { Opens } from './EventBoard';
import { kickerDay, TYPE_LABEL } from './labels';
import { DeskBar } from './frame/DeskBar';
import { RoundsBarTitle, RoundsHead } from './frame/RoundsHead';
import { SaveFailed, usePopupSave } from './frame/SaveFailed';

type Group = 'month' | 'course';

/** Both reads landed: a library worth keeping while a later refresh of it fails (`useLastGood`). A half-read one is shown as it is, with its own notices. */
const libraryLanded = (d: ChRoundsLibrary) => !d.rounds.error && !d.unfinished.error;

/** A read beside the list landed (null is one that failed, undefined one that was never asked for). */
const readLanded = (v: unknown) => v != null;

/** Where each control goes. A target that isn't rebuilt yet isn't drawn (nav.rebuiltHref), never a dead button. */
export const roundsLinks = {
  newRound: () => rebuiltHref('/golf/dashboard/rounds/new', 'player'),
  continueRound: (id: string) => rebuiltHref(`/golf/dashboard/rounds/continue/${id}`, 'player'),
  review: (id: string) => rebuiltHref(`/golf/dashboard/rounds/${id}`, 'player'),
  course: (key: string) => rebuiltHref(courseHref(key), 'player'),
};

/**
 * Groups in display order: months newest first, or courses by their newest round. By course, rounds group as the course
 * page does (P-7, `groupCourseRounds`: the library id, then the normalized name), so "Finley GC" and "finley gc" are one
 * course and the counts agree with its page; each such group links there (`href`) and reads under its library course's name when
 * a round of it links one (`courseDisplayName`). A round with no course stays apart.
 */
export function groupRounds(list: ChLibraryRound[], by: Group, q: string): Array<{ key: string; rounds: ChLibraryRound[]; href?: string | null }> {
  const needle = q.trim().toLowerCase();
  const of = new Map<string, string>();
  const courses =
    needle || by === 'course'
      ? groupCourseRounds(list.map((r) => ({ id: r.id, course_id: r.courseId ?? null, course_name: r.courseRaw === undefined ? r.course : r.courseRaw, course_library_name: r.courseLibrary ?? null, r })))
      : new Map<string, never>();
  for (const [k, g] of courses) for (const x of g.rounds) of.set(x.id, k);
  // A round is found by the name it was logged under, its library course's, or the one its "By course" group reads under, so a
  // search for a course finds all of its rounds, however each was typed.
  const shown = needle ? list.filter((r) => [r.course, r.courseLibrary, courses.get(of.get(r.id) ?? '')?.name].some((n) => n?.toLowerCase().includes(needle))) : list;
  if (by === 'course') {
    const out = new Map<string, { key: string; rounds: ChLibraryRound[]; href?: string | null }>();
    for (const r of shown) {
      const k = of.get(r.id);
      const id = k ?? `raw:${r.course}`;
      const g = out.get(id) ?? { key: k ? courses.get(k)!.name || r.course : r.course, rounds: [], ...(k ? { href: roundsLinks.course(k) } : {}) };
      g.rounds.push(r);
      out.set(id, g);
    }
    return [...out.values()];
  }
  const groups = new Map<string, ChLibraryRound[]>();
  for (const r of shown) {
    const k = monthLabel(r.date);
    const xs = groups.get(k) ?? [];
    xs.push(r);
    groups.set(k, xs);
  }
  return [...groups].map(([key, rounds]) => ({ key, rounds }));
}

/** A row's round is being opened: noted for the way back, and what its row shows goes ahead into the loading page (E-1, lib/carry.ts). */
function openingRound(r: ChLibraryRound, href: string | null) {
  noteOpenedFromLibrary(r.id);
  if (!href) return;
  carryTo(href, {
    kind: 'round',
    kicker: [kickerDay(r.date), r.type ? TYPE_LABEL[r.type] : null].filter(Boolean).join(' · '),
    course: r.course,
    score: String(r.score),
    toPar: formatToPar(r.toPar),
    under: r.toPar != null && r.toPar < 0,
    tee: r.tee,
    teeColor: r.teeColor,
    nine: r.holes === 9,
  });
}

/** New round, wherever the page offers it: the masthead, the short bar or an empty page. */
function NewRoundButton({ href, variant, 'data-ctl': ctl }: { 'data-ctl': string; href: string; variant: 'primary' | 'secondary' }) {
  return (
    <Button data-ctl={ctl} variant={variant} leftIcon={Plus} href={href}>
      New round
    </Button>
  );
}

/** A "By course" group's header: a link row to the course page when the group is a course (P-7 E3), else plain. */
function GroupHead({ href, children, 'data-ctl': ctl }: { 'data-ctl'?: string; href: string | null; children: ReactNode }) {
  if (!href) return <div className="ch-rd-grp__h">{children}</div>;
  return (
    <Link data-ctl={ctl ?? 'CTL-P011-049'} prefetch={false} className="ch-rd-grp__h is-link" href={href}>
      {children}
      {/* The words come after the figures: a label in place of them left the count and average unread (EAR-C58). */}
      <span className="ch-sr-only">Your history here</span>
      <Icon icon={ChevronRight} size={16} className="ch-rd-grp__go" />
    </Link>
  );
}

/**
 * "6 rounds, avg 74.0, low 72". A month's average and low read the rounds the season's average reads, and wait for two of
 * them. A course's reads every 18-hole round there, practice too, as its history page does; its low is on that page.
 */
function groupLine(rounds: readonly ChLibraryRound[], by: Group): string {
  const scores = rounds.filter((r) => (by === 'month' ? inSeasonFigures(r) : r.holes === 18 && r.countable !== false)).map((r) => r.score);
  const count = plural(rounds.length, 'round');
  if (scores.length < 2) return count;
  const avg = `avg ${formatFixed(scores.reduce((a, v) => a + v, 0) / scores.length, 1)}`;
  // D2: like the average, the low is an 18-hole figure; a nine-hole 38 is not a month's low.
  return by === 'month' ? `${count}, ${avg}, low ${Math.min(...scores)}` : `${count}, ${avg}`;
}

/** The year is said, and drawn once the list reaches back past this one. */
function MonthName({ name, thisYear }: { name: string; thisYear: string }) {
  const at = name.lastIndexOf(' ');
  const year = name.slice(at);
  return (
    <>
      {name.slice(0, at)}
      {year.trim() === thisYear ? <span className="ch-sr-only">{year}</span> : year}
    </>
  );
}

/** The scored holes of a round about to be discarded, with its score so far; nothing when none is scored or they didn't load. */
function DiscardHoles({ round }: { round: ChUnfinishedRound }) {
  if (round.holesError || round.played.length === 0) return null;
  return (
    <div className="ch-rd-gone">
      <ol>
        {round.played.map((h) => (
          <li key={h.n}>
            <span className="ch-num">
              <span className="ch-sr-only">Hole </span>
              {holeLabel(h.n)}
            </span>
            <ScoreMark score={h.score} par={h.par} />
          </li>
        ))}
      </ol>
      <p className="ch-num">{round.toParThru == null ? `Through ${round.played.length}` : `${formatToPar(round.toParThru)} through ${round.played.length}`}</p>
    </div>
  );
}

/** How long the row you came back from takes to lose its mark (I-24; plan, section 7). */
const BACK_MARK_MS = 1100;

/** I-24: after Back, the row of the round that was open is tinted once and has the focus. A row that isn't drawn is left alone. */
function useBackMark(root: { current: HTMLElement | null }) {
  // React's development double run would find the note already taken.
  const taken = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (taken.current === undefined) taken.current = takeOpenedRound();
    const id = taken.current;
    if (!id || !chReturning()) return;
    const row = root.current?.querySelector<HTMLElement>(`.ch-rd-book [data-round-id="${CSS.escape(id)}"]`);
    if (!row) return;
    row.focus({ preventScroll: true });
    row.dataset.back = '';
    row.style.setProperty('--ch-rd-back', `${BACK_MARK_MS}ms`);
    // Drawn at full strength first, so there is a tint to fade (rounds.css); Reduce Motion holds it for the same time, then it is gone.
    void row.offsetHeight;
    row.dataset.back = 'going';
    // The page frame hands the focus to the arriving page's heading, in this same frame. The row takes it back, unless the player
    // has already moved on.
    const frame = requestAnimationFrame(() => {
      const at = document.activeElement;
      if (row.isConnected && (at === document.body || at?.matches('main h1'))) row.focus({ preventScroll: true });
    });
    const done = () => delete row.dataset.back;
    const timer = window.setTimeout(done, BACK_MARK_MS);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      done();
    };
  }, [root]);
}

/**
 * The last open round leaves the masthead once the server has deleted it (nothing is optimistic): its panel fades over the
 * fade beat, then what stood below it closes up over the base beat. Reduce Motion fades it and nothing slides; with
 * Animations off it is simply gone. The "Round discarded" toast is the haptic.
 */
function useLastRoundLeaves(root: { current: HTMLElement | null }) {
  const [left, setLeft] = useState<ChUnfinishedRound | null>(null);
  const was = useRef<{ foot: number; moves: Array<{ el: HTMLElement; at: DOMRect }> } | null>(null);
  const go = useCallback((r: ChUnfinishedRound) => {
    if (chMotionModeNow() !== 'off') setLeft(r);
  }, []);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return undefined;
    if (left) {
      const panel = el.querySelector<HTMLElement>('.ch-rf__panel');
      panel?.animate?.([{ opacity: 1 }, { opacity: 0 }], { duration: CH_DUR_MS.fade, easing: CH_EASE_IOS_CSS, fill: 'forwards' });
      const timer = window.setTimeout(() => {
        const moves = el.querySelectorAll<HTMLElement>('.ch-rf__lead, .ch-rf__figs, .ch-rf__chart, .ch-rf ~ *');
        const foot = el.querySelector('.ch-rf')?.getBoundingClientRect().bottom ?? 0;
        was.current = { foot, moves: Array.from(moves, (m) => ({ el: m, at: m.getBoundingClientRect() })) };
        setLeft(null);
      }, CH_DUR_MS.fade);
      return () => window.clearTimeout(timer);
    }
    const before = was.current;
    was.current = null;
    if (!before || chMotionModeNow() !== 'full') return undefined;
    const slide = (m: Element, x: number, y: number) => {
      if ((x || y) && typeof m.animate === 'function') m.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], { duration: CH_DUR_MS.base, easing: CH_EASE_IOS_CSS });
    };
    // On the phone the masthead's green runs on above it, so the green itself slides up with the list and its foot never leaves the
    // figures bare; what stands in it is carried back by the same way, so the title holds still.
    const head = el.querySelector<HTMLElement>('.ch-rf');
    const drop = head && el.classList.contains('is-phone') ? before.foot - head.getBoundingClientRect().bottom : 0;
    const places = before.moves.map(({ el: m, at }) => ({ m, at, now: m.getBoundingClientRect() }));
    if (head && drop) {
      slide(head, 0, drop);
      const top = head.querySelector('.ch-rf__top');
      if (top) slide(top, 0, -drop);
    }
    // On desktop the chart comes in from where the panel had pushed it, wider now: what would pass the card's edge is cut there.
    else head?.animate?.([{ overflow: 'clip' }, { overflow: 'clip' }], { duration: CH_DUR_MS.base });
    for (const { m, at, now } of places) if (m.isConnected) slide(m, at.left - now.left, at.top - now.top - (head?.contains(m) ? drop : 0));
    return undefined;
  }, [left, root]);
  return { left, go };
}

/** The season's bars, worked out inside the chart's own boundary, so a round it can't read costs the chart and not the page. */
function SeasonChart({ list, season, nothing, hasPanel, bestId }: { bestId?: string; list: readonly ChLibraryRound[]; season: ChRoundsLibrary['season']; nothing: boolean; hasPanel: boolean }) {
  const bars = useMemo(() => (season.rounds > 0 ? parBars(list, season, bestId) : []), [list, season, bestId]);
  return <ParChart bars={bars} avg={season.toPar} slots={nothing ? 18 : 9} className={nothing ? 'is-none' : hasPanel ? 'has-panel' : undefined} none={nothing ? undefined : 'no counted rounds yet'} />;
}

const ROW_KEYS: readonly ChPageKey[] = [{ label: 'Move between rounds', keys: ['Up', 'Down'] }];

/**
 * Rounds (P011) library, for the player (design A, Masthead, approved 31 Dec 2026): the round in progress and the season in
 * the green masthead, then one card with the other unfinished rounds and every posted round, by month or by course.
 */
export function RoundsLibrary({
  data: fresh,
  playerId,
  writes = LIVE_ROUNDS_WRITES,
  sharePorts = roundsPageSharePorts,
  readHoles = LIVE_READ_ROUND_HOLES,
}: {
  data: ChRoundsLibrary;
  playerId: string;
  writes?: ChRoundsWrites;
  sharePorts?: LiveSharePorts;
  /** Export's one read (F-02): the holes of the rounds it holds. */
  readHoles?: ChReadRoundHoles;
}) {
  const phone = useChPhone();
  const { refresh, refreshing } = useRefresh();
  usePageKeys('Rounds', phone ? null : ROW_KEYS);
  // Rule 2: a refresh that fails does not replace what the player was looking at with an error. The last library that landed in full
  // stays (`stale`) and says it may be out of date; a first load that fails, or another player's, is the error as it came.
  const { value: landed, stale } = useLastGood(playerId, fresh, libraryLanded);
  // The two reads beside the list fail on their own, so each keeps its own last good answer and neither holds a new round back.
  const { value: holes } = useLastGood(playerId, landed.extras?.holes, readLanded);
  const { value: events } = useLastGood(playerId, landed.extras?.events, readLanded);
  const data = useMemo(() => (landed.extras ? { ...landed, extras: { holes: holes ?? null, events: events ?? null } } : landed), [landed, holes, events]);
  // Rule 8: the search and the grouping come back with the page when the player returns from a round (the shell's session state, per
  // route and team), and so does the place in the list (RouteFrame restores the scroll on Back). A review opened from here notes it, so its
  // Back is a real Back (screens/rounds/return-state.ts).
  const [q, setQ] = useChSessionState('q', '');
  const [group, setGroup] = useChSessionState<Group>('group', 'month');
  // The cards come from the page's data, never copied into state once: a Try again that lands must show what it read. Only a discard
  // is local (the card leaves at once), and it is a list of ids to leave out, so a refreshed page is never overwritten.
  const [discarded, setDiscarded] = useState<ReadonlySet<string>>(() => new Set());
  const [asking, setAsking] = useState<ChUnfinishedRound | null>(null);
  const [moreOpen, setMoreOpen] = useChSessionState('more', false);
  const moreId = useId();

  const list = data.rounds.list;
  const unfinished = useMemo(() => data.unfinished.list.filter((r) => !discarded.has(r.id)), [data.unfinished.list, discarded]);
  const groups = useMemo(() => groupRounds(list, group, q), [list, group, q]);
  // The cards around the list read every round, whatever the search leaves.
  const byCourse = useMemo(() => groupRounds(list, 'course', ''), [list]);
  const story = useSeasonStory(data, byCourse);
  // Export takes the rounds the search leaves, newest first whatever the grouping (F-02).
  const shown = useMemo(() => {
    const ids = new Set(groups.flatMap((g) => g.rounds.map((r) => r.id)));
    return list.filter((r) => ids.has(r.id));
  }, [groups, list]);
  // The newest two months draw at first; older ones wait for "Show earlier rounds" (PMAC-02).
  const win = useRoundWindow<ChLibraryRound, (typeof groups)[number]>(groups, group === 'month');
  const newHref = roundsLinks.newRound();
  const season = data.season;
  // MO-3: a counted round new since this device's last view rises into its month, then the season's figures roll. The
  // counted rounds are the season's (18 holes, counted, not practice); a list that didn't load is not compared.
  const countedIds = useMemo(() => (data.rounds.error ? null : list.filter(inSeasonFigures).map((r) => r.id)), [data.rounds.error, list]);
  const risen = useNewCounted(playerId, countedIds);
  const rootRef = useRef<HTMLElement>(null);
  /** The first match the player can reach: a panel on its way out still stands in the page, inert. */
  const reach = (selector: string) => Array.from(rootRef.current?.querySelectorAll<HTMLElement>(selector) ?? []).find((el) => !el.closest('[inert]')) ?? null;
  const headRef = useRef<HTMLElement>(null);
  useCountedRise(rootRef, risen);
  useBackMark(rootRef);
  const { left, go: leave } = useLastRoundLeaves(rootRef);
  const seenKey = `rounds-season:${playerId}`;
  const rollDelay = risen.size > 0 ? COUNTED_ROLL_DELAY_MS : 0;

  // The round leaves on success wherever the call came from, the toast's Retry included.
  const discardRound = async (r: ChUnfinishedRound) => {
    const res = await writes.discard(r.id, playerId);
    if (normalise(res).success) {
      if (unfinished.length === 1 && unfinished[0]!.id === r.id) leave(r);
      setDiscarded((ids) => new Set(ids).add(r.id));
      setAsking((a) => (a?.id === r.id ? null : a));
    }
    return res;
  };
  const discard = usePopupSave(
    'rounds.discard',
    discardRound,
    (r: ChUnfinishedRound) => ({
      done: 'Round discarded',
      failed: `Couldn’t discard the round at ${r.course}`,
      hint: 'It is still saved. Try again, or continue it instead.',
      code: 'CH-11001',
      destructive: true,
    }),
    { open: !!asking },
  );
  // CH-11701: the question opens silent; the confirmed discard plays the warning as it lands (Article XX).
  const askDiscard = (r: ChUnfinishedRound) => setAsking(r);
  const confirmDiscard = async () => {
    if (asking) await discard.run(asking);
  };
  // The question keeps its words while its sheet leaves.
  const lastAsked = useRef<ChUnfinishedRound | null>(null);
  if (asking) lastAsked.current = asking;
  const asked = asking ?? lastAsked.current;
  // Right-click (desktop) on an unfinished round: what its row offers, Continue or Post and Discard, the same handlers.
  // A posted round opens its review or goes straight to its scorecard (#ch-rcard, P011); Shift+right-click keeps the browser's own menu (open in a new tab).
  // NA-1 (3 Dec 2026; as a sheet since the approved Rounds pictures, 31 Dec): on the phone a hold opens the same menu (touchHold: the
  // shared long press, the press tick as it opens, a scroll or a 10 px move cancels it, the tap it ends in is swallowed).
  // A posted round's menu stays Open round and Scorecard only: never Discard or Edit, it is the record the coach reads.
  const ctx = useContextMenu<ChUnfinishedRound>({
    touchHold: phone,
    anchored: false,
    label: (r) => `Actions for the round at ${r.course}`,
    title: (r) => r.course,
    items: (r) => {
      const href = roundsLinks.continueRound(r.id);
      return [
        ...(href ? [{ label: r.readyToSubmit ? 'Post round' : 'Continue', icon: ArrowRight, href }, { kind: 'separator' as const }] : []),
        { label: 'Discard round', icon: Trash2, danger: true, onSelect: () => askDiscard(r) },
      ];
    },
  });
  const postedCtx = useContextMenu<ChLibraryRound>({
    touchHold: phone,
    anchored: false,
    label: (r) => `Actions for the round at ${r.course}`,
    title: (r) => r.course,
    items: (r) => {
      const href = roundsLinks.review(r.id);
      if (!href) return [];
      const note = () => openingRound(r, href);
      return [
        { label: 'Open round', icon: ArrowRight, href, onSelect: note },
        { label: 'Scorecard', icon: ScrollText, href: `${href}#ch-rcard`, onSelect: note },
      ];
    },
  });

  // Empty copy only on a verified empty: both reads landed and nothing is held back (an unscored round is a round, just not a row).
  const unscored = data.rounds.error ? 0 : (data.rounds.unscored ?? 0);
  const nothing = !data.rounds.error && list.length === 0 && unscored === 0 && unfinished.length === 0 && !data.unfinished.error;
  const [current, ...more] = unfinished;
  // The share line (CH-16631) reads the round's level in the browser after the page is up, so it adds nothing to the page's reads.
  // A round on its way out keeps its sharing line until its panel has faded, so nothing under it jumps.
  const open = current ?? left;
  const sharing = useRoundSharing(open && open.type !== 'tournament' ? { roundId: open.id, type: open.type ?? 'practice', ports: sharePorts } : undefined);

  const opening = { href: (r: ChLibraryRound) => roundsLinks.review(r.id), onOpen: (r: ChLibraryRound) => openingRound(r, roundsLinks.review(r.id)), bind: postedCtx.bind };
  const told = story.low != null;
  // "All courses" turns the list to courses, clears a search that would hide some, and goes to it.
  const [toCourses, setToCourses] = useState(0);
  const showCourses = () => {
    setQ('');
    setGroup('course');
    setToCourses((n) => n + 1);
  };
  // Once the list stands by course: iPhone drops a scroll that is under way when the list under it changes height, and stops partway.
  useLayoutEffect(() => {
    if (!toCourses) return;
    const tools = reach('.ch-rd-tools');
    tools?.scrollIntoView({ block: 'start', behavior: 'instant' });
    Array.from(tools?.querySelectorAll<HTMLElement>('[role="radio"]') ?? [])
      .at(-1)
      ?.focus({ preventScroll: true });
  }, [toCourses]);
  // One round has no usual, no spread and nothing to compare: its plaque says it all.
  const many = story.recent != null;
  const partCards = many && (
    <SectionBoundary surface="rounds.parts" label="More about your rounds" code="CH-11203">
      <SeasonParts story={story} phone={phone} onAll={showCourses} onRetry={refresh} retrying={refreshing} />
    </SectionBoundary>
  );
  const hasPanel = !!current || data.unfinished.error;
  useEffect(() => {
    openRoundSeen.current = hasPanel;
    groupSeen.current = group;
    storySeen.current = many ? 'many' : told ? 'one' : 'none';
  }, [hasPanel, group, many, told]);
  const idle = !current && !data.unfinished.error;
  const listed = season.listed ?? season.rounds;
  const roll = (what: string, value: string | number) => <DigitRoll value={value} persistKey={`${seenKey}:${what}`} delay={rollDelay} />;
  const lead = data.rounds.error || nothing
    ? undefined
    : season.rounds > 0
      ? {
          value: formatFixed(season.avg, 1),
          // With a new round the changed digits under it roll, so the number is simply there. (The masthead takes it as words.)
          countTo: risen.size > 0 ? undefined : (season.avg ?? undefined),
          line: season.toPar == null ? 'a round' : <>{roll('to-par', formatToPar(season.toPar, 1))} a round</>,
          note:
            listed > season.rounds ? (
              <>
                {roll('counted', season.rounds)} of {listed} rounds {season.rounds === 1 ? 'counts' : 'count'} toward this
              </>
            ) : (
              <>
                {roll('counted', season.rounds)} counted {pluralWord(season.rounds, 'round')}
              </>
            ),
        }
      : {
          value: '',
          // "18-hole" never breaks at its hyphen: a plain hyphen in a no-wrap span, because the font has no U+2011 (A23).
          line: (
            <span className="ch-rd-first" data-ch-code="CH-11302">
              <b>
                Your season starts with your first <span className="ch-nowrap">18-hole</span> round
              </b>
              <span>Scoring average, best round, putts and greens fill in here from 18-hole rounds posted since August 1.</span>
            </span>
          ),
        };
  // One brass key at most: New round has it until a round is there to continue.
  const quietNew = !!current && !data.unfinished.error;
  const newVariant = quietNew ? 'secondary' : 'primary';
  const hasList = !data.rounds.error && list.length > 0;
  const byOptions = phone
    ? [
        { value: 'month' as const, label: 'Month' },
        { value: 'course' as const, label: 'Course' },
      ]
    : [
        { value: 'month' as const, label: 'By month' },
        { value: 'course' as const, label: 'By course' },
      ];

  return (
    <main ref={rootRef} className={'ch-rd ch-rd-lib' + (phone ? ' is-phone' : '')} aria-labelledby="ch-rd-title" aria-busy={refreshing || undefined}>
      {phone && <PhoneTop start heading={false} title={<RoundsBarTitle rest="Rounds" title="Rounds" head={headRef} />} />}
      {!phone && <DeskBar head={headRef} title="Rounds" figure={lead?.value || undefined} action={nothing || !newHref ? undefined : <NewRoundButton data-ctl="CTL-P011-248" variant={newVariant} href={newHref} />} />}
      <RoundsHead
        headRef={headRef}
        title="Rounds"
        titleId="ch-rd-title"
        code={idle && !nothing ? 'CH-11304' : undefined}
        sub={
          <>
            Since August 1
            {/* CH-11410: a refresh with the page on screen keeps it and says it is updating (a Try again is the usual cause). */}
            <span className="ch-rd-now" role="status" data-ch-code={refreshing ? 'CH-11410' : undefined}>
              {refreshing ? 'Updating…' : ''}
            </span>
          </>
        }
        actions={
          nothing || !newHref ? undefined : quietNew || data.unfinished.error ? (
            <NewRoundButton data-ctl="CTL-P011-050" variant={newVariant} href={newHref} />
          ) : (
            <NewRoundButton data-ctl="CTL-P011-089" variant={newVariant} href={newHref} />
          )
        }
        panel={
          open || data.unfinished.error ? (
            <SectionBoundary surface="rounds.unfinished" label="Your round in progress" code="CH-11203">
              <Swap swapKey={data.unfinished.error ? 'failed' : open!.id}>
                <UnfinishedCard
                  round={open}
                  error={data.unfinished.error}
                  todayIso={data.todayIso}
                  continueHref={open ? roundsLinks.continueRound(open.id) : null}
                  onRetry={refresh}
                  retrying={refreshing}
                  onDiscard={askDiscard}
                  menu={current ? ctx.bind(current) : undefined}
                  sharing={sharing.row}
                  leaving={!current && !!left}
                />
              </Swap>
            </SectionBoundary>
          ) : undefined
        }
        lead={lead}
        figures={!phone && lead && season.rounds > 0 ? seasonFigures(season, fairwayPct(story.counted)) : undefined}
        chart={
          data.rounds.error ? undefined : (
            <SectionBoundary surface="rounds.season" label="Season scoring" code="CH-11203">
              <SeasonChart list={list} season={season} nothing={nothing} hasPanel={!!open || data.unfinished.error} bestId={story.counted.length > 1 ? story.low?.round.id : undefined} />
            </SectionBoundary>
          )
        }
      />

      {stale && (
        <div className="ch-rd-stale">
          <InlineNotice code="CH-11213" title="Your rounds may be out of date" body="We couldn’t refresh them just now. This is what loaded last time." onRetry={refresh} retrying={refreshing} />
        </div>
      )}

      {nothing && (
        <div className="ch-br-empty">
          <EmptyState size="page" code="CH-11301" icon={Flag} title="No rounds yet" body="Track your first round shot by shot. Your scores, stats and every round you post show up here." action={newHref ? <NewRoundButton data-ctl="CTL-P011-051" variant="primary" href={newHref} /> : undefined} />
        </div>
      )}

      {(told || !!story.fault) && (
        <SectionBoundary surface="rounds.story" label="Your last rounds" code="CH-11203">
          <StoryFault story={story} />
          <div className="ch-rd-story" data-n={story.recent ? 2 : 1}>
            <RecentRounds story={story} open={opening} phone={phone} />
            {story.low && <SeasonLow low={story.low} open={opening} />}
          </div>
        </SectionBoundary>
      )}
      {/* On a desk they stand above the table; on the phone the rounds come first. */}
      {!phone && partCards}

      {(more.length > 0 || hasList) && (
        <div className="ch-rd-list" data-by={group}>
          {more.length > 0 && (
            <section className="ch-rd-more" aria-labelledby={`${moreId}-h`} data-open={moreOpen || undefined}>
              <h2 id={`${moreId}-h`}>
                <button data-ctl="CTL-P011-249" type="button" className="ch-rd-more__k" aria-expanded={moreOpen} aria-controls={moreId} onClick={() => setMoreOpen(!moreOpen)}>
                  {more.length} more unfinished {pluralWord(more.length, 'round')}
                  <Icon icon={ChevronDown} size={20} />
                </button>
              </h2>
              <Opens open={moreOpen} id={moreId} keep className="ch-rd-more__in">
                <ul>
                  {/* A discarded round leaves in place (ui/ListPresence, Lane 4's remove), and the rounds below close the gap. */}
                  <ListPresence>
                    {more.map((r) => {
                      const href = roundsLinks.continueRound(r.id);
                      const body = (
                        <>
                          <span className="ch-rd-more__c">
                            <b>{r.course}</b>
                            <em className="ch-num">
                              {shortDay(r.date)}, {r.holesError ? 'scores didn’t load' : r.played.length ? `through ${r.played.length}` : 'not started'}
                              {r.submitUnchecked ? ', couldn’t check if posted' : r.sameDayPosted ? ', already posted a round here that day' : ''}
                            </em>
                          </span>
                          {/* The desk keeps its trash key; the phone's is the swipe (NA-2). */}
                          {!phone && (
                            <Tooltip>
                              <button data-ctl="CTL-P011-052" type="button" className="ch-rd-more__discard" onClick={() => askDiscard(r)} aria-label={`Discard the round at ${r.course}`}>
                                <Icon icon={Trash2} size={16} />
                              </button>
                            </Tooltip>
                          )}
                          {href && (
                            <Link data-ctl="CTL-P011-053" prefetch={false} href={href} className="ch-rd-more__go">
                              {r.readyToSubmit ? 'Post' : 'Continue'} <span className="ch-sr-only">the round at {r.course}</span>
                            </Link>
                          )}
                        </>
                      );
                      if (!phone) {
                        return (
                          <PresenceRow as="li" key={r.id} {...ctx.bind(r)}>
                            {body}
                          </PresenceRow>
                        );
                      }
                      // NA-2 (owner pick, 3 Dec 2026): on the phone an unfinished round swipes left to Discard instead of
                      // carrying a trash key beside Continue. The swipe never deletes: a full swipe or a tap on the red
                      // action asks the same "Discard this round?" (the release and the question are silent; the confirmed
                      // discard plays the warning as it lands, haptics v2). A posted round never swipes. The same Discard is in the hold
                      // menu (NA-1), and VoiceOver and a keyboard reach it through the row's Actions button (shown when
                      // focused), because a swipe is never the only way.
                      return (
                        <SwipeRow as="li" key={r.id} className="ch-rd-more__swipe" onClaim={ctx.cancelHold} trailing={{ label: 'Discard', icon: Trash2, tone: 'danger', run: () => setAsking(r) }}>
                          <div className="ch-rd-more__row" {...ctx.bind(r)}>
                            {body}
                            <span className="ch-sr-only ch-sr-only--focusable">
                              <button data-ctl="CTL-P011-177" type="button" onClick={() => ctx.openSheet(r)}>
                                Actions for the round at {r.course}
                              </button>
                            </span>
                          </div>
                        </SwipeRow>
                      );
                    })}
                  </ListPresence>
                </ul>
              </Opens>
            </section>
          )}

          {hasList && (
            <SectionBoundary surface="rounds.book" label="Your rounds" code="CH-11203">
              {/* B11: on desktop, Up and Down walk the rounds that open (their links), Home and End go to the ends; one Tab stop. */}
              {!phone && <RovingRows selector=".ch-rd-book a.ch-rd-sc" within=".ch-rd" />}
              <div className="ch-rd-tools">
                <SearchField value={q} onChange={setQ} placeholder={phone ? 'Search' : 'Search course'} label="Search rounds by course" />
                <div className="ch-rd-tools__r ch-br-seg">
                  <Segmented redraws label="Group rounds" size="md" value={group} onChange={setGroup} options={byOptions} />
                  {shown.length > 0 && <ExportRounds rounds={shown} team={false} name={['rounds']} read={readHoles} icon={phone} look="key" />}
                </div>
              </div>
              {groups.length === 0 ? (
                <EmptyState
                  code="CH-11303"
                  kind="filtered"
                  title={`No rounds at “${q.trim()}”`}
                  body="Check the spelling, or search part of the course name."
                  action={
                    <Button data-ctl="CTL-P011-250" variant="secondary" onClick={() => {
                      setQ('');
                      // The key goes with the message, so the field it cleared has the focus.
                      reach('.ch-rd-tools input')?.focus({ preventScroll: true });
                    }}>
                      Clear search
                    </Button>
                  }
                />
              ) : (
                <>
                  <RoundsTableHead by={group} />
                  <Swap swapKey={group} kind="slide" dir={group === 'course' ? 1 : -1}>
                    {win.shown.map(({ group: g, rows }) => (
                      <section key={g.href ?? g.key} className="ch-rd-grp" aria-label={g.key} style={{ '--ch-rd-n': rows.length } as CSSProperties}>
                        <div className="ch-rd-grp__band">
                          <GroupHead data-ctl="CTL-P011-054" href={g.href ?? null}>
                            <h2>{group === 'month' ? <MonthName name={g.key} thisYear={data.todayIso.slice(0, 4)} /> : g.key}</h2>
                            {group === 'month' && <MonthSpark rounds={g.rounds} />}
                            <span className="ch-rd-grp__sum ch-num">{groupLine(g.rounds, group)}</span>
                          </GroupHead>
                        </div>
                        <div className="ch-rd-book">
                          {rows.map((r) => (
                            <RoundRow data-ctl="CTL-P011-055" season key={r.id} r={r} event={data.extras?.events?.[r.id]} mark={many && r.id === story.low?.round.id ? <LowMark /> : undefined} href={roundsLinks.review(r.id)} onOpen={() => openingRound(r, roundsLinks.review(r.id))} bind={postedCtx.bind(r)} />
                          ))}
                        </div>
                      </section>
                    ))}
                  </Swap>
                </>
              )}
              {groups.length > 0 && <ShowEarlier className="ch-rd-earlier-more" hidden={win.hidden} onMore={win.more} />}
            </SectionBoundary>
          )}
        </div>
      )}

      {phone && partCards}

      {data.rounds.error && <EmptyState size="page" tone="danger" code="CH-11201" title="Your rounds didn’t load" body="Nothing is lost. Your posted rounds are still saved; try again." />}

      {/* CH-11315: a posted round with no score at all can't be a row; it is said, not left out silently. */}
      {unscored > 0 && (
        <p className="ch-rd-unscored" data-ch-code="CH-11315">
          {unscored === 1 ? '1 posted round has no score recorded, so it isn’t listed here.' : `${unscored} posted rounds have no score recorded, so they aren’t listed here.`}
        </p>
      )}

      {ctx.menu}
      {postedCtx.menu}
      <Modal
        open={!!asking}
        onClose={() => setAsking(null)}
        head="large"
        width={440}
        role="alertdialog"
        initialFocus="[data-ctl='CTL-P011-056']"
        busy={discard.pending}
        code="CH-11501"
        className="ch-rd-ask"
        // The round's own key goes with it: the next round's, or New round.
        fallbackFocus={() => reach('.ch-rd-unf__top button') ?? reach('.ch-rf__acts a')}
        title="Discard this round?"
        description={asked ? `Every shot from ${asked.course} on ${shortDay(asked.date)} is deleted. This can’t be undone.` : undefined}
        footer={
          <>
            <SaveFailed failure={discard.failure} />
            <Button data-ctl="CTL-P011-056" variant="secondary" disabled={discard.pending} onClick={() => setAsking(null)}>
              Keep it
            </Button>
            {/* The warning plays as the destructive write lands (useAction destructive): the yes is silent, the failure answers. */}
            <Button data-ctl="CTL-P011-057" variant="danger" busy={discard.pending} feel={null} onClick={() => void confirmDiscard()}>
              {discard.pending ? 'Discarding…' : 'Discard round'}
            </Button>
          </>
        }
      >
        {asked && <DiscardHoles round={asked} />}
      </Modal>
      {sharing.sheet}
    </main>
  );
}
