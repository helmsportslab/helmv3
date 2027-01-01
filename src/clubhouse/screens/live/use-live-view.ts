'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { groupLanes, momentsFrom, sortLanes, type LiveEventRow, type LiveGroups, type LiveLane, type LiveMoment, type LiveRoundType, type LiveSnapshot, type LiveSort } from '../../live/model';
import { laneMatchesScope, narrowingOf, type LiveNarrowing, type LiveScope } from '../../live/scope';
import { useLiveRounds, type UseLiveRounds } from '../../live/use-live-rounds';
import { useFlipRows } from '../../lib/use-flip-rows';
import { useChReducedMotion } from '../../lib/reduced-motion';
import { useChClock } from '../../lib/use-clock';
import { useChPhone } from '../../lib/use-phone';
import { useNow } from '../../lib/use-now';

/**
 * The state both live views share (phone and desktop): the feed, the filter, the sort (remembered per device), which
 * lane is open, and the hold that keeps an update from landing under the pointer or the finger (5L.8.3).
 */

const SORT_KEY = 'ch.live.sort';
const ANNOUNCE_KEY = 'ch.live.announce';
const SORTS: readonly LiveSort[] = ['to_par', 'thru', 'name', 'tee'];

function readStore(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    // No storage (private mode, blocked): the default view.
    return null;
  }
}
function writeStore(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // No storage (private mode, blocked): the choice holds for this visit only.
  }
}

/** The desktop panel gives way to a sheet below this viewport width (4.3). */
export const PANEL_MIN_PX = 1080;
/** The room the split itself needs: the lanes' 560 px floor, the 360 px panel and the 24 px gap between them. */
export const SPLIT_MIN_PX = 944;
const NARROW_QUERY = `(max-width: ${PANEL_MIN_PX - 1}px)`;

function useViewportNarrow(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(NARROW_QUERY);
      m.addEventListener('change', cb);
      return () => m.removeEventListener('change', cb);
    },
    () => window.matchMedia(NARROW_QUERY).matches,
    () => false,
  );
}

/**
 * Whether the panel is a sheet: below 1080 px of viewport, or whenever the desk's own content width (measured by the
 * desk, null until it is) is under what the split needs. A wide window with the sidebar open can leave the split less
 * room than it needs, so the room the desk has decides, not only the viewport.
 */
export function useNarrow(deskWidth: number | null = null): boolean {
  const viewport = useViewportNarrow();
  return viewport || (deskWidth != null && deskWidth < SPLIT_MIN_PX);
}

export interface LiveViewState {
  live: UseLiveRounds;
  /** The feed failed and nothing is held from before: say so (CH-16604) rather than "nobody on course" (F-0012). */
  failed: boolean;
  now: number | null;
  hours: '12' | '24';
  reduced: boolean;
  filter: 'all' | LiveRoundType;
  setFilter: (f: 'all' | LiveRoundType) => void;
  /** The filter segments that have lanes; the filter is hidden when this has fewer than two. */
  types: LiveRoundType[];
  sort: LiveSort;
  setSort: (s: LiveSort) => void;
  announce: boolean;
  setAnnounce: (v: boolean) => void;
  groups: LiveGroups;
  /** Players the groups list. */
  total: number;
  /** Tournaments being played, which have their own live pages (CH-16685). None while the page shows one player or qualifier. */
  events: readonly LiveEventRow[];
  /** What the link narrowed the page to, and its name when it has one; null on the whole page. */
  narrowed: { to: LiveNarrowing; name: string | null } | null;
  everyone: LiveLane[];
  /** Every lane the groups draw, whichever group it is in: what the widgets beside the board read. */
  listed: LiveLane[];
  /** The names of the qualifiers being played, by id, as the page read them. */
  qualifierNames: Record<string, string>;
  selectedId: string | null;
  selected: LiveLane | null;
  /** The news the open round shows: what is on screen, and what a held update brings to it. */
  moments: readonly LiveMoment[];
  select: (id: string | null) => void;
  /** Opens a round from a card that gives up its place to it: the pointer that held the list is over nothing now. */
  openFromCard: (id: string) => void;
  /** A pop-up over the list (a hole's scores) holds updates while it is open, as the round's sheet does. */
  setPopup: (open: boolean) => void;
  /** Whether the desk draws the panel as a sheet: one value for the layout and the hold, so they never disagree. */
  narrow: boolean;
  /** The desk reports its own content width here (null when it is not laid out); the phone never does. */
  setDeskWidth: (width: number | null) => void;
  /** The list's container, whose rows slide when the sort changes. */
  listRef: React.RefObject<HTMLDivElement | null>;
  /** Handlers for the list's container: the pointer and scrolling hold updates back. */
  holdProps: { onPointerEnter: (e: React.PointerEvent) => void; onPointerLeave: () => void; onScrollCapture: () => void };
}

/** The round a `?player=` link opens, from the ones the list draws: the one being played, else one waiting to be posted, else the last to end. */
function linkedRound(lanes: readonly LiveLane[], playerId: string | undefined, now: number): string | null {
  if (!playerId) return null;
  const g = groupLanes(lanes.filter((l) => l.playerId === playerId), now);
  const out = [...g.onCourse, ...g.quiet];
  const ended = [...g.finished].sort((a, b) => (b.endedAt ?? b.heardAt).localeCompare(a.endedAt ?? a.heardAt));
  return (out.find((l) => l.phase === 'on_course') ?? out[0] ?? ended[0])?.roundId ?? null;
}

const NO_NAMES: Record<string, string> = {};

export function useLiveView(initial: LiveSnapshot, scope?: LiveScope, frozen = false, frozenNow?: number, qualifierNames: Record<string, string> = NO_NAMES): LiveViewState {
  const [filter, setFilter] = useState<'all' | LiveRoundType>('all');
  const [sort, setSortState] = useState<LiveSort>('to_par');
  const [announce, setAnnounceState] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(() => linkedRound(initial.lanes, scope?.playerId, frozenNow ?? Date.now()));
  const [pointer, setPointer] = useState(false);
  const [scrolling, setScrolling] = useState(false);
  const [popup, setPopup] = useState(false);
  const scrollTimer = useRef<number | undefined>(undefined);
  // A sheet over the list holds updates back; the desktop panel beside it does not. The desk sets its width here, so a
  // wide window with the sidebar open, where the desk draws the sheet, holds updates too.
  const [deskWidth, setDeskWidth] = useState<number | null>(null);
  const phoneSheet = useChPhone();
  const narrow = useNarrow(deskWidth);
  const sheet = phoneSheet || narrow;
  const live = useLiveRounds({ initial, role: 'coach', scope, hold: pointer || scrolling || popup || (sheet && selectedId != null), frozen });
  const ticking = useNow();
  const now = frozenNow ?? ticking?.getTime() ?? null;
  const hours = useChClock();
  const reduced = useChReducedMotion();

  // The address can change under an open page (another player's link, or Show everyone): the open round follows it.
  const linked = useRef(scope?.playerId);
  useEffect(() => {
    if (linked.current === scope?.playerId) return;
    linked.current = scope?.playerId;
    setSelectedId(linkedRound(initial.lanes, scope?.playerId, frozenNow ?? Date.now()));
  }, [initial.lanes, scope?.playerId, frozenNow]);

  // The remembered choices are read after mount, so the server's paint and the first client paint agree.
  useEffect(() => {
    const s = readStore(SORT_KEY);
    if (s && (SORTS as readonly string[]).includes(s)) setSortState(s as LiveSort);
    if (readStore(ANNOUNCE_KEY) === 'off') setAnnounceState(false);
  }, []);
  // A chosen sort slides the players to their new places, as Roster and Team stats do. A new score never moves a row on its
  // own: it only takes its new place, marked by the wash on its figure.
  const listRef = useRef<HTMLDivElement>(null);
  const captureRows = useFlipRows(listRef, sort);
  const setSort = useCallback(
    (s: LiveSort) => {
      captureRows();
      setSortState(s);
      writeStore(SORT_KEY, s);
    },
    [captureRows],
  );
  const setAnnounce = useCallback((v: boolean) => {
    setAnnounceState(v);
    writeStore(ANNOUNCE_KEY, v ? 'on' : 'off');
  }, []);
  useEffect(() => () => window.clearTimeout(scrollTimer.current), []);

  const scoped = useMemo(() => (scope ? live.lanes.filter((l) => laneMatchesScope(l, scope)) : live.lanes), [live.lanes, scope]);
  const types = useMemo(() => (['qualifier', 'practice', 'tournament'] as const).filter((t) => scoped.some((l) => l.roundType === t)), [scoped]);
  const effective = filter !== 'all' && !types.includes(filter) ? 'all' : filter;
  const filtered = useMemo(() => (effective === 'all' ? scoped : scoped.filter((l) => l.roundType === effective)), [scoped, effective]);
  const groups = useMemo(() => groupLanes(filtered, now ?? Date.now(), sort), [filtered, now, sort]);
  // The list holds still under an open sheet; the round in the sheet doesn't. It reads the update that is waiting, and says
  // the news in it, so following a player never freezes.
  const listed = useMemo(() => scoped.find((l) => l.roundId === selectedId) ?? null, [scoped, selectedId]);
  // A round that has left the list is not open any more; kept, it would go on holding the list's updates back.
  useEffect(() => {
    if (selectedId && !listed) setSelectedId(null);
  }, [selectedId, listed]);
  const waiting = live.waiting;
  const selected = useMemo(() => (listed && waiting?.lanes.find((l) => l.roundId === listed.roundId)) || listed, [listed, waiting]);
  const moments = useMemo(() => {
    if (!listed || !selected || selected === listed || !waiting) return live.moments;
    const known = new Set(live.moments.map((m) => m.id));
    return [...momentsFrom(listed, selected, waiting.fetchedAt).filter((m) => !known.has(m.id)), ...live.moments];
  }, [listed, selected, waiting, live.moments]);

  const to = narrowingOf(scope);
  const narrowed = useMemo(() => (to ? { to, name: to === 'type' ? (scope?.type ?? null) : (scope?.label ?? null) } : null), [to, scope?.type, scope?.label]);
  // An event's own page is not one of the player's or the qualifier's rounds; a tournament filter keeps it, the others don't.
  const wantsEvents = (effective === 'all' || effective === 'tournament') && (!to || (to === 'type' && scope?.type === 'tournament'));

  return {
    live,
    failed: !!live.snapshot.error && live.lanes.length === 0,
    now,
    hours,
    reduced,
    filter: effective,
    setFilter,
    types,
    sort,
    setSort,
    announce,
    setAnnounce,
    groups,
    total: groups.onCourse.length + groups.finished.length + groups.quiet.length,
    events: wantsEvents ? live.snapshot.events : [],
    narrowed,
    // Everyone the list draws who still has a hole to play: a lane the list has dropped (four hours without a word) isn't out.
    everyone: sortLanes([...groups.onCourse, ...groups.quiet], 'to_par'),
    qualifierNames,
    listed: [...groups.onCourse, ...groups.quiet, ...groups.finished],
    selectedId,
    selected,
    moments,
    select: setSelectedId,
    openFromCard: (id) => {
      setPointer(false);
      setSelectedId(id);
    },
    setPopup,
    narrow,
    setDeskWidth,
    listRef,
    holdProps: {
      // A mouse resting on the list holds updates back; a finger does not (it scrolls instead, below).
      onPointerEnter: (e) => setPointer(e.pointerType === 'mouse'),
      onPointerLeave: () => setPointer(false),
      onScrollCapture: () => {
        setScrolling(true);
        window.clearTimeout(scrollTimer.current);
        scrollTimer.current = window.setTimeout(() => setScrolling(false), 400);
      },
    },
  };
}
