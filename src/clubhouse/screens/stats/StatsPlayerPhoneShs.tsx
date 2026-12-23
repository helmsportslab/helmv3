'use client';

import { DigitRoll } from '../../ui/DigitRoll';
import { HeroCount } from '../../ui/HeroCount';
import { Flag, MessageSquare, Plus, Share } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import type { ChPlayerProfile } from '../../data/stats-player';
import { basisWords, clearFilters, hasRange, isFiltered, rangeOf, type ChFilter, type ChRange } from '../../data/stats-filter';
import { playerInsight } from '../../data/stats-insight';
import { formatAvg, formatFixed, formatHcp, formatSigned, formatToPar } from '../../lib/format';
import { NoData } from '../../ui/NoData';
import { TERMS } from '../../lib/glossary';
import { haptic } from '../../lib/haptics';
import { plural, pluralWord } from '../../lib/plural';
import { sgBaseline, sgScale } from '../../lib/sg';
import { chTrail } from '../../lib/track';
import { stepBackTo, useBackTo } from '../../lib/back-to';
import { useArrivalPainted } from '../../lib/use-painted';
import { rebuiltHref } from '../../shell/nav';
import { postRoundHref } from '../home/player-links';
import { useRefresh } from '../../lib/use-refresh';
import { useSegFade } from './seg-fade';
import { PhoneTop } from '../../shell/phone-chrome';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { LargeTitle } from '../../ui/LargeTitle';
import { InlineNotice, FAILURE_COPY } from '../../ui/Notices';
import { PhoneIconAction } from '../../ui/PhoneBar';
import { SectionBoundary } from '../../ui/SectionBoundary';
import { EmptyState } from '../../ui/States';
import { useToast } from '../../ui/Toast';
import { FigureGauge, SgChangeChip } from './charts';
import { hashOf, type StatsDetailId, type StatsPlayerDetailId } from './detail-route';
import { ROUND_TYPE } from './detail';
import { devMetric, devProgress, devTitle, devValue, goalLine, progressOf } from './dev-format';
import { FocusLoop } from './FocusLoop';
import { GameDetail, type ChReadsSource } from './GameDetail';
import { GoalSetButton, GoalStatus, GoalSuggestions } from './Goals';
import { legReadout, sgLegRows } from './leg-rows';
import { statsBackLink } from './links';
import { GoalBar, MiniDiverging, MiniRails, RoundStrip, RoundTicker, type MiniRailRow } from './MiniCharts';
import { CACHE_ERROR, countWords, shotsWords } from './notes';
import { sgIsEstimate, sgMixWords } from '../../data/stats-sg-mix';
import { ProposalAnswer } from './ProposalAnswer';
import { RoundsExtra } from './RoundsExtra';
import { RoundTrend } from './RoundTrend';
import { trendRounds } from './round-trend';
import { FLOORS, halvesChange, halvesTone, type FloorKind } from '../../lib/stats-signal';
import { missSplit } from './miss-split';
import { lieNote, lieRate } from './sample-rows';
import { ScoringFeatureChart } from './ScoringFeatureChart';
import { AgainstBefore, COMPARE_ROWS, Ribbon, SHS_HOW } from './ShsBlocks';
import {
  changeBars,
  divergeAt,
  divergeBar,
  driveSplit,
  glanceTiles,
  hasPrevious,
  keyFigure,
  scoringChange,
  sgWait,
  sgReady,
  sgTone,
  rosterSgLine,
  strongestAndLeak,
  alsoChanged,
  changeSentence,
  halvesSentence,
  measureName,
  windowLabel,
  windowShort,
} from './shs-figures';
import { FilterEmpty, NineHint, StatsFilter } from './StatsFilter';
import { DeskDetail, DeskOverview, useDeskReturn } from './DeskPane';
import { DetailHero, StatsDetailScreen } from './StatsDetailScreen';
import { ShsCard, ShsChangeChip, ShsChevron, ShsIcon, ShsPill, SummaryCard, type ShsIconName } from './SummaryCard';
import { useStatsDetail, type StatsArrivalState } from './use-stats-detail';
import { useStuck, WindowCrossfade } from './shs-motion';
import { useChReducedMotion } from '../../lib/reduced-motion';
import { CH_TYPE_SCALE_EVENT } from '../../lib/dynamic-type';
import { filterKey } from './shs-figures';
import { WindowSwitch, withPick } from './WindowSwitch';

const PARTS: ReadonlyArray<{ id: 'tee' | 'approach' | 'short' | 'putting'; name: string; icon: ShsIconName; leg: string }> = [
  { id: 'tee', name: 'Off the tee', icon: 'tee', leg: 'tee' },
  { id: 'approach', name: 'Approach', icon: 'target', leg: 'approach' },
  { id: 'short', name: TERMS.shortGame.long, icon: 'chip', leg: 'around' },
  { id: 'putting', name: 'Putting', icon: 'putt', leg: 'putting' },
];

const DETAIL_TITLE: Readonly<Record<StatsPlayerDetailId, string>> = {
  scoring: 'Scoring',
  sg: 'Strokes gained',
  tee: 'Off the tee',
  approach: 'Approach',
  short: TERMS.shortGame.long,
  putting: 'Putting',
  rounds: 'Rounds',
  goals: 'Goals',
};

/** Text Size Larger and XXL (1.24 and up) reflow the page (08 criterion 20). Read once, and again only when the scale itself is written. */
export function useBigText(): boolean {
  const [big, setBig] = useState(false);
  useEffect(() => {
    const read = () => setBig(parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ch-type-scale')) >= 1.2);
    read();
    window.addEventListener(CH_TYPE_SCALE_EVENT, read);
    return () => window.removeEventListener(CH_TYPE_SCALE_EVENT, read);
  }, []);
  return big;
}

/**
 * My stats on the phone and the desk (stats-home): one scroll of summary cards under a sticky window switch, each
 * pushing a detail with the house push. No large title, and section names on the page, as drawn (Nick, 31 Oct). Nothing today's phone
 * shows is removed; each block has a home (02 "Where today's content goes").
 */
export function StatsPlayerPhoneShs({
  data,
  initialTab,
  initialArea,
  reads,
  playerHref,
  messageHref,
  windowShown,
  spanShown,
  onFilter,
  onBackToTeam,
  onAddFocus,
  onRetry,
  updating,
  desk = false,
}: {
  /**
   * The desktop page (stats-home, "Desktop"): the same cards as a bento on a flat canvas, and the chosen area's drill beside them
   * instead of pushed over them. No phone bar and no push; the page's own head is the caller's.
   */
  desk?: boolean;
  data: ChPlayerProfile;
  initialTab?: string;
  /** The address's production `?area=`: opens that area's detail, like a hash. */
  initialArea?: string;
  reads?: ChReadsSource;
  playerHref: string;
  messageHref: string | null;
  windowShown?: ChRange;
  /** The span being loaded (This season, All time), from the tap, as `windowShown` is. */
  spanShown?: 'season' | 'all';
  onFilter: (next: ChFilter) => void;
  onBackToTeam: () => void;
  onAddFocus: (() => void) | null;
  onRetry: () => void;
  /** The change-in-flight note, in the sticky controls. */
  updating?: ReactNode;
}) {
  const coach = data.viewer === 'coach';
  // Opened from Roster, Back is Roster (as the desktop's link); otherwise Team stats. It steps back to that page when it was the one before,
  // so the list keeps its place, and opens it otherwise (lib/back-to).
  const opener = statsBackLink(useSearchParams()?.get('from') ?? null);
  const backToRoster = useBackTo('/golf/dashboard/roster');
  const goBack = () => {
    if (opener) backToRoster();
    else if (!stepBackTo('/golf/dashboard/stats')) onBackToTeam();
  };
  const toast = useToast();
  const big = useBigText();
  const ctlRef = useRef<HTMLDivElement | null>(null);
  useSegFade(ctlRef);
  const below = useArrivalPainted();
  const w = data.win;
  const first = data.firstName;
  const filtered = isFiltered(data.filter);
  const failed = data.roundsError;
  const noRounds = !failed && w.rounds === 0;
  // A window or filter with nothing in it, not a player with no rounds: Season on 1 August, say (CP-123, CP-124).
  const emptyFilter = noRounds && (filtered || data.window !== 'last10');
  const firstRun = noRounds && !emptyFilter;
  const early = !failed && !noRounds && w.effRounds < 3;
  const noShots = !failed && !noRounds && !early && w.effSgRounds < 3;
  const showFilter = !failed && (data.filterOptions.total > 0 || filtered);
  const arrivalState: StatsArrivalState = failed ? 'failed' : noRounds ? 'empty' : 'ready';

  const { detail, open, close, replace, saveScroll, detailScroll, restoreTo } = useStatsDetail({ screen: 'player', tab: initialTab, area: initialArea, state: arrivalState });
  const backLabel = coach ? 'Player stats' : 'My stats';

  const share = async () => {
    const url = `${window.location.origin}${playerHref}`;
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ title: `${data.name} · stats`, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      toast({ title: 'Link copied', body: `Coaches on your team can open ${first}’s stats from it.` });
    } catch (e) {
      // Closing the share sheet is not a failure; a share or copy the browser refused is told, not reported.
      if (e instanceof DOMException && e.name === 'AbortError') return;
      chTrail('stats share failed');
      haptic('error');
      toast({ tone: 'error', title: 'Couldn’t share the link', body: 'Your browser blocked it. Try again, or copy the address from the browser.', code: 'CH-5002' });
    }
  };

  // On a desk a card opens its drill across the page (look-09, Nick 21 Nov 2026: "Full width, back to overview"); Back returns to
  // the overview where it was. Nothing is pushed or written to the address.
  const [deskPick, setDeskPick] = useState<StatsPlayerDetailId | null>(null);
  const deskReturn = useDeskReturn();
  // An address that named a drill opens it once; after Back the overview stays.
  const [seedGone, setSeedGone] = useState(false);
  const deskDetail: StatsPlayerDetailId | null = deskPick ?? (seedGone ? null : ((detail as StatsPlayerDetailId | null) ?? null));
  const go = (id: StatsDetailId, landOn?: string) => {
    setAnchor(landOn ?? null);
    if (desk) {
      if (!deskDetail) deskReturn.remember(root.current, id);
      setDeskPick(id as StatsPlayerDetailId);
    } else open(id);
  };
  const deskBack = () => {
    deskReturn.returning();
    setAnchor(null);
    setDeskPick(null);
    setSeedGone(true);
  };
  // The pane opens each drill at its top, or on the block the card named (What changed lands on "Against the N before").
  const [anchor, setAnchor] = useState<string | null>(null);
  const reduced = useChReducedMotion();
  const stuck = useStuck();
  const root = useRef<HTMLDivElement>(null);
  // A landing after a failed load or a Try again is not a first look: the feature chart's scrub hint stays quiet.
  const hadFailed = useRef(failed);
  if (failed) hadFailed.current = true;
  // Keys that open a detail move focus to Back; a finger doesn't (07 M-STATS-27).
  const keyboard = useRef(false);

  const controls = !firstRun && <div ref={ctlRef} className={desk ? 'ch-shs-dctl' : 'ch-shs-ctl' + (hasRange(data.filter) ? ' is-custom' : '') + (stuck ? ' is-stuck' : '')}>
          <div className="ch-shs-ctl__row">
            {/* One row for "which rounds": a window of the season, or All time at its end. */}
            <WindowSwitch value={windowShown ?? rangeOf(data.filter)} span={spanShown ?? data.filter.span ?? 'season'} onScope={(v) => onFilter(withPick(data.filter, v))} custom={hasRange(data.filter)} hook={desk ? undefined : 'stats-window-seg'} />
            {showFilter && <StatsFilter filter={data.filter} options={data.filterOptions} count={w.rounds} onChange={onFilter} codes={{ empty: 'CH-5320', pickEmpty: 'CH-5321', pickCap: 'CH-5322', range: 'CH-5102', holes: 'CH-5323' }} phone={!desk} hook="stats-filter" />}
          </div>
          {updating}
        </div>;
  // The four parts of the game. On a desk they stand as two columns, the long game beside the short game, on shared rows.
  const parts = (ids: ReadonlyArray<(typeof PARTS)[number]['id']>) => PARTS.filter((p) => ids.includes(p.id)).map((p) => <PartCard key={p.id} data={data} part={p} onOpen={() => go(p.id)} />);
  const roundsBlock = (
    <>
      <h2 className="ch-shs-sech">Rounds</h2>
      <SectionBoundary surface="stats.player.rounds" label="The rounds" code="CH-5206">
        <RoundsCard data={data} onOpen={() => go('rounds')} />
      </SectionBoundary>
    </>
  );
  const developmentBlock = (
    <>
      <h2 className="ch-shs-sech">Development</h2>
      <SectionBoundary surface="stats.player.development" label="Development" code="CH-5207">
        <GoalsCard data={data} onOpen={() => go('goals')} />
        {/* A write stays on the summary, so it never hides in a detail. */}
        {onAddFocus && (
          <Button data-ctl="CTL-P005-043" size="sm" leftIcon={Plus} onClick={onAddFocus}>
            Add focus area
          </Button>
        )}
      </SectionBoundary>
    </>
  );
  // On a desk with figures, Rounds and Development are one card each: they stand side by side instead of each leaving half a row empty.
  const paired = desk && !failed && !noRounds;
  const sheet = (
    <>
          {!filtered && noRounds && !firstRun && <NineHint code="CH-5324" filter={data.filter} options={data.filterOptions} who={coach ? `${first} has` : 'You have'} />}
          {failed && <FailedCard onRetry={onRetry} seen={data} />}
          {emptyFilter && (
            <section className="ch-shs-card ch-shs-empty">
              <FilterEmpty code="CH-5320" onClear={() => onFilter(clearFilters(data.filter))} />
            </section>
          )}
          {firstRun && <FirstRunCard coach={coach} first={first} />}
          {early && (
            <p className="ch-shs-few" role="note" data-ch-code="CH-5305">
              <b>From {plural(w.rounds, 'round')}.</b> Strokes gained starts from the third.
            </p>
          )}
          {noShots && (
            <p className="ch-shs-few" role="note" data-ch-code="CH-5308">
              Strokes gained needs three rounds posted with shots. {coach ? `${first} has` : 'You have'} {shotsWords(w.sgRounds, w.rounds, w.effSgRounds)} in this window, so strokes gained shows a dash until there are three.
            </p>
          )}

          {!failed && !noRounds && (
            <>
              <h2 className="ch-shs-sech">Overview</h2>
              <SectionBoundary surface="stats.player.overview" label="The overview" code="CH-5204">
                {data.cacheError && <InlineNotice code="CH-5213" title={CACHE_ERROR.title} body={CACHE_ERROR.body} onRetry={onRetry} />}
                <ScoringCard data={data} onOpen={() => go('scoring')} />
              </SectionBoundary>
              <SectionBoundary surface="stats.player.insight" label="What changed" code="CH-5204">
                <SummaryCard go="scoring" onOpen={() => go('scoring', 'against')} title="What changed" meta={windowLabel(data.filter)} ariaLabel={`What changed. ${windowLabel(data.filter)}. Open details`}>
                  <WhatChanged data={data} />
                </SummaryCard>
              </SectionBoundary>
              <ShsCard title="At a glance">
                <Glance data={data} onOpen={go} />
              </ShsCard>

              {below && (
                <>
                  {/* A coach is reading someone else's page: the section is the player's game, by name. */}
                  <h2 className="ch-shs-sech">{coach ? `${first}’s game` : 'Your game'}</h2>
                  <SectionBoundary surface="stats.player.strokesGained" label="Strokes gained" code="CH-5204">
                    <SgCard data={data} onOpen={() => go('sg')} />
                  </SectionBoundary>
                  <SectionBoundary surface="stats.player.game" label="Game detail" code="CH-5205">
                    {data.statsError ? (
                      <InlineNotice code="CH-5202" title="Shot-level detail didn’t load." body="Scores and rounds are correct. Try again." onRetry={onRetry} />
                    ) : data.stats && data.stats.roundsPlayed > 0 ? (
                      desk ? (
                        <div className="ch-shs-duo">
                          <div className="ch-shs-duo__col">{parts(['tee', 'approach'])}</div>
                          <div className="ch-shs-duo__col">{parts(['short', 'putting'])}</div>
                        </div>
                      ) : (
                        parts(['tee', 'approach', 'short', 'putting'])
                      )
                    ) : (
                      <section className="ch-shs-card" data-ch-wide="">
                        <EmptyState kind="filtered" compact code="CH-5301" title="No shot-by-shot rounds in this window." body="Game detail fills in from rounds posted hole by hole with shots. Totals-only rounds still count toward scoring." />
                      </section>
                    )}
                  </SectionBoundary>

                  {paired ? (
                    <div className="ch-shs-duo">
                      <div className="ch-shs-duo__col">{roundsBlock}</div>
                      <div className="ch-shs-duo__col">{developmentBlock}</div>
                    </div>
                  ) : (
                    roundsBlock
                  )}
                </>
              )}
            </>
          )}

          {below && !paired && developmentBlock}
    </>
  );

  if (desk)
    return (
      <div ref={root} className="ch-shs ch-shs--desk" data-ch-shs-open={deskDetail ?? undefined}>
        {deskDetail ? (
          <DeskDetail detail={deskDetail} hash={hashOf(deskDetail)} title={DETAIL_TITLE[deskDetail]} back="Overview" anchor={anchor} onBack={deskBack} controls={controls}>
            <DetailBody id={deskDetail} data={data} reads={reads} onRetry={onRetry} coach={coach} onAddFocus={onAddFocus} onPart={(id) => go(id)} />
          </DeskDetail>
        ) : (
          <>
            {controls}
            <WindowCrossfade k={filterKey(data.filter)} off={false} reduced={reduced} className="ch-shs-desk is-alone">
              <DeskOverview onDrawn={deskReturn.restore}>{sheet}</DeskOverview>
            </WindowCrossfade>
          </>
        )}
      </div>
    );

  return (
    <div
      ref={root}
      className={'ch-shs' + (big ? ' is-big' : '')}
      onKeyDownCapture={(e) => {
        if (e.key === 'Enter' || e.key === ' ') keyboard.current = true;
      }}
      onPointerDownCapture={() => {
        keyboard.current = false;
      }}
    >
      {coach ? (
        <PhoneTop title="Player stats" heading={false} back={{ label: opener?.label ?? 'Team', onBack: goBack }} action={<PhoneIconAction data-ctl="CTL-P005-044" icon={Share} label={`Share ${first}’s stats`} onClick={() => void share()} />} />
      ) : (
        <>
          <PhoneTop title="My stats" heading={false} start />
          {/* F-0020: the bar's title is plain text (the page brings its own), so the page's one h1 is here, as Team stats'. */}
          <h1 className="ch-sr-only">My stats</h1>
        </>
      )}

      {/* While a detail is open the summary is out of reach of the keyboard and VoiceOver. */}
      <div inert={detail != null} aria-hidden={detail != null || undefined}>
        {coach && (
          <header className="ch-spm-head">
            <Avatar name={data.name} id={data.id} size="lg" />
            <span className="ch-spm-head__id">
              <LargeTitle>{data.name}</LargeTitle>
              {/* Each fact is one unbroken item that opens with its separator (`.ch-spm-facts`, stats.css): the three are wider than the
                  254pt beside the avatar on a 390pt phone, where the line broke inside a fact and the next line began with the dot. */}
              <p className="ch-num ch-spm-facts">
                {[data.classYear, failed ? null : `${plural(data.season.rounds, 'round')} this season`, data.handicap == null ? null : `${formatHcp(data.handicap)} ${TERMS.handicap.short}`]
                  .filter((x): x is string => !!x)
                  .map((fact, i) => (
                    <Fragment key={fact}>
                      {i > 0 && ' '}
                      <span>
                        {i > 0 && <i>· </i>}
                        {fact}
                      </span>
                    </Fragment>
                  ))}
              </p>
            </span>
            {messageHref && (
              <Link data-ctl="CTL-P005-045" href={messageHref} className="ch-spm-head__msg" aria-label={`Message ${first}`} data-ch-press="">
                <Icon icon={MessageSquare} size={18} />
              </Link>
            )}
          </header>
        )}

        {controls}

        <WindowCrossfade k={filterKey(data.filter)} off={false} reduced={reduced} className="ch-shs-sheet">
          {sheet}
        </WindowCrossfade>
      </div>

      <AnimatePresence initial={false}>
        {detail && (
          <StatsDetailScreen key="stats-detail" keyboard={keyboard.current} anchor={anchor} id={hashOf(detail)} title={DETAIL_TITLE[detail as StatsPlayerDetailId]} backLabel={backLabel} onBack={close} scrollRef={detailScroll} restoreScroll={restoreTo?.detail ?? null} onLeave={saveScroll} big={big}>
            <WindowCrossfade k={filterKey(data.filter)} off={false} reduced={reduced} className="ch-shs-d-sheet ch-shs-d-sheet--body">
              <DetailBody id={detail as StatsPlayerDetailId} data={data} reads={reads} onRetry={onRetry} coach={coach} onAddFocus={onAddFocus} onPart={replace} />
            </WindowCrossfade>
          </StatsDetailScreen>
        )}
      </AnimatePresence>
    </div>
  );
}

function FailedCard({ onRetry, seen }: { onRetry: () => void; /** The page's data: a new copy means the retry came back, so Try again works again. */ seen: unknown }) {
  const [busy, setBusy] = useState(false);
  useEffect(() => setBusy(false), [seen]);
  // The refresh's own transition ends even when the same data comes back, so Try again never goes dead (FID-STATS-4).
  const { refresh, refreshing } = useRefresh();
  void onRetry;
  useEffect(() => {
    if (!busy || refreshing) return;
    const t = window.setTimeout(() => setBusy(false), 1000);
    return () => window.clearTimeout(t);
  }, [busy, refreshing]);
  return (
    <section className="ch-shs-card ch-shs-failed">
      <InlineNotice code="CH-5201" title="Rounds didn’t load" retrying={busy || refreshing} retryHook="stats-retry" onRetry={() => {
        if (busy) return; // A second tap while it loads does nothing.
        setBusy(true);
        refresh();
      }} body={FAILURE_COPY.page} />
    </section>
  );
}

/** A player with no rounds yet. The player reads it as theirs; a coach opening the player reads it about them (by first name). */
function FirstRunCard({ coach = false, first }: { coach?: boolean; first?: string }) {
  const who = coach ? first || 'This player' : null;
  const post = postRoundHref();
  return (
    <section className="ch-shs-card ch-shs-empty">
      <EmptyState
        size="page"
        icon={Flag}
        title={who ? `${who}’s stats start with their first round` : 'Your stats start with your first round'}
        body={
          who
            ? `When ${who} finishes a round with shot tracking, this page fills in: their scoring average, strokes gained, greens, scrambling and putting, each against the Tour.`
            : 'Finish a round with shot tracking and this page fills in: your scoring average, strokes gained, greens, scrambling and putting, each against the Tour.'
        }
        // The way on (audit 10 Dec 2026, finding 21): the player's own page starts a round, where round entry is built for
        // them; a coach reading about a player has nothing to start here.
        action={
          !coach && post ? (
            <Button data-ctl="CTL-P005-054" variant="primary" href={post} leftIcon={Flag}>
              New round
            </Button>
          ) : undefined
        }
      />
    </section>
  );
}

/**
 * A scrubbed round's strokes gained, never "— SG". A round the coverage policy left out says how much was tracked, in Home's words
 * ("Tracked 11 of 18"); any other round without it says there is none.
 */
export const scrubSgWords = (sg: number | null | undefined, tracked?: { n: number; of: number }): string =>
  sg != null ? `${formatSigned(sg)} SG` : tracked ? `Tracked ${tracked.n} of ${tracked.of}` : 'No strokes gained for this round';

/** The one green card. A drag on its chart shows that round in the figures; release restores the average. */
function ScoringCard({ data, onOpen }: { data: ChPlayerProfile; onOpen: () => void }) {
  // One course's par across the window labels the dashed line; a mix has no one number to give it.
  const parValues = new Set(data.rounds.flatMap((r) => (r.toPar == null || r.holes !== 18 ? [] : [r.score - r.toPar])));
  const par = parValues.size === 1 ? [...parValues][0]! : null;
  const [read, setRead] = useState<number | null>(null);
  const rounds = trendRounds(data.rounds, 'score');
  const shown = rounds.filter((r) => r.value != null);
  const change = scoringChange(data);
  const round = read == null ? null : (data.rounds.find((r) => r.id === shown[read]?.id) ?? null);
  const label = windowLabel(data.filter);
  const showAvgLine = shown.length >= 3;
  return (
    <SummaryCard
      feature
      go="scoring"
      onOpen={onOpen}
      icon="flag"
      title="Scoring average"
      meta={round ? [round.date, round.type ? ROUND_TYPE[round.type] : null].filter(Boolean).join(' · ') : label}
      ariaLabel={`Scoring average ${formatFixed(data.win.avg)}, ${label}. Open details`}
    >
      <div className="ch-shs-figs">
        <div className="ch-shs-figline">
          <span className="ch-shs-fig">{round ? round.score : <HeroCount value={formatFixed(data.win.avg)} screen="stats-player" />}</span>
          <span className="ch-shs-fig-sub">
            {round ? (
              <>
                <span className={round.toPar != null && round.toPar < 0 ? 'ch-shs-under' : undefined}>{formatToPar(round.toPar)}</span> · {scrubSgWords(round.sg, round.sgTracked)}
              </>
            ) : data.win.toPar == null ? null : (
              `${formatToPar(data.win.toPar)} to par`
            )}
          </span>
        </div>
        <div className="ch-shs-delta">
          {round ? (
            <span>{round.course}</span>
          ) : (
            <ShsChangeChip change={change} />
          )}
        </div>
      </div>
      <ScoringFeatureChart rounds={rounds} tone={change.tone} onRead={setRead} />
      <div className="ch-shs-legend" aria-hidden="true">
        <span>
          <i className="ld" />
          Round
        </span>
        {showAvgLine && (
          <span>
            <i className={`ll ch-shs-fill-${change.tone}`} />
            5-round average
          </span>
        )}
        {par != null && (
          <span>
            <i className="lp" />
            Par {par}
          </span>
        )}
      </div>
    </SummaryCard>
  );
}

/** The sentence (the honest insight, past its error only) and the two bars. Under four rounds it says when it will have something. */
function WhatChanged({ data }: { data: ChPlayerProfile }) {
  const scores = trendRounds(data.rounds, 'score').filter((r) => r.value != null);
  const insightFirst = hasPrevious(data) ? playerInsight(data) : null;
  const bars = changeBars(data, insightFirst?.state === 'changes' ? insightFirst.lines[0]?.subject : undefined);
  if (scores.length < 4)
    return (
      <p className="ch-shs-hl">
        {plural(scores.length, 'round')} so far, averaging {formatFixed(data.win.avg)}. Once there are a few more, this card says what changed and why.
      </p>
    );
  const insight = insightFirst;
  return (
    <>
      {insight?.state === 'changes' ? (
        <p className="ch-shs-hl">{changeSentence(insight.lines)}</p>
      ) : insight?.state === 'none' ? (
        <p className="ch-shs-hl">Nothing has moved past its usual round-to-round spread {insight.against}.</p>
      ) : (
        <p className="ch-shs-hl">
          {plural(scores.length, 'round')}, averaging {formatFixed(data.win.avg)}. {halvesSentence(data)}
        </p>
      )}
      {bars.length > 0 && (
        <div className="ch-shs-cmp" aria-hidden="true" data-ch-stats-changed={bars[0]!.measure}>
          {/* The bars are one measure and say which; a figure that is not a rate is two dots on a scale with its two ends named (CH-04). */}
          <div className="ch-shs-cmp-h">{measureName(bars[0]!.measure)}</div>
          {bars.map((b) => (
            <div className="ch-shs-cmp-row" key={b.label}>
              <span className="k ch-num">{b.label}</span>
              <span className={'ch-shs-cmp-track' + (b.width == null ? ' is-dot' : '')}>
                {b.width != null ? <i className={`ch-shs-fill-${b.tone}`} style={{ width: `${formatFixed(b.width, 1)}%` }} /> : <i className={`ch-shs-fill-${b.tone}`} style={{ left: `${formatFixed(b.at ?? 50, 1)}%` }} />}
              </span>
              <span className="v">{formatFixed(b.value)}{b.unit}</span>
            </div>
          ))}
          {bars[0]!.width == null && (
            <div className="ch-shs-cmp-ends">
              <span>Worse</span>
              <span>Better</span>
            </div>
          )}
        </div>
      )}
      {insight?.state === 'changes' && alsoChanged(insight.lines) && <p className="ch-shs-also">{alsoChanged(insight.lines)}</p>}
    </>
  );
}

function Glance({ data, onOpen }: { data: ChPlayerProfile; onOpen: (id: StatsDetailId) => void }) {
  return (
    <div className="ch-shs-glance">
      {glanceTiles(data).map((t) => (
        <button data-ctl="CTL-P005-046"
          key={t.label}
          type="button"
          className="ch-shs-gc"
          data-ch="stats-glance"
          onClick={() => {
            haptic('select');
            onOpen(t.go);
          }}
        >
          {/* F-0011 (WCAG 2.5.3): named by what it shows, in order, then where it goes; the spaces between the parts are not
              drawn (the tile is a grid) but keep them apart in the name. */}
          <span className="t">{t.label}</span>{' '}
          <span className={'v' + (t.value == null ? ' ch-shs-none' : '')}>
            {t.value ?? <NoData />}
            {t.value != null && t.unit && <small>{t.unit}</small>}
          </span>{' '}
          <span className="m ch-num">{t.meta}</span>
          <span className="ch-sr-only">{`. Open ${DETAIL_TITLE[t.go]}`}</span>
        </button>
      ))}
    </div>
  );
}

function SgCard({ data, onOpen }: { data: ChPlayerProfile; onOpen: () => void }) {
  const ready = sgReady(data);
  const rows = sgLegRows(data, data.viewer === 'coach').filter((r) => !r.total);
  const said = strongestAndLeak(rows);
  const tone = sgTone(data.win.sgPerRound, ready);
  // Where the rounds' strokes gained came from (stats-sg-mix.ts): a figure that is all estimate is marked as one, and a mixed one says
  // how many rounds were shot-tracked. Nothing is added when every round was.
  const est = ready && sgIsEstimate(data.sgMix);
  const mix = ready ? sgMixWords(data.sgMix) : null;
  return (
    <SummaryCard go="sg" onOpen={onOpen} title="Strokes gained" meta="vs Tour" ariaLabel={`Strokes gained ${ready ? `${formatSigned(data.win.sgPerRound)}${est ? ', an estimate,' : ''}` : 'no value'} a round against the Tour. Open details`}>
      <div className="ch-shs-sb is-one">
        <div>
          <span className={`ch-shs-bigv${tone === 'flat' ? '' : ` ch-shs-${tone}`}${ready ? '' : ' ch-shs-none'}`}>
            {/* W12: a player's SG total, a named hero figure, rolls its changed digits on a new window (ui/DigitRoll); another player is a new figure, keyed so it shows still. */}
            {ready ? <DigitRoll key={data.id} value={formatSigned(data.win.sgPerRound)} countIn="stats-player" /> : <NoData />}
            {est && <small>est.</small>}
          </span>
          {/* The card's one caption also says why a college player's figure sits below zero (Q1, owner 12 Nov 2026). */}
          <div className="ch-shs-cap">{ready ? `Strokes a round. ${sgBaseline(data.tour).why}` : sgWait(data)}</div>
          {rosterSgLine(data.rosterSg) && <p className="ch-shs-mini-cap">{rosterSgLine(data.rosterSg)}</p>}
          {mix && (
            <p className="ch-shs-mini-cap" data-ch-sg-mix="">
              {mix}
            </p>
          )}
        </div>
      </div>
      <MiniDiverging rows={rows} ready={ready} />
      {ready && earlyLegsNote(rows) && <p className="ch-shs-mini-cap">{earlyLegsNote(rows)}</p>}
      {ready && said && (
        <p className="ch-shs-sumfoot" data-ch-sg-said={said.early ? 'early' : 'steady'}>
          {said.early && `Early read from ${plural(Math.round(data.win.sgRounds), 'round')}. `}
          Strongest: <b>{said.strongest}</b>.{said.leak && (
            <>
              {' '}
              Biggest leak: <b>{said.leak.label}</b>, {formatFixed(Math.abs(said.leak.value))} a round.
            </>
          )}
        </p>
      )}
    </SummaryCard>
  );
}

const legValue = (data: ChPlayerProfile, leg: string): number | null => (data.win.sgLegs as Record<string, number | null>)[leg] ?? null;

/** What a card's rails leave out or draw as an outline, said once under them: the counts themselves are on the part's own page. */
function railNote(rows: readonly MiniRailRow[], short: boolean, kind: FloorKind): string | undefined {
  const f = FLOORS[kind];
  return [short && `A dash has under ${plural(f.show, f.unit)}`, rows.some((r) => r.early) && `Outlined bars are early reads, under ${plural(f.early, f.unit)}`].filter(Boolean).join('. ') || undefined;
}

/** The rails each part card draws: real bands held to their floors, and a Tour tick only for a loaded standard. */
export function partRails(data: ChPlayerProfile, part: string): { rows: MiniRailRow[]; /** What the rows measure, over them. */ axis: string; note?: string } | null {
  const s = data.stats;
  if (!s) return null;
  const card = (kind: FloorKind, axis: string, bands: ReadonlyArray<{ label: string; value: number | null | undefined; n: number; tour?: number | null }>) => {
    let short = false;
    const rows = bands.map(({ label, value, n, tour }): MiniRailRow => {
      const r = lieRate(kind, value, n);
      short ||= r.needs != null;
      return { label, value: r.value, ...(tour === undefined ? {} : { tour }), ...(r.early ? { early: true } : {}) };
    });
    return { rows, axis, note: railNote(rows, short, kind) };
  };
  if (part === 'approach') {
    const n = s.girCountByDistance;
    return card('greens', 'Greens hit, by yards out', [
      { label: '50–75', value: s.girPct50_75, n: n['50_75'] },
      { label: '75–100', value: s.girPct75_100, n: n['75_100'] },
      { label: '100–125', value: s.girPct100_125, n: n['100_125'] },
      { label: '125–150', value: s.girPct125_150, n: n['125_150'] },
      { label: '150–175', value: s.girPct150_175, n: n['150_175'] },
      { label: '175–200', value: s.girPct175_200, n: n['175_200'] },
      { label: '200+', value: s.girPct200Plus, n: n['200_plus'] },
    ]);
  }
  if (part === 'short')
    return card('scramble', 'Up and down', [
      { label: 'All chances', value: s.scramblingPercentage, n: s.scrambleAttempts },
      { label: 'From sand', value: s.sandSavePercentage, n: s.sandSaveAttempts, tour: data.bench.scrambling_pct_sand ?? null },
      { label: 'Inside 10 yds', value: s.scramblingPct0_10, n: s.scrambleCountByDistance['0_10'] },
      { label: 'From the fringe', value: s.scramblingPctFringe, n: s.scrambleFringeAttempts },
    ]);
  if (part === 'putting') {
    // The middle four of the six real bands, as drawn (3–5 to 15–25 ft, each with its Tour tick).
    const bands = (data.puttBands ?? []).slice(1, 5).map((b) => ({ label: b.label, value: b.attempts ? (b.made / b.attempts) * 100 : null, n: b.attempts, tour: b.bench }));
    return bands.length ? card('make', 'Putts made, by distance', bands) : null;
  }
  return null;
}

export function partStrip(data: ChPlayerProfile, part: string): Array<{ t: string; v: string | null; unit?: string; note?: string }> {
  const s = data.stats;
  if (!s) return [];
  const yds = (v: number | null | undefined) => (v == null ? null : String(Math.round(v)));
  /** A percent with the shots it comes from; under its floor, what it needs. */
  const rate = (t: string, kind: FloorKind, value: number | null | undefined, n: number, unit: 'approach' | 'missed green') => {
    const r = lieRate(kind, value, n, unit);
    return { t, v: r.value == null ? null : String(Math.round(r.value)), unit: '%', note: r.needs ?? `${lieNote(n, unit)}${r.early ? ', early read' : ''}` };
  };
  if (part === 'tee')
    return [
      { t: 'All tee shots', v: yds(s.drivingDistanceAvg), unit: ' yds' },
      { t: 'Driver', v: yds(s.drivingDistanceDriverOnly), unit: ' yds' },
      { t: 'Other tee shots', v: yds(s.drivingDistanceNonDriverOnly), unit: ' yds' },
    ];
  if (part === 'approach')
    return [
      rate('From the fairway', 'greens', s.girPctFromFairway, s.girCountFromFairway, 'approach'),
      rate('From the rough', 'greens', s.girPctFromRough, s.girCountFromRough, 'approach'),
      rate('Missed short', 'miss', s.approachMissTotal > 0 ? missSplit(s).short : null, s.approachMissTotal, 'missed green'),
    ];
  // The 5 to 10 ft make rate is one of the rails above, so it is not said again here.
  if (part === 'putting') return [{ t: 'Three-putts / round', v: s.threePuttsPerRound == null ? null : formatFixed(s.threePuttsPerRound) }];
  return [];
}

/** What fills a part whose rows are all empty, said once in their place. */
const PART_WAITS: Readonly<Record<(typeof PARTS)[number]['id'], string>> = {
  tee: 'Driving distance shows once tee shots are logged.',
  approach: `Greens by distance show after ${FLOORS.greens.show} approaches from one distance.`,
  short: `Up and down rates show after ${FLOORS.scramble.show} chances.`,
  putting: `Make rates show after ${FLOORS.make.show} putts from one distance.`,
};

function PartCard({ data, part, onOpen }: { data: ChPlayerProfile; part: (typeof PARTS)[number]; onOpen: () => void }) {
  const kf = keyFigure(data, part.id);
  const ready = sgReady(data);
  const sg = legValue(data, part.leg);
  const s = data.stats;
  const rails = partRails(data, part.id);
  const strip = partStrip(data, part.id);
  const tee = part.id === 'tee' && s && s.fairwayOpportunities > 0 ? driveSplit(s) : null;
  // Rows with nothing in them are left out, and one line says what fills them; the headline already says it when it waits too.
  const railsOn = rails != null && rails.rows.some((r) => r.value != null);
  const stripOn = strip.some((x) => x.v != null);
  const waits = !kf.needs && ((rails != null && !railsOn) || (strip.length > 0 && !stripOn)) ? PART_WAITS[part.id] : null;
  return (
    <SummaryCard go={part.id} onOpen={onOpen} icon={part.icon} title={part.name} ariaLabel={`${part.name}: ${kf.label} ${kf.value == null ? 'no value' : `${kf.value}${kf.unit}`}. Open details`}>
      <div className="ch-shs-kfr">
        <div>
          <span className={'ch-shs-bigv' + (kf.value == null ? ' ch-shs-none' : '')}>
            {kf.value ?? <NoData />}
            {kf.value != null && kf.unit && <small>{kf.unit}</small>}
          </span>
          <div className="ch-shs-cap ch-num">
            {kf.label}
            {kf.tour ? ` · ${kf.tour}` : ''}
            {kf.needs ? ` · ${kf.needs}` : ''}
          </div>
        </div>
        {ready && sg != null && <ShsPill tone={sgTone(sg)}>{formatSigned(sg)} SG</ShsPill>}
      </div>
      {tee && (
        <>
          <div className="ch-shs-stack" aria-hidden="true">
            {tee.map((x) => (
              <span key={x.label} className={x.cls} style={{ flexGrow: x.count }} />
            ))}
          </div>
          <div className="ch-shs-mini-key">
            {tee.map((x) => (
              <span key={x.label}>
                {x.label} <b>{x.p}%</b>
              </span>
            ))}
          </div>
        </>
      )}
      {rails && railsOn && <MiniRails rows={rails.rows} axis={rails.axis} note={rails.note} />}
      {stripOn && (
        <div className="ch-shs-strip">
          {strip.map((x) => (
            <div key={x.t}>
              <span className="t">{x.t}</span>
              <span className={'v' + (x.v == null ? ' ch-shs-none' : '')}>
                {x.v ?? <NoData />}
                {x.v != null && x.unit && <small>{x.unit}</small>}
              </span>
              {x.note && <span className="t ch-num">{x.note}</span>}
            </div>
          ))}
        </div>
      )}
      {waits && <p className="ch-shs-mini-cap">{waits}</p>}
    </SummaryCard>
  );
}

/** The window's rounds oldest first, for the ticker. */
const tickerRounds = (data: ChPlayerProfile) => [...data.rounds].reverse().map((r) => ({ id: r.id, score: r.score }));

function RoundsCard({ data, onOpen }: { data: ChPlayerProfile; onOpen: () => void }) {
  const best = data.extra.bests.score;
  const label = windowLabel(data.filter);
  const n = data.win.rounds;
  return (
    <SummaryCard go="rounds" onOpen={onOpen} title="Round by round" meta={label} ariaLabel={`Round by round: ${plural(n, 'round')}${best ? `, best ${best.value}` : ''}. Open details`}>
      <div className="ch-shs-rcount">
        <span className="ch-shs-bigv">
          {n}
          <small>{pluralWord(n, 'round', 'rounds')}</small>
        </span>
        {best && n > 1 && (
          <div className="ch-shs-cap ch-num">
            Best {best.value} · {best.date}
          </div>
        )}
      </div>
      <RoundStrip rounds={tickerRounds(data)} />
      {n > 1 && (
        <div className="ch-shs-mini-cap ch-shs-axis" aria-hidden="true">
          <span>Oldest</span>
          <span>Newest</span>
        </div>
      )}
    </SummaryCard>
  );
}

interface RingItem {
  id: string;
  title: string;
  progress: number | null;
  centre: string;
  line: string;
  start: string;
  target: string;
}

/** Bars only from `progressOf`, never invented (criterion 46): goals first, then the coach's focus areas. */
function ringItems(data: ChPlayerProfile): RingItem[] {
  const goals = data.goals
    // Being worked on, or waiting for a first round to start from: a missed, ended or dropped goal is not active.
    .filter((g) => g.state == null || g.state === 'active' || g.state === 'pending_baseline')
    .map((g) => {
      const metric = devMetric(g.title, g.metric);
      return { id: g.id, title: devTitle(g.title), progress: progressOf(g.baseline, g.current, g.target), centre: devValue(g.current, metric), line: goalLine(g), start: devValue(g.baseline, metric), target: devValue(g.target, metric) };
    });
  const areas = data.focusAreas
    .filter((f) => f.status === 'active')
    .map((f) => {
      const metric = devMetric(f.title, f.metric);
      return { id: f.id, title: devTitle(f.title), progress: progressOf(f.baseline, f.current, f.target), centre: devValue(f.current, metric), line: devProgress(f), start: devValue(f.baseline, metric), target: devValue(f.target, metric) };
    });
  return [...goals, ...areas];
}

function GoalsCard({ data, onOpen }: { data: ChPlayerProfile; onOpen: () => void }) {
  const items = ringItems(data);
  const three = items.slice(0, 3);
  return (
    <SummaryCard go="goals" onOpen={onOpen} title="Goals and focus areas" meta={`${items.length} active`} ariaLabel={`Goals and focus areas: ${items.length} active. Open details`}>
      {data.devError ? (
        <p className="ch-shs-goaltext">Some development items didn’t load. Open this card to try again.</p>
      ) : !three.length ? (
        <p className="ch-shs-goaltext">{data.viewer === 'coach' ? `${data.firstName} has no goals or focus areas yet.` : 'Goals you and your coach set show here.'}</p>
      ) : (
        <div className="ch-shs-goalrows">
          {three.map((g) => (
            <div key={g.id} role="img" aria-label={`${g.title}: ${g.line}`}>
              <div className="ch-shs-goalrows__h">
                <b>{g.title}</b>
                <span className="ch-num">{g.centre}</span>
              </div>
              {g.progress != null ? <GoalBar id={g.id} progress={g.progress} start={g.start} target={g.target} /> : <small className="ch-num">{g.line}</small>}
            </div>
          ))}
        </div>
      )}
    </SummaryCard>
  );
}

/** A leg's chips on a hero: its SG pill and likely range, or the wait line under three rounds. */
function PartChips({ data, leg }: { data: ChPlayerProfile; leg: string }) {
  const part = leg as 'tee' | 'approach' | 'around' | 'putting';
  if (!sgReady(data)) return <span>{sgWait(data, part)}</span>;
  const row = sgLegRows(data, data.viewer === 'coach').find((r) => r.key === leg);
  if (row?.value == null) return <span>{sgWait(data, part)}</span>;
  return (
    <>
      <ShsPill tone={sgTone(row.value)}>{formatSigned(row.value)} SG</ShsPill>
      {row.se != null && (
        <span className="ch-num">
          likely {formatSigned(row.value - row.se)} to {formatSigned(row.value + row.se)}
        </span>
      )}
    </>
  );
}

function DetailBody({
  id,
  data,
  reads,
  onRetry,
  coach,
  onAddFocus,
  onPart,
}: {
  id: StatsPlayerDetailId;
  data: ChPlayerProfile;
  reads?: ChReadsSource;
  onRetry: () => void;
  coach: boolean;
  onAddFocus: (() => void) | null;
  onPart: (id: StatsDetailId) => void;
}) {
  if (id === 'sg') return <SgDetail data={data} onPart={onPart} />;
  if (id === 'rounds') return <RoundsDetail data={data} />;
  if (id === 'goals') return <GoalsDetail data={data} coach={coach} onAddFocus={onAddFocus} onRetry={onRetry} />;
  return <GameAreaDetail id={id} data={data} reads={reads} onRetry={onRetry} />;
}

/** Scoring and the four parts: the page's blocks around today's panels, every one of them kept (`GameDetail only`). */
function GameAreaDetail({ id, data, reads, onRetry }: { id: 'scoring' | 'tee' | 'approach' | 'short' | 'putting'; data: ChPlayerProfile; reads?: ChReadsSource; onRetry: () => void }) {
  const label = windowLabel(data.filter);
  const previous = hasPrevious(data);
  if (data.statsError) return <InlineNotice code="CH-5202" title="Shot-level detail didn’t load." body="Scores and rounds are correct. Try again." onRetry={onRetry} />;
  const coach = data.viewer === 'coach';
  const x = data.extra;
  const part = PARTS.find((p) => p.id === id);
  let hero: ReactNode;
  let bench: ReactNode = null;
  let before: ReactNode = null;
  let after: ReactNode;
  if (id === 'scoring') {
    const change = scoringChange(data);
    hero = (
      <DetailHero
        figure={formatFixed(data.win.avg)}
        // CH-5216: a team list that didn't load is said, never dropped as if the team had no average.
        caption={`Scoring average${data.win.toPar == null ? '' : ` · ${formatToPar(data.win.toPar)} to par`} · ${label}${coach && data.teamError ? ' · Team didn’t load' : coach && data.teamAvg != null ? ` · Team ${formatAvg(data.teamAvg)}` : ''}`}
        gauge={data.win.avg != null && data.win.toPar != null ? <FigureGauge gauge={{ kind: 'par', toPar: data.win.toPar }} n={data.win.avg} /> : undefined}
        chips={
          <ShsChangeChip change={change} />
        }
      />
    );
    const parValues = new Set(data.rounds.map((r) => (r.toPar == null || r.holes !== 18 ? null : r.score - r.toPar)));
    const par = parValues.size === 1 ? [...parValues][0]! : null;
    const reading = scoreTrendReading(data);
    before = x.series.score.length > 0 && (
      <ShsCard title="Score by round" meta={par == null ? undefined : 'Par dashed'}>
        <Ribbon firstView="stats-player-scoring" points={x.series.score} lowerIsBetter reference={par == null ? null : { value: par, label: 'Par' }} />
        {reading && <p className="ch-shs-mini-cap">{reading}</p>}
      </ShsCard>
    );
    after = (
      <>
        <ShsCard title="What changed">
          <WhatChanged data={data} />
        </ShsCard>
        <AgainstBefore compare={x.compare} rows={COMPARE_ROWS.all} previous={previous} how={SHS_HOW.scoring} />
      </>
    );
  } else {
    const kf = keyFigure(data, id);
    hero = <DetailHero figure={kf.value ?? <NoData />} unit={kf.value != null ? kf.unit : undefined} caption={[kf.label, kf.needs, label].filter(Boolean).join(' · ')} chips={<PartChips data={data} leg={part!.leg} />} />;
    if (kf.rail)
      bench = (
        <>
          <span className="ch-shs-hrail ch-shs-kf-bar" aria-hidden="true">
            <i className={`ch-shs-fill-${kf.rail.tone}`} style={{ width: `${kf.rail.you}%` }} />
            <span className="ch-shs-tour" style={{ left: `${kf.rail.tour}%` }} />
          </span>
          <div className="ch-shs-bench-k">
            <span className={`ch-shs-${kf.rail.tone}`}>
              {coach ? data.firstName : 'You'} {kf.value}
              {kf.unit}
            </span>
            <span>{kf.tour}</span>
          </div>
        </>
      );
    const tour = data.bench.gir_pct;
    if (id === 'approach' && x.series.gir.length > 0)
      before = (
        <ShsCard title="Greens by round" meta={tour == null ? undefined : 'Tour dashed'}>
          <Ribbon points={x.series.gir} reference={tour == null ? null : { value: tour, label: 'Tour' }} format={(v) => `${Math.round(v)}%`} />
        </ShsCard>
      );
    if (id === 'putting' && x.series.putts.length > 0)
      before = (
        <ShsCard title="Putts by round" meta="Up is fewer">
          <Ribbon points={x.series.putts} lowerIsBetter />
        </ShsCard>
      );
    after =
      id === 'short' ? (
        <ShsCard title="How this is measured">
          <p className="ch-shs-how-t is-open">{SHS_HOW.short}</p>
        </ShsCard>
      ) : (
        <AgainstBefore compare={x.compare} rows={COMPARE_ROWS[id]} previous={previous} how={SHS_HOW[id]} />
      );
  }
  if (!data.stats || data.stats.roundsPlayed === 0)
    return (
      <>
        {hero}
        {before}
        <section className="ch-shs-card">
          <EmptyState kind="filtered" compact code="CH-5301" title="No shot-by-shot rounds in this window." body="Game detail fills in from rounds posted hole by hole with shots. Totals-only rounds still count toward scoring." />
        </section>
        {after}
      </>
    );
  return (
    <GameDetail
      s={data.stats}
      x={x}
      bench={data.bench}
      tour={data.tour}
      first={coach ? data.firstName : 'You'}
      rounds={data.win.rounds}
      window={data.window}
      basis={basisWords(data.filter)}
      holes={data.filter.holes}
      puttBands={data.puttBands}
      reads={reads}
      onRetry={onRetry}
      phone
      only={id}
      asDetail={{ hero, bench, before, after, figuresMeta: windowShort(data.filter), figuresFirst: id !== 'scoring' }}
    />
  );
}

/** What today's Scoring trend said in words: how far the rounds run, which way they went past the noise (A1), and that a 9-hole score is doubled. */
export function scoreTrendReading(data: ChPlayerProfile): string | null {
  const rounds = trendRounds(data.rounds, 'score');
  if (rounds.length === 0) return null;
  const moved = halvesTone(halvesChange(rounds.map((r) => r.value!), 'score'), true, 0);
  const said = moved === 'is-gain' ? ', lower lately' : moved === 'is-loss' ? ', higher lately' : rounds.length >= 3 ? ', no clear change' : '';
  const doubled = rounds.some((r) => r.holes === 9) ? ' 9-hole scores doubled.' : '';
  return `${plural(rounds.length, 'round')}, from ${Math.round(rounds[0]!.value!)} to ${Math.round(rounds[rounds.length - 1]!.value!)}${said}.${doubled}`;
}

/** The muted legs, named: a leg between its show and early floors reads as an early read, as today's bars did. */
export function earlyLegsNote(rows: ReadonlyArray<{ label: string; state?: string; total?: boolean }>): string | null {
  const early = rows.filter((r) => r.state === 'early' && !r.total).map((r) => r.label);
  return early.length ? `Hollow bars are early reads (${early.join(', ')}) and can still move a lot.` : null;
}

function SgDetail({ data, onPart }: { data: ChPlayerProfile; onPart: (id: StatsDetailId) => void }) {
  const label = windowLabel(data.filter);
  const ready = sgReady(data);
  const [pin, setPin] = useState<string | null>(null);
  const how = (
    <ShsCard title="How strokes gained works">
      <p className="ch-shs-how-t is-open">{SHS_HOW.sg}</p>
    </ShsCard>
  );
  if (!ready)
    return (
      <>
        <DetailHero figure={<NoData />} caption={`Strokes a round against the Tour · ${label}`} chips={<span>{sgWait(data)}</span>} />
        {how}
      </>
    );
  const all = sgLegRows(data, data.viewer === 'coach');
  const total = all.find((r) => r.total);
  const scale = sgScale(all.map((r) => r.value));
  const sgRounds = trendRounds(data.rounds, 'sg');
  const role = data.viewer === 'coach' ? 'coach' : 'player';
  const pinned = all.find((r) => r.key === pin);
  const baseline = sgBaseline(data.tour);
  return (
    <>
      <DetailHero
        figure={formatSigned(data.win.sgPerRound)}
        unit={sgIsEstimate(data.sgMix) ? 'est.' : undefined}
        caption={
          <>
            Strokes a round against the Tour · {label}
            {sgMixWords(data.sgMix) && (
              <>
                <br />
                <span data-ch-sg-mix="">{sgMixWords(data.sgMix)}</span>
              </>
            )}
          </>
        }
        gauge={data.win.sgPerRound != null ? <FigureGauge gauge={{ kind: 'sg', tour: data.tour }} n={data.win.sgPerRound} /> : undefined}
        chips={
          <>
            {total?.se != null && data.win.sgPerRound != null && (
              <span className="ch-num">
                Likely {formatSigned(data.win.sgPerRound - total.se)} to {formatSigned(data.win.sgPerRound + total.se)}
              </span>
            )}
            {data.sgChange.delta != null && <SgChangeChip change={data.sgChange} subject="Change in SG a round" code="CH-5310" />}
          </>
        }
      />
      <ShsCard title="By part of the game" meta="Per round">
        <p className="ch-shs-readout" aria-live="polite">
          {pinned ? legReadout(pinned) : 'Tap a part to see its likely range.'}
        </p>
        {all.map((r) => {
          // An early read is muted and untoned, a leg under its floor says what it needs (as today's SgBars).
          const early = r.state === 'early';
          const tone = early ? 'flat' : sgTone(r.value);
          const bar = r.value == null ? null : divergeBar(r.value, scale);
          const on = pin === r.key;
          return (
            <button data-ctl="CTL-P005-047" key={r.key} type="button" className={`ch-shs-drow${r.total ? ' is-total' : ''}${on ? ' is-pinned' : ''}`} data-ch="stats-sg-row" aria-pressed={on} aria-label={r.value == null && r.tag ? `${r.label}: ${r.tag}` : `${r.label}: ${formatSigned(r.value)} a round${early && r.tag ? `, ${r.tag}` : ''}`} onClick={() => setPin(on ? null : r.key)}>
              <span className="lab">{r.label}</span>
              <span className="ch-shs-rail">
                <span className="ch-shs-zero" />
                {bar && <span className={`ch-shs-bar ch-shs-fill-${tone}${early ? ' is-early' : ''}`} style={{ left: `${bar.left}%`, width: `${bar.width}%`, transformOrigin: `${(r.value ?? 0) >= 0 ? '0' : '100%'} 50%` }} />}
                {r.value == null && r.tag && <span className="ch-shs-needs">{r.tag}</span>}
                {r.value != null && r.se != null && <span className="ch-shs-whisk" style={{ left: `${divergeAt(r.value - r.se, scale)}%`, width: `${divergeAt(r.value + r.se, scale) - divergeAt(r.value - r.se, scale)}%` }} />}
              </span>
              <span className={`val${tone === 'flat' ? '' : ` ch-shs-${tone}`}`}>{formatSigned(r.value)}</span>
            </button>
          );
        })}
        <div className="ch-shs-scale" aria-hidden="true">
          <span />
          <span>
            <span>−{scale}</span>
            <span>0</span>
            <span>+{scale}</span>
          </span>
          <span />
        </div>
        {earlyLegsNote(all) && <p className="ch-shs-mini-cap">{earlyLegsNote(all)}</p>}
      </ShsCard>
      <ShsCard title="Open a part" flush>
        <ul className="ch-shs-rlist">
          {PARTS.map((p) => {
            const kf = keyFigure(data, p.id);
            const sg = legValue(data, p.leg);
            return (
              <li key={p.id}>
                <button data-ctl="CTL-P005-048"
                  type="button"
                  className="ch-shs-rrow is-part"
                  data-ch="stats-part-row"
                  onClick={() => {
                    haptic('select');
                    onPart(p.id);
                  }}
                >
                  <ShsIcon name={p.icon} />
                  <span className="c">
                    <b>{p.name}</b>
                    <span>
                      {kf.label} {kf.value == null ? <NoData /> : `${kf.value}${kf.unit}`}
                    </span>
                  </span>
                  <span className="r">{sg != null && <ShsPill tone={sgTone(sg)}>{formatSigned(sg)} SG</ShsPill>}</span>
                  <ShsChevron />
                </button>
              </li>
            );
          })}
        </ul>
      </ShsCard>
      {sgRounds.some((r) => r.value != null) && (
        <ShsCard title="Strokes gained by round" meta="Per 18 holes">
          <RoundTrend firstView="stats-player-sg" rounds={sgRounds} kind="sg" tour={data.tour} openHref={(rid) => rebuiltHref(`/golf/dashboard/rounds/${rid}`, role)} label={`Strokes gained in each round of the window, against ${baseline.noun}.`} />
        </ShsCard>
      )}
      {how}
    </>
  );
}

function RoundsDetail({ data }: { data: ChPlayerProfile }) {
  const role = data.viewer === 'coach' ? 'coach' : 'player';
  const n = data.win.rounds;
  const label = windowLabel(data.filter);
  return (
    <>
      <DetailHero figure={String(n)} caption={`Rounds · averaging ${formatFixed(data.win.avg)} · ${label}`} chips={<span className="ch-num">{countWords(n, data.win.effRounds)} in this window.</span>} />
      <ShsCard title="Round by round" meta="Lower scores sit higher">
        <RoundTicker rounds={tickerRounds(data)} />
        <p className="ch-shs-mini-cap">{n > 1 ? 'Best round in green. Score by round is on the Scoring page.' : 'Score by round is on the Scoring page.'}</p>
      </ShsCard>
      {data.rounds.length > 0 && <RoundsExtra noCompare x={data.extra} filter={data.filter} phone share={{ viewer: data.viewer, name: data.name, coach: data.attestingCoach }} />}
      {data.rounds.length > 0 && <AgainstBefore compare={data.extra.compare} rows={COMPARE_ROWS.all} previous={hasPrevious(data)} how={SHS_HOW.scoring} />}
      <ShsCard title="Every round" meta={plural(data.rounds.length, 'round')} flush>
        {data.rounds.length === 0 ? (
          <EmptyState code="CH-5302" kind="filtered" compact title="No rounds in this window." body="Try This season to see every round posted since August." />
        ) : (
          <ul className="ch-shs-rlist">
            {data.rounds.map((r) => {
              const href = rebuiltHref(`/golf/dashboard/rounds/${r.id}`, role);
              const under = r.toPar != null && r.toPar < 0;
              const row = (
                <>
                  <span className={'ch-shs-score' + (under ? ' is-under' : '')}>{r.score}</span>
                  <span className="c">
                    <b>{r.course}</b>
                    <span className="ch-num">{[r.date, r.holes === 9 ? '9 holes' : null, r.type ? ROUND_TYPE[r.type] : null].filter(Boolean).join(' · ')}</span>
                  </span>
                  <span className="r">
                    <span className={'ch-shs-tp' + (under ? ' is-under' : '')}>{formatToPar(r.toPar)}</span>
                    {r.sg != null && data.win.sgPerRound != null && <ShsPill tone={sgTone(r.sg)}>{formatSigned(r.sg)} SG</ShsPill>}
                  </span>
                  {href ? <ShsChevron /> : <span />}
                </>
              );
              return (
                <li key={r.id}>
                  {href ? (
                    <Link data-ctl="CTL-P005-049"
                      href={href}
                      className="ch-shs-rrow"
                      data-ch="stats-round-row"
                      aria-label={`${r.course}, ${r.date}: ${[r.score, r.toPar != null ? `${formatToPar(r.toPar)} to par` : null, r.sg != null ? `${formatSigned(r.sg)} strokes gained` : null].filter((v) => v != null).join(', ')}. Open the round`}
                    >
                      {row}
                    </Link>
                  ) : (
                    <div className="ch-shs-rrow">{row}</div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </ShsCard>
    </>
  );
}

function GoalsDetail({ data, coach, onAddFocus, onRetry }: { data: ChPlayerProfile; coach: boolean; onAddFocus: (() => void) | null; onRetry: () => void }) {
  const first = data.firstName;
  const active = data.focusAreas.filter((f) => f.status === 'active').length;
  const proposed = data.focusAreas.filter((f) => f.status === 'proposed').length;
  return (
    <>
      {data.devError && <InlineNotice code="CH-5203" title="Some development items didn’t load." body="Try again." onRetry={onRetry} />}
      {data.goals[0] && (() => {
        const lead = data.goals[0]!;
        return <DetailHero figure={devValue(lead.current, devMetric(lead.title, lead.metric))} caption={[devTitle(lead.title), goalLine(lead)].filter(Boolean).join(' · ')} chips={<GoalStatus id={lead.id} title={devTitle(lead.title)} state={lead.state} coach={coach} />} />;
      })()}
      <ShsCard title="Goals this season" meta={plural(data.goals.length, 'goal')}>
        {!coach && (
          <>
            {/* On the page's 16 rhythm: the key, the suggestions, then the goals. */}
            <div className="ch-shs-goalset">
              <GoalSetButton data-ctl="CTL-P005-050" />
            </div>
            <GoalSuggestions items={data.goalSuggestions} error={data.goalSuggestionsError} />
          </>
        )}
        {data.goals.length === 0 ? (
          <EmptyState code="CH-5304" kind="first-run" compact title="No goals set." body={coach ? `${first} has no goals yet.` : 'Goals you and your coach set show here.'} />
        ) : (
          <div className="ch-shs-goals">
            {data.goals.map((g) => {
              const metric = devMetric(g.title, g.metric);
              const progress = progressOf(g.baseline, g.current, g.target);
              return (
                <div className="ch-shs-goal1" key={g.id}>
                  <div className="ch-shs-goalrows__h">
                    <b>{devTitle(g.title)}</b>
                    <span className="ch-num">{devValue(g.current, metric)}</span>
                  </div>
                  {progress != null ? <GoalBar id={g.id} progress={progress} start={devValue(g.baseline, metric)} target={devValue(g.target, metric)} /> : <span className="ch-num">{goalLine(g)}</span>}
                  <GoalStatus id={g.id} title={devTitle(g.title)} state={g.state} coach={coach} />
                </div>
              );
            })}
          </div>
        )}
      </ShsCard>
      <ShsCard title="Focus areas" meta={`${active} active${proposed ? ` · ${proposed} waiting on ${coach ? first : 'you'}` : ''}`} flush>
        {data.focusAreas.length === 0 ? (
          <EmptyState code="CH-5303" kind="first-run" compact title="No focus areas yet." body={coach ? 'Add one with the button below.' : 'Your coach adds focus areas; they show here.'} />
        ) : (
          <div className="ch-shs-dev">
            {data.focusAreas.map((f) => {
              const progress = progressOf(f.baseline, f.current, f.target);
              const metric = devMetric(f.title, f.metric);
              return (
                <div key={f.id}>
                  <b>{devTitle(f.title)}</b>
                  <span className="ch-num">{f.status === 'proposed' ? 'Proposed, waiting to be accepted' : devProgress(f)}</span>
                  {progress != null && <GoalBar id={f.id} progress={progress} start={devValue(f.baseline, metric)} target={devValue(f.target, metric)} />}
                  {!coach && f.status === 'proposed' && <ProposalAnswer id={f.id} title={f.title} />}
                  <FocusLoop loop={f.loop} />
                </div>
              );
            })}
          </div>
        )}
      </ShsCard>
      {onAddFocus && (
        <Button data-ctl="CTL-P005-051" size="sm" leftIcon={Plus} onClick={onAddFocus}>
          Add focus area
        </Button>
      )}
    </>
  );
}
