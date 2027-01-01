'use client';

import { ChartColumn, Ellipsis, Flag, Lock, LockOpen, MessageSquare, Pencil, Users } from 'lucide-react';
import { ENTRY_OUT_LABEL } from '@/lib/golf/qualifier-adjustments';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import type { ChQDetailCore, ChQDetailSecondary } from '../../data/qualifiers';
import type { ChUnsentRound } from '../../data/unsent-rounds';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/States';
import { Icon } from '../../ui/Icon';
import { InlineNotice } from '../../ui/Notices';
import { Modal } from '../../ui/Modal';
import { PhoneIconAction } from '../../ui/PhoneBar';
import { Nine } from '../../ui/Nine';
import { SectionBoundary } from '../../ui/SectionBoundary';
import { formatFixed, formatToPar } from '../../lib/format';
import { haptic } from '../../lib/haptics';
import { useRefresh } from '../../lib/use-refresh';
import { chTrail } from '../../lib/track';
import { rebuiltHref } from '../../shell/nav';
import { PhoneTop } from '../../shell/phone-chrome';
import { boardCaption, closedNote, dayLabel, holesOf, plural, positionLabel, roundsDue, sampleNote, SAVED_LABEL, shortRange, squadGroups, travelCutText, viewerSelection, type ChQRound, type ChQRow, type ChQStatus } from './model';
import { PrintHead } from './PrintHead';
import { MixedRounds, OtherCourses, Pos, qualifierPeek, StateBadge, StatusPill, ThruDots, ToParPlate, ViewerLineCard, viewerStandingShare } from './parts';
import { PlayerPeek } from '../../ui/PlayerPeek';
import type { LiveFeedView } from './live';
import type { LiveLane } from '../../live/model';
import { CrossWash, RankChip } from './RankChip';
import { lineCrossing, RANK_CHIP_MS, useRankMovers, useRankSlide } from './rank-slide';
import { RankSlot, useRankSlideArmed } from './RankSlot';
import { Courses, LiveChip, Pairings, Selections, StaleStandings } from './QualifierSections';
import { NinesSkeleton, Streamed } from './streamed';
import { SerifText } from '../../ui/SerifText';
import { DetailSpreads, DetailStrip } from './DetailWidgets';
import { createOpenRow, PlayerRounds as ShowcaseRounds } from './RoundsShowcase';
import { LiveOnCourse } from './LiveOnCourse';
import { RoundsNotSentIn } from './RoundsNotSentIn';
import type { ChQOnCourse } from './on-course';
import { RulesText } from './RulesText';
import { ExportStandings } from './ExportStandings';
import { useChangedWash } from '../tournaments/use-changed-wash';
import { BoardV2Head } from './board-v2/BoardV2Head';
import { BoardV2Zones, paceLabel } from './board-v2/BoardV2Zones';
import { BoardV2Insights, BoardV2Widgets } from './board-v2/BoardV2Insights';
import { BoardV2Race } from './board-v2/BoardV2Race';
import { useNow } from '../../lib/use-now';
import { useOnline } from '../../lib/use-online';
import { BoardV2Empty, BoardV2NewBanner, BoardV2OfflineBanner, BoardV2OfflineLabel, useReadAtLabel } from './board-v2/BoardV2States';
import { firstRoundPlayer, perRound } from './board-v2/derive';
import { playSeenReplay, useBoardReplay } from './board-v2/motion';
import { replayPending, useLastSeen } from './board-v2/last-seen';
import { useClubhouseUserId } from '../../shell/context';

const LIST = '/golf/dashboard/qualifiers';

/**
 * One qualifier on the phone (docs/clubhouse/phone/qualifiers.md, boards 02,
 * 03 and 05): one column, three facts, the leaderboard as stacked cards, and
 * a sheet with a player's rounds. Edit, Close and Reopen sit in the bar's actions sheet (Q-20), and Close is also a
 * key on the page once the qualifier is past its last day;
 * round-by-round stays on desktop, since the sheet has each round. The
 * confirmed squad sits above the leaderboard. Same data, writes and catalog
 * as desktop; the close confirm is the desktop's, passed in.
 */
/** The phone has no open row to follow: its rows open a sheet instead. */
const NO_OPEN_ROW = createOpenRow();

export function QualifierDetailPhone({
  data,
  stale,
  onBack,
  onSelectionClick,
  status,
  feed,
  onAskClose,
  onReopen,
  reopenPending,
  onCourse,
  unsent,
  boardV2 = false,
  seenHint = null,
}: {
  data: ChQDetailCore;
  /** The standings are the last good ones, because the latest read of them failed. */
  stale: boolean;
  /** The top bar's Back: a step back to the list when the list is the entry before this one, the list's address otherwise. */
  onBack: () => void;
  /** A click inside the actions: Manage selections leaves the note its Back steps back by (return-state.ts). */
  onSelectionClick: (e: MouseEvent<HTMLElement>) => void;
  status: ChQStatus;
  /** The board's Live chip (P009-B2, D3): the desktop's feed, passed in. */
  feed: LiveFeedView;
  onAskClose: () => void;
  /** Runs the reopen and answers once the server has: the sheet that asked stays up until then. */
  onReopen: () => Promise<{ success: boolean }>;
  reopenPending: boolean;
  onCourse?: ChQOnCourse;
  /** A coach's: the rounds started for it and never sent in, null when they could not be read. */
  unsent?: readonly ChUnsentRound[] | null;
  /** The coach's Zones + Race board: the forest band replaces the head, the closed note and the facts (coach only; the route already gates it). */
  boardV2?: boolean;
  /** The device's last-seen hint, as the route read it (last-seen.ts, replayPending). */
  seenHint?: string | null;
}) {
  const coach = data.role === 'coach';
  const closed = closedNote(coach, data.selectionState);
  // The squad is the coach's to manage until it is confirmed.
  const manage = data.selectionState !== 'selected';
  // Past its last day and still open (the pill reads "Needs closing"): closing it is now a job
  // of the day, so its key stands on the page as it does in the desk's head. Before that it is only in the sheet. In
  // production every qualifier left "in progress" was one of these, more than a month past its end (11 Nov 2026).
  // Past its last day and still open, live or never started (coach audit, 13 Nov 2026), closing it is the job.
  const closeDue = status !== 'completed' && !!feed.ended;
  const [actions, setActions] = useState(false);
  const [peek, setPeek] = useState<string | null>(null);
  // STATES.md, offline (Open decision 5, defaulted to the browser's own word beside the feed's): the v2 board says so in
  // its pill, its head and a banner, and freezes; when the browser is back it re-reads the page and reopens the feed.
  const online = useOnline();
  const offline = boardV2 && !online;
  const refreshFeed = useRef(feed.refresh);
  refreshFeed.current = feed.refresh;
  const wentOffline = useRef(false);
  useEffect(() => {
    if (offline) {
      wentOffline.current = true;
      return;
    }
    if (!wentOffline.current) return;
    wentOffline.current = false;
    refreshFeed.current();
  }, [offline]);
  const b = data.board;
  const page = useRef<HTMLElement | null>(null);
  const topScore = Math.max(0, data.squad - data.picks);
  const peeked = peek && b ? (b.rows.find((r) => r.playerId === peek) ?? null) : null;

  // Each figure drawn (owner, 2026-10-07: no bare numbers; decorative, the figure says it): the rounds posted along the
  // rounds due, and the squad's seats, the ones won on score filled and the coach's picks open.
  const due = roundsDue(b, data.entrants, data.numRounds);
  // L6 (motion audit 2026-12-03): a round submitted lands on "Rounds in" with the changed-wash.
  const submittedWashed = useChangedWash(b?.submitted ?? null);
  const facts: Array<[string, string, ReactNode?]> = [
    [
      'Rounds in',
      b ? `${b.submitted}/${due}` : '—',
      b && due > 0 ? (
        <span className="ch-qf-bar">
          <i style={{ width: `${Math.min(100, (b.submitted / due) * 100)}%` }} />
        </span>
      ) : null,
    ],
    [
      'Spots',
      data.picks ? `${topScore}+${data.picks}` : String(data.squad),
      data.squad > 0 && data.squad <= 12 ? (
        <span className="ch-qf-seats">
          {Array.from({ length: data.squad }, (_, i) => (
            <i key={i} className={i < topScore || !data.picks ? 'is-score' : 'is-pick'} />
          ))}
        </span>
      ) : null,
    ],
  ];

  // The confirmed squad and the players out now: above the board for a player, under it on the coach's board.
  const squad = data.selectionState === 'selected' && (
    <SectionBoundary surface="qualifiers.selections" label="Squad" code="CH-09214">
      <Selections data={data} status={status} topScore={topScore} />
    </SectionBoundary>
  );
  const live = (
    <SectionBoundary surface="qualifiers.live" label="Players on the course" code="CH-16620">
      <LiveOnCourse onCourse={onCourse} qualifierId={data.id} day={data.today ?? null} coach={coach} active={status === 'in_progress'} phone />
    </SectionBoundary>
  );

  const below = (
    <>
      {/* The page's own keys are the jobs of the day. Edit is said once, in the bar's sheet with the other actions: on the
          page it was a second door to that sheet, whose first row said Edit again. */}
      {coach && (manage || closeDue) && (
        <div className="ch-qfm-acts" onClickCapture={onSelectionClick}>
          {manage && (
            <Button data-ctl="CTL-P009-019" leftIcon={Users} href={`${LIST}/${data.id}/selection`}>
              Manage selections
            </Button>
          )}
          {/* The desk head's own key, on the page once closing is the job: the same question follows (CH-09501). */}
          {closeDue && (
            <Button data-ctl="CTL-P009-020" variant="ghost" leftIcon={Lock} onClick={onAskClose}>
              Close qualifier
            </Button>
          )}
        </div>
      )}

      {!boardV2 && status === 'completed' && (
        <div className="ch-qf-note" data-ch-code="CH-09901">
          <Icon icon={Lock} size={16} />
          <p>
            <b>{closed.lead}</b>
            {closed.text}
          </p>
        </div>
      )}

      {!boardV2 && (
        <dl className="ch-qfm-facts">
          {facts.map(([k, v, viz]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd className="ch-num">
                {k === 'Rounds in' ? (
                  <span className="ch-qf-wash" data-changed={submittedWashed || undefined}>
                    {v}
                  </span>
                ) : (
                  v
                )}
              </dd>
              <dd className="ch-qfm-facts__viz" aria-hidden="true">
                {viz}
              </dd>
            </div>
          ))}
        </dl>
      )}

      {!boardV2 && squad}

      {/* A player's own rounds, shown off above the board (owner, 2026-10-16); a coach opens anyone's from their row. */}
      {data.role !== 'coach' && (
        <SectionBoundary surface="qualifiers.player-rounds" label="Your rounds" code="CH-09223">
          <ShowcaseRounds data={data} openRow={NO_OPEN_ROW} ownOnly />
        </SectionBoundary>
      )}

      {!boardV2 && live}

      <SectionBoundary surface="qualifiers.leaderboard" label="The leaderboard" code="CH-09212">
        <Board data={data} status={status} stale={stale} feed={feed} onPeek={setPeek} sheetOpen={!!peeked || actions} v2={boardV2} offline={offline} lanes={onCourse?.snapshot.lanes ?? []} seenHint={seenHint} />
      </SectionBoundary>

      {/* The coach's iPhone board draws its own tiles over the field (BoardV2Widgets); a player's has these. */}
      {!boardV2 && b && (
        <SectionBoundary surface="qualifiers.highlights" label="The highlights" code="CH-09228">
          <DetailStrip data={data} status={status} />
        </SectionBoundary>
      )}
      {b && (
        <SectionBoundary surface="qualifiers.round-spread" label="How each round played" code="CH-09229">
          <DetailSpreads data={data} />
        </SectionBoundary>
      )}

      {/* The coach's board leads with the standings (Zones + Race), so the squad and who is out on the course follow it. */}
      {boardV2 && squad}
      {boardV2 && live}

      <SectionBoundary surface="qualifiers.unsent" label="Rounds not sent in" code="CH-09227">
        <RoundsNotSentIn rounds={unsent} settled={status === 'completed' && !manage} />
      </SectionBoundary>

      {coach && data.board && (
        <SectionBoundary surface="qualifiers.pairings" label="Next round groups" code="CH-09283">
          <Pairings board={data.board} numRounds={data.numRounds} status={status} />
        </SectionBoundary>
      )}

      <SectionBoundary surface="qualifiers.courses" label="Course per round" code="CH-09215">
        <Courses data={data} />
      </SectionBoundary>

      {data.rules && (
        <section className="ch-qf-side" aria-labelledby="ch-qfm-rules">
          <div className="ch-qf-panel__head">
            <div>
              <h2 id="ch-qfm-rules">Scoring rules</h2>
            </div>
          </div>
          <RulesText text={data.rules} />
        </section>
      )}
    </>
  );

  return (
    <main ref={page} className="ch-qfm" aria-label={data.name}>
      <PrintHead data={data} />
      <PhoneTop
        heading={false}
        title="Qualifier"
        back={{
          label: 'Qualifiers',
          onBack,
        }}
        action={coach ? <PhoneIconAction data-ctl="CTL-P009-018" icon={Ellipsis} label="Qualifier actions" onClick={() => setActions(true)} /> : undefined}
      />
      {boardV2 ? (
        <BoardV2Head data={data} status={status} ended={!!feed.ended} offline={offline} onReopen={onReopen} reopenPending={reopenPending} />
      ) : (
        <header className="ch-qfm-head ch-head--home">
          <span className="ch-qfm-head__k">
            <StatusPill status={status} startDate={data.startDate} today={data.today} ended={feed.ended} viewer={coach ? 'coach' : 'player'} />
            <span className="ch-num">{shortRange(data.startDate, data.endDate)}</span>
          </span>
          <h1>
            <SerifText text={data.name} />
          </h1>
          <p>{[data.entriesError ? null : plural(data.entrants, 'entrant'), data.course].filter(Boolean).join(' · ')}</p>
          {data.description && <p>{data.description}</p>}
        </header>
      )}

      {/* Zones + Race (design option 5): the ivory sheet starts under the band, overlapping it by 12px with a 22px top radius, and
          holds everything below it, so the band runs edge to edge from the top bar. Its order is the design's: Manage selections,
          Leaderboard, widgets, race plot, Insights, zones, then the squad, players on the course, Pairings, Course per round and
          Scoring rules. The band already says the status, dates and field, so the closed note and the facts stay off. */}
      {boardV2 ? <div className="ch-qv2-sheet">{below}</div> : below}

      <Modal
        head="large"
        open={actions}
        onClose={() => setActions(false)}
        title={data.name}
        description={status === 'completed' ? 'Closed to new rounds' : status === 'in_progress' ? 'Players are entering rounds' : 'Not started yet'}
      >
        <div className="ch-qfm-sheet" onClickCapture={onSelectionClick}>
          {/* Once confirmed it opens the squad, where the coach can reopen it, as the desk head's View squad. */}
          {!manage && (
            <Button data-ctl="CTL-P009-088" leftIcon={Users} href={`${LIST}/${data.id}/selection`}>
              View squad
            </Button>
          )}
          <Button data-ctl="CTL-P009-021" leftIcon={Pencil} href={`${LIST}/${data.id}/edit`}>
            Edit details
          </Button>
          {/* F-02: the standings as a spreadsheet, through the share sheet. */}
          {b && b.rows.length > 0 && <ExportStandings name={data.name} board={b} numRounds={data.numRounds} label="Export standings" variant="secondary" size="md" />}
          {(status === 'in_progress' || closeDue) && (
            <Button data-ctl="CTL-P009-022"
              leftIcon={Lock}
              onClick={() => {
                setActions(false);
                onAskClose();
              }}
            >
              Close qualifier
            </Button>
          )}
          {status === 'completed' && (
            <Button data-ctl="CTL-P009-023"
              leftIcon={LockOpen}
              busy={reopenPending}
              onClick={() => {
                // The sheet stays up while the server answers, so the wait is shown on the button that asked; a refusal leaves it
                // there to try again, and a landed reopen closes it (the sheet then offers Close, not Reopen).
                void onReopen().then((res) => {
                  if (res.success) setActions(false);
                });
              }}
            >
              {reopenPending ? <span data-ch-code="CH-09406">Reopening…</span> : 'Reopen qualifier'}
            </Button>
          )}
        </div>
      </Modal>

      <PlayerRounds data={data} row={peeked} onClose={() => setPeek(null)} />
    </main>
  );
}

/**
 * The leaderboard (board 02, as changed by P009-A1, owner 2026-10-08): one 56pt row a player, Pos, Player, the to-par
 * plate and Thru, under a column header drawn once. The state badge or the sample-size note (C2) is the name's second
 * line; the average is in the player's sheet. Each row is a button whose label reads the row, so the header is drawn
 * for the eye only.
 */
function Board({
  data,
  status,
  stale,
  feed,
  onPeek,
  sheetOpen,
  v2,
  offline = false,
  lanes,
  seenHint = null,
}: {
  data: ChQDetailCore;
  status: ChQStatus;
  stale: boolean;
  feed: LiveFeedView;
  onPeek: (id: string) => void;
  sheetOpen: boolean;
  /** The coach's board: the field drawn in zones (docs/clubhouse/qualifier-leaderboard). */
  v2: boolean;
  /** The coach's board only: the browser is offline (STATES.md), so the board is frozen at the last read. */
  offline?: boolean;
  /** The live lanes: who is on the course, for the card's live line. */
  lanes: readonly LiveLane[];
  /** The device's last-seen hint (last-seen.ts): with something new on the board, its parts wait for hydration (data-qv2-pending). */
  seenHint?: string | null;
}) {
  const { refresh, refreshing } = useRefresh();
  const clock = useNow(30_000);
  const coach = data.role === 'coach';
  const b = data.board;
  const [announce, setAnnounce] = useState('');
  const first = useRef(true);
  const submitted = b?.submitted;
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (submitted != null) setAnnounce(`Standings updated. ${plural(submitted, 'round')} submitted.`);
  }, [submitted]);
  const order = useMemo(() => (b?.rows ?? []).map((r) => r.playerId), [b]);
  // P009-B1: rows slide to new ranks only when a refresh changed them, and never under an open sheet.
  const slide = useRankSlide(order, sheetOpen);
  // W7 (motion audit 2026-12-03): the rows the re-read moved slide over the ones that make room, and say how far they went.
  const moved = useRankMovers(order);
  // pa-mot-02: the rows' boundaries mount after the board lands, so a push into the qualifier starts no view transition.
  const armed = useRankSlideArmed();
  // MOTION.md, new round (v2): the cards FLIP from where they were drawn, on useRankSlide's word, and new rounds pop.
  const boardRef = useRef<HTMLElement | null>(null);
  useBoardReplay(boardRef, (b?.rows ?? []).map((r) => `${r.playerId}:${r.played}`).join('|'), v2 && slide, moved);
  // SPEC §7: each move this visit, so a card keeps a quiet chip once its loud one has gone.
  const [visitMoves, setVisitMoves] = useState<ReadonlyMap<string, number>>(() => new Map());
  useEffect(() => {
    if (moved.size) setVisitMoves((was) => new Map([...was, ...moved]));
  }, [moved]);
  // STATES.md and MOTION.md, new since last seen (last-seen.ts): the coach's own mark for this qualifier, on this device.
  const userId = useClubhouseUserId();
  const seen = useLastSeen({ on: v2 && coach, userId, qualifierId: data.id, board: data.entriesError || data.roundsError ? null : b });
  // A reload draws the board on the server in today's order, which the replay then rewinds to the one the coach last saw.
  // Held back instead, from the server's first paint until hydration (a layout effect, so before the next paint), so the
  // first thing on screen is the old order: no final-order frame, no 150 px drop for the banner. Not on a push into the page.
  const [pending, setPending] = useState(() => v2 && coach && replayPending(seenHint, userId, data.entriesError || data.roundsError ? null : b));
  useLayoutEffect(() => {
    if (pending) setPending(false);
    // Once, when the page hydrates.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [seenMoved, setSeenMoved] = useState<ReadonlyMap<string, number>>(() => new Map());
  useLayoutEffect(() => {
    if (!seen.before || !boardRef.current) return;
    // The board is drawn in today's order; it replays from the one the coach last saw, and the movers keep their chips.
    const by = playSeenReplay(boardRef.current, seen.before, seen.rounds);
    if (!by.size) return;
    setSeenMoved(by);
    setVisitMoves((was) => new Map([...was, ...by]));
    const t = window.setTimeout(() => setSeenMoved(new Map()), RANK_CHIP_MS);
    return () => window.clearTimeout(t);
    // Once, when the mark is read: both are set together, once.
  }, [seen.before, seen.rounds]);
  // STATES.md, offline: "from {t}" is when the board on screen was read, and the clock stops when the browser went offline.
  const readAt = useReadAtLabel(feed);
  const [offlineAt, setOfflineAt] = useState<number | null>(null);
  useEffect(() => setOfflineAt(offline ? Date.now() : null), [offline]);
  const now = offline && offlineAt != null ? offlineAt : (clock?.getTime() ?? null);

  const head = (
    <div className="ch-qf-panel__head">
      <div>
        <h2 id="ch-qfm-lb">Leaderboard</h2>
      </div>
      {v2 && offline && b ? <BoardV2OfflineLabel at={readAt} /> : status === 'in_progress' && b && <LiveChip view={feed} />}
    </div>
  );
  if (data.entriesError || data.roundsError || !b) {
    return (
      <section className={'ch-qf-panel' + (v2 ? ' ch-qf-board ch-qv2-board' : '')} aria-labelledby="ch-qfm-lb">
        {head}
        {data.entriesError ? (
          <InlineNotice code="CH-09203" title="The field didn’t load" body="Standings wait until the entrants load, so nobody reads a wrong order." onRetry={refresh} retrying={refreshing} />
        ) : (
          <InlineNotice code="CH-09204" title="Scores didn’t load" body="The field isn’t shown without its scores, so nobody reads a wrong order." onRetry={refresh} retrying={refreshing} />
        )}
      </section>
    );
  }
  if (v2 && !b.rows.some((r) => r.played > 0)) {
    // STATES.md, empty: the card, then every entrant under Entered.
    return (
      <section className="ch-qf-panel ch-qf-board ch-qv2-board" aria-labelledby="ch-qfm-lb" data-board-state="empty">
        {head}
        {offline && <BoardV2OfflineBanner at={readAt} />}
        {stale && <StaleStandings />}
        <BoardV2Empty entrants={data.entrants} rows={[...b.rows, ...b.unscored]} />
      </section>
    );
  }
  if (!b.rows.length) {
    return (
      <section className="ch-qf-panel" aria-labelledby="ch-qfm-lb">
        {head}
        {stale && <StaleStandings />}
        <div className="ch-br-empty"><EmptyState code="CH-09304" icon={Flag} title="Awaiting first round" body={`${plural(data.entrants, 'player')} entered. Standings appear once a player submits a round.`} /></div>
      </section>
    );
  }
  const canOpen = (r: ChQRow) => coach || r.playerId === data.viewerPlayerId;
  if (v2) {
    return (
      <section ref={boardRef} className="ch-qf-panel ch-qf-board ch-qv2-board" aria-labelledby="ch-qfm-lb" data-board-state={firstRoundPlayer(b, status) ? 'first' : status === 'completed' ? 'concluded' : 'live'} data-offline={offline || undefined} data-qv2-pending={pending || undefined}>
        {head}
        {offline && <BoardV2OfflineBanner at={readAt} />}
        {seen.banner.length > 0 && <BoardV2NewBanner segments={seen.banner} onDismiss={seen.dismiss} />}
        {stale && <StaleStandings />}
        <p className="ch-sr-only" aria-live="polite" data-ch-code="CH-09803">
          {announce}
        </p>
        {b.mixed && <MixedRounds mixed={b.mixed} final={b.final} coach={coach} />}
        {coach && data.otherCourses && <OtherCourses rounds={data.otherCourses} />}
        <BoardV2Widgets board={b} status={status} numRounds={data.numRounds} lanes={lanes} qualifierId={data.id} now={now} />
        <BoardV2Race board={b} status={status} lanes={lanes} qualifierId={data.id} now={now} />
        <BoardV2Insights board={b} status={status} numRounds={data.numRounds} lanes={lanes} qualifierId={data.id} now={now} />
        <BoardV2Zones data={data} board={b} status={status} lanes={lanes} now={now} moved={seenMoved.size ? new Map([...seenMoved, ...moved]) : moved} onPeek={onPeek} offline={offline} openFirst={firstRoundPlayer(b, status)} quiet={visitMoves} fresh={seen.fresh} />
        <p className="ch-qf-cap">{boardCaption(b, data.picks, data.numRounds, status, coach)}</p>
      </section>
    );
  }
  // Once the squad is confirmed the lines decide nothing: the board says who made it. If the squad didn't load, neither is drawn.
  const lines = data.selectionState !== 'selected';
  const groups = squadGroups(b, viewerSelection(data.selectionState, data.selections));
  const place = new Map(b.rows.map((r, i) => [r.playerId, i]));
  // Q3: while play is on, unequal cards are ordered by to par per 18 holes, so that is the figure on the plate, the total under it.
  // With every card the same length the two orders are one, and the total stays.
  const paced = b.final === false && b.rows.some((r) => holesOf(r) !== holesOf(b.rows[0]!));
  /** A ranked player; `i` is the row's place in the board's order, whatever group it is drawn in. */
  const rankedRow = (r: ChQRow, i: number) => {
    const me = r.playerId === data.viewerPlayerId;
    const note = [r.saved ? SAVED_LABEL : null, sampleNote(r, b, data.numRounds)].filter(Boolean).join(' · ') || null;
    const by = moved.get(r.playerId) ?? 0;
    // MO-5: a mover across a line says what it means; a player's phone says it on their own row only.
    const crossing = by && (coach || me) ? lineCrossing({ index: i, by, topScore: b.topScore, squad: b.squad, state: r.state, confirmed: data.selectionState === 'selected' }) : null;
    const pace = `${r.played} of ${plural(data.numRounds, 'round')}${r.missed ? ', missed a round' : ''}`;
    // SWP-01 (W scan, 16 Nov): the row button is named by what it draws, in the order drawn (place, name, state,
    // to par, strokes), with the separators and the rest as hidden words, so the name starts with the visible words.
    const sep = <span className="ch-sr-only">, </span>;
    const body = (
      <>
        {crossing && <CrossWash tone={crossing.tone} />}
        <Pos position={r.position} tied={r.tied} move={r.move} />
        {sep}
        <span className="ch-qfm-lb__n">
          <b>
            <span className="ch-qfm-lb__nm">{r.name}</span>
            {me && (
              <>
                {sep}
                <span className="ch-qf-you">You</span>
              </>
            )}
          </b>
          {(r.state || note) && (
            <span className="ch-qfm-lb__sub">
              {sep}
              <StateBadge state={r.state} />
              {r.state && note && sep}
              {note && <span className="ch-qf-thin">{note}</span>}
            </span>
          )}
        </span>
        {sep}
        {/* Row 75: the strokes under the plate, as desktop's Total column (they break a tie on to par). */}
        <span className="ch-qfm-lb__score">
          <ToParPlate value={r.toPar} text={paced ? paceLabel(perRound(r)) : undefined} />
          {paced && <span className="ch-sr-only"> per 18 holes</span>}
          {sep}
          <em className="ch-qfm-lb__tot ch-num">{paced ? formatToPar(r.toPar) : (r.total ?? '—')}</em>
          {paced ? <span className="ch-sr-only"> in all{r.total != null ? `, ${r.total} strokes` : ''}</span> : r.total != null && <span className="ch-sr-only"> strokes</span>}
        </span>
        <span className="ch-qfm-lb__thru ch-num">
          <ThruDots played={r.played} total={data.numRounds} hidden />
        </span>
        {note !== pace && <span className="ch-sr-only">, {pace}</span>}
      </>
    );
    const label = `${r.name}, ${positionLabel(r)}, ${paced ? `${paceLabel(perRound(r))} per 18 holes, ` : ''}${formatToPar(r.toPar)}${paced ? ' in all' : ''}${r.total != null ? `, ${r.total} strokes` : ''}, ${r.played} of ${plural(data.numRounds, 'round')}${r.missed ? ', missed a round' : ''}`;
    const slideRow = (
      <RankSlot id={r.playerId} slide={slide} mover={moved.has(r.playerId)} armed={armed}>
        {canOpen(r) ? (
          <button data-ctl="CTL-P009-024"
            type="button"
            data-print-visible=""
            className={'ch-qfm-lb__row' + (me ? ' is-me' : '') + (r.position === 1 && r.played > 0 ? ' is-lead' : '')}
            data-state={r.state ?? undefined}
            data-cross={crossing?.tone}
            onClick={() => {
              haptic('select');
              chTrail('qualifiers open rounds sheet');
              onPeek(r.playerId);
            }}
          >
            {body}
            <span className="ch-sr-only">. Show {me ? 'your' : 'their'} rounds</span>
          </button>
        ) : (
          <div className={'ch-qfm-lb__row is-static' + (me ? ' is-me' : '') + (r.position === 1 && r.played > 0 ? ' is-lead' : '')} data-state={r.state ?? undefined} data-cross={crossing?.tone} role="group" aria-label={label}>
            {body}
          </div>
        )}
      </RankSlot>
    );
    return (
      <li key={r.playerId} className="ch-qf-rankrow">
        {by ? <RankChip by={by} crossing={crossing} /> : null}
        {lines && i === b.topScore && b.topScore > 0 && <div className="ch-qf-line ch-qfm-line"><span>Top-score line · {b.topScore} qualify on score</span></div>}
        {lines && i === b.squad && b.squad !== b.topScore && <div className="ch-qf-line ch-qf-line--muted ch-qfm-line"><span>{travelCutText(b.topScore, b.squad, true)}</span></div>}
        {/* P003-C1: a coach's hold peeks at the player; a tap still opens their rounds. Outside the transition,
            so the slide still names the row itself. */}
        {coach ? <PlayerPeek player={qualifierPeek(r, data.numRounds)}>{slideRow}</PlayerPeek> : slideRow}
      </li>
    );
  };
  /** A player with no round in: no place, no figures. */
  const unscoredRow = (r: ChQRow) => (
    <li key={r.playerId}>
      <div className={'ch-qfm-lb__row is-static is-none' + (r.playerId === data.viewerPlayerId ? ' is-me' : '')}>
        <Pos position={null} tied={false} move={null} />
        <span className="ch-qfm-lb__n">
          <b>
            <span className="ch-qfm-lb__nm">{r.name}</span>
          </b>
          <span className="ch-qfm-lb__sub">
            <StateBadge state={r.state} />
            {r.saved ? `${SAVED_LABEL} · No rounds yet` : r.state ? null : 'No rounds yet'}
          </span>
        </span>
        <span className="ch-qf-dash">—</span>
        <span className="ch-qfm-lb__thru ch-num">0/{data.numRounds}</span>
      </div>
    </li>
  );
  const anyRow = (r: ChQRow) => {
    const i = place.get(r.playerId);
    return i == null ? unscoredRow(r) : rankedRow(r, i);
  };

  return (
    <section className="ch-qf-panel ch-qf-board" aria-labelledby="ch-qfm-lb">
      {head}
      {stale && <StaleStandings />}
      <p className="ch-sr-only" aria-live="polite" data-ch-code="CH-09803">
        {announce}
      </p>
      <ViewerLineCard board={b} viewerId={data.viewerPlayerId} numRounds={data.numRounds} selection={viewerSelection(data.selectionState, data.selections)} share={data.rulesError ? null : viewerStandingShare(data.id)} />
      {b.mixed && <MixedRounds mixed={b.mixed} final={b.final} coach={coach} />}
      {coach && data.otherCourses && <OtherCourses rounds={data.otherCourses} />}
      <div className="ch-qfm-lbhead" aria-hidden="true">
        <span>Pos</span>
        <span>Player</span>
        <span className="ch-qfm-lbhead__stack">
          {paced ? 'Per 18' : 'To par'}
          <span>{paced ? 'To par' : 'Total'}</span>
        </span>
        <span>Thru</span>
      </div>
      <ol className="ch-qfm-lb">
        {groups ? (
          <>
            <GroupLine text={`Made the team · ${groups.made.length} of ${b.squad}`} />
            {groups.made.map(anyRow)}
            {groups.rest.length > 0 && <GroupLine muted text={`Not selected · ${plural(groups.rest.length, 'player')}`} />}
            {groups.rest.map(anyRow)}
          </>
        ) : (
          <>
            {b.rows.map(rankedRow)}
            {b.unscored.map(unscoredRow)}
          </>
        )}
        {/* Out of the field (Q10, Q11): below it, with their rounds and no place. */}
        {(b.out ?? []).map((r) => (
          <li key={r.playerId}>
            <div className={'ch-qfm-lb__row is-static is-none' + (r.playerId === data.viewerPlayerId ? ' is-me' : '')}>
              <Pos position={null} tied={false} move={null} />
              <span className="ch-qfm-lb__n">
                <b>
                  <span className="ch-qfm-lb__nm">{r.name}</span>
                </b>
                <span className="ch-qfm-lb__sub">{r.out ? ENTRY_OUT_LABEL[r.out].label : ''}</span>
              </span>
              <span className="ch-qf-dash">—</span>
              <span className="ch-qfm-lb__thru ch-num">
                {r.played}/{data.numRounds}
              </span>
            </div>
          </li>
        ))}
      </ol>
      <p className="ch-qf-cap">
        {boardCaption(b, data.picks, data.numRounds, status, coach)}
      </p>
    </section>
  );
}

/** A group's name between the board's rows, on the line the cuts are drawn with. */
function GroupLine({ text, muted = false }: { text: string; muted?: boolean }) {
  return (
    <li>
      <div className={'ch-qf-line ch-qfm-line' + (muted ? ' ch-qf-line--muted' : '')}>
        <span>{text}</span>
      </div>
    </li>
  );
}

/** A player's rounds (board 03): a chip per round, then that round's card, Out and In. */
function PlayerRounds({ data, row, onClose }: { data: ChQDetailCore; row: ChQRow | null; onClose: () => void }) {
  const coach = data.role === 'coach';
  const played = row?.rounds ?? [];
  const latest = played.length ? played[played.length - 1]!.number : 1;
  const [n, setN] = useState(latest);
  useEffect(() => setN(latest), [row?.playerId, latest]);
  const rd = played.find((x) => x.number === n) ?? null;
  const messageHref = row && coach ? rebuiltHref(`/golf/dashboard/messages?player=${row.playerId}`, 'coach') : null;
  const statsHref = row ? rebuiltHref(coach ? `/golf/dashboard/stats?player=${row.playerId}` : '/golf/dashboard/stats', data.role) : null;

  return (
    <Modal
      head="large"
      open={!!row}
      onClose={onClose}
      title={row?.name ?? ''}
      description={row ? `${positionLabel(row)} · ${formatToPar(row.toPar)} · ${row.played} of ${plural(data.numRounds, 'round')}` : undefined}
      footer={
        (messageHref || statsHref) && (
          <>
            {messageHref && (
              <Button data-ctl="CTL-P009-025" leftIcon={MessageSquare} href={messageHref}>
                Message
              </Button>
            )}
            {statsHref && (
              <Button data-ctl="CTL-P009-026" leftIcon={ChartColumn} href={statsHref}>
                Stats
              </Button>
            )}
          </>
        )
      }
    >
      {row && (
        <div className="ch-qfm-rounds">
          <div className="ch-qfm-chips ch-well" role="group" aria-label="Rounds">
            {Array.from({ length: data.numRounds }, (_, i) => {
              const r = played.find((x) => x.number === i + 1);
              return (
                <button data-ctl="CTL-P009-027"
                  key={i}
                  type="button"
                  className="ch-qfm-chip ch-num"
                  aria-pressed={n === i + 1}
                  disabled={!r}
                  onClick={() => {
                    if (n !== i + 1) haptic('select');
                    setN(i + 1);
                  }}
                >
                  R{i + 1}
                  {r ? ` · ${formatToPar(r.toPar)}` : ''}
                </button>
              );
            })}
          </div>
          {!rd ? (
            <p className="ch-qfm-muted">Round {n} not submitted yet.</p>
          ) : (
            <>
              {/* The card and the course name stream in behind the standings: the round's head and total are the standings', so they stay. */}
              <Streamed
                fallback={
                  <PlayerRoundHead round={rd} course={rd.course}>
                    <NinesSkeleton />
                  </PlayerRoundHead>
                }
              >
                {(s) => <PlayerRoundCard round={rd} n={n} s={s} />}
              </Streamed>
              {row.avg != null && (
                <p className="ch-qfm-muted ch-num">
                  Average {formatFixed(row.avg)} over {plural(row.played - row.shortRounds, '18-hole round')}
                </p>
              )}
            </>
          )}
        </div>
      )}
    </Modal>
  );
}

/** A round in the sheet: its head (course and day, total) over `children`. */
function PlayerRoundHead({ round, course, children }: { round: ChQRound; course: string | null; children: ReactNode }) {
  return (
    <>
      <div className="ch-qfm-rdh ch-num">
        <span>{[course, dayLabel(round.date)].filter(Boolean).join(' · ')}</span>
        <b>{round.total ?? '—'}</b>
      </div>
      {children}
    </>
  );
}

/** The streamed part of a round in the sheet: the course assigned to the round, and its card. */
function PlayerRoundCard({ round, n, s }: { round: ChQRound; n: number; s: ChQDetailSecondary }) {
  const { refresh, refreshing } = useRefresh();
  const course = s.roundCourses.find((c) => c.number === n)?.course ?? round.course ?? null;
  const holes = s.holesError ? null : (s.holes[round.id] ?? []);
  return (
    <PlayerRoundHead round={round} course={course}>
      {s.holesError ? (
        <InlineNotice code="CH-09205" title="Scorecards didn’t load" body="The totals are right; the hole-by-hole card is missing until it loads." onRetry={refresh} retrying={refreshing} />
      ) : holes && holes.length ? (
        <>
          <Nine holes={holes.filter((h) => h.n <= 9)} label="Out" caption={`Round ${n}, front nine`} />
          <Nine holes={holes.filter((h) => h.n > 9)} label="In" caption={`Round ${n}, back nine`} />
        </>
      ) : (
        <p className="ch-qfm-muted" data-ch-code="CH-09308">
          No hole-by-hole card for this round. Only the total was recorded.
        </p>
      )}
    </PlayerRoundHead>
  );
}
