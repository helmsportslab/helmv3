'use client';

import { Bandage, ChartColumn, Check, ChevronRight, CircleAlert, CircleCheck, Copy, Ellipsis, Mail, MessageSquare, Plane, Share, UserCheck, UserMinus, UserPlus, Users, UserX } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { useChReducedMotion } from '../../lib/reduced-motion';
import { DocumentTitle } from '../../lib/document-title';
import { useRouter } from 'next/navigation';
import { Component, useCallback, useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { chReport } from '../../lib/track';
import { useChSessionState } from '../../lib/session-state';
import type { ChAvailability, ChRoster, ChRosterPlayer } from '../../data/roster';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/States';
import { FormBars, FormRange } from '../../ui/FormLine';
import { GroupList, GroupRow } from '../../ui/GroupList';
import { Icon } from '../../ui/Icon';
import { FAILURE_COPY, InlineNotice } from '../../ui/Notices';
import { LargeTitle, LargeTitleContext } from '../../ui/LargeTitle';
import { ListPresence, PresenceRow } from '../../ui/ListPresence';
import { Modal } from '../../ui/Modal';
import { MenuSheet } from '../../ui/ContextMenu';
import type { MenuItem } from '../../ui/Menu';
import { PageRefreshNotice } from '../../ui/RefreshNotice';
import { PhoneBar, PhoneIconAction } from '../../ui/PhoneBar';
import { PlayerPeek } from '../../ui/PlayerPeek';
import { SectionBoundary } from '../../ui/SectionBoundary';
import { Segmented } from '../../ui/Segmented';
import { Surface } from '../../ui/Surface';
import { ClassStatusLine } from '../../ui/ClassStatusLine';
import { changeTone, formatAvg, formatFixed, formatHcp, formatSigned } from '../../lib/format';
import { NoData } from '../../ui/NoData';
import { TERMS } from '../../lib/glossary';
import { sgBaseline } from '../../lib/sg';
import { pluralWord, plural } from '../../lib/plural';
import { rebuiltHref } from '../../shell/nav';
import { PhoneScreen } from '../../shell/PhoneScreen';
import { PhoneTop } from '../../shell/phone-chrome';
import { useDeepLinkSheet } from '../../shell/use-deep-link-sheet';
import { SwipeRow, type SwipeAction } from '../../ui/SwipeRow';
import { SWIPE_ACTION_WIDE_PX } from '../../lib/swipe-row';
import { useChClock } from '../../lib/use-clock';
import { classNoteFor, NO_CLASS_LINES, type RosterClassLine, type RosterClassLines } from './class-line';
import { AVAILABILITY_WORD, availabilitySince, earlyNeed, isOut, isStaleInjury, lastFive, nameList, requestAsked, requestFacts, rosterFailedParts, rosterPeek, rowNote, strokesApart, updatedAtLabel, yearKeyOf, type RosterClock } from './format';
import type { AvailabilityControl, NoteSaved } from './RosterPeek';
import { RosterLeaders } from './RosterLeaders';
import { TeamParts } from './RosterParts';
import { RosterQuietLine } from './RosterQuietLine';
import { RosterProfileCrh } from './RosterProfileCrh';
import { RosterTeamCard } from './RosterTeamCard';
import { RosterLimitLine, type RosterLimitControl } from './RosterLimit';
import { PlacedCoin, placeBy } from './RosterPlace';
import { rosterPlaces, useRosterSort, type PhoneSort } from './sort';
import { useFlipRows } from '../../lib/use-flip-rows';
import { captureShare } from '../../lib/share-morph';
import { useGuardedPhoneHistory } from './use-guarded-history';
import type { ChJoinRequestsState } from './useJoinRequests';
import { useCopyText, useInviteShare } from './useCopyText';

/** Bars and coins hold one size at XXL, so rows stay on the row; 06 7.6. */
const STUB_LABEL = 'Not enough rounds';

/**
 * The phone Roster behind `clubhouse_classes_roster_home_v1` (design/refresh/classes-roster-home 05, 06 7): large title and when it
 * was read (ROS-7), the team card, leaders, the join requests row, a sticky sort, then Can play, Out (injured and away together,
 * ROS-1) and Inactive cards, with the profile pushed over it. A row swipes right to Message and left to the availability it is not
 * in (ROS-2). Today's RosterPhone stays for flag off and this replaces it whole, so nothing here reaches a flag-off screen.
 */
export function RosterPhoneCrh({
  data,
  players,
  jr,
  openId,
  arrivedAtRest,
  onOpen,
  onClose,
  onInvite,
  onRemove,
  onStatus,
  onNoteSaved,
  availability,
  classLines = NO_CLASS_LINES,
  hold,
  onRetry,
  limit,
  pullHold = false,
  children,
}: {
  data: ChRoster;
  players: ChRosterPlayer[];
  jr: ChJoinRequestsState;
  openId: string | null;
  /** The profile came from a link: it shows at rest, with no push (M-CRH-46). */
  arrivedAtRest: boolean;
  onOpen: (id: string) => void;
  onClose: () => void;
  onInvite: () => void;
  onRemove: (p: ChRosterPlayer) => void;
  onStatus: (p: ChRosterPlayer) => void;
  onNoteSaved: NoteSaved;
  availability: AvailabilityControl;
  classLines?: RosterClassLines;
  hold?: { onPointerDownCapture: () => void };
  onRetry: () => void;
  /** F-05: the roster limit's line and the row items (Roster owns its state). Absent: nothing drawn. */
  limit?: RosterLimitControl;
  /** ROS-7: a write of Roster's is in flight, so the shell's pull to refresh holds off until it answers. */
  pullHold?: boolean;
  children?: ReactNode;
}) {
  const router = useRouter();
  const clock = data.clock;
  const clockPref = useChClock();
  const updated = updatedAtLabel(data.renderedAt, clock?.tz, clockPref);
  const [sort, setSort] = useChSessionState<PhoneSort>('phoneSort', 'avg');
  // `?tab=requests` opens the sheet at rest; a tap opens it with its rise (CP-5).
  const link = useDeepLinkSheet('tab', { value: 'requests' });
  const [tapped, setTapped] = useState(false);
  const requestsOpen = link.open || tapped;
  const closeRequests = useCallback(() => {
    setTapped(false);
    if (link.open) link.close();
  }, [link]);
  const [acting, setActing] = useState(false);
  const open = openId ? players.find((p) => p.id === openId) : undefined;
  const sortBy: PhoneSort = data.statsError ? 'name' : sort;
  const { active, inactive } = useRosterSort(players, sortBy);
  const places = useMemo(() => rosterPlaces(players, sortBy), [players, sortBy]);
  // What the figures down the list are measured against, said once in its head.
  const headLine = data.statsError ? undefined : sortBy === 'sg' ? `Strokes gained a round against ${sgBaseline(data.sgTour ?? null).name}` : data.teamAvg == null ? undefined : `Scoring average, against the team’s ${formatAvg(data.teamAvg)}`;
  // ROS-1: who can play leads; everyone injured or away sits together under Out, each saying which and since when. They stay
  // active players: the leaders, the top five and the team average count them as before.
  const out = active.filter(isOut);
  const playing = active.filter((p) => !isOut(p));
  // ROS-2: a row's swipe and its VoiceOver menu share one sheet (the actions of the row it was opened from).
  const [rowActing, setRowActing] = useState<ChRosterPlayer | null>(null);
  const [now] = useState(() => new Date());
  const messageHref = (p: ChRosterPlayer) => rebuiltHref(`/golf/dashboard/messages?player=${encodeURIComponent(p.id)}`);
  const swipe: RowSwipe = {
    message: (p) => {
      const href = messageHref(p);
      if (href) router.push(href);
    },
    mark: (p, to) => {
      if (availability.pending) return;
      availability.set(p, to);
    },
    actions: setRowActing,
  };
  const listRef = useRef<HTMLDivElement>(null);
  const capture = useFlipRows(listRef, sortBy);
  const chooseSort = useCallback(
    (v: PhoneSort) => {
      capture();
      setSort(v);
    },
    [capture, setSort],
  );
  useEffect(() => setActing(false), [openId]);

  // The Coach's note with unsaved text keeps the profile up: Back, a link or an edge swipe asks first (M-CRH-58). The edge swipe commits
  // by clicking this Back, and a Back that does not leave springs the screen home (use-edge-swipe.ts).
  const noteDirty = useRef(false);
  const [leaving, setLeaving] = useState<null | { href: string | null }>(null);
  const guardedClose = useCallback(() => {
    if (noteDirty.current) setLeaving({ href: null });
    else onClose();
  }, [onClose]);
  useGuardedPhoneHistory(
    !!open,
    onClose,
    useCallback(() => {
      if (!noteDirty.current) return false;
      setLeaving({ href: null });
      return true;
    }, []),
  );
  useEffect(() => {
    noteDirty.current = false;
  }, [openId]);
  const onProfileClick = (e: MouseEvent<HTMLElement>) => {
    if (!noteDirty.current) return;
    const a = (e.target as Element).closest?.('a[href]');
    if (!a) return;
    e.preventDefault();
    setLeaving({ href: a.getAttribute('href') });
  };
  const discard = () => {
    const to = leaving?.href ?? null;
    noteDirty.current = false;
    setLeaving(null);
    if (to) router.push(to);
    else onClose();
  };
  const keepEditing = () => {
    setLeaving(null);
    if (open) document.getElementById(`note-${open.id}`)?.focus();
  };

  const failed = rosterFailedParts(data);
  const covered = failed.length > 1;
  const empty = !data.playersError && players.length === 0;

  return (
    <main className="ch-rsm ch-rsx ch-br-empty" data-ch-crh="on" aria-label="Roster" data-ch-pull-hold={pullHold || availability.pending || jr.busy != null || undefined}>
      <PhoneTop title="Roster" start action={!empty ? <PhoneIconAction data-ctl="CTL-P003-030" icon={UserPlus} label="Invite players" onClick={onInvite} /> : undefined} />
      <div className="ch-rsm-page" inert={open ? true : undefined}>
        <header className="ch-rsm-head">
          <LargeTitle as="p" hidden>
            Roster
          </LargeTitle>
          {/* ROS-7: when this read was taken; a pull to refresh (the shell's, CH-1909) or Try again moves it. Finding 22 (audit 10 Dec 2026): it rides the team's
              line ("Demo University Golf · Updated 4:52 PM"), one line under the title, not two. */}
          {!data.teamError ? (
            <LargeTitleContext>
              {data.teamName}
              {updated && <span className="ch-rsx-updated-inline ch-num">{`\u00a0· ${updated}`}</span>}
            </LargeTitleContext>
          ) : (
            updated && <p className="ch-rsx-updated ch-num">{updated}</p>
          )}
        </header>

        {/* When the roster itself didn't load, its card is the whole page and says so once, with the one Try again. */}
        {!data.playersError && <PageRefreshNotice parts={failed} />}

        {data.playersError ? (
          <Surface variant="card" level={2} title="Players">
            <InlineNotice code="CH-3201" title="The roster didn’t load" body={FAILURE_COPY.page} onRetry={onRetry} />
          </Surface>
        ) : empty ? (
          data.joinCode ? (
            <FirstRunCard teamName={data.teamName} code={data.joinCode} onEmail={onInvite} />
          ) : (
            <Surface variant="card" level={2} padded={false} title="Players">
              <EmptyState
                kind="first-run"
                code="CH-3301"
                icon={Users}
                title="No players yet"
                body="Players fill this list themselves, with your team code or invite link. Invite players shows how."
                action={
                  <Button data-ctl="CTL-P003-032" variant="primary" leftIcon={UserPlus} onClick={onInvite}>
                    Invite players
                  </Button>
                }
              />
            </Surface>
          )
        ) : (
          <>
            <RosterTeamCard viewer="coach" season={data.season} players={players} waiting={data.requestsError ? null : jr.reqs.length} statsError={data.statsError} clock={clock} />
            {limit?.state && (
              <div className="ch-rsx-sec is-tight ch-rs-limitp">
                <RosterLimitLine ctl={limit} />
              </div>
            )}
            <div className="ch-rsx-sec is-tight">
              <RosterLeaders players={players} statsError={data.statsError} clock={clock} teamAvg={data.teamAvg} onOpen={onOpen} />
            </div>
            <SectionBoundary surface="roster.requests" label="Join requests" code="CH-3204">
              <RequestsRow jr={jr} error={data.requestsError} covered={covered} clock={clock} onRetry={onRetry} onOpen={() => setTapped(true)} />
            </SectionBoundary>
            {data.statsError && (
              <div className="ch-rsx-sec is-tight">
                <InlineNotice code="CH-3202" title="Season stats didn’t load" body="The roster is complete, but averages, form and strokes gained are missing until the rounds load." onRetry={onRetry} covered={covered} />
              </div>
            )}
            {!data.statsError && data.quietLine && (
              <div className="ch-rsx-sec is-tight">
                <RosterQuietLine text={data.quietLine} />
              </div>
            )}
            {/* Without season stats there is one order, by name, so there is nothing to choose and no control is drawn
                (a one-option control read as a broken bar). */}
            {!data.statsError && (
              <div className="ch-stickybar ch-rsx-sort ch-br-seg">
                <Segmented<PhoneSort>
                  block
                  label="Sort by"
                  value={sortBy}
                  onChange={chooseSort}
                  options={[
                    { value: 'avg', label: TERMS.avg.short, aria: `${TERMS.avg.short}, ${TERMS.scoringAvg.long.toLowerCase()}` },
                    { value: 'sg', label: TERMS.strokesGained.short, aria: `${TERMS.strokesGained.short}, ${TERMS.strokesGained.long.toLowerCase()}` },
                    { value: 'name', label: 'Name' },
                  ]}
                />
              </div>
            )}
            <SectionBoundary surface="roster.list" label="The roster" code="CH-3205">
              <div ref={listRef} className="ch-rsx-lists">
                {/* B5 and R10: one range over the five rounds the bars draw, so the same height is the same score down the list. */}
                <FormRange trends={[...playing, ...out].map((p) => lastFive(p.trend))} earlyBelow={3}>
                  {playing.length > 0 && (
                    <div className="ch-rsx-sec is-tight is-roll">
                      <Surface
                        variant="card"
                        level={2}
                        padded={false}
                        title="Can play"
                        subtitle={headLine}
                        // REC-C45: the card above already counts the team; this list says its own number only when it is a part of it.
                        actions={out.length + inactive.length > 0 ? <span className="ch-rsx-meta ch-num">{plural(playing.length, 'player')}</span> : undefined}
                        footerNote={data.statsError ? undefined : playing.some((p) => p.trend.length > 0 && p.trend.length < 3) ? 'Dots are the last five rounds this season, the newest ringed in brass and a lower score higher up; two grey stubs mean fewer than three. Green beats the team average.' : 'Dots are the last five rounds this season, the newest ringed in brass and a lower score higher up. Green beats the team average.'}
                      >
                        <GroupList>
                          <ListPresence reorder={false}>
                          {playing.map((p) => (
                            <RosterRowCrh key={p.id} p={p} statsError={data.statsError} sgBasisUnknown={!!data.sgBasisUnknown} sort={sortBy} mean={data.teamAvg} clock={clock} onOpen={onOpen} classLine={classNoteFor(p, classLines.get(p.id))} hold={hold} swipe={swipe} place={places.get(p.id)} />
                          ))}
                          </ListPresence>
                        </GroupList>
                      </Surface>
                    </div>
                  )}
                  {out.length > 0 && (
                    <div className="ch-rsx-sec is-roll">
                      <Surface variant="card" level={2} padded={false} title="Out" actions={<span className="ch-rsx-meta ch-num">{out.length}</span>}>
                        <GroupList>
                          <ListPresence reorder={false}>
                          {out.map((p) => (
                            <RosterRowCrh key={p.id} p={p} statsError={data.statsError} sgBasisUnknown={!!data.sgBasisUnknown} sort={sortBy} mean={data.teamAvg} clock={clock} onOpen={onOpen} kind="out" hold={hold} swipe={swipe} now={now} place={places.get(p.id)} />
                          ))}
                          </ListPresence>
                        </GroupList>
                      </Surface>
                    </div>
                  )}
                  {inactive.length > 0 && (
                    <div className="ch-rsx-sec is-roll">
                      <Surface id="ch-rsm-inactive" variant="card" level={2} padded={false} title="Inactive" actions={<span className="ch-rsx-meta ch-num">{inactive.length}</span>}>
                        <GroupList>
                          <ListPresence reorder={false}>
                          {inactive.map((p) => (
                            <RosterRowCrh key={p.id} p={p} statsError={data.statsError} sgBasisUnknown={!!data.sgBasisUnknown} sort={sortBy} mean={data.teamAvg} clock={clock} onOpen={onOpen} kind="inactive" hold={hold} swipe={swipe} />
                          ))}
                          </ListPresence>
                        </GroupList>
                      </Surface>
                    </div>
                  )}
                </FormRange>
                {/* ROS-2: what a row does besides a tap, said once under the list (VoiceOver has each row's Actions). */}
                <p className="ch-rsx-hint">Swipe a player for Message or availability. Hold for a peek.</p>
              </div>
            </SectionBoundary>
            <SectionBoundary surface="roster.parts" label="Best in each part of the game" code="CH-3205">
              <TeamParts players={players} statsError={data.statsError} clock={clock} onOpen={onOpen} sgBasisUnknown={!!data.sgBasisUnknown} />
            </SectionBoundary>
          </>
        )}
      </div>

      <ProfilePresence atRest={arrivedAtRest}>
        {open && (
          // MO-11: a tapped row's figure rides the push into This season; a profile opened from a link shows at rest.
          <PhoneScreen key={`player-${open.id}`} keyboardAware immersive={false} share={!arrivedAtRest} labelledBy="ch-rsm-prof-title" className="ch-rsm-screen ch-rsx-screen">
            <PhoneBar back={{ label: 'Roster', onBack: guardedClose }} title={open.name} titleId="ch-rsm-prof-title" action={<PhoneIconAction data-ctl="CTL-P003-034" icon={Ellipsis} label="Player actions" onClick={() => setActing(true)} />} />
            {/* The tab and the app switcher read the player while the profile is up, and "Roster" again as it closes (PLAYER-04). */}
            <DocumentTitle title={open.name} />
            <div className="ch-rsm-scroll" onClickCapture={onProfileClick}>
              <SectionBoundary surface="roster.peek" label="The player panel" code="CH-3206">
                <RosterProfileCrh
                  p={open}
                  notesLocked={data.notesError}
                  statsError={data.statsError}
                  onRetry={onRetry}
                  onNoteSaved={onNoteSaved}
                  availability={availability}
                  helm={data.helm}
                  clock={clock}
                  sgVs={data.sgVs ?? 'vs Tour'}
                  teamAvg={data.teamAvg}
                  sgBasisUnknown={!!data.sgBasisUnknown}
                  onNoteDirty={(d) => {
                    noteDirty.current = d;
                  }}
                />
              </SectionBoundary>
            </div>
          </PhoneScreen>
        )}
      </ProfilePresence>

      <PlayerActionsCrh
        p={acting ? open : undefined}
        messageHref={messageHref}
        onMark={(p, to) => {
          setActing(false);
          swipe.mark(p, to);
        }}
        onClose={() => setActing(false)}
        onRemove={(p) => {
          setActing(false);
          onRemove(p);
        }}
        onStatus={(p) => {
          setActing(false);
          onStatus(p);
        }}
        extra={(p) =>
          (limit?.menuItems(p) ?? []).map((it) =>
            'onSelect' in it && it.onSelect
              ? {
                  ...it,
                  onSelect: () => {
                    setActing(false);
                    it.onSelect?.();
                  },
                }
              : it,
          )
        }
      />
      {/* ROS-2: a row's Actions (VoiceOver and a keyboard, which can't swipe): the same Message and availability. */}
      <MenuSheet open={!!rowActing} title={rowActing?.name ?? 'Player'} label={rowActing ? `Actions for ${rowActing.name}` : 'Player actions'} items={
          rowActing
            ? rowMenu(rowActing, messageHref(rowActing), (to) => {
                setRowActing(null);
                swipe.mark(rowActing, to);
              })
            : []
        } onClose={() => setRowActing(null)} />
      <SheetGuard>
        <RequestsSheetCrh open={requestsOpen} atRest={link.atRest} onClose={closeRequests} data={data} jr={jr} clock={clock} />
      </SheetGuard>
      <Modal
        open={!!leaving}
        onClose={keepEditing}
        width={420}
        title="Discard your changes?"
        description={open ? `Your note about ${open.firstName} hasn’t been saved.` : undefined}
        footer={
          <>
            <Button data-ctl="CTL-P003-035" onClick={keepEditing}>Keep editing</Button>
            <Button data-ctl="CTL-P003-036" variant="danger" feel="warning" onClick={discard}>
              Discard
            </Button>
          </>
        }
      />
      {children}
    </main>
  );
}

/** A profile from a link is at rest on its first frame: this presence is new with the profile in it, so it runs no `initial` (M-CRH-46). */
function ProfilePresence({ atRest, children }: { atRest: boolean; children: ReactNode }) {
  const reduced = useChReducedMotion();
  return atRest || reduced ? (
    <AnimatePresence key="rest" initial={false}>
      {children}
    </AnimatePresence>
  ) : (
    <AnimatePresence key="tap">{children}</AnimatePresence>
  );
}

/** The two neutral stubs under three rounds: an honest "not enough rounds" where the bars would be. */
export function FormStubs() {
  return (
    <span className="ch-formbars is-stub" aria-hidden="true">
      <i />
      <i />
    </span>
  );
}

/** ROS-2: what a coach's row does besides a tap: Message, the availability write, and its Actions sheet for VoiceOver. */
export interface RowSwipe {
  message: (p: ChRosterPlayer) => void;
  mark: (p: ChRosterPlayer, to: ChAvailability) => void;
  actions: (p: ChRosterPlayer) => void;
}

/** The availability states a player is not in, in the desk menu's order (Roster.tsx menuFor): what a left swipe offers. */
export function otherAvailability(now: ChAvailability | undefined): ChAvailability[] {
  const at = now ?? 'available';
  return at === 'available' ? ['injured', 'away'] : at === 'injured' ? ['available', 'away'] : ['available', 'injured'];
}

const AVAILABILITY_ICON = { available: CircleCheck, injured: Bandage, away: Plane } as const;
const AVAILABILITY_TONE = { available: 'accent', injured: 'warn', away: 'plain' } as const;

/**
 * ROS-2: a row's swipe actions. Right (leading) is Message; left (trailing) is the two availability states the player is not
 * in, for an active player only (an inactive player's availability isn't read: they are off the roster's week). Remove and
 * Mark inactive are never on a swipe; they stay in Player actions, Remove with its confirm.
 */
export function rowSwipeActions(p: ChRosterPlayer, swipe: RowSwipe): { leading: SwipeAction; trailing: SwipeAction[] } {
  return {
    leading: { label: 'Message', icon: MessageSquare, tone: 'accent', run: () => swipe.message(p) },
    trailing: p.status === 'active' ? otherAvailability(p.availability).map((to) => ({ label: AVAILABILITY_WORD[to], icon: AVAILABILITY_ICON[to], tone: AVAILABILITY_TONE[to], run: () => swipe.mark(p, to) })) : [],
  };
}

/** The same actions as a menu (a row's Actions sheet): Message, then Mark … for the two states the player is not in. */
export function rowMenu(p: ChRosterPlayer, messageHref: string | null, mark: (to: ChAvailability) => void): MenuItem[] {
  return [
    ...(messageHref ? [{ label: 'Message', icon: MessageSquare, href: messageHref } satisfies MenuItem] : []),
    ...(p.status === 'active' ? otherAvailability(p.availability).map((to) => ({ label: `Mark ${AVAILABILITY_WORD[to].toLowerCase()}`, icon: AVAILABILITY_ICON[to], onSelect: () => mark(to) }) satisfies MenuItem) : []),
  ];
}

/**
 * A row's shell: the list row, or with `swipe` (a coach's roster, ROS-2) a swipe row that opens Message on the right and the
 * availability states on the left, with no full-swipe commit, plus a focusable Actions button for VoiceOver and a keyboard
 * (the web has no custom actions rotor), shown only when focused.
 */
function RowShell({ p, swipe, children }: { p: ChRosterPlayer; swipe?: RowSwipe; children: ReactNode }) {
  if (!swipe) {
    return (
      <GroupRow twoLine className="ch-rsx-grow">
        {children}
      </GroupRow>
    );
  }
  const acts = rowSwipeActions(p, swipe);
  return (
    <SwipeRow as="li" className="ch-group__row ch-rsx-grow ch-rsx-swipe" full={false} actionWidth={SWIPE_ACTION_WIDE_PX} leading={acts.leading} trailing={acts.trailing}>
      {children}
      <span className="ch-sr-only ch-sr-only--focusable">
        <button data-ctl="CTL-P003-056" type="button" onClick={() => swipe.actions(p)}>
          Actions for {p.name}
        </button>
      </span>
    </SwipeRow>
  );
}

/**
 * One player (06 7.6, 7.7): year coin, name, note, form bars, the figure the list sorts by, chevron. A tap pushes the profile; a hold
 * peeks (M-CRH-41); with `swipe`, a sideways drag opens Message or availability (ROS-2). `out` (injured or away, ROS-1) swaps the note
 * for the word and since when, the date amber once an injury is `STALE_INJURY_DAYS` old (ROS-6), and has no bars; `inactive` has no bars.
 */
export function RosterRowCrh({
  p,
  statsError,
  sort,
  mean,
  clock,
  onOpen,
  kind = 'active',
  classLine = null,
  hold,
  sgBasisUnknown = false,
  swipe,
  now,
  place,
}: {
  p: ChRosterPlayer;
  /** Where the player stands in the list's order (`rosterPlaces`). */
  place?: number;
  statsError: boolean;
  /** S10: the measured-rounds read failed, so the strokes gained figure's basis is unknown. */
  sgBasisUnknown?: boolean;
  sort: PhoneSort;
  mean: number | null;
  clock: RosterClock;
  onOpen: (id: string) => void;
  kind?: 'active' | 'out' | 'inactive';
  classLine?: RosterClassLine | null;
  hold?: { onPointerDownCapture: () => void };
  /** ROS-2: a coach's row swipes; absent, the row is a plain list row. */
  swipe?: RowSwipe;
  /** The day an out row's "since" is read against (the page's, so the rows agree). */
  now?: Date;
}) {
  const at = now ?? new Date();
  const since = kind === 'out' ? availabilitySince(p.availabilityUpdated, at, clock?.tz) : null;
  const stale = kind === 'out' && isStaleInjury(p, at, clock?.tz);
  const outWord = kind === 'out' ? AVAILABILITY_WORD[p.availability] : null;
  const note = kind === 'out' ? null : classLine ? { text: classLine.text, tone: null } : rowNote(p, statsError);
  const bySg = sort === 'sg';
  const sg = p.sgPerRound;
  const shown = lastFive(p.trend);
  const hcp = !bySg && p.handicap != null ? `${TERMS.handicap.long} ${formatHcp(p.handicap)}` : null;
  const lead = classLine ? <ClassStatusLine kind={classLine.kind} text={classLine.text} /> : note?.text ? <span className={note.tone ? `is-${note.tone}` : undefined}>{note.text}</span> : p.rosterExempt ? 'Not counted' : null;
  // The card's head names the team's average, so the caption says how far this one sits from it.
  const apart = bySg || p.avg == null || mean == null ? null : strokesApart(p.avg, mean);
  const early = p.avg != null && !bySg ? earlyNeed(p.rounds) : null;
  const label = [
    p.name,
    p.classYear,
    kind === 'out' ? [outWord?.toLowerCase(), since].filter(Boolean).join(' ') : kind === 'inactive' ? 'inactive' : null,
    p.rosterExempt ? 'not counted toward the roster limit' : null,
    place != null ? `number ${place} by ${placeBy(sort)}` : null,
    note?.text,
    bySg ? (sg != null ? `strokes gained ${formatSigned(sg)} a round${sgBasisUnknown ? ', SG basis unknown' : ''}` : 'no strokes gained yet') : null,
    p.avg != null ? `average ${formatFixed(p.avg)}${early ? `, early read, ${early.toLowerCase()} to rank` : apart ? `, ${apart} the team average` : ''}` : null,
    !bySg && p.handicap != null ? `handicap ${formatHcp(p.handicap).replace('+', 'plus ')}` : null,
    kind !== 'inactive' && p.trend.length >= 3 ? `last five rounds: ${shown.join(', ')}` : kind === 'active' && p.trend.length > 0 ? STUB_LABEL.toLowerCase() : null,
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <RowShell p={p} swipe={swipe}>
      <PlayerPeek player={rosterPeek(p)}>
        <button
          data-ctl="CTL-P003-037"
          type="button"
          className="ch-rsm-row ch-rsx-row"
          data-ch-roster-row=""
          data-flip={p.id}
          data-ch-code="CH-3806"
          onClick={(e) => {
            // MO-11: the figure the row shows (the sort's) is taken as the profile is pushed, and travels into This season;
            // the row's coin grows into the profile's (continuity pass, 2026-12-16).
            captureShare(e.currentTarget);
            onOpen(p.id);
          }}
          {...hold}
        >
          {/* F-0011 (WCAG 2.5.3): named by its own words, opening with the player it shows, in place of an aria-label that the
              drawn row (the coin's initials, "74.1", "3.2 hcp") never matched; the drawn text stays out of the name. */}
          <span className="ch-sr-only">{label}</span>
          <PlacedCoin place={place} by={placeBy(sort)}>
            <span className={kind === 'out' ? 'ch-rsx-coin is-dim' : 'ch-rsx-coin'}>
              <Avatar name={p.name} id={p.id} size="md" year={yearKeyOf(p.gradYear, clock)} dim={kind !== 'active'} share={`avatar:${p.id}`} />
            </span>
          </PlacedCoin>
          <span className="ch-rsx-row__b" aria-hidden="true">
            <b>{p.name}</b>
            {kind === 'out' ? (
              <span className="ch-rsx-out">
                <span className={p.availability === 'injured' ? 'ch-rsx-inj' : 'ch-rsx-inj is-away'}>
                  {p.availability === 'injured' && <Icon icon={CircleAlert} size={12} />}
                  {outWord}
                </span>
                {since && <span className={stale ? 'ch-rsx-since ch-num is-stale' : 'ch-rsx-since ch-num'}>{since}</span>}
              </span>
            ) : (
              <>
                {(lead || !hcp) && <span>{lead ?? ' '}</span>}
                {/* ROSTER-11 (prod audit 2026-11-15): the handicap is spelled out, not an "HCP" under the average. Its own line, as
                    Mail gives a message its subject and preview: beside the note it squeezed "4 rounds under average · Handicap
                    5.1" into three lines of two words beside the form bars on a 390 phone (CRH-3). */}
                {hcp && <span className="ch-num">{hcp}</span>}
              </>
            )}
          </span>
          {kind === 'active' && (p.trend.length >= 3 ? <FormBars data={p.trend} mean={mean} /> : p.trend.length > 0 ? <FormStubs /> : null)}
          <span className="ch-rsm-row__v ch-rsx-row__v" data-sort={bySg ? 'sg' : undefined} aria-hidden="true">
            <b className={`ch-num ${bySg ? (sg == null ? 'is-none' : changeTone(sg, false)) : p.avg == null ? 'is-none' : ''}`.trim()} data-ch-share={bySg ? (sg == null ? undefined : 'roster-sg') : p.avg == null ? undefined : 'roster-avg'}>{bySg ? (sg == null ? <NoData /> : formatSigned(sg)) : p.avg == null ? <NoData /> : formatFixed(p.avg)}</b>
            {/* The figure says what it is (ROSTER-11), and an early read says how many more rounds rank it (ROSTER-02): the list
                ranks by the leader cards' floor, so a player with one round no longer tops it unmarked. */}
            {/* S10 (owner decision 2 Dec): with the measured-rounds read failed the caption says the basis is unknown, in the
                short form Stats gives a row (sgMixShort). */}
            <span className="ch-num">{bySg ? (sg != null && sgBasisUnknown ? 'SG basis unknown' : p.sgWindow ? `SG, last ${p.sgWindow.n}` : 'SG a round') : p.avg == null ? '' : (earlyNeed(p.rounds) ?? apart ?? 'average')}</span>
          </span>
          <span className="ch-rsm-row__chev" aria-hidden="true">
            <Icon icon={ChevronRight} size={15} />
          </span>
        </button>
      </PlayerPeek>
    </RowShell>
  );
}

/**
 * The Join requests row (06 7.4): up to three coins, a "+n" coin past that, the names, a badge and a chevron. Absent with no request.
 * With one request (ROS-5) it is decided here: who is asking (class, handicap, when) and its own Decline and Approve, as the sheet's
 * row does, so one decision is one step.
 */
export function RequestsRow({ jr, error, covered, clock, onRetry, onOpen }: { jr: ChJoinRequestsState; error: boolean; covered: boolean; clock: RosterClock; onRetry: () => void; onOpen: () => void }) {
  if (error) return <InlineNotice code="CH-3203" title="Join requests didn’t load" body="Pending requests are safe. Try again." onRetry={onRetry} covered={covered} />;
  const n = jr.reqs.length;
  if (!n) return null;
  // Approve all runs from the sheet; while it does, the row keeps its summary rather than deciding one on its own.
  if (n === 1 && !jr.approvingAll) {
    const r = jr.reqs[0]!;
    return (
      <div className="ch-rsx-req is-one" role="group" aria-label={`Join request from ${r.name}`}>
        <RequestBody r={r} clock={clock} />
        <RequestKeys r={r} jr={jr} />
      </div>
    );
  }
  const names = jr.reqs.slice(0, 2).map((r) => r.name);
  const who = n > 2 ? `${names.join(', ')} and ${n - 2} more` : nameList(names);
  return (
    <button data-ctl="CTL-P003-038" type="button" className="ch-rsx-req" aria-label={`${pluralWord(n, 'Join request')} ${who}. ${n} join ${pluralWord(n, 'request')} waiting.`} onClick={onOpen}>
      <span className="ch-rsx-req__coins" aria-hidden="true">
        {jr.reqs.slice(0, 3).map((r) => (
          <Avatar key={r.id} name={r.name} size="md" year={yearKeyOf(r.gradYear, clock)} />
        ))}
        {/* The coins, the +N and the badge are drawn, not text: the row's name starts with the words it shows (axe
            label-content-name-mismatch, audit 10 Dec 2026). */}
        {n > 3 && <span className="ch-rsx-req__more ch-num" data-n={`+${n - 3}`} />}
      </span>
      <span className="ch-rsx-row__b">
        <b>{pluralWord(n, 'Join request')}</b>{' '}
        <span>{who}</span>
      </span>
      <span className="ch-rsx-badge ch-num" aria-hidden="true" data-n={n} />
      <span className="ch-rsm-row__chev" aria-hidden="true">
        <Icon icon={ChevronRight} size={15} />
      </span>
    </button>
  );
}

/**
 * The join requests sheet at 62% (06 9, CP-6.5): a row for each request with its own Decline and Approve, the team code, and Approve all
 * only with two or more. Opened by a link with none waiting, it says so. The last request handled here closes it, 300ms after the row
 * has faded (M-CRH-36). A decided row fades and the rows below close up (ListPresence).
 */
export function RequestsSheetCrh({ open, atRest, onClose, data, jr, clock }: { open: boolean; atRest: boolean; onClose: () => void; data: ChRoster; jr: ChJoinRequestsState; clock: RosterClock }) {
  const copy = useCopyText();
  const n = jr.reqs.length;
  const had = useRef(n > 0);
  useEffect(() => {
    if (!open) return;
    if (n > 0) {
      had.current = true;
      return;
    }
    if (!had.current || jr.approvingAll) return;
    had.current = false;
    const t = window.setTimeout(onClose, 480);
    return () => window.clearTimeout(t);
  }, [open, n, jr.approvingAll, onClose]);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Join requests"
      detent={0.62}
      atRest={atRest}
      footer={
        n >= 2 || (jr.approvingAll && n > 0) ? (
          <Button data-ctl="CTL-P003-039" variant="primary" size="lg" leftIcon={Check} busy={jr.approvingAll} disabled={jr.busy != null && !jr.approvingAll} feel={null} onClick={() => void jr.approveAll()}>
            {jr.approvingAll ? <span data-ch-code="CH-3403">Approving…</span> : `Approve all ${n}`}
          </Button>
        ) : undefined
      }
    >
      <div className="ch-rsx-reqs">
        <div className="ch-surface ch-surface--card">
          {n === 0 ? (
            <p className="ch-rsx-reqs__none">No join requests right now.</p>
          ) : (
            <div className="ch-group">
              <ListPresence>
                {jr.reqs.map((r) => (
                  <PresenceRow as="div" key={r.id} className="ch-group__row ch-rsx-rq" data-two-line="">
                    <RequestBody r={r} clock={clock} />
                    <span className="ch-rsx-rq__keys">
                      <Button data-ctl="CTL-P003-040" size="sm" busy={jr.busy === r.id} disabled={jr.busy != null && jr.busy !== r.id} onClick={() => void jr.decide(r, false)}>
                        Decline
                      </Button>
                      {/* REC-C52: one main button on the sheet: Approve all when there are several, else this one. */}
                      <Button data-ctl="CTL-P003-041" size="sm" variant={n >= 2 || jr.approvingAll ? 'secondary' : 'primary'} busy={jr.busy === r.id} disabled={jr.busy != null && jr.busy !== r.id} feel={null} onClick={() => void jr.decide(r, true)}>
                        Approve
                      </Button>
                    </span>
                  </PresenceRow>
                ))}
              </ListPresence>
            </div>
          )}
        </div>
        {data.joinCode && (
          <div className="ch-surface ch-surface--card">
            <div className="ch-group__row ch-rsx-code" data-two-line="">
              <span className="ch-rsx-row__b">
                <b>Team code</b>
                <span>Players join with this code</span>
              </span>
              <b className="ch-rsx-code__v ch-num">{data.joinCode}</b>
              <Button data-ctl="CTL-P003-042" size="sm" leftIcon={Copy} onClick={() => void copy(data.joinCode!, 'Team code')}>
                Copy
              </Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

/**
 * ROS-5: who is asking, as a request reads in the sheet and on the one-request row: coin, name, "Freshman · Handicap 4.2" and
 * "Asked 2 days ago". The name wraps rather than squeezing; the keys beside it drop under the facts when it is long (CSS).
 */
function RequestBody({ r, clock }: { r: ChJoinRequestsState['reqs'][number]; clock: RosterClock }) {
  const facts = requestFacts(r);
  return (
    <>
      <Avatar name={r.name} id={r.id} size="md" year={yearKeyOf(r.gradYear, clock)} />
      <span className="ch-rsx-row__b ch-rsx-rq__b">
        <b>{r.name}</b>
        {facts && <span className="ch-num">{facts}</span>}
        <span>{requestAsked(r)}</span>
      </span>
    </>
  );
}

/** The one request's Decline and Approve on the page (ROS-5): the sheet's keys, the same write and the same feedback (CH-3002, CH-3003). */
function RequestKeys({ r, jr }: { r: ChJoinRequestsState['reqs'][number]; jr: ChJoinRequestsState }) {
  return (
    <span className="ch-rsx-rq__keys">
      <Button data-ctl="CTL-P003-057" size="sm" busy={jr.busy === r.id} disabled={jr.busy != null && jr.busy !== r.id} onClick={() => void jr.decide(r, false)} aria={{ label: `Decline ${r.name}` }}>
        Decline
      </Button>
      <Button data-ctl="CTL-P003-058" size="sm" variant="primary" busy={jr.busy === r.id} disabled={jr.busy != null && jr.busy !== r.id} feel={null} onClick={() => void jr.decide(r, true)} aria={{ label: `Approve ${r.name}` }}>
        Approve
      </Button>
    </span>
  );
}

/**
 * ROS-4: a new team's roster, with a code (CH-3301). The code is the onboarding, so it leads, large and tabular, with Share invite
 * link (the iOS share sheet; Copy link where there is none) and Copy code, then the three steps a player goes through, and Email
 * players instead (Invite players, with its Email them). A team with no code keeps the plain first run (CH-3304 is in Invite).
 */
export function FirstRunCard({ teamName, code, onEmail }: { teamName: string; code: string; onEmail: () => void }) {
  const copy = useCopyText();
  const invite = useInviteShare(teamName, code);
  return (
    <Surface variant="card" level={2} padded={false} title="Get your team on" actions={<span className="ch-rsx-meta">No players yet</span>}>
      <div className="ch-rsx-first" data-ch-code="CH-3301">
        <p className="ch-rsx-first__code">
          <span id="ch-rsx-first-code">Your team code</span>
          <b className="ch-num" aria-labelledby="ch-rsx-first-code">
            {code}
          </b>
        </p>
        <div className="ch-rsx-first__keys">
          {invite.canShare ? (
            <Button data-ctl="CTL-P003-059" variant="primary" size="lg" leftIcon={Share} onClick={() => void invite.share()}>
              Share invite link
            </Button>
          ) : (
            <Button data-ctl="CTL-P003-060" variant="primary" size="lg" leftIcon={Copy} busy={!invite.link} onClick={() => invite.link && void copy(invite.link, 'Invite link')}>
              Copy invite link
            </Button>
          )}
          <Button data-ctl="CTL-P003-061" size="lg" leftIcon={Copy} onClick={() => void copy(code, 'Team code')}>
            Copy code
          </Button>
        </div>
        <ol className="ch-rsx-first__steps">
          <li>
            <b>Players open the link or enter the code</b>
            <span>New to GolfHelm: they make an account and join at once.</span>
          </li>
          <li>
            <b>Players already on GolfHelm ask to join</b>
            <span>Their requests wait here for you.</span>
          </li>
          <li>
            <b>They show on this list</b>
            <span>With their rounds, as they post them.</span>
          </li>
        </ol>
        <Button data-ctl="CTL-P003-062" variant="ghost" leftIcon={Mail} onClick={onEmail}>
          Email players instead
        </Button>
      </div>
    </Surface>
  );
}

/**
 * The requests sheet draws the same requests as the row on the page, but outside that row's section. A request that cannot be
 * drawn is told once, by the row's own boundary (CH-3204); this keeps the sheet's crash from taking the whole page down with
 * it, and reports it under the same surface.
 */
class SheetGuard extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(error: Error) {
    chReport(error, { surface: 'roster.requests', severity: 'high' });
  }
  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

/**
 * The profile's more button (05 S-ROSTER.profile-actions): today's rows in a restyled sheet, and (ROS-2) Message and the two
 * availability states the player is not in, as the desk's row menu has them: the visible way to do what a row's swipe does.
 */
function PlayerActionsCrh({
  p,
  messageHref,
  onMark,
  onClose,
  onRemove,
  onStatus,
  extra,
}: {
  p: ChRosterPlayer | undefined;
  messageHref: (p: ChRosterPlayer) => string | null;
  onMark: (p: ChRosterPlayer, to: ChAvailability) => void;
  onClose: () => void;
  onRemove: (p: ChRosterPlayer) => void;
  onStatus: (p: ChRosterPlayer) => void;
  /** F-05: the roster limit's item for this player, before Mark inactive. */
  extra?: (p: ChRosterPlayer) => MenuItem[];
}) {
  const statsHref = p ? rebuiltHref(`/golf/dashboard/stats?player=${p.id}&window=season`) : null;
  // The shared sheet of actions (ui MenuSheet), not a list drawn here: its rows, its keys and its destructive row are the app's own.
  const items: MenuItem[] = !p
    ? []
    : [
        ...(statsHref ? [{ label: 'View stats', icon: ChartColumn, href: statsHref } satisfies MenuItem] : []),
        ...rowMenu(p, messageHref(p), (to) => onMark(p, to)),
        ...(extra?.(p) ?? []),
        { label: p.status === 'active' ? 'Mark inactive' : 'Mark active', icon: p.status === 'active' ? UserX : UserCheck, onSelect: () => onStatus(p) },
        { label: 'Remove from team', icon: UserMinus, danger: true, onSelect: () => onRemove(p) },
      ];
  return <MenuSheet open={!!p} title={p?.name ?? 'Player'} label="Player actions" items={items} onClose={onClose} />;
}
