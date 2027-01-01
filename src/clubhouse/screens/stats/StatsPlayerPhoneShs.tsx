'use client';

import { ChartValues } from '../../ui/charts/ChartValues';
import { DigitRoll } from '../../ui/DigitRoll';
import { HeroCount } from '../../ui/HeroCount';
import { ChartBar, ChartLine, ChevronRight, Flag, MessageSquare, Plus, Share } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import Link from 'next/link';
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';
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
import { ListPresence, PresenceRow } from '../../ui/ListPresence';
import { SectionBoundary } from '../../ui/SectionBoundary';
import { Select } from '../../ui/Select';
import { EmptyState } from '../../ui/States';
import { useToast } from '../../ui/Toast';
import { FigureGauge, SgChangeChip } from './charts';
import { hashOf, type StatsDetailId, type StatsPlayerDetailId } from './detail-route';
import { ROUND_TYPE } from './detail';
import { devMetric, devProgress, devTitle, devValue, goalLine, progressOf } from './dev-format';
import { FocusLoop } from './FocusLoop';
import { ApproachBands, GameDetail, type ChReadsSource } from './GameDetail';
import { GoalSetButton, GoalStatus, GoalSuggestions } from './Goals';
import { legReadout, sgLegRows, type SgLegRow } from './leg-rows';
import { teeSplit } from './tee-split';
import { GoalBar, MiniDiverging, MiniRails, RoundStrip, RoundTicker, type MiniRailRow } from './MiniCharts';
import { CACHE_ERROR, countWords, shotsWords } from './notes';
import { sgIsEstimate, sgMixWords } from '../../data/stats-sg-mix';
import { ProposalAnswer } from './ProposalAnswer';
import { RoundsExtra } from './RoundsExtra';
import { RoundTrend } from './RoundTrend';
import { trendRounds, meanSeries, parLine } from './round-trend';
import { FLOORS, halvesChange, halvesTone, type FloorKind } from '../../lib/stats-signal';
import { missSplit } from './miss-split';
import { lieNote, lieRate } from './sample-rows';
import { ScoringFeatureChart } from './ScoringFeatureChart';
import { AgainstBefore, COMPARE_ROWS, Ribbon, SHS_HOW } from './ShsBlocks';
import {
  changeBars,
  divergeAt,
  divergeBar,
  roundScope,
  glanceTiles,
  hasPrevious,
  noPreviousWords,
  keyFigure,
  scoringChange,
  sgWait,
  sgReady,
  sgTone,
  strongestAndLeak,
  alsoChanged,
  changeSentence,
  halvesSentence,
  measureName,
  windowLabel,
  windowShort,
} from './shs-figures';
import { FilterEmpty, NineHint, StatsFilter } from './StatsFilter';
import { DeskDetail, DeskOverview, scrollerOf, useDeskReturn } from './DeskPane';
import { DetailHero, StatsDetailScreen } from './StatsDetailScreen';
import { BrassSeat, StatFigure } from '../../ui/Brass';
import { ByParCard, ChancesCard, HowSgWorks, KindsCard, NewestRounds, PartsByRound, RoundColumns, SgFacts, SgRoundFacts, StartHereCard, ToughestCard } from './PlayerWidgets';
import { glanceColumns, partFacts, startHere } from './player-widgets';
import { ShsCard, ShsChangeChip, ShsChevron, ShsIcon, ShsPill, SummaryCard, type ShsIconName } from './SummaryCard';
import { useStatsDetail, type StatsArrivalState } from './use-stats-detail';
import { useStuck, WindowCrossfade } from './shs-motion';
import { useChReducedMotion } from '../../lib/reduced-motion';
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

/** Text Size Larger and XXL (1.24 and up) reflow the page (08 criterion 20). */
export function useBigText(): boolean {
  const [big, setBig] = useState(false);
  useEffect(() => {
    const read = () => setBig(parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ch-type-scale')) >= 1.2);
    read();
    const watch = new MutationObserver(read);
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
    return () => watch.disconnect();
  }, []);
  return big;
}

/**
 * My stats on the phone, behind clubhouse_stats_redesign_v1 (stats-home): one scroll of summary cards under a sticky window switch, each
 * pushing a detail with the house push. No large title, and section names on the page, as drawn (Nick, 31 Oct). Nothing today's phone
 * shows is removed; each block has a home (02 "Where today's content goes"). The same loader, window change and focus-area sheet as
 * `StatsPlayerPhone`, which stays exactly as it was for the flag off.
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
  back,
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
  /** The phone bar's way back, named for the page it goes to. The desktop head has its own. */
  back?: { label: string; onBack: () => void };
  onAddFocus: (() => void) | null;
  onRetry: () => void;
  /** The change-in-flight note, in the sticky controls. */
  updating?: ReactNode;
}) {
  const coach = data.viewer === 'coach';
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
  const excludedOnly = noRounds && !filtered && data.window === 'last10' && data.filterOptions.total > 0 && data.filter.span !== 'all';
  const emptyFilter = noRounds && (filtered || data.window !== 'last10' || data.filter.span === 'all' || excludedOnly);
  const firstRun = noRounds && !emptyFilter;
  const early = !failed && !noRounds && w.effRounds < 3;
  const noShots = !failed && !noRounds && !early && w.effSgRounds < 3;
  const showFilter = !failed && (data.filterOptions.total > 0 || filtered);
  const arrivalState: StatsArrivalState = failed ? 'failed' : noRounds ? 'empty' : 'ready';

  const { detail, open, close, replace, saveScroll, detailScroll, restoreTo } = useStatsDetail({ screen: 'player', tab: initialTab, area: initialArea, state: arrivalState, page: desk ? undefined : `${data.id}|${filterKey(data.filter)}` });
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
  // What the last tap did, for the drill's motion (stats-redesign.css): a drill that a tap opened rises in, the overview Back
  // returned to fades in. A drill the address or a Back from a round put here is simply there.
  const [deskMove, setDeskMove] = useState<'in' | 'back' | undefined>();
  // Back from a page opened in a drill (a round) finds the drill, not the overview: the entry it left keeps which one and how far down.
  const deskKept = useRef<number | null>(null);
  useLayoutEffect(() => {
    const kept = desk ? (window.history.state as { chStatsDesk?: { player: string; id: string; top: number } } | null)?.chStatsDesk : undefined;
    if (!kept || kept.player !== data.id || !Object.hasOwn(DETAIL_TITLE, kept.id)) return;
    deskKept.current = kept.top;
    setDeskPick(kept.id as StatsPlayerDetailId);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- read once, as the page opens
  useLayoutEffect(() => {
    // After the drill's own effect, which opens it at its top.
    if (deskKept.current == null || !deskPick || !root.current) return;
    const scroller = scrollerOf(root.current);
    if (scroller) scroller.scrollTop = deskKept.current;
    else window.scrollTo(0, deskKept.current);
    deskKept.current = null;
  }, [deskPick]);
  const keepDesk = (e: ReactMouseEvent) => {
    if (!deskDetail || !(e.target as Element).closest('a[href]')) return;
    const scroller = root.current && scrollerOf(root.current);
    window.history.replaceState({ ...window.history.state, chStatsDesk: { player: data.id, id: deskDetail, top: scroller ? scroller.scrollTop : window.scrollY } }, '');
  };
  const forgetDesk = () => {
    const { chStatsDesk, ...rest } = (window.history.state ?? {}) as Record<string, unknown>;
    if (chStatsDesk) window.history.replaceState(rest, '');
  };
  const origin = useRef<string | null>(null);
  const go = (id: StatsDetailId, landOn?: string) => {
    if (!(desk ? deskDetail : detail)) {
      origin.current = document.activeElement?.closest<HTMLElement>('[data-stats-origin]')?.dataset.statsOrigin ?? null;
    }
    setAnchor(landOn ?? null);
    if (desk) {
      if (!deskDetail) deskReturn.remember(root.current, id);
      setDeskMove('in');
      setDeskPick(id as StatsPlayerDetailId);
    } else open(id);
  };
  const deskBack = () => {
    deskReturn.returning();
    forgetDesk();
    setDeskMove('back');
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

  const activeDetail = desk ? deskDetail : detail;
  useEffect(() => {
    const source = origin.current;
    if (activeDetail || !source) return;
    const frame = requestAnimationFrame(() => {
      Array.from(root.current?.querySelectorAll<HTMLElement>('[data-stats-origin]') ?? [])
        .find((el) => el.dataset.statsOrigin === source)?.focus({ preventScroll: true });
      origin.current = null;
    });
    return () => cancelAnimationFrame(frame);
  }, [activeDetail]);

  const controls = !firstRun && <div ref={ctlRef} className={(desk ? 'ch-shs-dctl' : 'ch-shs-ctl' + (hasRange(data.filter) ? ' is-custom' : '') + (stuck ? ' is-stuck' : '')) + ' ch-br-seg'}>
          <div className="ch-shs-ctl__row">
            {/* One row for "which rounds": a window of the season, or All time at its end. */}
            <WindowSwitch value={windowShown ?? rangeOf(data.filter)} span={spanShown ?? data.filter.span ?? 'season'} onScope={(v) => onFilter(withPick(data.filter, v))} custom={hasRange(data.filter)} hook={desk ? undefined : 'stats-window-seg'} />
            {showFilter && <StatsFilter filter={data.filter} options={data.filterOptions} count={w.rounds} onChange={onFilter} codes={{ empty: 'CH-5320', pickEmpty: 'CH-5321', pickCap: 'CH-5322', range: 'CH-5102', holes: 'CH-5323' }} phone={!desk} hook="stats-filter" />}
          </div>
          {!failed && <p className="ch-shs-scope">{roundScope(data)}</p>}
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
        {!coach && !data.devError && data.status !== 'inactive' && !ringItems(data).length && <GoalSetButton data-ctl="CTL-P005-064" />}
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
  // A phone shows one card at a time, so the part to work on comes before the score it explains; while it has nothing to name, the score leads.
  const leads = !desk && !failed && !noRounds && startHere(data) != null;
  const startCard = <StartHereCard data={data} onOpen={(id) => go(id)} />;
  const sheet = (
    <>
          {!filtered && noRounds && !firstRun && <NineHint code="CH-5324" filter={data.filter} options={data.filterOptions} who={coach ? `${first} has` : 'You have'} />}
          {failed && <FailedCard onRetry={onRetry} seen={data} />}
          {emptyFilter && (
            <section className="ch-shs-card ch-shs-empty" suppressHydrationWarning>
              {excludedOnly ? (
                <EmptyState kind="filtered" compact code="CH-5320" title="No matching rounds" body="Use Filter to include practice rounds or nine-hole rounds." />
              ) : <FilterEmpty code="CH-5320" onClear={() => onFilter(clearFilters(data.filter))} />}
            </section>
          )}
          {firstRun && <FirstRunCard coach={coach} first={first} />}
          {early && (
            <p className="ch-shs-few" role="note" data-ch-code="CH-5305">
              <b>From {plural(w.rounds, 'round')}.</b> A rate from a few shots says what it needs, and nothing is coloured until a difference is clear. Strokes gained starts from the third round. Comparisons appear once there are earlier rounds to compare with.
            </p>
          )}
          {noShots && (
            <p className="ch-shs-few" role="note" data-ch-code="CH-5308">
              Strokes gained needs three rounds posted with shots. {coach ? `${first} has` : 'You have'} {shotsWords(w.sgRounds, w.rounds, w.effSgRounds)} in this window, so strokes gained shows a dash until there are three.
            </p>
          )}

          {!failed && !noRounds && (
            <>
              <div className="ch-shs-index">
                <h2 className="ch-shs-sech">Overview</h2>
                <button data-ctl="CTL-P005-055" type="button" data-stats-origin="history" onClick={() => go('rounds')}>Round history <Icon icon={ChevronRight} /></button>
                <button data-ctl="CTL-P005-056" type="button" data-stats-origin="goals" onClick={() => go('goals')}>Goals <Icon icon={ChevronRight} /></button>
              </div>
              {leads && <SectionBoundary surface="stats.player.strokesGained" label="Start here" code="CH-5204">{startCard}</SectionBoundary>}
              <SectionBoundary surface="stats.player.overview" label="The overview" code="CH-5204">
                {data.cacheError && <InlineNotice code="CH-5213" title={CACHE_ERROR.title} body={CACHE_ERROR.body} onRetry={onRetry} />}
                <ScoringCard data={data} onOpen={() => go('scoring')} />
              </SectionBoundary>
              {/* The page's question, answered before the figures behind it: which part to work on first, beside all four parts. */}
              <SectionBoundary surface="stats.player.strokesGained" label="Strokes gained" code="CH-5204">
                {!leads && startCard}
                <SgCard data={data} onOpen={() => go('sg')} />
              </SectionBoundary>
              <ShsCard title="At a glance" meta="Select a stat for details">
                <Glance data={data} onOpen={go} />
                {data.stats && ['Fairways', 'Greens', 'Scrambling'].some((l) => glanceColumns(data, l)) && <p className="ch-shp-say">A column is a round, newest last. The brass line is the rate above it.</p>}
              </ShsCard>

              <SectionBoundary surface="stats.player.insight" label="What changed" code="CH-5204">
                <SummaryCard go="scoring" onOpen={() => go('scoring', 'against')} title="What changed" meta={windowLabel(data.filter)} ariaLabel={`What changed. ${windowLabel(data.filter)}. Open details`}>
                  <WhatChanged data={data} />
                </SummaryCard>
              </SectionBoundary>
              {below && (
                <>
                  {/* A coach is reading someone else's page: the section is the player's game, by name. */}
                  <h2 className="ch-shs-sech">{coach ? `${first}’s game` : 'Your game'}</h2>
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
                      <section className="ch-shs-card" data-ch-wide="" suppressHydrationWarning>
                        <EmptyState kind="filtered" compact code="CH-5301" title="No shot-by-shot rounds in this window." body="Game detail fills in from rounds posted hole by hole with shots. Totals-only rounds count toward scoring outside All time." />
                      </section>
                    )}
                  </SectionBoundary>

                  <SectionBoundary surface="stats.player.scoring" label="Scoring" code="CH-5204">
                    <ScoringWidgets data={data} go={go} />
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
      <div ref={root} className="ch-shs ch-shs--desk ch-shs-player ch-num" data-ch-shs-open={deskDetail ?? undefined} data-desk-move={deskMove} onClickCapture={keepDesk}>
        {deskDetail ? (
          <WindowCrossfade key={deskDetail} k={filterKey(data.filter)} off={false} reduced={reduced} className="ch-shs-drill">
          <DeskDetail detail={deskDetail} hash={hashOf(deskDetail)} title={DETAIL_TITLE[deskDetail]} back="Overview" anchor={anchor} onBack={deskBack} controls={controls}>
            {deskDetail !== 'goals' && <Sources data={data} />}
            <DetailBody id={deskDetail} data={data} reads={reads} onRetry={onRetry} coach={coach} onAddFocus={onAddFocus} onPart={(id) => go(id)} />
          </DeskDetail>
          </WindowCrossfade>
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
      className={'ch-shs ch-shs-player ch-num' + (big ? ' is-big' : '')}
      onKeyDownCapture={(e) => {
        if (e.key === 'Enter' || e.key === ' ') keyboard.current = true;
      }}
      onPointerDownCapture={() => {
        keyboard.current = false;
      }}
    >
      {coach ? (
        <PhoneTop title={first || 'Player stats'} heading={false} back={back} action={<PhoneIconAction data-ctl="CTL-P005-044" icon={Share} label={`Share ${first}’s stats`} onClick={() => void share()} />} />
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
              <p className="ch-shs-context">{data.name} · {windowLabel(data.filter)}<br />{roundScope(data)}</p>
              {detail !== 'goals' && <Sources data={data} />}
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
    <section className="ch-shs-card ch-shs-failed" suppressHydrationWarning>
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
    <section className="ch-shs-card ch-shs-empty" suppressHydrationWarning>
      <EmptyState
        size="page"
        icon={Flag}
        title={who ? `${who}’s stats start with their first round` : 'Your stats start with your first round'}
        body={
          who
            ? `When ${who} finishes a round with shot tracking, this page fills in: their scoring average, strokes gained, greens, scrambling and putting. The default includes 18-hole rounds except practice rounds.`
            : 'Finish a round with shot tracking and this page fills in: your scoring average, strokes gained, greens, scrambling and putting. The default includes 18-hole rounds except practice rounds.'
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

/** Counts, not independently rounded per-round rates. No distribution for an incomplete partition. */
function HoleOutcomes({ data }: { data: ChPlayerProfile }) {
  const s = data.stats;
  if (!s || data.statsError || !s.holesPlayed || s.roundsPlayed > data.win.rounds) return null;
  const groups = [
    ['Under par', s.totalEagles + s.totalBirdies],
    ['Par', s.totalPars],
    ['Bogey', s.totalBogeys],
    ['Double+', s.totalDoublePlus],
  ] as const;
  if (groups.some(([, n]) => !Number.isInteger(n) || n < 0) || groups.reduce((sum, [, n]) => sum + n, 0) !== s.holesPlayed) return null;
  return (
    <div className="ch-shs-outcomes">
      <strong>{plural(s.holesPlayed, 'scored hole')}</strong>
      <div aria-hidden="true">{groups.map(([label, n]) => <span key={label} style={{ flex: n }} />)}</div>
      <dl>{groups.map(([label, n]) => <div key={label}><dt>{label}</dt><dd>{n}</dd></div>)}</dl>
    </div>
  );
}

/** The window's best score and, for a coach, the rest of the team's average over the same rounds. */
function ScoreFacts({ data }: { data: ChPlayerProfile }) {
  const best = data.win.rounds > 1 ? data.extra.bests.score : null;
  const team = data.viewer === 'coach' && !data.teamError ? data.teamAvg : null;
  if (!best && team == null) return null;
  return (
    <div className="ch-shp-facts ch-br-green">
      {best && <StatFigure label="Best round" value={best.value} context={best.date} />}
      {team != null && <StatFigure label="Rest of the team" value={formatAvg(team)} context="Scoring average" />}
    </div>
  );
}

/** Scoring summary. A drag on its chart shows that round in the figures; release restores the average. */
function ScoringCard({ data, onOpen }: { data: ChPlayerProfile; onOpen: () => void }) {
  const [read, setRead] = useState<number | null>(null);
  const rounds = trendRounds(data.rounds, 'score');
  const shown = rounds.filter((r) => r.value != null);
  const par = parLine(shown);
  const averages = meanSeries(shown);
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
      seat="green"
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
      <p className="ch-shs-basis">{round ? `${round.holes} holes · round score` : `Strokes per 18 · ${plural(data.win.rounds, 'round')}`}</p>
      <HoleOutcomes data={data} />
      <ScoreFacts data={data} />
      {shown.length > 0 && (
        <details open className="ch-shs-trend" data-ch-no-open="" onToggle={(event) => { if (!event.currentTarget.open) setRead(null); }}>
          <summary data-ctl="CTL-P005-057">Score trend</summary>
          <p>Strokes per 18 · Lower scores sit higher{shown.some((r) => r.holes === 9) ? ' · 9-hole scores doubled' : ''}</p>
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
          {showAvgLine && <p>Rolling average starts with three rounds and uses up to five.</p>}
          <ChartValues
            title={par == null ? 'Scoring by round' : `Scoring by round · Par ${par}`}
            headings={['Round', 'Strokes per 18', '5-round average']}
            rows={shown.map((r, i) => [
              [r.label, r.course, `${r.holes} holes`].filter(Boolean).join(' · '),
              [String(r.value), r.toPar == null ? null : `${formatToPar(r.toPar)} to par`].filter(Boolean).join(' · '),
              averages[i] == null ? null : formatFixed(averages[i]),
            ])}
          />
        </details>
      )}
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
  const current = bars[0];
  const previous = bars[1];
  const unit = current?.measure === 'Scoring avg' ? 'strokes per 18' : current?.measure === 'Putts per round' ? 'putts per 18' : current?.unit;
  const difference = current && previous ? current.value - previous.value : null;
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
        <div className="ch-shs-cmp" data-ch-stats-changed={bars[0]!.measure}>
          {/* The bars are one measure and say which; a figure that is not a rate is two dots on a scale with its two ends named (CH-04). */}
          <div className="ch-shs-cmp-h">
            <strong>{measureName(bars[0]!.measure)}</strong>
            {difference != null && <span>{formatSigned(difference)} {current?.unit === '%' ? 'percentage points' : unit}</span>}
          </div>
          {bars.map((b) => (
            <div className="ch-shs-cmp-row" key={b.label}>
              <span className="k ch-num">{b.label}</span>
              <span aria-hidden="true" className={'ch-shs-cmp-track' + (b.width == null ? ' is-dot' : '')}>
                {b.width != null ? <i className={`ch-shs-fill-${b.tone}`} style={{ width: `${formatFixed(b.width, 1)}%` }} /> : <i className={`ch-shs-fill-${b.tone}`} style={{ left: `${formatFixed(b.at ?? 50, 1)}%` }} />}
              </span>
              <span className="v">{formatFixed(b.value)}{b.unit}</span>
            </div>
          ))}
          <div className="ch-shs-cmp-ends">
            <span>{current?.domain ? `${formatFixed(current.domain[0], 2)} · Worse` : '0%'}</span>
            <span>{current?.domain ? `Better · ${formatFixed(current.domain[1], 2)}` : '100%'}</span>
          </div>
        </div>
      )}
      {insight?.state === 'changes' && alsoChanged(insight.lines) && <p className="ch-shs-also">{alsoChanged(insight.lines)}</p>}
    </>
  );
}

/** Where the score comes from, hole by hole. Each card is drawn only with something in it, and the section goes with the last of them. */
function ScoringWidgets({ data, go }: { data: ChPlayerProfile; go: (id: StatsDetailId, landOn?: string) => void }) {
  const cards = [ChancesCard({ data, onOpen: () => go('scoring', 'chances') }), ByParCard({ data, onOpen: () => go('scoring', 'by-par') }), ToughestCard({ data, onOpen: () => go('scoring', 'toughest') }), KindsCard({ data, onOpen: () => go('scoring', 'round-type') })].filter((c) => c != null);
  if (!cards.length) return null;
  return (
    <>
      <h2 className="ch-shs-sech">Hole by hole</h2>
      <div className="ch-shp-pair">{cards.map((c, i) => <Fragment key={i}>{c}</Fragment>)}</div>
    </>
  );
}

function Glance({ data, onOpen }: { data: ChPlayerProfile; onOpen: (id: StatsDetailId) => void }) {
  return (
    <div className="ch-shs-glance">
      {glanceTiles(data).map((t) => {
        const cols = glanceColumns(data, t.label);
        return (
        <button data-ctl="CTL-P005-046"
          key={t.label}
          type="button"
          className="ch-shs-gc"
          data-ch="stats-glance" data-stats-origin={t.label}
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
          {cols && t.value != null && <RoundColumns {...cols} />}
          {!cols && t.unit === '%' && t.value != null && (
            <span className="ch-shs-conversion" aria-hidden="true"><i style={{ width: t.value + '%' }} /></span>
          )}
          <span className="m ch-num">{t.meta}</span>
          <span className="ch-sr-only">{`. Open ${DETAIL_TITLE[t.go]}`}</span>
        </button>
        );
      })}
    </div>
  );
}

function SgCard({ data, onOpen }: { data: ChPlayerProfile; onOpen: () => void }) {
  const ready = sgReady(data);
  const rows = sgLegRows(data, data.viewer === 'coach').filter((r) => !r.total);
  const said = strongestAndLeak(rows);
  const cmp = ready ? data.extra.sgCompare : null;
  const ringed = cmp != null && rows.some((r) => r.key !== 'total' && cmp.previous[r.key] != null);
  const scale = sgScale(rows.flatMap((r) => [r.value, r.key === 'total' ? null : cmp?.previous[r.key]]));
  const tone = sgTone(data.win.sgPerRound, ready);
  // Where the rounds' strokes gained came from (stats-sg-mix.ts): a figure that is all estimate is marked as one, and a mixed one says
  // how many rounds were shot-tracked. Nothing is added when every round was.
  const est = ready && sgIsEstimate(data.sgMix);
  const mix = ready ? sgMixWords(data.sgMix) : null;
  return (
    <SummaryCard go="sg" rank="rim" onOpen={onOpen} title="Strokes gained" meta={modelName(data)} ariaLabel={`Strokes gained ${ready ? `${formatSigned(data.win.sgPerRound)}${est ? ', an estimate,' : ''}` : 'no value'} per 18. ${modelName(data)}. Open details`}>
      <div className="ch-shs-sb is-one">
        <div>
          <span className={`ch-shs-bigv${tone === 'flat' ? '' : ` ch-shs-${tone}`}${ready ? '' : ' ch-shs-none'}`}>
            {/* W12: a player's SG total, a named hero figure, rolls its changed digits on a new window (ui/DigitRoll); another player is a new figure, keyed so it shows still. */}
            {ready ? <DigitRoll key={data.id} value={formatSigned(data.win.sgPerRound)} countIn="stats-player" /> : <NoData />}
            {est && <small>est.</small>}
          </span>
          {!ready && <div className="ch-shs-cap">{sgWait(data)}</div>}
        </div>
      </div>
      {ready && <p className="ch-shs-mini-cap">{plural(data.win.sgRounds, 'round')} with strokes gained · per 18 holes</p>}
      {mix && (
        <p className="ch-shs-mini-cap" data-ch-sg-mix="">
          {mix}
        </p>
      )}
      {/* Why a college player's figure sits below zero (Q1, owner 12 Nov 2026). */}
      {ready && <div className="ch-shs-cap">{`Strokes a round. ${sgBaseline(data.tour).why}`}</div>}
      <div className="ch-shs-contribution">
        <MiniDiverging rows={rows.map((r) => ({ ...r, was: r.key === 'total' ? null : (cmp?.previous[r.key] ?? null) }))} ready={ready} fixedScale={scale} />
        {ready && <p className="ch-shs-mini-cap">Strokes per 18 · −{scale} to +{scale} · zero at center{ringed && <span className="ch-shp-key"> · a brass ring is the {cmp!.previous.rounds} earlier rounds with shots</span>}</p>}
        {ready && earlyLegsNote(rows) && <p className="ch-shs-mini-cap">{earlyLegsNote(rows)}</p>}
      </div>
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
function railNote(rows: readonly MiniRailRow[], short: boolean, kind: FloorKind): string {
  const f = FLOORS[kind];
  return `${short ? `. A dash has under ${plural(f.show, f.unit)}` : ''}${rows.some((r) => r.early) ? `. Outlined bars are early reads, under ${plural(f.early, f.unit)}` : ''}`;
}

/** The rails each part card draws: real bands held to their floors, and a Tour tick only for a loaded standard. */
export function partRails(data: ChPlayerProfile, part: string): { rows: MiniRailRow[]; heading: string; note: string; caption: string } | null {
  const s = data.stats;
  if (!s) return null;
  const card = (kind: FloorKind, caption: string, bands: ReadonlyArray<{ label: string; value: number | null | undefined; n: number; tour?: number | null }>) => {
    let short = false;
    const rows = bands.map(({ label, value, n, tour }): MiniRailRow => {
      const r = lieRate(kind, value, n);
      short ||= r.needs != null;
      const sample = lieNote(n, kind === 'make' ? 'putt' : kind === 'scramble' ? 'chance' : 'shot');
      return { label, sample, needs: r.needs, value: r.value, ...(tour === undefined ? {} : { tour }), ...(r.early ? { early: true } : {}) };
    });
    const note = railNote(rows, short, kind);
    return { rows, heading: caption, note: note.replace(/^\. /, ''), caption: caption + note };
  };
  if (part === 'approach') {
    const n = s.girCountByDistance;
    return card('greens', 'Greens hit by distance, in yards', [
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
    return card('scramble', data.bench.scrambling_pct_sand == null ? 'Up and down rate' : 'Up and down rate · Tour tick for sand only', [
      { label: 'All chances', value: s.scramblingPercentage, n: s.scrambleAttempts },
      { label: 'From sand', value: s.sandSavePercentage, n: s.sandSaveAttempts, tour: data.bench.scrambling_pct_sand ?? null },
      { label: 'Inside 10 yds', value: s.scramblingPct0_10, n: s.scrambleCountByDistance['0_10'] },
      { label: 'From the fringe', value: s.scramblingPctFringe, n: s.scrambleFringeAttempts },
    ]);
  if (part === 'putting') {
    // Every real band, each with its Tour tick.
    const bands = (data.puttBands ?? []).map((b) => ({ label: b.label, value: b.attempts ? (b.made / b.attempts) * 100 : null, n: b.attempts, tour: b.bench }));
    return bands.length ? card('make', bands.some(b => b.tour != null) ? 'Putts made by distance · Tour ticks' : 'Putts made by distance', bands) : null;
  }
  return null;
}

export function partStrip(data: ChPlayerProfile, part: string): Array<{ t: string; v: string | null; unit?: string; note?: string }> {
  const s = data.stats;
  if (!s) return [];
  const yds = (v: number | null | undefined) => (v == null ? null : String(Math.round(v)));
  /** A percent with the shots it comes from; under its floor, what it needs. */
  const rate = (t: string, kind: FloorKind, value: number | null | undefined, n: number, unit: 'approach' | 'missed green' | 'putt') => {
    const r = lieRate(kind, value, n, unit);
    return { t, v: r.value == null ? null : String(Math.round(r.value)), unit: '%', note: r.needs ?? `${r.value == null ? 'Rate unavailable · ' : ''}${lieNote(n, unit)}${r.early ? ', early read' : ''}` };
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
  if (part === 'putting') {
    const five = data.puttBands?.[2];
    return [
      { t: 'Three-putts / round', v: s.threePuttsPerRound == null ? null : formatFixed(s.threePuttsPerRound) },
      rate('Make rate 5–10 ft', 'make', five && five.attempts ? (five.made / five.attempts) * 100 : null, five?.attempts ?? 0, 'putt'),
    ];
  }
  return [];
}

function PartCard({ data, part, onOpen }: { data: ChPlayerProfile; part: (typeof PARTS)[number]; onOpen: () => void }) {
  const kf = keyFigure(data, part.id);
  const ready = sgReady(data);
  const sg = legValue(data, part.leg);
  const s = data.stats;
  const rails = partRails(data, part.id);
  const strip = partStrip(data, part.id);
  const opp = s?.fairwayOpportunities ?? 0;
  const tee = part.id === 'tee' && s && opp > 0 ? teeSplit(s) : null;
  return (
    <SummaryCard go={part.id} onOpen={onOpen} icon={part.icon} seat="wash" title={part.name} ariaLabel={`${part.name}: ${kf.label} ${kf.value == null ? 'no value' : `${kf.value}${kf.unit}`}. Open details`}>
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
          <p className="ch-shs-evidence">Tee dispersion · {plural(opp, 'eligible hole')}</p>
          <div className="ch-shs-stack" aria-hidden="true">
            {tee.map((x) => (
              <span key={x.label} className={x.cls} style={{ flexGrow: x.share }} />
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
      {rails && (
        <>
          <p className="ch-shs-evidence">{part.id === 'approach' ? 'Greens hit by distance · yards' : rails.heading}</p>
          {part.id === 'approach' ? <ApproachBands rows={rails.rows} /> : (
            <MiniRails rows={rails.rows} caption={rails.note} />
          )}
        </>
      )}
      {strip.length > 0 && (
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
      {n > 1 && <div className="ch-shs-mini-cap">Each round’s score, oldest first; best in green</div>}
      <NewestRounds data={data} />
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

/** Focus areas that ran their course: where each started and where it ended. */
function FinishedAreas({ items }: { items: ChPlayerProfile['focusAreas'] }) {
  return (
    <ul className="ch-shp-done">
      {items.map((f) => {
        const metric = devMetric(f.title, f.metric);
        const from = f.baseline == null ? null : devValue(f.baseline, metric);
        const to = f.current == null ? null : devValue(f.current, metric);
        return (
          <li key={f.id}>
            <BrassSeat icon={Flag} />
            <span className="c">
              <b>{devTitle(f.title)}</b>
              <span className="ch-num">{from && to ? `From ${from} to ${to}` : 'Finished'}{f.target == null ? '' : `, target ${devValue(f.target, metric)}`}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function GoalsCard({ data, onOpen }: { data: ChPlayerProfile; onOpen: () => void }) {
  const items = ringItems(data);
  const three = items.slice(0, 3);
  // Room left by a short list shows what was finished last.
  const done = three.length < 3 ? data.focusAreas.filter((f) => f.status === 'completed').slice(0, 2) : [];
  const coach = data.viewer === 'coach';
  const waiting = data.focusAreas.filter((f) => f.status === 'proposed').length;
  const count = [`${items.length} active`, waiting ? `${waiting} waiting on ${coach ? data.firstName : 'you'}` : null].filter(Boolean).join(' · ');
  // Nothing active is not nothing at all: what waits for an answer, or has finished, is behind the card.
  const none = waiting
    ? coach
      ? `${data.firstName} hasn’t answered the ${pluralWord(waiting, 'focus area')} you proposed.`
      : `Your coach proposed ${waiting === 1 ? 'a focus area' : plural(waiting, 'focus area')}. Open this card to answer.`
    : data.goals.length || data.focusAreas.length
      ? 'Nothing is active. Open this card to see earlier goals and focus areas.'
      : coach
        ? `${data.firstName} has no goals or focus areas yet.`
        : 'Goals you and your coach set show here.';
  return (
    <SummaryCard go="goals" onOpen={onOpen} title="Goals and focus areas" meta={count} ariaLabel={`Goals and focus areas: ${count}. Open details`}>
      {data.devError ? (
        <p className="ch-shs-goaltext">Some development items didn’t load. Open this card to try again.</p>
      ) : !three.length ? (
        <p className="ch-shs-goaltext">{none}</p>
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
      {!data.devError && done.length > 0 && (
        <div className="ch-shp-ended">
          <small>Finished</small>
          <FinishedAreas items={done} />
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
      <span>Per 18 · {modelName(data)}{sgIsEstimate(data.sgMix) ? ' · estimated' : ''}</span>
      {row.se != null && (
        <span className="ch-num">
          likely {formatSigned(row.value - row.se)} to {formatSigned(row.value + row.se)}
        </span>
      )}
    </>
  );
}

function modelName(data: ChPlayerProfile) {
  return data.tour === 'pga' ? 'PGA Tour model' : data.tour === 'lpga' ? 'Women’s adjusted model' : 'Baseline unavailable';
}

function Sources({ data }: { data: ChPlayerProfile }) {
  const sources = Object.entries(data.standardSources ?? {});
  const compared = Object.keys(data.bench ?? {}).length > 0;
  return (
    <details className="ch-shs-sources">
      <summary data-ctl="CTL-P005-058">How to read SG and Tour comparisons</summary>
      {data.synthetic && <p>Preview data. The sample statistics and SG estimates are illustrative and cannot be reconstructed from the displayed rounds.</p>}
      <p>Strokes gained (SG) compares expected strokes before and after a shot, less strokes taken. Positive means strokes gained. Averages are per 18 holes. A likely range shows one standard error on either side.</p>
      <p>{data.tour ? 'The reference is a fixed model, not a season average. It uses Broadie’s PGA Tour table (2012), with separate putting and other-lie assumptions.' : 'The reference model is unavailable.'}
        {data.tour === 'lpga' && ' The women’s adjustment scales expected strokes by 1.083.'}</p>
      {sgMixWords(data.sgMix) && <p>{sgMixWords(data.sgMix)}</p>}
      {!sources.length ? (!compared && <p>Tour comparisons are not available.</p>) : (
        <>
          <p>{data.tour === 'lpga' ? 'LPGA' : 'PGA'} Tour standards by season, independent of the round filter</p>
          <ul>{sources.map(([id, src]) => <li key={id}><a data-ctl="CTL-P005-059" href={src.url} rel="noreferrer" target="_blank">{src.label} · {src.season} (opens in new tab)</a></li>)}</ul>
        </>
      )}
    </details>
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
  if (id === 'rounds') return <RoundsDetail key={filterKey(data.filter)} data={data} />;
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
      <ShsCard title="Score by round" meta={par == null ? 'Strokes per 18' : `Per 18 · Par ${par} dashed`}>
        <Ribbon firstView="stats-player-scoring" points={x.series.score} lowerIsBetter reference={par == null ? null : { value: par, label: 'Par' }} />
        <ChartValues title="Scores by round · values" headings={['Round', 'Strokes per 18']} rows={x.series.score.map((point) => [point.label, String(point.value)])} />
        {reading && <p className="ch-shs-mini-cap">{reading}</p>}
      </ShsCard>
    );
    after = (
      <>
        <ShsCard title="What changed">
          <WhatChanged data={data} />
        </ShsCard>
        <AgainstBefore compare={x.compare} rows={COMPARE_ROWS.all} previous={previous} why={noPreviousWords(data)} how={SHS_HOW.scoring} />
      </>
    );
  } else {
    const kf = keyFigure(data, id);
    hero = <DetailHero figure={kf.value ?? <NoData />} unit={kf.value != null ? kf.unit : undefined} caption={[kf.label, kf.needs, id === 'approach' && data.stats?.girOpportunities ? `${data.stats.girTotal} of ${data.stats.girOpportunities}` : null, label].filter(Boolean).join(' · ')} chips={<PartChips data={data} leg={part!.leg} />} />;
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
          <ChartValues title="Greens by round · values" headings={['Round', 'Greens (%)']} rows={x.series.gir.map((point) => [point.label, String(point.value)])} />
        </ShsCard>
      );
    if (id === 'putting' && x.series.putts.length > 0)
      before = (
        <ShsCard title="Putts by round" meta="Up is fewer">
          <Ribbon points={x.series.putts} lowerIsBetter />
          <ChartValues title="Putts by round · values" headings={['Round', 'Putts per 18']} rows={x.series.putts.map((point) => [point.label, String(point.value)])} />
        </ShsCard>
      );
    after =
      id === 'short' ? (
        <ShsCard title="How this is measured">
          <p className="ch-shs-how-t is-open">{SHS_HOW.short}</p>
        </ShsCard>
      ) : (
        <AgainstBefore compare={x.compare} rows={COMPARE_ROWS[id]} previous={previous} why={noPreviousWords(data)} how={SHS_HOW[id]} />
      );
  }
  if (!data.stats || data.stats.roundsPlayed === 0)
    return (
      <>
        {hero}
        {before}
        <section className="ch-shs-card" suppressHydrationWarning>
          <EmptyState kind="filtered" compact code="CH-5301" title="No shot-by-shot rounds in this window." body="Game detail fills in from rounds posted hole by hole with shots. Totals-only rounds count toward scoring outside All time." />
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
      asDetail={{ hero, bench, before, after, practiceExcluded: data.practiceExcluded, figuresMeta: windowShort(data.filter), figuresFirst: id !== 'scoring' }}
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
  const how = <HowSgWorks />;
  if (!ready)
    return (
      <>
        <DetailHero figure={<NoData />} caption={`Strokes a round against the Tour · ${label}`} chips={<span>{sgWait(data)}</span>} />
        {how}
      </>
    );
  const all = sgLegRows(data, data.viewer === 'coach');
  const total = all.find((r) => r.total);
  const before = data.extra.sgCompare?.previous ?? null;
  const ringed = before != null && all.some((r) => before[r.key] != null);
  const teamed = all.some((r) => r.team != null);
  const scale = sgScale(all.flatMap((r) => [r.value, r.team, before?.[r.key]]));
  const said = strongestAndLeak(all.filter((r) => !r.total));
  const leak = said?.early ? undefined : said?.leak?.label;
  const was = (key: SgLegRow['key']) => (before?.[key] == null ? null : `${formatSigned(before[key])} over ${plural(before.rounds, 'earlier round')}`);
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
            Strokes per 18 · {modelName(data)} · {label}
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
        facts={<SgFacts data={data} />}
      />
      <ShsCard seat={ChartBar} rim title="By part of the game" meta="Per round">
        <p className="ch-shs-readout" aria-live="polite">
          {pinned ? [legReadout(pinned), was(pinned.key)].filter(Boolean).join(' · ') : 'Tap a part to see its likely range.'}
        </p>
        {all.map((r) => {
          // An early read is muted and untoned, a leg under its floor says what it needs (as today's SgBars).
          const early = r.state === 'early';
          const tone = early ? 'flat' : sgTone(r.value);
          const bar = r.value == null ? null : divergeBar(r.value, scale);
          const on = pin === r.key;
          return (
            <button data-ctl="CTL-P005-047" key={r.key} type="button" className={`ch-shs-drow${r.total ? ' is-total' : ''}${on ? ' is-pinned' : ''}`} data-ch="stats-sg-row" aria-pressed={on} aria-label={r.value == null && r.tag ? `${r.label}: ${r.tag}` : `${r.label}: ${formatSigned(r.value)} a round${early && r.tag ? `, ${r.tag}` : ''}${was(r.key) ? `, ${was(r.key)}` : ''}`} onClick={() => setPin(on ? null : r.key)}>
              <span className="lab">{r.label}</span>
              <span className="ch-shs-rail">
                <span className="ch-shs-zero" />
                {bar && <span className={`ch-shs-bar ch-shs-fill-${tone}${early ? ' is-early' : ''}`} style={{ left: `${bar.left}%`, width: `${bar.width}%`, transformOrigin: `${(r.value ?? 0) >= 0 ? '0' : '100%'} 50%` }} />}
                {r.value == null && r.tag && <span className="ch-shs-needs">{r.tag}</span>}
                {r.value != null && r.team != null && <i className="ch-shp-team" style={{ left: `${divergeAt(r.team, scale)}%` }} />}
                {r.value != null && before?.[r.key] != null && <i className="ch-br-pt ch-shp-was" style={{ left: `${divergeAt(before[r.key]!, scale)}%` }} />}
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
        <ul className="ch-shp-legend">
          <li><i className="is-zero" />Zero, {baseline.noun}</li>
          {ringed && <li><i className="ch-br-pt" />{plural(before.rounds, 'earlier round')} with shots</li>}
          {teamed && <li><i className="is-team" />Team</li>}
        </ul>
        {earlyLegsNote(all) && <p className="ch-shs-mini-cap">{earlyLegsNote(all)}</p>}
      </ShsCard>
      <ShsCard seat="flag" title="Open a part" flush>
        <ul className="ch-shs-rlist">
          {PARTS.map((p) => {
            const kf = keyFigure(data, p.id);
            const sg = legValue(data, p.leg);
            const facts = partFacts(data, p.id) ?? [];
            const row = all.find((r) => r.key === p.leg);
            const costs = leak != null && row?.label === leak;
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
                  <ShsIcon name={p.icon} seat={costs ? 'foil' : 'wash'} />
                  <span className="c">
                    <b>{p.name}{costs && <>{' '}<em>Costs most</em></>}</b>
                    <span>
                      {kf.label} {kf.value == null ? <NoData /> : `${kf.value}${kf.unit}`}
                    </span>
                  </span>
                  <span className="r">{sg != null && <ShsPill tone={sgTone(sg, row?.state === 'steady')}>{formatSigned(sg)} SG</ShsPill>}</span>
                  <ShsChevron />
                  {facts.length > 0 && (
                    <span className="ch-shp-ev">
                      {facts.map((f) => (
                        <span key={f.label}>
                          {f.label}{' '}
                          <span>
                            <b>{f.value}</b>
                            {f.tour && ` Tour ${f.tour}`}
                          </span>
                        </span>
                      ))}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </ShsCard>
      {sgRounds.some((r) => r.value != null) && (
        <ShsCard seat={ChartLine} title="Strokes gained by round" meta="Per 18 holes">
          <RoundTrend firstView="stats-player-sg" rounds={sgRounds} kind="sg" tour={data.tour} openHref={(rid) => rebuiltHref(`/golf/dashboard/rounds/${rid}`, role)} label={`Strokes gained in each round of the window, against ${baseline.noun}.`} />
          <SgRoundFacts data={data} />
        </ShsCard>
      )}
      <PartsByRound data={data} />
      {how}
    </>
  );
}

function RoundsDetail({ data }: { data: ChPlayerProfile }) {
  const role = data.viewer === 'coach' ? 'coach' : 'player';
  const n = data.win.rounds;
  const label = windowLabel(data.filter);
  const [chosen, setKind] = useState('all');
  const kinds = [...new Set(data.rounds.map((r) => r.type))];
  const kind = kinds.some((type) => (type ?? 'unknown') === chosen) ? chosen : 'all';
  const best = Math.min(...data.rounds.filter((r) => r.holes === 18).map((r) => r.score));
  const visible = kind === 'all' ? data.rounds : data.rounds.filter((r) => (r.type ?? 'unknown') === kind);
  return (
    <>
      <DetailHero figure={Number.isFinite(best) && n > 1 ? String(best) : String(n)} caption={`${Number.isFinite(best) && n > 1 ? `Best of ${plural(n, 'round')}` : 'Rounds'} · averaging ${formatFixed(data.win.avg)} · ${label}`} chips={n !== data.win.effRounds && <span className="ch-num">{countWords(n, data.win.effRounds)} in this window.</span>} />
      {(role === 'coach' || data.status !== 'inactive') && <nav className="ch-shs-separate" aria-label="Plans and events">
        <div>
          <strong>Plans and events</strong>
          <p>Separate from scored rounds and their filters.</p>
        </div>
        <Link data-ctl="CTL-P005-060" href="/golf/dashboard/practice">{role === 'coach' ? 'Team practice plans' : 'My practice plans'}</Link>
        <Link data-ctl="CTL-P005-061" href={role === 'coach' ? '/golf/dashboard/tournaments/history' : '/golf/dashboard/tournaments'}>{role === 'coach' ? 'Team tournament history' : 'My tournaments'}</Link>
      </nav>}
      <ShsCard title="Every round" meta="Newest first" flush>
        {data.rounds.length > 0 && (
          <div className="ch-shs-history">
            <label htmlFor="st-round-type">Round type · list only
              <Select
                id="st-round-type"
                value={kind}
                onChange={setKind}
                options={[
                  { value: 'all', label: `All rounds (${data.rounds.length})` },
                  ...kinds.map((type) => ({ value: type ?? 'unknown', label: `${type ? ROUND_TYPE[type] : 'Unspecified'} (${data.rounds.filter((r) => r.type === type).length})` })),
                ]}
              />
            </label>
            <p role="status">{kind !== 'all' && `${plural(visible.length, 'round')} shown. `}Averages and charts use the full selection.</p>
          </div>
        )}
        {data.rounds.length === 0 ? (
          <EmptyState code="CH-5302" kind="filtered" compact title="No rounds in this window." body="Change the period or round filters to see more scores." />
        ) : (
          <ul className="ch-shs-rlist">
            {visible.map((r) => {
              const href = rebuiltHref(`/golf/dashboard/rounds/${r.id}`, role);
              const under = r.toPar != null && r.toPar < 0;
              const row = (
                <>
                  <span className={'ch-shs-score' + (under ? ' is-under' : '') + (n > 1 && r.holes === 18 && r.score === best ? ' is-best' : '')}>{r.score}</span>
                  <span className="c">
                    <b>{r.course}</b>
                    <span className="ch-num">{[r.date, r.holes == null ? null : plural(r.holes, 'hole'), r.type ? ROUND_TYPE[r.type] : null].filter(Boolean).join(' · ')}</span>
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
                      aria-label={`${r.course}, ${r.date}, ${r.holes} holes${r.type ? `, ${ROUND_TYPE[r.type]}` : ''}: ${[r.score, r.toPar != null ? `${formatToPar(r.toPar)} to par` : null, r.sg != null ? `${formatSigned(r.sg)} strokes gained` : null].filter((v) => v != null).join(', ')}. Open the round`}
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
      <ShsCard title="Round by round" meta="Oldest first">
        {new Set(data.rounds.map((r) => r.holes)).size === 1 && data.rounds.length <= 30 && <RoundTicker rounds={tickerRounds(data)} />}
        <ChartValues title="Round scores · values" headings={['Round', 'Holes', 'Strokes']} rows={[...data.rounds].reverse().map((r) => [`${r.date} · ${r.course}`, String(r.holes), String(r.score)])} />
        <ChartValues title="Round statistics" headings={['Round', 'On the course']} rows={[...data.rounds].reverse().map((r) => [
          `${r.date} · ${r.course} · ${r.holes} holes`,
          [
            `GIR ${r.girPct == null ? '—' : r.gir ?? formatFixed(r.girPct) + '%'}`,
            `Fairways ${r.fairwaysPct == null ? '—' : formatFixed(r.fairwaysPct) + '%'}`,
            `Scrambling ${r.scramblePct == null ? '—' : formatFixed(r.scramblePct) + '%'}`,
            `Putts ${r.putts ?? '—'}`,
          ].join(' · '),
        ])} />
        <p className="ch-shs-mini-cap">A dash means unavailable. {n > 1 ? 'Gross scores in strokes. For scores per 18, open Scoring.' : 'Score by round is on the Scoring page.'}</p>
      </ShsCard>
      {data.rounds.length > 0 && <RoundsExtra noCompare x={data.extra} filter={data.filter} phone share={{ viewer: data.viewer, name: data.name, coach: data.attestingCoach }} />}
      {data.rounds.length > 0 && <AgainstBefore compare={data.extra.compare} rows={COMPARE_ROWS.all} previous={hasPrevious(data)} why={noPreviousWords(data)} how={SHS_HOW.scoring} />}

    </>
  );
}

function GoalsDetail({ data, coach, onAddFocus, onRetry }: { data: ChPlayerProfile; coach: boolean; onAddFocus: (() => void) | null; onRetry: () => void }) {
  const first = data.firstName;
  const active = data.focusAreas.filter((f) => f.status === 'active').length;
  const lead = data.goals.find((g) => g.state === 'active') ?? data.goals[0];
  const proposed = data.focusAreas.filter((f) => f.status === 'proposed').length;
  const open = data.focusAreas.filter((f) => f.status !== 'completed');
  const finished = data.focusAreas.filter((f) => f.status === 'completed');
  return (
    <>
      {data.devError && <InlineNotice code="CH-5203" title="Some development items didn’t load." body="Try again." onRetry={onRetry} />}
      {data.goals.length > 1 && lead && (() => {
        // The goal the page leads with, and its state in words: its controls are on its row below, once.
        return <DetailHero figure={devValue(lead.current, devMetric(lead.title, lead.metric))} caption={[devTitle(lead.title), goalLine(lead)].filter(Boolean).join(' · ')} chips={<GoalStatus id={lead.id} title={devTitle(lead.title)} state={lead.state} coach={false} tellDone />} />;
      })()}
      <ShsCard title="Goals this season" meta={plural(data.goals.length, 'goal')}>
        {!coach && (
          <>
            <GoalSetButton data-ctl="CTL-P005-050" />
            <GoalSuggestions items={data.goalSuggestions} error={data.goalSuggestionsError} />
          </>
        )}
        {data.goals.length === 0 ? (
          <EmptyState code="CH-5304" kind="first-run" compact title="No goals set." body={coach ? `${first} has no goals yet.` : 'Goals you and your coach set show here.'} />
        ) : (
          <div className="ch-shs-goals">
            <ListPresence>
            {data.goals.map((g) => {
              const metric = devMetric(g.title, g.metric);
              const progress = progressOf(g.baseline, g.current, g.target);
              return (
                <PresenceRow as="div" className="ch-shs-goal1" key={g.id}>
                  <div className="ch-shs-goalrows__h">
                    <b>{devTitle(g.title)}</b>
                    <span className="ch-num">{devValue(g.current, metric)}</span>
                  </div>
                  {progress != null ? <GoalBar id={g.id} progress={progress} start={devValue(g.baseline, metric)} target={devValue(g.target, metric)} /> : <span className="ch-num">{goalLine(g)}</span>}
                  <GoalStatus id={g.id} title={devTitle(g.title)} state={g.state} coach={coach} tellDone />
                </PresenceRow>
              );
            })}
            </ListPresence>
          </div>
        )}
        {data.goalsCapped && <p className="ch-shs-mini-cap">The newest goals. Older ones aren’t listed here.</p>}
      </ShsCard>
      <ShsCard title="Focus areas" meta={`${active} active${proposed ? ` · ${proposed} waiting on ${coach ? first : 'you'}` : ''}`} flush>
        {open.length === 0 ? (
          <EmptyState code="CH-5303" kind="first-run" compact title={finished.length ? 'No focus areas open.' : 'No focus areas yet.'} body={coach ? (onAddFocus ? 'Add one with the button below.' : `Focus areas for ${first} show here.`) : 'Your coach adds focus areas; they show here.'} />
        ) : (
          <div className="ch-shs-dev">
            <ListPresence>
            {open.map((f) => {
              const progress = progressOf(f.baseline, f.current, f.target);
              const metric = devMetric(f.title, f.metric);
              return (
                <PresenceRow as="div" key={f.id}>
                  <b>{devTitle(f.title)}</b>
                  <span className="ch-num">{f.status === 'proposed' ? 'Proposed, waiting to be accepted' : devProgress(f)}</span>
                  {progress != null && <GoalBar id={f.id} progress={progress} start={devValue(f.baseline, metric)} target={devValue(f.target, metric)} />}
                  {!coach && f.status === 'proposed' && <ProposalAnswer id={f.id} title={f.title} />}
                  <FocusLoop loop={f.loop} />
                </PresenceRow>
              );
            })}
            </ListPresence>
          </div>
        )}
        {data.focusAreasCapped && <p className="ch-shs-mini-cap">The newest focus areas. Older ones aren’t listed here.</p>}
      </ShsCard>
      {/* What's new links a finished focus area here, so it has a place on the page. */}
      {finished.length > 0 && (
        <ShsCard title="Finished focus areas" meta={String(finished.length)} flush>
          <FinishedAreas items={finished} />
        </ShsCard>
      )}
      {onAddFocus && (
        <Button data-ctl="CTL-P005-051" size="sm" leftIcon={Plus} onClick={onAddFocus}>
          Add focus area
        </Button>
      )}
    </>
  );
}
