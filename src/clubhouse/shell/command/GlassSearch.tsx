'use client';

import { Command } from 'cmdk';
import { ArrowRight, ArrowDown, ArrowUp, Command as CommandKey, CornerDownLeft, RotateCw, Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Fragment, useContext, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useNotificationBadges } from '@/contexts/notification-badge-context';
import { QcCtx } from '../quick-chat/qc-context';
import { chTrail } from '../../lib/track';
import { rebuiltHref, type ChRole } from '../nav';
import { Avatar } from '../../ui/Avatar';
import { HelmGlyph } from '../../ui/HelmGlyph';
import { Icon } from '../../ui/Icon';
import { Modal } from '../../ui/Modal';
import { Spinner } from '../../ui/Spinner';
import { buildCommands, nearestSection, shellActions, type ChCmdGroup, type ChCommand, type ChPaletteEvent, type ChPerson, type ChRecent } from './commands';
import type { ChSearchPlace } from './palette-open';
import { rankCommands } from './rank';
import type { MenuTile, MenuUpNext } from '../menu-data';
import { FigureLine, RepliesRing, WeekStrip, kindIcon, kindOf } from '../menu-marks';
import { formatAvg } from '../../lib/format';
import { toParFigure } from '../bell-detail';
import { dayMonth } from '../menu-data';
import type { ChPlayerFigures } from '../../data/palette-figures';
import { usePlayerFigures } from './player-figures';
import { useGlassBlur } from '../glass-blur';


/** Where a coach's players (or their tournaments and qualifiers) are: not asked for yet, on their way, here, or failed. */
export type ChPeopleState = 'idle' | 'loading' | 'ready' | 'failed';

/**
 * The glass search (top bar package part C, SPEC 3; every screen since SET-C32). The same palette as
 * today in what it finds and how it ranks (commands.ts, people.ts, rank.ts, recent.ts): only the look changes, and a
 * typed search can be handed to CoachHelm (Tab, or its row).
 *
 * It is the shared Modal, so it opens in the top layer with the page inert behind it, Esc closes it, focus stays inside
 * and goes back to whatever opened it. While it is open the app behind is blurred (`useGlassBlur`, glass.css C0) and a
 * click on the blurred page only closes it (the dialog's backdrop).
 *
 * On a phone it is a full sheet, and there and on a tablet (`place`) nothing names a key: Cancel closes it, no result is
 * lit before anything is typed, and the last players opened and the next event stand above the rest.
 */
const HEADINGS: Record<ChCmdGroup, string> = { recent: 'Recent', goto: 'Pages', people: 'People', events: 'Events', actions: 'Actions' };
/** Jump to: four sections, each a tile, in this order when the role has them (SPEC 3, Open). */
const TILES = ['roster', 'calendar', 'stats', 'messages'] as const;
/** Typed, it searches everything but Recent, which would only repeat Pages. */
const SEARCHING: readonly ChCmdGroup[] = ['people', 'goto', 'events', 'actions'];
const ASK = '__ask';
const NEAREST = '__nearest';
const AGAIN = '__again';

export function GlassSearch({
  open,
  onClose,
  role,
  pathname,
  people,
  peopleState = 'idle',
  eventsState = 'idle',
  onRetry,
  events = [],
  recent,
  recentPlayers = [],
  nextEvent = null,
  figures = [],
  loadFigures,
  scope = '',
  place = 'desk',
  keyword,
}: {
  open: boolean;
  onClose: () => void;
  place?: ChSearchPlace;
  role: ChRole;
  pathname: string;
  people: readonly ChPerson[];
  peopleState?: ChPeopleState;
  eventsState?: ChPeopleState;
  /** Reads again what didn't come: the coach's players, their tournaments and qualifiers, or both. */
  onRetry?: () => void;
  events?: readonly ChPaletteEvent[];
  recent: readonly ChRecent[];
  /** The ids of the players a coach opened last (recent.ts); each is named from `people`. */
  recentPlayers?: readonly string[];
  nextEvent?: MenuUpNext | null;
  /** The section menu's tiles, for the live figure under each of Jump to. */
  figures?: readonly MenuTile[];
  /** Reads the top hit's figures (data/palette-figures.ts); injected in tests. */
  loadFigures?: (playerId: string) => Promise<ChPlayerFigures | null>;
  /** The team the figures are for: another team's are never shown. */
  scope?: string;
  keyword: number;
}) {
  const sheet = place === 'sheet';
  useGlassBlur(open && !sheet);
  return (
    <Modal open={open} onClose={onClose} title="Search Clubhouse" width={640} initialFocus=".ch-gl-input" pop={sheet ? undefined : 'palette'} className={sheet ? 'ch-cmd-dialog ch-gl-sheet' : 'ch-cmd-dialog ch-gl-dialog'} fallbackFocus={menuButton} panelClassName="ch-cmd-panel ch-gl-panel ch-gl-search">
      <GlassBody key={keyword} onClose={onClose} touch={place !== 'desk'} role={role} pathname={pathname} people={people} peopleState={peopleState} eventsState={eventsState} onRetry={onRetry} events={events} recent={recent} recentPlayers={recentPlayers} nextEvent={nextEvent} figures={figures} loadFigures={loadFigures} scope={scope} />
    </Modal>
  );
}

/** Opened from the phone's section menu, the button pressed is gone by the time the search closes: focus goes to the menu's own. */
const menuButton = () => document.querySelector<HTMLElement>('.ch-menubtn');

/** The typed letters, marked where they land in a label (soft brass, SPEC 3 Typing). Case is ignored; the label's own is kept. */
export function markMatch(label: string, query: string): ReactNode {
  const q = query.trim();
  if (!q) return label;
  const plain = (s: string) => s.replace(/[‘’]/g, "'").toLowerCase();
  const at = plain(label).indexOf(plain(q));
  if (at < 0) return label;
  return (
    <>
      {label.slice(0, at)}
      <mark>{label.slice(at, at + q.length)}</mark>
      {label.slice(at + q.length)}
    </>
  );
}

function GlassBody({
  onClose,
  touch,
  role,
  pathname,
  people,
  peopleState,
  eventsState,
  onRetry,
  events,
  recent,
  recentPlayers,
  nextEvent,
  figures,
  loadFigures,
  scope,
}: {
  onClose: () => void;
  touch: boolean;
  role: ChRole;
  pathname: string;
  people: readonly ChPerson[];
  peopleState: ChPeopleState;
  eventsState: ChPeopleState;
  onRetry?: () => void;
  events: readonly ChPaletteEvent[];
  recent: readonly ChRecent[];
  recentPlayers: readonly string[];
  nextEvent: MenuUpNext | null;
  figures: readonly MenuTile[];
  loadFigures?: (playerId: string) => Promise<ChPlayerFigures | null>;
  scope: string;
}) {
  const router = useRouter();
  const qc = useContext(QcCtx);
  const badges = useNotificationBadges();
  const askTo = qc?.on && qc.ask ? qc.ask : null;
  const [q, setQ] = useState('');
  const query = q.trim();
  const searching = query.length > 0;
  const commands = [...buildCommands({ role, pathname, people, events, recent }), ...shellActions()];
  const goto = commands.filter((c) => c.group === 'goto');
  const tiles = TILES.flatMap((id) => goto.filter((c) => c.id === `goto:${id}`));
  const recents = rankCommands(commands, '', ['recent'])[0]?.rows ?? [];
  // What this person starts most (More detail, 1 Jan 2027), before anything is typed: the same actions a search finds.
  const starts = searching ? [] : commands.filter((c) => c.group === 'actions' && !c.run && c.id !== 'action:whats-new').slice(0, 4);
  // The last players opened (SET-C32), on a phone or a tablet before anything is typed; the next event everywhere.
  const opening = touch && !searching;
  const players = opening ? recentPlayers.flatMap((id) => commands.filter((c) => c.id === `person:${id}`)) : [];
  const playersComing = opening && recentPlayers.length > 0 && players.length === 0 && peopleState === 'loading';
  const next: ChCommand | null =
    !searching && nextEvent ? { id: 'next-event', group: 'events', label: nextEvent.title, href: nextEvent.href, icon: kindIcon(nextEvent), keywords: [], detail: [nextEvent.when, nextEvent.where].filter(Boolean).join(' · ') || undefined } : null;
  // It stands under what the keyboard or a thumb goes to first, last of all on a phone, so its read landing moves nothing.
  const ahead = next && nextEvent && (
    <Command.Group heading="Next event">
      <NextCard c={next} next={nextEvent} onGo={(c) => go(c)} />
    </Command.Group>
  );
  const groups = searching ? rankCommands(commands, q, SEARCHING) : [];
  // A coach's players still on their way: the waiting group shows, and "no matches" waits until they are here.
  const waiting = role === 'coach' && searching && peopleState === 'loading';
  const noMatches = searching && groups.length === 0 && !waiting;
  // A coach's players didn't come and the Roster published none: a search says so, once, quietly (the palette's line).
  const peopleFailed = role === 'coach' && searching && peopleState === 'failed' && people.length === 0;
  // The same for the team's tournaments and qualifiers, which were left out without a word (screens join, 30 Dec 2026).
  const eventsFailed = role === 'coach' && searching && eventsState === 'failed' && events.length === 0;
  const missing = peopleFailed && eventsFailed ? 'players, tournaments and qualifiers' : peopleFailed ? 'players' : eventsFailed ? 'tournaments and qualifiers' : null;
  const near = noMatches && !askTo ? nearestSection(query, role) : null;
  // The top hit is the best match when it is a person (SPEC 3, Results).
  const first = groups[0]?.rows[0];
  const hit = first?.group === 'people' ? first : null;
  const hitFigures = usePlayerFigures(hit?.avatarId ?? null, scope, loadFigures);
  const asking = !!askTo && searching;
  const top = searching ? (first?.id ?? (asking ? ASK : near ? NEAREST : missing ? AGAIN : '')) : (tiles[0]?.id ?? recents[0]?.id ?? '');
  const [lit, setLit] = useState(top);
  const [litFor, setLitFor] = useState(top);
  if (litFor !== top) {
    setLitFor(top);
    setLit(top);
  }
  // The row that asks again goes while it asks. If the answer still doesn't come it returns lit, so Enter asks again.
  const [asked, setAsked] = useState(false);
  if (asked && missing && peopleState !== 'loading' && eventsState !== 'loading') {
    setAsked(false);
    setLit(AGAIN);
  }
  // Nothing is lit on a touch screen until something is typed or an arrow key is used, and Return opens only what is lit.
  const [arrowed, setArrowed] = useState(false);
  const showsLit = !touch || searching || arrowed;
  const go = (c: ChCommand) => {
    chTrail('command palette go', { group: c.group, glass: true });
    onClose();
    if (c.run) c.run();
    else router.push(c.href, { scroll: false });
  };
  const ask = () => {
    if (!askTo || !searching) return;
    chTrail('command palette ask', { glass: true });
    onClose();
    askTo(query);
  };
  const messageHref = (c: ChCommand) => rebuiltHref(`/golf/dashboard/messages?player=${encodeURIComponent(c.id.slice('person:'.length))}`, role);
  const message = (c: ChCommand) => {
    const href = messageHref(c);
    if (!href) return;
    chTrail('command palette message', { glass: true });
    onClose();
    router.push(href, { scroll: false });
  };
  // Tab hands the words to CoachHelm (SPEC 3 footer); Cmd or Ctrl Enter on the top hit messages them.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') setArrowed(true);
    if (e.key === 'Enter' && !showsLit) {
      e.preventDefault();
      return;
    }
    if (e.key === 'Tab' && !e.shiftKey && asking) {
      e.preventDefault();
      ask();
      return;
    }
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && hit && lit === hit.id && messageHref(hit)) {
      e.preventDefault();
      message(hit);
    }
  };
  const tileLine = (id: string): string | null => {
    if (id === 'goto:messages') return badges.messages ? `${badges.messages} unread` : null;
    // A player's own average is on their Rounds tile in the menu; here it stands under My stats.
    const t = figures.find((f) => `goto:${f.id}` === id) ?? (role === 'player' && id === 'goto:stats' ? figures.find((f) => f.id === 'rounds' && f.brief) : undefined);
    if (!t || t.figure === '—') return null;
    return t.brief ?? [t.figure, t.unit].filter(Boolean).join(' ');
  };

  return (
    <Command className="ch-cmd ch-gl-cmd" data-touch={touch || undefined} data-unlit={!showsLit || undefined} label="Search Clubhouse" loop shouldFilter={false} value={lit} onValueChange={setLit} onKeyDown={onKeyDown}>
      <div className="ch-gl-field">
        <Icon icon={Search} size={18} />
        <Command.Input className="ch-gl-input" value={q} onValueChange={setQ} placeholder={askTo ? 'Search or ask CoachHelm' : 'Search Clubhouse'} autoComplete="off" spellCheck={false} enterKeyHint="go" />
        {touch ? (
          <button data-ctl="CTL-P001-094" type="button" className="ch-gl-cancel" onClick={onClose}>
            Cancel
          </button>
        ) : (
          <kbd className="ch-gl-kbd">esc</kbd>
        )}
      </div>
      <Command.List className="ch-gl-list">
        {!searching && (
          <>
            {(players.length > 0 || playersComing) && (
              <Command.Group heading="Recent players">
                {players.map((c) => (
                  <Row key={c.id} c={c} query="" onGo={go} />
                ))}
                {playersComing && <WaitingRows />}
              </Command.Group>
            )}
            {tiles.length > 0 && (
              <Command.Group heading="Jump to" className="ch-gl-tiles">
                {tiles.map((c) => {
                  const line = tileLine(c.id);
                  return (
                    <Command.Item key={c.id} value={c.id} className="ch-gl-tile" onSelect={() => go(c)}>
                      <span className="ch-gl-tile__i">
                        <Icon icon={c.icon} size={18} />
                      </span>
                      <b>{c.label}</b>
                      {line && <small>{line}</small>}
                      {!touch && c.keys && <GlassKeys keys={c.keys} />}
                    </Command.Item>
                  );
                })}
              </Command.Group>
            )}
            {starts.length > 0 && (
              <Command.Group heading="Start" className="ch-gl-starts">
                {starts.map((c) => (
                  <Command.Item key={c.id} value={c.id} className="ch-gl-start" onSelect={() => go(c)}>
                    <span className="ch-gl-start__i">
                      <Icon icon={c.icon} size={16} />
                    </span>
                    {c.label}
                  </Command.Item>
                ))}
              </Command.Group>
            )}
            {!touch && ahead}
            {recents.length > 0 && (
              <Command.Group heading="Recent">
                {recents.map((c) => (
                  <Row key={c.id} c={c} query="" keys={!touch} onGo={go} />
                ))}
              </Command.Group>
            )}
            {touch && ahead}
          </>
        )}
        {groups.map(({ group, rows }) => (
          <Command.Group key={group} heading={hit && group === 'people' ? 'Top hit' : HEADINGS[group]}>
            {rows.map((c) =>
              c === hit ? (
                <TopHit key={c.id} c={c} figures={hitFigures} reads={!!loadFigures && !!c.avatarId} query={query} keys={!touch} onOpen={() => go(c)} onMessage={messageHref(c) ? () => message(c) : null} />
              ) : (
                <Row key={c.id} c={c} query={query} keys={!touch} onGo={go} />
              ),
            )}
          </Command.Group>
        ))}
        {waiting && (
          <Command.Group
            heading={
              <>
                People <Spinner size="sm" tone="current" className="ch-gl-busy" />
              </>
            }
          >
            <WaitingRows />
          </Command.Group>
        )}
        {noMatches && (
          <div className="ch-gl-empty" role="status">
            <span className="ch-gl-empty__i" aria-hidden="true">
              <Icon icon={Search} size={20} />
            </span>
            <b>No matches for “{query}”</b>
            <small>{missing ? `Your ${missing} didn’t load, so none are in this search.` : askTo ? 'Check the spelling, or ask CoachHelm about it.' : near ? `The closest section is ${near.label}.` : 'Try a section, a player or an action.'}</small>
          </div>
        )}
        {missing && !noMatches && (
          <p className="ch-gl-note" role="status">
            Your {missing} didn’t load.
          </p>
        )}
        {missing && onRetry && (
          <Command.Item value={AGAIN} className="ch-gl-row"
            // The search stays open, so a click leaves the cursor in the field.
            onMouseDown={(e) => e.preventDefault()}
            onSelect={() => {
              onRetry();
              setAsked(true);
            }}
          >
            <span className="ch-gl-lead">
              <Icon icon={RotateCw} size={16} />
            </span>
            <span className="ch-gl-tx">
              <b>Load your {missing} again</b>
            </span>
          </Command.Item>
        )}
        {near && (
          <Command.Item value={NEAREST} className="ch-gl-row" onSelect={() => go({ id: `goto:${near.id}`, group: 'goto', label: near.label, href: near.href, icon: near.icon, keywords: [] })}>
            <span className="ch-gl-lead">
              <Icon icon={near.icon} size={16} />
            </span>
            <span className="ch-gl-tx">
              <b>Go to {near.label}</b>
            </span>
            <Icon icon={ArrowRight} size={15} />
          </Command.Item>
        )}
        {asking && (
          <Command.Group heading="Ask CoachHelm">
            <Command.Item value={ASK} className="ch-gl-row ch-gl-ask" onSelect={ask}>
              <span className="ch-gl-lead">
                <HelmGlyph size={18} />
              </span>
              <span className="ch-gl-tx">
                <b>{noMatches ? `Ask CoachHelm about “${query}”` : `Ask about “${query}”`}</b>
              </span>
              {!touch && <kbd className="ch-gl-kbd">Tab</kbd>}
            </Command.Item>
          </Command.Group>
        )}
      </Command.List>
      {!touch && (
        <div className="ch-gl-foot" aria-hidden="true">
          <span>
            <span className="ch-gl-keys">
              <KeyCap icon={ArrowUp} />
              <KeyCap icon={ArrowDown} />
            </span>{' '}
            to move
          </span>
          <span>
            <KeyCap icon={CornerDownLeft} /> to open
          </span>
          <span className="ch-gl-sp" />
          {askTo ? (
            <span>
              <kbd className="ch-gl-kbd">Tab</kbd> ask CoachHelm
            </span>
          ) : (
            <span>
              <kbd className="ch-gl-kbd">esc</kbd> to close
            </span>
          )}
        </div>
      )}
    </Command>
  );
}

/** A key drawn as an icon in its cap: the arrows, Return and Command, which the text face does not draw (glyph subset A23). */
function KeyCap({ icon }: { icon: typeof Search }) {
  return (
    <kbd className="ch-gl-kbd" aria-hidden="true">
      <Icon icon={icon} size={11} />
    </kbd>
  );
}

function GlassKeys({ keys }: { keys: readonly string[] }) {
  return (
    <span className="ch-gl-keys" aria-hidden="true">
      {keys.map((k, i) => (
        <Fragment key={i}>
          <kbd className="ch-gl-kbd">{k}</kbd>
        </Fragment>
      ))}
    </span>
  );
}

function Row({ c, query, keys = false, onGo }: { c: ChCommand; query: string; keys?: boolean; onGo: (c: ChCommand) => void }) {
  return (
    <Command.Item value={c.id} className="ch-gl-row" onSelect={() => onGo(c)}>
      <span className={c.avatarName ? 'ch-gl-lead ch-gl-lead--av' : 'ch-gl-lead'}>{c.avatarName ? <Avatar name={c.avatarName} id={c.avatarId} size="md" /> : <Icon icon={c.icon} size={16} />}</span>
      <span className="ch-gl-tx">
        <b>{markMatch(c.label, query)}</b>
        {c.detail && <small>{c.detail}</small>}
      </span>
      {keys && c.keys && <GlassKeys keys={c.keys} />}
    </Command.Item>
  );
}

/** The coach's players on their way: two rows in the shape of the ones that come. */
function WaitingRows() {
  return (
    <>
      {[0, 1].map((i) => (
        <div key={i} className="ch-gl-skrow" aria-hidden="true">
          <span className="ch-gl-sk ch-gl-sk--av" />
          <span className="ch-gl-tx">
            <span className={i ? 'ch-gl-sk ch-gl-sk--b' : 'ch-gl-sk ch-gl-sk--a'} />
            <span className="ch-gl-sk ch-gl-sk--c" />
          </span>
        </div>
      ))}
      <p className="ch-sr-only" role="status">
        Looking up your players…
      </p>
    </>
  );
}

/** The next event on the feature card's green: what, when and where, who is coming, and the week it sits in. */
function NextCard({ c, next, onGo }: { c: ChCommand; next: MenuUpNext; onGo: (c: ChCommand) => void }) {
  return (
    <Command.Item value={c.id} className="ch-gl-next" onSelect={() => onGo(c)}>
      <span className="ch-gl-next__i">
        {next.replies && <RepliesRing {...next.replies} />}
        <Icon icon={c.icon} size={20} />
      </span>
      <span className="ch-gl-next__tx">
        <small>{kindOf(next)}</small>
        <b>{c.label}</b>
        <span>{c.detail}</span>
        {next.replies ? (
          <span>
            <b className="ch-num">{next.replies.going}</b> of {next.replies.invited} going
          </span>
        ) : (
          next.status && <span>{next.status.text}</span>
        )}
      </span>
      {next.week.length > 0 && <WeekStrip days={next.week} />}
    </Command.Item>
  );
}

/**
 * The best match when it is a person, with how they are scoring: their average, the line of their newest round days and
 * their last round, read for this one player once they are the match (data/palette-figures.ts). The card keeps the height
 * the figures take from its first frame, so Open profile never moves under a thumb as they land.
 */
function TopHit({ c, figures: f, reads, query, keys, onOpen, onMessage }: { c: ChCommand; figures: ChPlayerFigures | null; /** Figures are asked for: their room is held. */ reads: boolean; query: string; keys: boolean; onOpen: () => void; onMessage: (() => void) | null }) {
  return (
    <Command.Item value={c.id} className="ch-gl-hit" onSelect={onOpen}>
      <Avatar name={c.avatarName ?? c.label} id={c.avatarId} size="xl" />
      <span className="ch-gl-hit__m" data-reads={reads || undefined}>
        <b>{markMatch(c.label, query)}</b>
        {f?.average ? (
          <span className="ch-gl-hit__fig">
            <b className="ch-num">{formatAvg(f.average.value)}</b>
            <small>{f.average.rounds > 1 ? `average, last ${f.average.rounds}` : 'one 18-hole round'}</small>
            <FigureLine points={f.scores} />
          </span>
        ) : (
          (f || c.detail) && <small className={f ? 'ch-gl-hit__in' : undefined}>{f ? (f.last ? 'No 18-hole average yet' : 'No rounds yet') : c.detail}</small>
        )}
        {f?.last && (
          <small className="ch-gl-hit__in">
            Last round {f.last.score}
            {f.last.toPar === null ? '' : ` (${toParFigure(f.last.toPar)})`}
            {f.last.holes ? `, ${f.last.holes} holes` : ''}, {dayMonth(f.last.day)}
            {f.last.course ? ` at ${f.last.course}` : ''}
          </small>
        )}
      </span>
      <span className="ch-gl-acts">
        <span className="ch-gl-act ch-gl-act--pri">
          Open profile {keys && <KeyCap icon={CornerDownLeft} />}
        </span>
        {onMessage && (
          <span data-ctl="CTL-P001-087"
            className="ch-gl-act"
            role="button"
            tabIndex={-1}
            onClick={(e) => {
              e.stopPropagation();
              onMessage();
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onMessage();
            }}
          >
            Message
            {keys && (
              <span className="ch-gl-keys">
                <KeyCap icon={CommandKey} />
                <KeyCap icon={CornerDownLeft} />
              </span>
            )}
          </span>
        )}
      </span>
    </Command.Item>
  );
}
