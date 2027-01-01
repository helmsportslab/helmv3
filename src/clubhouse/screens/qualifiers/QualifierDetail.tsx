'use client';

import { ChevronDown, Lock, LockOpen, Flag, Pencil, Users } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import type { ChQDetailCore, ChQDetailSecondary } from '../../data/qualifiers';
import type { ChUnsentRound } from '../../data/unsent-rounds';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/States';
import { Icon } from '../../ui/Icon';
import { InlineNotice } from '../../ui/Notices';
import { Modal } from '../../ui/Modal';
import { ScoreMark } from '../../ui/ScoreMark';
import { ScrollRegion } from '../../ui/ScrollRegion';
import { BackLink } from '../../ui/Section';
import { SectionBoundary } from '../../ui/SectionBoundary';
import { normalise, useAction } from '../../lib/use-action';
import { useLastGood } from '../../lib/use-last-good';
import { useRefresh } from '../../lib/use-refresh';
import { chTrail } from '../../lib/track';
import { formatFixed } from '../../lib/format';
import { ENTRY_OUT_LABEL } from '@/lib/golf/qualifier-adjustments';
import { boardCaption, closedNote, dayLabel, endedLive, missingRounds, plural, positionLabel, placesSplit, rankRuleShort, roundsDue, sampleNote, SAVED_LABEL, shortRange, squadGroups, travelCutText, viewerSelection, yearOf, type ChQBoard, type ChQHole, type ChQRound, type ChQRow, type ChQStatus } from './model';
import { ClosingMoves } from './ClosingMoves';
import { Pos, qualifierPeek, StateBadge, StatusPill, ThruDots, ToPar, ToParPlate, ViewerLineCard, viewerStandingShare, MixedRounds, OtherCourses } from './parts';
import { PlayerPeek } from '../../ui/PlayerPeek';
import { PLAYER_REREAD_MS, useLiveStandings, type ChLiveFeed, type LiveFeedView } from './live';
import { useOnline } from '../../lib/use-online';
import { CrossWash, RankChip } from './RankChip';
import { lineCrossing, useRankMovers, useRankSlide } from './rank-slide';
import { RankSlot, useRankSlideArmed } from './RankSlot';
import { Courses, LiveChip, Pairings, Selections, StaleStandings } from './QualifierSections';
import { PrintHead } from './PrintHead';
import { StandingsSpread } from './StandingsSpread';
import { RulesText } from './RulesText';
import { ClosingSquad } from './QualifierWidgets';
import { DetailSpreads, DetailStrip } from './DetailWidgets';
import { createOpenRow, PlayerRounds, type OpenRow } from './RoundsShowcase';
import { QualifierDetailPhone } from './QualifierDetailPhone';
import { ExportStandings } from './ExportStandings';
import { LiveOnCourse } from './LiveOnCourse';
import { RoundsNotSentIn } from './RoundsNotSentIn';
import type { ChQOnCourse } from './on-course';
import { LIST_HREF, noteIfSelectionLink, useStepBack } from './return-state';
import { CardBodySkeleton, ParLineSkeleton, SecondaryProvider, Streamed, fulfilled, secondaryOf, settled, type ChQDetailView } from './streamed';
import { useChPhone } from '../../lib/use-phone';
import { LIVE_WRITES, type ChQWrites } from './writes';
import '../../styles/qualifiers.css';
import { useChangedWash } from '../tournaments/use-changed-wash';

const LIST = '/golf/dashboard/qualifiers';
const PLAYER_REREAD = { everyMs: PLAYER_REREAD_MS } as const;

/**
 * One qualifier. Coaches run it: edit, close and reopen, every scorecard and
 * the round-by-round table. Players read it: their row is marked, only their
 * own scorecards open, and they see the squad once it is confirmed (D-30).
 */
export function QualifierDetail({
  data: fresh,
  secondary,
  writes = LIVE_WRITES,
  live = true,
  feed: forcedFeed,
  onCourse,
  unsent,
  boardV2 = false,
  seenHint = null,
}: {
  data: ChQDetailView;
  /** The courses and the scorecards, streaming in behind the standings. A fixture or a test may give them inside `data` instead. */
  secondary?: PromiseLike<ChQDetailSecondary>;
  writes?: ChQWrites;
  live?: boolean;
  /** The preview's stand-in for the realtime feed (it draws without one): the chip shows this state instead. */
  feed?: { feed: ChLiveFeed; updatedAt: number };
  /** The live rounds of this qualifier (P-6): the coach's "On the course" section, and the held-back standings of a player mid-round. */
  onCourse?: ChQOnCourse;
  /** A coach's: the rounds started for it and never sent in (RND-C19). Null when they could not be read. */
  unsent?: readonly ChUnsentRound[] | null;
  /** Set by the route (server side) for a coach: the phone draws Zones + Race. A player's page is today's. */
  boardV2?: boolean;
  /** The server's read of the device's `ch_qv2_<qualifier>` cookie (last-seen.ts): whether a reload has a replay to hold back for. */
  seenHint?: string | null;
}) {
  const router = useRouter();
  // Back is a step back in history when the list opened this qualifier (the list returns with its filter, search and place), and the
  // list's address otherwise (return-state.ts). Manage selections' own Back steps back to here the same way.
  const back = useStepBack('list', fresh.id, LIST_HREF);
  const selectionClick = noteIfSelectionLink(fresh.id, back.opened);
  // A live refresh whose rounds or entries read fails would replace good standings with an error: draw the last good ones of this
  // qualifier instead, with the courses and cards that came with them, and say they may be out of date (owner rule 2). A first load
  // that fails is still the error.
  const whole = useMemo(() => ({ data: fresh, source: settled(secondary ?? fulfilled(secondaryOf(fresh))) }), [fresh, secondary]);
  const { value: shown, stale } = useLastGood(fresh.id, whole, (w) => w.data.board !== null);
  const data = shown.data;
  const coach = data.role === 'coach';
  const closed = closedNote(coach, data.selectionState);
  // The leaderboard row that is open (its scorecards), shared with the side column's rounds (owner, 2026-10-16). A small
  // store rather than state here: opening a row re-renders the board and the side panel, not the page (whose streamed
  // sections would otherwise start over).
  const [openRow] = useState(createOpenRow);
  const [status, setStatus] = useState<ChQStatus>(data.status);
  const [confirmClose, setConfirmClose] = useState(false);
  useEffect(() => setStatus(data.status), [data.status]);
  const statusWashed = useChangedWash(status);
  // A player with a round of their own under way is held back (CH-16621): their board stays as it was until the round is posted.
  const heldBack = !!onCourse?.heldBack;
  // P009-D3: still open after its last day needs closing, and is never Live.
  const ended = endedLive({ status, endDate: data.endDate, startDate: data.startDate, today: data.today, entrants: data.entrants, numRounds: data.numRounds, submitted: data.board?.submitted ?? null, owed: data.board?.owed ?? null });
  const liveFeed = useLiveStandings(data.id, live && status === 'in_progress' && !heldBack, fresh, coach && onCourse ? { teamId: onCourse.teamId } : undefined, coach || ended ? undefined : PLAYER_REREAD);
  const online = useOnline();
  const feed: LiveFeedView = {
    feed: status !== 'in_progress' || heldBack ? 'off' : (forcedFeed?.feed ?? liveFeed.feed),
    version: fresh,
    updatedAt: forcedFeed?.updatedAt,
    refresh: liveFeed.refresh,
    ended,
    offline: !online,
  };

  // What follows a landed write is part of the action, not of the button that started it, so the toast's Retry
  // (which runs the action again) finishes the job too: the pill changes, the question closes, the page re-reads.
  const close = useAction(
    'qualifiers.close',
    async () => {
      const res = await writes.setStatus(data.id, 'completed');
      if (normalise(res).success) {
        setStatus('completed');
        setConfirmClose(false);
        router.refresh();
      }
      return res;
    },
    {
      done: 'Qualifier closed · no new rounds accepted',
      failed: `Couldn’t close ${data.name}`,
      hint: 'It is still open, and players can still enter rounds. Try again.',
      code: 'CH-09003',
      destructive: true,
    },
  );
  const reopen = useAction(
    'qualifiers.reopen',
    async () => {
      const res = await writes.setStatus(data.id, 'in_progress');
      if (normalise(res).success) {
        setStatus('in_progress');
        router.refresh();
      }
      return res;
    },
    {
      done: 'Qualifier reopened · players can enter rounds',
      failed: `Couldn’t reopen ${data.name}`,
      hint: 'It is still closed. Try again.',
      code: 'CH-09004',
    },
  );

  const b = data.board;
  const topScore = Math.max(0, data.squad - data.picks);
  const phone = useChPhone();
  const reopenNow = () => reopen.run();
  // Past its last day, the question names who is a round short before the coach closes it (coach audit, 13 Nov 2026).
  const short = feed.ended && data.board ? missingRounds(data.board.rows, data.numRounds, data.board.countBest ?? null) : [];

  const closeConfirm = (
    <Modal
      head="large"
      code="CH-09501"
      open={confirmClose}
      onClose={() => setConfirmClose(false)}
      width={460}
      icon={Lock}
      title="Close this qualifier?"
      description={`${short.length ? `${short.join('. ')}. ` : ''}Players won’t be able to start a round in ${data.name} until you reopen it. Rounds already started can still be sent in. It moves to Finished.`}
      footer={
        <>
          <Button data-ctl="CTL-P009-009" variant="ghost" onClick={() => setConfirmClose(false)}>
            Keep it open
          </Button>
          <Button data-ctl="CTL-P009-010"
            variant="primary"
            busy={close.pending}
            feel={null}
            onClick={() => void close.run()}
          >
            {close.pending ? <span data-ch-code="CH-09405">Closing…</span> : 'Close qualifier'}
          </Button>
        </>
      }
    >
      <ClosingSquad board={b} squad={data.squad} picks={data.picks} />
      <ClosingMoves moves={data.closingMoves} />
    </Modal>
  );

  if (phone) {
    return (
      <SecondaryProvider value={shown.source}>
        <QualifierDetailPhone
          data={data}
          stale={stale}
          onBack={back.onBack}
          onSelectionClick={selectionClick}
          status={status}
          feed={feed}
          onAskClose={() => {
            chTrail('qualifiers close ask');
            setConfirmClose(true);
          }}
          onReopen={reopenNow}
          reopenPending={reopen.pending}
          onCourse={onCourse}
          unsent={unsent}
          boardV2={boardV2}
          seenHint={seenHint}
        />
        {closeConfirm}
      </SecondaryProvider>
    );
  }

  const playerRounds = (
    <SectionBoundary surface="qualifiers.player-rounds" label="A player’s rounds" code="CH-09223">
      <PlayerRounds data={data} openRow={openRow} />
    </SectionBoundary>
  );

  return (
    <SecondaryProvider value={shown.source}>
      <main className="ch-qf ch-qf--detail" data-canopy="">
        <PrintHead data={data} />
        <div className="ch-qf-back" onClickCapture={back.onClickCapture}>
          <BackLink data-ctl="CTL-P009-011" href={LIST_HREF}>Qualifiers</BackLink>
        </div>
        <header className="ch-qf-head ch-head--home" data-canopy-head="tight">
          <div>
            <span className="ch-qf-eyebrow">
              {/* L6 (motion audit 2026-12-03): a close, reopen or the last card in lands on the status with the changed-wash. */}
              <span className="ch-qf-wash" data-changed={statusWashed || undefined}>
                <StatusPill status={status} startDate={data.startDate} today={data.today} ended={feed.ended} viewer={coach ? 'coach' : 'player'} />
              </span>
              <span>Qualifier</span>
            </span>
            <h1>{data.name}</h1>
            {data.description && <p>{data.description}</p>}
          </div>
          {coach && (
            <div className="ch-qf-head__act" onClickCapture={selectionClick}>
              {/* Once confirmed it opens the squad, where the coach can reopen it (qualifiers audit 2026-12-02). */}
              <Button data-ctl="CTL-P009-012" leftIcon={Users} href={`${LIST}/${data.id}/selection`}>
                {data.selectionState === 'selected' ? 'View squad' : 'Manage selections'}
              </Button>
              <Button data-ctl="CTL-P009-013" leftIcon={Pencil} href={`${LIST}/${data.id}/edit`}>
                Edit qualifier
              </Button>
              {(status === 'in_progress' || !!feed.ended) && (
                <Button data-ctl="CTL-P009-014"
                  variant="ghost"
                  leftIcon={Lock}
                  onClick={() => {
                    chTrail('qualifiers close ask');
                    setConfirmClose(true);
                  }}
                >
                  Close qualifier
                </Button>
              )}
              {status === 'completed' && (
                <Button data-ctl="CTL-P009-015"
                  variant="ghost"
                  leftIcon={LockOpen}
                  busy={reopen.pending}
                  onClick={() => void reopenNow()}
                >
                  {reopen.pending ? <span data-ch-code="CH-09406">Reopening…</span> : 'Reopen qualifier'}
                </Button>
              )}
            </div>
          )}
        </header>
        {coach && data.lateRounds ? (
          // Q9: rounds posted after the squad was confirmed move the board, never the squad.
          <p className="ch-qf-note">
            {plural(data.lateRounds, 'round')} posted since the squad was confirmed. The board includes them; the squad is unchanged.
          </p>
        ) : null}

        {status === 'completed' && (
          <div className="ch-qf-note" data-ch-code="CH-09901">
            <Icon icon={Lock} size={16} />
            <p>
              <b>{closed.lead}</b>
              {closed.text}
            </p>
          </div>
        )}

        {b && (
          <SectionBoundary surface="qualifiers.highlights" label="The highlights" code="CH-09228">
            <DetailStrip data={data} status={status} />
          </SectionBoundary>
        )}

        <div className="ch-qf-body">
          <div className="ch-qf-col">
            {/* The standings open the page; the facts sit in the rail beside them. */}
            <SectionBoundary surface="qualifiers.leaderboard" label="The leaderboard" code="CH-09212">
              <Leaderboard data={data} status={status} stale={stale} feed={feed} openRow={openRow} />
            </SectionBoundary>
            {b && (
              <SectionBoundary surface="qualifiers.round-spread" label="How each round played" code="CH-09229">
                <DetailSpreads data={data} />
              </SectionBoundary>
            )}
            <SectionBoundary surface="qualifiers.live" label="Players on the course" code="CH-16620">
              <LiveOnCourse onCourse={onCourse} qualifierId={data.id} day={data.today ?? null} coach={coach} active={status === 'in_progress'} phone={false} />
            </SectionBoundary>
            <SectionBoundary surface="qualifiers.unsent" label="Rounds not sent in" code="CH-09227">
              <RoundsNotSentIn rounds={unsent} settled={status === 'completed' && data.selectionState === 'selected'} />
            </SectionBoundary>
            {coach && b && b.rows.length > 0 && (
              <SectionBoundary surface="qualifiers.rounds" label="Round-by-round scores" code="CH-09213">
                <RoundByRound board={b} numRounds={data.numRounds} name={data.name} />
              </SectionBoundary>
            )}
          </div>
          <div className="ch-qf-col">
            {/* A player's own rounds, with the next one to play, lead the rail (the phone opens on them too), then the facts;
                a coach's rail leads with the facts, and the rounds of the row they opened follow the courses. */}
            {!coach && playerRounds}
            <Facts data={data} topScore={topScore} />
            <SectionBoundary surface="qualifiers.selections" label="Selections" code="CH-09214">
              <Selections data={data} status={status} topScore={topScore} />
            </SectionBoundary>
            {coach && b && (
              <SectionBoundary surface="qualifiers.pairings" label="Next round groups" code="CH-09283">
                <Pairings board={b} numRounds={data.numRounds} status={status} />
              </SectionBoundary>
            )}
            <SectionBoundary surface="qualifiers.courses" label="Course per round" code="CH-09215">
              <Courses data={data} />
            </SectionBoundary>
            {coach && playerRounds}
            {data.rules && (
              <section className="ch-qf-side" aria-labelledby="ch-qf-rules">
                <div className="ch-qf-panel__head">
                  <div>
                    <h2 id="ch-qf-rules">Scoring rules</h2>
                    {coach && <p>Shown to players</p>}
                  </div>
                </div>
                <RulesText text={data.rules} />
              </section>
            )}
          </div>
        </div>

        {closeConfirm}
      </main>
    </SecondaryProvider>
  );
}

/** The Par line of the Course fact: the tee's par, or "Par by round" when the rounds differ; empty until it is known to be neither. */
function parLine(s: ChQDetailSecondary): string {
  return s.par != null ? `Par ${s.par}` : s.roundCourses.some((c) => c.par != null) ? 'Par by round' : '';
}

function Facts({ data, topScore }: { data: ChQDetailCore; topScore: number }) {
  const due = roundsDue(data.board, data.entrants, data.numRounds);
  // L6 (motion audit 2026-12-03): a round submitted lands on this figure with the changed-wash.
  const submittedWashed = useChangedWash(data.board?.submitted ?? null);
  const facts: Array<[string, string, ReactNode, ReactNode?]> = [
    // A date never splits from its day; the range wraps at the dash (D-33: the fact wraps, never truncates).
    ['Dates', shortRange(data.startDate, data.endDate).replace(/ (?=\d)/g, '\u00a0'), `${yearOf(data.startDate)} · ${plural(data.numRounds, 'round')}`],
    // No entry deadline: qualifiers don't have one (owner, 2026-10-16).
    ['Entrants', data.entriesError ? '—' : String(data.entrants), 'players'],
    [
      'Rounds submitted',
      data.board ? (data.entriesError ? String(data.board.submitted) : `${data.board.submitted} of ${due}`) : '—',
      '',
      data.board && due > 0 && !data.entriesError ? (
        <span className="ch-qf-bar">
          <i style={{ width: `${Math.min(100, (data.board.submitted / due) * 100)}%` }} />
        </span>
      ) : null,
    ],
    // The par comes from the tees, which stream in behind the page: the line holds its place until they do.
    ['Course', data.course ?? '—', <Streamed key="par" fallback={<ParLineSkeleton />}>{(s) => parLine(s) || ' '}</Streamed>],
    [
      'Spots',
      String(data.squad),
      placesSplit(topScore, data.picks),
      data.squad > 0 && data.squad <= 12 ? (
        <span className="ch-qf-seats">
          {Array.from({ length: data.squad }, (_, i) => (
            <i key={i} className={i < topScore || !data.picks ? 'is-score' : 'is-pick'} />
          ))}
        </span>
      ) : null,
    ],
  ];
  return (
    <dl className="ch-qf-facts">
      {facts.map(([k, v, s, viz]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>
            {k === 'Rounds submitted' ? (
              <span className="ch-qf-wash" data-changed={submittedWashed || undefined}>
                {v}
              </span>
            ) : (
              v
            )}
          </dd>
          <dd className="ch-qf-facts__sub">{typeof s === 'string' ? s || ' ' : s}</dd>
          {/* Every fact keeps the drawing's line, so the row shares one baseline (decorative). */}
          <dd className="ch-qf-facts__viz" aria-hidden="true">
            {viz}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Pos, Player, Thru, Avg, Total, To par (the plate), Status, the scorecards' chevron (P009-A1, C2). */

function Leaderboard({
  data,
  status,
  stale,
  feed,
  openRow,
}: {
  data: ChQDetailCore;
  status: ChQStatus;
  stale: boolean;
  feed: LiveFeedView;
  /** The row whose scorecards are open, shared with the side column so it can show that player's rounds. */
  openRow: OpenRow;
}) {
  const { refresh, refreshing } = useRefresh();
  const open = useSyncExternalStore(openRow.subscribe, openRow.get, openRow.get);
  const setOpen = openRow.set;
  const [announce, setAnnounce] = useState('');
  const b = data.board;
  const coach = data.role === 'coach';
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
  // P009-B1: a refresh that changed the ranks slides the rows to their new places, unless a scorecard tray is open.
  const slide = useRankSlide(order, open !== null);
  // W7 (motion audit 2026-12-03): the rows the re-read moved slide over the ones that make room, and say how far they went.
  const moved = useRankMovers(order);
  // pa-mot-02: the rows' boundaries mount after the board lands, so a push into the qualifier starts no view transition.
  const armed = useRankSlideArmed();

  const head = (
    <div className="ch-qf-panel__head">
      <div>
        <h2 id="ch-qf-lb">Leaderboard</h2>
        {b && <p className="ch-num">{rankRuleShort(b)} · {plural(b.submitted, 'round')} submitted</p>}
      </div>
      {status === 'in_progress' && b && <LiveChip view={feed} />}
    </div>
  );

  if (data.entriesError || data.roundsError || !b) {
    return (
      <section className="ch-qf-panel" aria-labelledby="ch-qf-lb">
        {head}
        {data.entriesError ? (
          <InlineNotice code="CH-09203" title="The field didn’t load" body="Standings wait until the entrants load, so nobody reads a wrong order." onRetry={refresh} retrying={refreshing} />
        ) : (
          <InlineNotice
            code="CH-09204"
            title="Scores didn’t load"
            body="The field isn’t shown without its scores, so nobody reads a wrong order."
            onRetry={refresh}
            retrying={refreshing}
          />
        )}
      </section>
    );
  }
  if (!b.rows.length) {
    return (
      <section className="ch-qf-panel" aria-labelledby="ch-qf-lb">
        {head}
        {/* The last good board was an empty one and the latest read failed: "awaiting first round" may no longer be true. */}
        {stale && <StaleStandings />}
        <div className="ch-br-empty">
          <EmptyState
            code="CH-09304"
            icon={Flag}
            title="Awaiting first round"
            body={`${plural(data.entrants, 'player')} entered. Standings appear once a player submits a round.`}
          />
        </div>
      </section>
    );
  }

  const toggle = (row: ChQRow) => {
    const next = open === row.playerId ? null : row.playerId;
    if (next) chTrail('qualifiers open scorecards');
    setOpen(next);
  };
  const canOpen = (row: ChQRow) => coach || row.playerId === data.viewerPlayerId;

  // Once the squad is confirmed the lines decide nothing: the board says who made it. If the squad didn't load, neither is drawn.
  const lines = data.selectionState !== 'selected';
  const groups = squadGroups(b, viewerSelection(data.selectionState, data.selections));
  const place = new Map(b.rows.map((r, i) => [r.playerId, i]));
  /** A ranked player; `i` is the row's place in the board's order, whatever group it is drawn in. */
  const rankedRow = (r: ChQRow, i: number) => {
    const isOpen = open === r.playerId;
    const me = r.playerId === data.viewerPlayerId;
    const openable = canOpen(r);
    const note = [r.saved ? SAVED_LABEL : null, sampleNote(r, b, data.numRounds)].filter(Boolean).join(' · ');
    const by = moved.get(r.playerId) ?? 0;
    // MO-5: a mover across a line says what it means; a player reads the words on their own row only.
    const crossing = by && (coach || me) ? lineCrossing({ index: i, by, topScore: b.topScore, squad: b.squad, state: r.state, confirmed: data.selectionState === 'selected' }) : null;
    return (
      <div key={r.playerId} className="ch-qf-rankrow">
        {lines && i === b.topScore && b.topScore > 0 && <CutLine text={`Top-score line · ${b.topScore} qualify on score`} />}
        {lines && i === b.squad && b.squad !== b.topScore && <CutLine muted text={travelCutText(b.topScore, b.squad)} />}
        {/* P009-B1: the row slides to a new rank only when a refresh changed the order (`slide`); otherwise it never moves. */}
        {by ? <RankChip by={by} crossing={crossing} /> : null}
        <RankSlot id={r.playerId} slide={slide} mover={moved.has(r.playerId)} armed={armed}>
          {/* The row is a mouse target too; the keyboard path is the scorecards button in its last cell (44pt on touch). */}
          {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/interactive-supports-focus */}
          <div data-ctl="CTL-P009-016"
            className={'ch-qf-row ch-qf-lbrow' + (openable ? ' ch-qf-rowbtn' : '') + (isOpen ? ' is-open' : '') + (me ? ' is-me' : '') + (r.position === 1 && r.played > 0 ? ' is-lead' : '')}
            data-state={r.state ?? undefined}
            data-cross={crossing?.tone}
            role="row"
            onClick={openable ? () => toggle(r) : undefined}
          >
            <span role="cell">
              <Pos position={r.position} tied={r.tied} move={r.move} />
            </span>
            <span role="rowheader" className="ch-qf-who">
              <Avatar name={r.name} id={r.playerId} size={38} />
              <span>
                {coach ? (
                  // P003-C1: resting on a name shows the player's card; the row still opens the scorecards.
                  <PlayerPeek player={qualifierPeek(r, data.numRounds)}>
                    <b>
                      {r.name}
                      {me && <span className="ch-qf-you">You</span>}
                    </b>
                  </PlayerPeek>
                ) : (
                  <b>
                    {r.name}
                    {me && <span className="ch-qf-you">You</span>}
                  </b>
                )}
                {(r.classYear || note) && (
                  <small>
                    {r.classYear}
                    {r.classYear && note ? ' · ' : ''}
                    {note && <span className="ch-qf-thin">{note}</span>}
                  </small>
                )}
              </span>
            </span>
            <span role="cell" className="r ch-qf-num">
              <ThruDots played={r.played} total={data.numRounds} />
            </span>
            <span role="cell" className="r ch-qf-num">
              {r.avg != null ? formatFixed(r.avg) : '—'}
            </span>
            <span role="cell" className="r ch-qf-num">
              {r.total ?? '—'}
            </span>
            <span role="cell" className="r">
              <ToParPlate value={r.toPar} />
            </span>
            <span role="cell" className="r">
              <StateBadge state={r.state} />
            </span>
            <span role="cell">
              {openable && (
                <button data-ctl="CTL-P009-017"
                  type="button"
                  className="ch-qf-open"
                  aria-expanded={isOpen}
                  aria-controls={isOpen ? `ch-qf-tray-${r.playerId}` : undefined}
                  aria-label={`${isOpen ? 'Hide' : 'Show'} ${me ? 'your' : `${r.name}’s`} scorecards`}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggle(r);
                  }}
                >
                  {/* One chevron that turns over base (CH-09602), not two that swap. */}
                  <Icon icon={ChevronDown} size={15} />
                </button>
              )}
            </span>
            {/* Last, so the row's cells keep their places: the columns are set by position. */}
            {crossing && <CrossWash tone={crossing.tone} />}
          </div>
        </RankSlot>
        {/* CH-09602: the row turns selected (quick) and its scorecards drop 6px into place as they fade in (base),
            at their final values; closing takes the tray away at once. */}
        {isOpen && (
          <div role="row" id={`ch-qf-tray-${r.playerId}`}>
            <div role="cell" className="ch-qf-tray">
              <Tray row={r} />
            </div>
          </div>
        )}
      </div>
    );
  };
  /** A player with no round in: no place, no figures. */
  const unscoredRow = (r: ChQRow) => (
    <div key={r.playerId} className={'ch-qf-row ch-qf-lbrow is-none' + (r.playerId === data.viewerPlayerId ? ' is-me' : '')} role="row">
      <span role="cell">
        <Pos position={null} tied={false} move={null} />
      </span>
      <span role="rowheader" className="ch-qf-who">
        <Avatar name={r.name} id={r.playerId} size={32} />
        <span>
          <b>
            {r.name}
            {r.playerId === data.viewerPlayerId && <span className="ch-qf-you">You</span>}
          </b>
          <small>{r.saved ? `${SAVED_LABEL} · No rounds yet` : 'No rounds yet'}</small>
        </span>
      </span>
      <span role="cell" className="r ch-qf-num">
        0/{data.numRounds}
      </span>
      <span role="cell" className="r ch-qf-dash">
        —
      </span>
      <span role="cell" className="r ch-qf-dash">
        —
      </span>
      <span role="cell" className="r ch-qf-dash">
        —
      </span>
      <span role="cell" className="r">
        <StateBadge state={r.state} />
      </span>
      <span role="cell" />
    </div>
  );
  const anyRow = (r: ChQRow) => {
    const i = place.get(r.playerId);
    return i == null ? unscoredRow(r) : rankedRow(r, i);
  };

  return (
    <section className="ch-qf-panel ch-qf-board" aria-labelledby="ch-qf-lb">
      {head}
      {stale && <StaleStandings />}
      <p className="ch-sr-only" aria-live="polite" data-ch-code="CH-09803">
        {announce}
      </p>
      <ViewerLineCard board={b} viewerId={data.viewerPlayerId} numRounds={data.numRounds} selection={viewerSelection(data.selectionState, data.selections)} share={data.rulesError ? null : viewerStandingShare(data.id)} />
      {b.mixed && <MixedRounds mixed={b.mixed} final={b.final} coach={coach} />}
      {coach && data.otherCourses && <OtherCourses rounds={data.otherCourses} />}
      <StandingsSpread rows={b.rows} topScore={b.topScore} viewerId={data.viewerPlayerId} />
      <div className="ch-qf-table" role="table" aria-labelledby="ch-qf-lb">
        <div role="rowgroup">
          <div className="ch-qf-row ch-qf-row--head ch-qf-lbrow" role="row">
            <span role="columnheader">Pos</span>
            <span role="columnheader">Player</span>
            <span role="columnheader" className="r">
              Thru
            </span>
            <span role="columnheader" className="r">
              Avg
            </span>
            <span role="columnheader" className="r">
              Total
            </span>
            <span role="columnheader" className="r">
              To par
            </span>
            <span role="columnheader" className="r">
              Status
            </span>
            <span role="columnheader">
              <span className="ch-sr-only">Scorecards</span>
            </span>
          </div>
        </div>
        <div role="rowgroup">
          {groups ? (
            <>
              <CutLine text={`Made the team · ${groups.made.length} of ${b.squad}`} />
              {groups.made.map(anyRow)}
              {groups.rest.length > 0 && <CutLine muted text={`Not selected · ${plural(groups.rest.length, 'player')}`} />}
              {groups.rest.map(anyRow)}
            </>
          ) : (
            <>
              {b.rows.map(rankedRow)}
              {b.unscored.map(unscoredRow)}
            </>
          )}
          {/* Out of the field (Q10, Q11), below it with their rounds and no place: withdrew, disqualified, left the team. */}
          {(b.out ?? []).map((r) => (
            <div key={r.playerId} className={'ch-qf-row ch-qf-lbrow is-none' + (r.playerId === data.viewerPlayerId ? ' is-me' : '')} role="row">
              <span role="cell">
                <Pos position={null} tied={false} move={null} />
              </span>
              <span role="rowheader" className="ch-qf-who">
                <Avatar name={r.name} id={r.playerId} size="sm" />
                <span>
                  <b>
                    {r.name}
                    {r.playerId === data.viewerPlayerId && <span className="ch-qf-you">You</span>}
                  </b>
                  <small>{r.out ? ENTRY_OUT_LABEL[r.out].label : ''}</small>
                </span>
              </span>
              <span role="cell" className="r ch-qf-num">
                {r.played}/{data.numRounds}
              </span>
              <span role="cell" className="r ch-qf-num">
                {r.avg != null ? formatFixed(r.avg) : '—'}
              </span>
              <span role="cell" className="r ch-qf-num">
                {r.total ?? '—'}
              </span>
              <span role="cell" className="r">
                <ToParPlate value={r.toPar} />
              </span>
              <span role="cell" />
              <span role="cell" />
            </div>
          ))}
        </div>
      </div>
      <p className="ch-qf-cap">
        {boardCaption(b, data.picks, data.numRounds, status, coach)}
      </p>
    </section>
  );
}

function CutLine({ text, muted = false }: { text: string; muted?: boolean }) {
  return (
    <div role="row">
      <span role="cell" className={'ch-qf-line' + (muted ? ' ch-qf-line--muted' : '')}>
        <span>{text}</span>
      </span>
    </div>
  );
}

function Tray({ row }: { row: ChQRow }) {
  return (
    <>
      <p className="ch-qf-tray__avg">
        {row.avg != null ? `Average ${formatFixed(row.avg)} over ${plural(row.played - row.shortRounds, '18-hole round')}` : 'No 18-hole round to average yet'}
        {row.shortRounds > 0 && ` · ${plural(row.shortRounds, 'shorter round')} left out of the average`}
      </p>
      {/* The cards stream in behind the standings: until they do each round shows its own head over a card-sized placeholder. */}
      <Streamed
        fallback={row.rounds.map((rd, i) => (
          <ScorecardShell key={rd.id} round={rd} code={i === 0 ? 'CH-09410' : undefined} dropped={row.dropped?.includes(rd.id)}>
            <CardBodySkeleton />
          </ScorecardShell>
        ))}
      >
        {(s) => <TrayCards row={row} s={s} />}
      </Streamed>
    </>
  );
}

function TrayCards({ row, s }: { row: ChQRow; s: ChQDetailSecondary }) {
  const { refresh, refreshing } = useRefresh();
  return (
    <>
      {s.holesError && (
        <InlineNotice code="CH-09205" title="Scorecards didn’t load" body="The totals above are right; the hole-by-hole cards are missing until they load." onRetry={refresh} retrying={refreshing} />
      )}
      {row.rounds.map((rd) => (
        <Scorecard key={rd.id} round={rd} dropped={row.dropped?.includes(rd.id)} holes={s.holesError ? undefined : (s.holes[rd.id] ?? [])} />
      ))}
    </>
  );
}

/** One round's card frame: its head (the round, the course and day, the total: all in the standings) over `children`. */
function ScorecardShell({ round, code, dropped, children }: { round: ChQRound; code?: string; dropped?: boolean; children: ReactNode }) {
  const meta = [round.course, dayLabel(round.date)].filter(Boolean).join(' · ');
  return (
    <div className="ch-qf-sc" data-ch-code={code}>
      <div className="ch-qf-sc__h">
        <b>Round {round.number}</b>
        <span className="ch-num">
          {meta}
          {round.total != null && ` · ${round.total}`}
          {dropped && <span> · Dropped, not counted</span>}
        </span>
      </div>
      {children}
    </div>
  );
}

/** One round's card: hole, par and score, with Out, In and total. */
function Scorecard({ round, holes, dropped }: { round: ChQRound; holes: ChQHole[] | undefined; dropped?: boolean }) {
  const meta = [round.course, dayLabel(round.date)].filter(Boolean).join(' · ');
  if (holes === undefined) return null;
  const front = holes.filter((h) => h.n <= 9);
  const back = holes.filter((h) => h.n > 9);
  const sum = (list: ChQHole[], k: 'par' | 'score') => (list.every((h) => h[k] != null) ? list.reduce((s, h) => s + (h[k] as number), 0) : null);
  return (
    <ScorecardShell round={round} dropped={dropped}>
      {holes.length === 0 ? (
        <p className="ch-qf-sc__none" data-ch-code="CH-09308">
          No hole-by-hole card for this round. Only the total was recorded.
        </p>
      ) : (
        <ScrollRegion label={`Round ${round.number} scorecard`}>
          <table className="ch-qf-strip">
            <caption className="ch-sr-only">
              Round {round.number} scorecard{meta ? `, ${meta}` : ''}
            </caption>
            <thead>
              <tr>
                <th scope="col">Hole</th>
                {front.map((h) => (
                  <th key={h.n} scope="col">
                    {h.n}
                  </th>
                ))}
                {front.length > 0 && back.length > 0 && (
                  <th scope="col" className="is-sum">
                    Out
                  </th>
                )}
                {back.map((h) => (
                  <th key={h.n} scope="col">
                    {h.n}
                  </th>
                ))}
                {back.length > 0 && front.length > 0 && (
                  <th scope="col" className="is-sum">
                    In
                  </th>
                )}
                <th scope="col" className="is-sum">
                  Tot
                </th>
              </tr>
            </thead>
            <tbody>
              <tr className="is-par">
                <th scope="row">Par</th>
                {front.map((h) => (
                  <td key={h.n}>{h.par}</td>
                ))}
                {front.length > 0 && back.length > 0 && <td className="is-sum">{sum(front, 'par') ?? '—'}</td>}
                {back.map((h) => (
                  <td key={h.n}>{h.par}</td>
                ))}
                {back.length > 0 && front.length > 0 && <td className="is-sum">{sum(back, 'par') ?? '—'}</td>}
                <td className="is-sum">{sum(holes, 'par') ?? '—'}</td>
              </tr>
              <tr>
                <th scope="row">Score</th>
                {front.map((h) => (
                  <td key={h.n}>
                    <ScoreMark score={h.score} par={h.par} size="sm" />
                  </td>
                ))}
                {front.length > 0 && back.length > 0 && <td className="is-sum">{sum(front, 'score') ?? '—'}</td>}
                {back.map((h) => (
                  <td key={h.n}>
                    <ScoreMark score={h.score} par={h.par} size="sm" />
                  </td>
                ))}
                {back.length > 0 && front.length > 0 && <td className="is-sum">{sum(back, 'score') ?? '—'}</td>}
                <td className="is-sum">{sum(holes, 'score') ?? round.total ?? '—'}</td>
              </tr>
            </tbody>
          </table>
        </ScrollRegion>
      )}
    </ScorecardShell>
  );
}

/** A round's column title; the course it is on is its tooltip, which streams in with the rest of the courses. */
function RoundHead({ n }: { n: number }) {
  return <Streamed fallback={`R${n}`}>{(s) => <span title={s.roundCourses.find((c) => c.number === n)?.course ?? undefined}>R{n}</span>}</Streamed>;
}

function RoundByRound({ board, numRounds, name }: { board: ChQBoard; numRounds: number; name: string }) {
  const cols = `36px minmax(120px, 1fr) ${Array.from({ length: numRounds }, () => '52px').join(' ')} 56px 60px`;
  const minWidth = 36 + 120 + numRounds * 52 + 56 + 60 + (numRounds + 4) * 12 + 24;
  return (
    <section className="ch-qf-panel" aria-labelledby="ch-qf-rbr">
      <div className="ch-qf-panel__head">
        <div>
          <h2 id="ch-qf-rbr">Round-by-round scores</h2>
          <p>Gross strokes · coach only</p>
        </div>
        <ExportStandings name={name} board={board} numRounds={numRounds} />
      </div>
      <ScrollRegion label="Round-by-round scores, scrolls sideways" className="ch-qf-table">
        <div role="table" aria-labelledby="ch-qf-rbr" style={{ minWidth }}>
          <div role="rowgroup">
            <div className="ch-qf-row ch-qf-row--head" role="row" style={{ gridTemplateColumns: cols }}>
              <span role="columnheader">#</span>
              <span role="columnheader">Player</span>
              {Array.from({ length: numRounds }, (_, i) => (
                <span key={i} role="columnheader" className="r">
                  <RoundHead n={i + 1} />
                </span>
              ))}
              <span role="columnheader" className="r">
                Total
              </span>
              <span role="columnheader" className="r">
                To par
              </span>
            </div>
          </div>
          <div role="rowgroup">
            {board.rows.map((r) => (
              <div key={r.playerId} className="ch-qf-row ch-qf-row--flat" role="row" style={{ gridTemplateColumns: cols }}>
                <span role="cell" className="ch-qf-pos">
                  {positionLabel(r)}
                </span>
                <span role="rowheader" className="ch-qf-who">
                  <b>{r.name}</b>
                </span>
                {Array.from({ length: numRounds }, (_, i) => {
                  const rd = r.rounds.find((x) => x.number === i + 1);
                  return (
                    <span key={i} role="cell" className="r ch-qf-num">
                      {rd?.total != null ? <span className={rd.toPar != null && rd.toPar < 0 ? 'is-under' : undefined}>{rd.total}</span> : <span className="ch-qf-dash">—</span>}
                    </span>
                  );
                })}
                <span role="cell" className="r ch-qf-num">
                  <b>{r.total ?? '—'}</b>
                </span>
                <span role="cell" className="r">
                  <ToPar value={r.toPar} />
                </span>
              </div>
            ))}
          </div>
        </div>
      </ScrollRegion>
    </section>
  );
}
