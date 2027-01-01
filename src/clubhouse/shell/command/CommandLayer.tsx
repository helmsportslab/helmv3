'use client';

import { useRouter } from 'next/navigation';
import { isNativeApp } from '@/lib/utils/capacitor';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ComponentProps } from 'react';
import { chLater, useChLater } from '../../lib/later';
import { useToast } from '../../ui/Toast';
import { chTrail } from '../../lib/track';
import { CH_SETTINGS_ITEM, type ChRole } from '../nav';
import type { ChPaletteEvent, ChPerson, ChRecent } from './commands';
import { getPlayerFigures } from '../../data/palette-figures';
import { getPaletteEvents, getPalettePeople } from '../../data/palette-people';
import { clearPeople, seedPeople, setPeopleScope, usePeople } from './people';
import { isRealUpNext } from '../menu-data';
import { useSectionMenu } from '../section-menu-state';
import { CH_PALETTE_EVENT, useCommandDesktop, useSearchPlace } from './palette-open';
import type { ChPeopleState, GlassSearch } from './GlassSearch';
import { readOneKey } from './one-key';
import { notePlayer, noteVisit, readPlayers, readRecent } from './recent';
import type { ShortcutsSheet } from './ShortcutsSheet';
import { interpretKey, isApple, isInOverlay, isTypingTarget, itemForDigit, itemForLetter, modalOpen, navLetters, pageSearchField, SEQUENCE_WINDOW_MS, type ChKeyOutcome } from './shortcuts';

/**
 * The search and the desktop's keys, mounted once in the frame: Cmd or Ctrl K opens the command palette, and so do the
 * top bar's search on every screen and the phone's section menu (palette-open.ts, SET-C32). On the desktop G then a letter (or, in the app, Cmd or Ctrl and 1 to 9, in sidebar order) goes to a
 * section, `/` focuses the page's search field and `?` shows the shortcuts. No key is listened for on a phone or a tablet.
 *
 * It also remembers the sections the person has been in and the players a coach opened (recent.ts) and hands the roster a place to publish
 * the players it has already loaded (people.ts), which it empties when it unmounts (sign-out, the idle timeout). Its keys never fire while typing in a field or inside a dialog, a
 * menu or a list (shortcuts.ts), and its bare keys (G, `/`, `?`) not at all when one-key shortcuts are off on this device
 * (one-key.ts, WCAG 2.1.4). The sidebar's Cmd or Ctrl \ keeps its own handler; a page's letters go through usePageKeys
 * (page-keys.ts), which follows the same guard and the same desk gate.
 */
const NO_EVENTS: readonly ChPaletteEvent[] = [];

/** The search and the shortcuts list are fetched apart from the page (lib/later.ts): this layer only listens for their keys. */
export const glassSearch = chLater<ComponentProps<typeof GlassSearch>>('search', () => import('./GlassSearch').then((mod) => mod.GlassSearch));
export const shortcutsSheet = chLater<ComponentProps<typeof ShortcutsSheet>>('shortcuts', () => import('./ShortcutsSheet').then((mod) => mod.ShortcutsSheet));

export function CommandLayer({
  role,
  pathname,
  search = '',
  userId,
  teamId,
  loadPeople = getPalettePeople,
  loadEvents = getPaletteEvents,
  loadFigures = getPlayerFigures,
}: {
  role: ChRole;
  pathname: string;
  /** The address's query: `?player=` names the player a coach has open. */
  search?: string;
  userId: string;
  teamId: string | null;
  /**
   * A coach's players, names and ids (decision 16), read when the palette first opens rather than with the page, so
   * they stay in memory (people.ts) and never ride a cached page or a phone's payload. Injected in tests.
   */
  loadPeople?: () => Promise<readonly ChPerson[] | null>;
  /** A coach's tournaments and qualifiers by name, read with the players (coach audit 13 Nov 2026, §2). Injected in tests. */
  loadEvents?: () => Promise<readonly ChPaletteEvent[] | null>;
  /** One player's scoring, read when they are the top hit. Injected in tests. */
  loadFigures?: typeof getPlayerFigures;
}) {
  const router = useRouter();
  const desktop = useCommandDesktop();
  const place = useSearchPlace();
  const menu = useSectionMenu();
  const people = usePeople();
  const [palette, setPalette] = useState(false);
  const [opens, setOpens] = useState(0);
  const [help, setHelp] = useState(false);
  // Held after the first opening, so a dialog closing keeps its exit; never drawn before it is first used.
  const [used, setUsed] = useState({ palette: false, help: false });
  const [recent, setRecent] = useState<ChRecent[]>([]);
  const [players, setPlayers] = useState<readonly string[]>([]);
  const armed = useRef<number | null>(null);
  // G is waiting for its letter: the sections it can reach are shown for as long as it waits.
  const [waiting, setWaiting] = useState(false);
  const waitTimer = useRef<number | undefined>(undefined);
  const live = useRef({ palette, help, role, router });
  live.current = { palette, help, role, router };

  // A layout effect: every layout effect runs before any passive one, so a team switch empties the old team's names before the
  // page (the Roster) publishes the new team's in its own effect, never after it. The scope is the person and the team, so a
  // different account on the same browser never inherits the last one's list.
  const peopleScope = `${userId}:${teamId ?? ''}`;
  const seededFor = useRef<string | null>(null);
  // Whether the coach's names are on their way (the palette's quiet loading line) or didn't come.
  const [peopleState, setPeopleState] = useState<ChPeopleState>('idle');
  useLayoutEffect(() => {
    setPeopleScope(peopleScope);
    seededFor.current = null;
    setPeopleState('idle');
  }, [peopleScope]);
  // Leaving the signed-in frame drops the names, and any reply still on its way. Sign-out ends in a page load, which
  // empties memory anyway; the idle timeout's sign-out (useSessionActivity) goes to login as a client navigation, which
  // would otherwise keep the list in memory until the next sign-in.
  useEffect(
    () => () => {
      seededFor.current = null;
      clearPeople();
    },
    [],
  );
  // The coach's names are read once per scope, when the palette first opens (decision 16); a page's own list still takes
  // precedence (people.ts). A reply for a scope that has since changed is dropped. Only a coach's are ever read.
  const seedOnOpen = useCallback(() => {
    if (role !== 'coach' || seededFor.current === peopleScope) return;
    seededFor.current = peopleScope;
    const forScope = peopleScope;
    setPeopleState('loading');
    // No list (null) or a throw: the next opening asks again.
    const failed = () => {
      if (seededFor.current !== forScope) return;
      seededFor.current = null;
      setPeopleState('failed');
    };
    void loadPeople()
      .then((list) => {
        if (seededFor.current !== forScope) return;
        if (!list) return failed();
        seedPeople(list);
        setPeopleState('ready');
      })
      .catch(failed);
  }, [role, peopleScope, loadPeople]);
  // The team's tournaments and qualifiers, held for the scope they were read for: another team's are never searched. Read
  // once per scope when the palette opens; one that didn't come is asked for at the next opening.
  const [events, setEvents] = useState<{ scope: string; list: readonly ChPaletteEvent[] }>({ scope: '', list: [] });
  const eventsFor = useRef<string | null>(null);
  const [eventsState, setEventsState] = useState<ChPeopleState>('idle');
  const seedEventsOnOpen = useCallback(() => {
    if (role !== 'coach' || eventsFor.current === peopleScope) return;
    eventsFor.current = peopleScope;
    const forScope = peopleScope;
    setEventsState('loading');
    const failed = () => {
      if (eventsFor.current !== forScope) return;
      eventsFor.current = null;
      setEventsState('failed');
    };
    void Promise.resolve()
      .then(loadEvents)
      .then((list) => {
        if (eventsFor.current !== forScope) return;
        if (!list) return failed();
        setEvents({ scope: forScope, list });
        setEventsState('ready');
      })
      .catch(failed);
  }, [role, peopleScope, loadEvents]);
  const teamEvents = events.scope === peopleScope ? events.list : NO_EVENTS;
  useEffect(() => {
    setRecent(noteVisit(userId, role, pathname));
  }, [userId, role, pathname]);
  useEffect(() => {
    notePlayer(peopleScope, role, pathname, search);
  }, [peopleScope, role, pathname, search]);

  const { warm } = menu;
  const openPalette = useCallback(() => {
    // The latest list, read when it opens: a section visited since is already in it.
    setRecent(readRecent(userId));
    setPlayers(readPlayers(peopleScope));
    // The next event is the section menu's own read, asked for again only when its copy is old.
    warm();
    setOpens((n) => n + 1);
    setUsed((u) => ({ ...u, palette: true }));
    setPalette(true);
    seedOnOpen();
    seedEventsOnOpen();
    chTrail('command palette open');
  }, [userId, peopleScope, warm, seedOnOpen, seedEventsOnOpen]);

  useEffect(() => {
    if (!desktop) return;
    const onKey = (e: KeyboardEvent) => {
      const chord = (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k';
      // Cmd K again closes the palette (it is the one dialog the chord works over).
      if (chord && live.current.palette) {
        e.preventDefault();
        setPalette(false);
        return;
      }
      // One glass overlay at a time (top bar part D): Cmd K in the glass Bell closes it (Bell.tsx) and opens the search,
      // so for the chord the Bell's panel is not an overlay that swallows it.
      const fromGlassBell = chord && e.target instanceof Element && !!e.target.closest('.ch-gl-bell');
      const result = interpretKey(
        e,
        { typing: isTypingTarget(e.target), overlay: (isInOverlay(e.target) && !fromGlassBell) || modalOpen(document), digits: isNativeApp(), letters: readOneKey() },
        armed.current,
        performance.now(),
      );
      armed.current = result.armedAt;
      window.clearTimeout(waitTimer.current);
      if (result.outcome.kind === 'arm') {
        setWaiting(true);
        waitTimer.current = window.setTimeout(() => setWaiting(false), SEQUENCE_WINDOW_MS);
      } else {
        setWaiting(false);
      }
      act(result.outcome, e);
    };
    const act = (o: ChKeyOutcome, e: KeyboardEvent) => {
      switch (o.kind) {
        case 'palette':
          e.preventDefault();
          openPalette();
          break;
        case 'settings':
          e.preventDefault();
          chTrail('command settings (keyboard)');
          live.current.router.push(CH_SETTINGS_ITEM.href, { scroll: false });
          break;
        case 'help':
          e.preventDefault();
          setUsed((u) => ({ ...u, help: true }));
          setHelp(true);
          break;
        case 'search': {
          const field = pageSearchField(document.getElementById('ch-canvas') ?? document);
          if (!field) break;
          e.preventDefault();
          field.focus();
          field.select();
          break;
        }
        case 'section': {
          // Cmd or Ctrl and a digit: the sidebar's sections in order (owner, decision 13).
          const item = itemForDigit(live.current.role, o.digit);
          if (!item) break;
          e.preventDefault();
          // A jump is navigation, so it is silent (D-70, A14).
          chTrail('command section (keyboard)', { to: item.id });
          live.current.router.push(item.href, { scroll: false });
          break;
        }
        case 'go': {
          const item = itemForLetter(live.current.role, o.letter);
          if (!item) break;
          e.preventDefault();
          // A jump is navigation, so it is silent (D-70, A14).
          chTrail('command go (keyboard)', { to: item.id });
          live.current.router.push(item.href, { scroll: false });
          break;
        }
        default:
          break;
      }
    };
    // Capture, so the layer sees a key before a page's own handler and a jump it takes is marked used (defaultPrevented): Calendar
    // binds a bare T (today) and skips a key already used, so G then T leaves it alone rather than doing both.
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [desktop, openPalette]);
  // A press on Search (the top bar, the phone's section menu) opens the same palette on any screen; a second press while
  // it is up changes nothing.
  useEffect(() => {
    if (!place) return;
    const onOpen = () => {
      if (!live.current.palette) openPalette();
    };
    window.addEventListener(CH_PALETTE_EVENT, onOpen);
    return () => window.removeEventListener(CH_PALETTE_EVENT, onOpen);
  }, [place, openPalette]);
  useEffect(() => () => window.clearTimeout(waitTimer.current), []);

  // Every screen but a player's phone has a way to open it, so there it is fetched ahead too.
  const hasSearch = place !== null && (place !== 'sheet' || role === 'coach');
  const { Part: Search, failed: noSearch } = useChLater(glassSearch, palette, hasSearch);
  const { Part: Shortcuts, failed: noShortcuts } = useChLater(shortcutsSheet, help, desktop);
  // Asked for and it couldn't be fetched: say so and stand down, so the next press asks again. Read as it is now, not as it was
  // drawn: the press that asks again draws once with the last failure still showing, and must not close what it opens.
  const toast = useToast();
  useEffect(() => {
    if (!palette || !noSearch || !glassSearch.state().failed) return;
    setPalette(false);
    toast({ tone: 'error', title: 'Search didn’t open', body: 'Try again.', code: 'CH-1201' });
  }, [palette, noSearch, toast]);
  useEffect(() => {
    if (!help || !noShortcuts || !shortcutsSheet.state().failed) return;
    setHelp(false);
    toast({ tone: 'error', title: 'Shortcuts didn’t open', body: 'Try again.', code: 'CH-1201' });
  }, [help, noShortcuts, toast]);

  if (!place) return null;
  const upNext = menu.model?.upNext;
  const apple = isApple(typeof navigator === 'undefined' ? undefined : navigator);
  return (
    <>
      {desktop && waiting && <GoHint role={role} />}
      {/* The glass search (top bar package part C): the palette, drawn over the blurred app. */}
      {used.palette && Search && (
        <Search
          open={palette}
          onClose={() => setPalette(false)}
          place={place}
          role={role}
          pathname={pathname}
          people={people}
          peopleState={peopleState}
          eventsState={eventsState}
          // Each asks only for what isn't here: a list that came is kept.
          onRetry={() => {
            seedOnOpen();
            seedEventsOnOpen();
          }}
          events={teamEvents}
          recent={recent}
          recentPlayers={players}
          nextEvent={upNext && isRealUpNext(upNext) ? upNext : null}
          figures={menu.model?.tiles}
          loadFigures={role === 'coach' ? loadFigures : undefined}
          scope={peopleScope}
          keyword={opens}
        />
      )}
      {desktop && used.help && Shortcuts && <Shortcuts open={help} onClose={() => setHelp(false)} role={role} apple={apple} />}
    </>
  );
}

/** After G: the letters and where they go, for the second the sequence waits. Decorative: the shortcuts sheet is the record. */
function GoHint({ role }: { role: ChRole }) {
  return (
    <div className="ch-popover ch-cmd-hint" aria-hidden="true">
      <span className="ch-cmd-hint__k">Go to</span>
      {navLetters(role).map(({ letter, item }) => (
        <span key={item.id} className="ch-cmd-hint__i">
          <kbd className="ch-cmd-kbd">{letter.toUpperCase()}</kbd>
          {item.label}
        </span>
      ))}
    </div>
  );
}
