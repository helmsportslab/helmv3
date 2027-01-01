'use client';
import { ChartValues } from '../../ui/charts/ChartValues';
import { DigitRoll } from '../../ui/DigitRoll';
import { HowStatsCountLink, StatTerm } from '../../ui/StatTerm';

import { ChartColumn, Medal } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { sgBaseline, sgScale } from '../../lib/sg';
import { useBigText } from './StatsPlayerPhoneShs';
import { teamFailedParts } from './team-failed';
import { useRefresh } from '../../lib/use-refresh';
import { useSegFade } from './seg-fade';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { DeskDetail, DeskOverview, useDeskReturn } from './DeskPane';
import type { ChTeamStats } from '../../data/stats-team';
import { hasRange, isFiltered, nineRoundsInWindow } from '../../data/stats-filter';
import { holeCoverage } from '../../data/round-scope';
import { formatFixed, formatSigned, formatToPar } from '../../lib/format';
import { NoData } from '../../ui/NoData';
import { TERMS } from '../../lib/glossary';
import { haptic } from '../../lib/haptics';
import { plural, pluralWord } from '../../lib/plural';
import { useChReducedMotion } from '../../lib/reduced-motion';
import { useChSessionState } from '../../lib/session-state';
import { deltaTone } from '../../lib/stats-signal';
import { useArrivalPainted } from '../../lib/use-painted';
import { PageRefreshNotice } from '../../ui/RefreshNotice';
import { SectionBoundary, SectionGroup, SectionGroupNotice } from '../../ui/SectionBoundary';
import { EmptyState } from '../../ui/States';
import { FAILURE_COPY, InlineNotice } from '../../ui/Notices';
import { hashOf, type StatsDetailId, type StatsTeamDetailId } from './detail-route';
import { LEGS_LIST } from './legs';
import { MiniDiverging } from './MiniCharts';
import { TeamFeatureChart, teamDaysVsPar, type TeamDay } from './ScoringFeatureChart';
import { Ribbon, SHS_HOW } from './ShsBlocks';
import { divergeBar, filterKey, scoreChangeChip, sgTone, windowShort, type ShsTone } from './shs-figures';
import { useStuck, WindowCrossfade } from './shs-motion';
import { EarlyRead, NineHint } from './StatsFilter';
import { DetailHero, StatsDetailScreen } from './StatsDetailScreen';
import { StatsTeamFirstRun } from './StatsTeamFirstRun';
import { PhoneWindowSwitch, RetryNotice, ShowSeason, TeamFilter, TeamFilterEmpty } from './StatsTeamIslands';
import { figureValue, Players, Putting, reference, teamDaysMean, teamTrendReading, type ChLegPick } from './StatsTeamPhone';
import { SeasonBests } from './SeasonBests';
import { TeamInsight } from './StatsInsight';
import { ShsCard, ShsChangeChip, ShsPill, SummaryCard } from './SummaryCard';
import { teamRankRows } from './team-rank';
import { TeamRank } from './TeamRank';
import { sgIsEstimate, sgMixWords } from '../../data/stats-sg-mix';
import { useStatsDetail, type StatsArrivalState } from './use-stats-detail';
import { LedgerDesk } from './ledger/LedgerDesk';
import { LedgerPhone } from './ledger/LedgerPhone';
import { LegWork } from './ledger/LegWork';
import { LEDGER_PILLARS, type LedgerPillar, type OpenPillar } from './ledger/ledger-pillars';

const TITLE: Readonly<Record<StatsTeamDetailId, string>> = { tscore: 'Team scoring', tgame: 'Team game', tplayers: 'Players' };

/**
 * The window the figures read: Last 10 is each player's newest ten rounds (the loader's roundsInFilter, per player), so it says so. It
 * read "10 round days", which is what the trend draws, not what the figure averages (coach audit 13 Nov: 75.8 beside "Avg of these
 * days 76.4"). Short enough to sit beside a card's title on one line.
 */
const windowDays = (data: ChTeamStats) => (data.window === 'last10' && !isFiltered(data.filter) ? `Each player’s last ${data.last}` : windowShort(data.filter));


/** "Sam gains the most; Lee loses the most", and "loses the least" when everyone is below zero (08 criterion 57). */
export function teamSentence(rows: ReadonlyArray<{ name: string; value: number | null }>): string | null {
  const known = rows.filter((r): r is { name: string; value: number } => r.value != null).sort((a, b) => b.value - a.value);
  if (!known.length) return null;
  const top = known[0]!;
  const end = known[known.length - 1]!;
  const first = top.value >= 0 ? `${top.name} gains the most` : `${top.name} loses the least`;
  return known.length > 1 ? `${first}; ${end.name} loses the most.` : `${first}.`;
}

function scoringFigure(data: ChTeamStats) {
  return data.figures.find((x) => x.label === TERMS.scoringAvg.long) ?? null;
}

function changeBits(data: ChTeamStats): { chip: string | null; tone: ShsTone; direction: 'down' | 'up' | 'flat'; words: string; vs?: string } {
  const f = scoringFigure(data);
  if (!f || f.delta == null) return { chip: null, tone: 'flat', direction: 'flat', words: 'Nothing earlier to compare with' };
  // One phrasing with My stats ("0.9 lower than the 10 before") and one rule with Home ("No clear change vs previous 10" under the
  // standard error, W27); the loader's own reason, when it gives one, stays as written.
  const vs = f.context || `vs previous ${data.last}`;
  return scoreChangeChip(f.delta, f.se, f.lowerIsBetter, { than: vs.replace(/^vs (?:the )?previous (\d+)$/i, 'than the $1 before'), vs }, f.digits);
}

function Change({ data }: { data: ChTeamStats }) {
  return <ShsChangeChip change={changeBits(data)} />;
}

const toPar = (data: ChTeamStats): string | null => {
  const g = scoringFigure(data)?.gauge;
  if (g?.kind !== 'par') return null;
  const w = formatToPar(g.toPar, 1);
  return w === 'E' ? 'Even par' : `${w} to par`;
};

/**
 * Team Stats on the phone behind clubhouse_stats_redesign_v1: three summary cards under the sticky window switch, each pushing its detail.
 * No large title, as drawn. A coach's page only: the route never serves it to a player (`routes/stats.tsx`). `StatsTeamPhone` stays for
 * the flag off, and its Players list and Team putting render here unchanged.
 */
export function StatsTeamPhoneShs({
  data,
  initialArea,
  desk = false,
  extra,
  ledger = false,
}: {
  data: ChTeamStats;
  /** The address's production `?area=`. */
  initialArea?: string;
  /**
   * The desktop page (stats-home, "Desktop"): the same cards as a bento on a flat canvas, the chosen card's drill beside them
   * instead of pushed over them. No push and nothing written to the address; the page's head is the caller's.
   */
  desk?: boolean;
  /** Desk only: what the desktop page has that no phone card carries (Season bests), drawn after the cards. */
  extra?: ReactNode;
  /** clubhouse_team_stats_ledger (read by the route): the Strokes ledger body. Off is today's page. */
  ledger?: boolean;
}) {
  const noRounds = !data.roundsError && data.roundCount === 0;
  const nineOnly = noRounds && nineRoundsInWindow(data.filter, data.filterOptions);
  const filtered = isFiltered(data.filter);
  const showFilter = !data.roundsError && (data.filterOptions.total > 0 || filtered);
  const firstRun = noRounds && !filtered && (data.window === 'season' || (data.window !== 'qualifiers' && data.filterOptions.total === 0)) && !nineOnly;
  const bare = firstRun && data.filterOptions.total === 0;
  const failed = teamFailedParts(data, ledger);
  const covered = (failed?.length ?? 0) > 1;
  const ctlRef = useRef<HTMLDivElement | null>(null);
  useSegFade(ctlRef);
  const below = useArrivalPainted();
  const arrival: StatsArrivalState = data.roundsError ? 'failed' : noRounds ? 'empty' : 'ready';
  const { detail, open, close } = useStatsDetail({ screen: 'team', area: initialArea, state: arrival, page: desk ? undefined : `${data.window}|${filterKey(data.filter)}` });
  const reduced = useChReducedMotion();
  const stuck = useStuck();
  const root = useRef<HTMLDivElement>(null);
  const hadFailed = useRef(data.roundsError);
  if (data.roundsError) hadFailed.current = true;
  const big = useBigText();
  const keyboard = useRef(false);
  // On a desk a card opens its drill across the page (look-09, Nick 21 Nov 2026: "Full width, back to overview"), with no push.
  const [deskPick, setDeskPick] = useState<StatsTeamDetailId | null>(null);
  const deskReturn = useDeskReturn();
  const deskDetail: StatsTeamDetailId | null = deskPick ?? (detail as StatsTeamDetailId | null);
  // A ledger pillar opens the team's game at its leg, or team scoring (OPEN-DECISIONS 6).
  // `n` counts the openings: each one starts its drill afresh, also one opened while the last is still sliding away.
  const [opened, setOpened] = useState<{ pillar: LedgerPillar | null; from?: string; n: number }>({ pillar: null, n: 0 });
  const pinLeg = opened.pillar?.kind.type === 'sg' ? (LEGS_LIST[opened.pillar.kind.leg] ?? null) : null;
  const openPillar: OpenPillar = (p, from) => {
    setOpened((o) => ({ pillar: p, from, n: o.n + 1 }));
    go(p.area === 'game' ? 'tgame' : 'tscore');
  };
  // Once a drill has shown, the overview comes back with the same short beat; a first arrival, or one from a link, is simply there.
  const drilled = useRef(false);
  if (deskDetail) drilled.current = true;
  const go = (id: StatsDetailId) => {
    if (!desk) return open(id);
    if (!deskDetail) deskReturn.remember(root.current, id);
    setDeskPick(id as StatsTeamDetailId);
  };
  const deskBack = () => {
    deskReturn.returning();
    // One the address opened has an entry of its own: Back takes it off the address too, or a reload would open it again.
    setDeskPick(null);
    if (detail) close();
  };
  // A pillar isn't a summary card (`data-go`), and several share a drill, so the page itself gives focus back to the one opened;
  // for a drill the address opened, to the first pillar that leads to it.
  const lastDrill = useRef<StatsTeamDetailId | null>(null);
  const shown = desk ? deskDetail : ((detail as StatsTeamDetailId | null) ?? null);
  useEffect(() => {
    if (shown) {
      lastDrill.current = shown;
      return;
    }
    const drill = lastDrill.current;
    if (!ledger || !drill) return;
    lastDrill.current = null;
    const area = drill === 'tscore' ? 'scoring' : 'game';
    const pillar = opened.pillar?.area === area ? opened.pillar : LEDGER_PILLARS.find((p) => p.area === area);
    const frame = requestAnimationFrame(() => root.current?.querySelector<HTMLElement>(pillar === opened.pillar && opened.from ? `[data-ch-opens="${opened.from}"]` : `[data-ch-pillar="${pillar?.id}"]`)?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, [shown, ledger, opened]);
  const days = (data.days ?? []).filter((d): d is TeamDay & { score: number } => d.score != null);
  const mean = days.length ? teamDaysMean(days) : null;
  const few = !data.roundsError && !noRounds && days.length > 0 && days.length < 3;

  const controls = !bare && (
            <div ref={ctlRef} className={desk ? 'ch-shs-dctl' : 'ch-shs-ctl' + (hasRange(data.filter) ? ' is-custom' : '') + (stuck ? ' is-stuck' : '')}>
              <PhoneWindowSwitch
                custom={hasRange(data.filter)}
                hook={desk ? undefined : 'stats-window-seg'}
                rows
                beside={showFilter && <TeamFilter filter={data.filter} options={data.filterOptions} count={data.roundCount} phone={!desk} hook="stats-filter" />}
              />
            </div>
          );
  const sheet = (
    <>
            {data.roundsError && <TeamFailedCard seen={data} />}
            {failed && <PageRefreshNotice parts={failed} />}
            <SectionGroupNotice />
            {filtered && data.roundCount > 0 && data.roundsEffective < 3 && <EarlyRead code="CH-4314" count={data.roundCount} whole={data.roundsEffective} />}
            {noRounds && !filtered && <NineHint code="CH-4319" filter={data.filter} options={data.filterOptions} who="This team has" />}
            {noRounds && filtered ? (
              <section className="ch-shs-card ch-shs-empty" suppressHydrationWarning>
                <TeamFilterEmpty />
              </section>
            ) : firstRun ? (
              // CH-4310: the designed first run the desktop page draws, with its one step (the roster, or Invite players) (GAP-S-22).
              <StatsTeamFirstRun invite={data.activeCount === 0} />
            ) : noRounds ? (
              <section className="ch-shs-card" suppressHydrationWarning>
                <EmptyState
                  kind={data.window === 'season' ? 'first-run' : 'filtered'}
                  code={data.window === 'qualifiers' ? 'CH-4302' : 'CH-4301'}
                  icon={data.window === 'qualifiers' ? Medal : ChartColumn}
                  title={data.window === 'qualifiers' ? 'No qualifier rounds this season yet' : 'No 18-hole rounds in this window yet'}
                  body={data.window === 'qualifiers' ? 'Qualifier rounds appear here once they are posted as qualifying.' : 'Team stats fill in as players post counted rounds.'}
                  action={data.window !== 'season' ? <ShowSeason /> : undefined}
                />
              </section>
            ) : (
              !data.roundsError && (
                <>
                  {few && (
                    <p className="ch-shs-few" role="note">
                      <b>From {plural(days.length, 'round day')}.</b> Every figure shows, with its range, but nothing is coloured until a difference is clear. Comparisons appear once there are earlier rounds to compare with.
                    </p>
                  )}
                  {ledger ? (
                    <>
                      {data.cacheError && <RetryNotice code="CH-4202" title="Some team figures didn’t load" body="Scoring is correct; greens, putts and scrambling are missing." covered={covered} />}
                      {desk ? <LedgerDesk data={data} onPillar={openPillar} covered={covered} /> : <LedgerPhone data={data} onPillar={openPillar} covered={covered} />}
                    </>
                  ) : (
                  <>
                  <h2 className="ch-shs-sech">Overview</h2>
                  <SectionBoundary surface="stats.team.figures" label="Team figures" code="CH-4204">
                    {data.cacheError && <RetryNotice code="CH-4202" title="Some team figures didn’t load" body="Scoring is correct; greens, putts and scrambling are missing." covered={covered} />}
                    <TeamScoringCard data={data} days={days} onOpen={() => go('tscore')} />
                  </SectionBoundary>
                  {below && (
                    <>
                      <h2 className="ch-shs-sech">Team game</h2>
                      <SectionBoundary surface="stats.team.legs" label="Strokes gained by leg" code="CH-4206">
                        <TeamGameCard data={data} onOpen={() => go('tgame')} />
                      </SectionBoundary>
                      <h2 className="ch-shs-sech">Players</h2>
                      <SectionBoundary surface="stats.team.rank" label="Who gains and loses" code="CH-4206">
                        <TeamPlayersCard data={data} onOpen={() => go('tplayers')} />
                      </SectionBoundary>
                    </>
                  )}
                  </>
                  )}
                </>
              )
            )}
    </>
  );
  const ready = !data.roundsError && !noRounds;
  // Each drill reads the page's figures as it draws, so each sits in a boundary of its own: one that cannot be drawn says so in its
  // place and the page stands (CH-4204, CH-4206), as the cards beside it do.
  const drill = (id: StatsTeamDetailId) => (
    <SectionBoundary key={id} surface={`stats.team.detail.${id}`} label={TITLE[id]} code={id === 'tscore' ? 'CH-4204' : 'CH-4206'}>
      {id === 'tscore' && <TeamScoringDetail data={data} covered={covered} days={days} mean={mean} bests={!desk} />}
      {id === 'tgame' && <TeamGameDetail key={opened.n} data={data} desk={desk} initialPin={ledger ? pinLeg : null} ledger={ledger} />}
      {id === 'tplayers' && <TeamPlayersDetail data={data} desk={desk} />}
    </SectionBoundary>
  );

  if (desk)
    return (
      <SectionGroup>
        <div ref={root} className={'ch-shs ch-shs--desk ch-shs--desk-team' + (ledger ? ' ch-stl-page' : '')} data-ch-ledger={ledger || undefined} data-ch-stl-move={ready && deskDetail ? (deskPick ? 'in' : undefined) : drilled.current ? 'out' : undefined} data-ch-shs-open={ready && deskDetail ? deskDetail : undefined}>
          {ready && deskDetail ? (
            <DeskDetail detail={deskDetail} hash={hashOf(deskDetail)} title={TITLE[deskDetail]} back="Overview" onBack={deskBack} controls={controls}>
              {drill(deskDetail)}
            </DeskDetail>
          ) : (
            <>
              {controls}
              <WindowCrossfade k={filterKey(data.filter)} off={false} reduced={reduced} className="ch-shs-desk is-alone">
                <DeskOverview onDrawn={deskReturn.restore}>
                  {sheet}
                  {ready && below && extra}
                </DeskOverview>
              </WindowCrossfade>
            </>
          )}
        </div>
      </SectionGroup>
    );

  return (
    <SectionGroup>
      <div
        ref={root}
        className={'ch-shs' + (ledger ? ' ch-stl-page' : '') + (big ? ' is-big' : '')}
        data-ch-ledger={ledger || undefined}
        onKeyDownCapture={(e) => {
          if (e.key === 'Enter' || e.key === ' ') keyboard.current = true;
        }}
        onPointerDownCapture={() => {
          keyboard.current = false;
        }}
      >
        <h1 className="ch-sr-only">Team stats</h1>
        <div inert={detail != null} aria-hidden={detail != null || undefined}>
          {controls}
          <WindowCrossfade k={filterKey(data.filter)} off={false} reduced={reduced} className="ch-shs-sheet">
            {sheet}
          </WindowCrossfade>
        </div>
        <AnimatePresence initial={false}>
          {detail && (
            <StatsDetailScreen key={`stats-detail-${opened.n}`} keyboard={keyboard.current} id={hashOf(detail)} title={TITLE[detail as StatsTeamDetailId]} backLabel="Stats" onBack={close} big={big}>
              <WindowCrossfade k={filterKey(data.filter)} off={false} reduced={reduced} className="ch-shs-d-sheet ch-shs-d-sheet--body">
                {drill(detail as StatsTeamDetailId)}
              </WindowCrossfade>
            </StatsDetailScreen>
          )}
        </AnimatePresence>
      </div>
    </SectionGroup>
  );
}

function TeamFailedCard({ seen }: { /** The page's data: a new copy means the retry came back, so Try again works again. */ seen: unknown }) {
  const { refresh, refreshing } = useRefresh();
  const [busy, setBusy] = useState(false);
  useEffect(() => setBusy(false), [seen]);
  useEffect(() => {
    if (!busy || refreshing) return;
    const t = window.setTimeout(() => setBusy(false), 1000);
    return () => window.clearTimeout(t);
  }, [busy, refreshing]);
  return (
    <section className="ch-shs-card ch-shs-failed" suppressHydrationWarning>
      <InlineNotice
        code="CH-4201"
        title="Team rounds didn’t load"
        body={FAILURE_COPY.page}
        retrying={busy || refreshing}
        retryHook="stats-retry"
        onRetry={() => {
          if (busy) return;
          setBusy(true);
          haptic('press');
          refresh();
        }}
      />
    </section>
  );
}

/**
 * The Overview card. Its own component, so the boundary around it holds everything it reads: a figures list that is not one crashes
 * this card (CH-4204), never the page. Looking the figure up while the page built the card's props answered /stats with a 500.
 */
function TeamScoringCard({ data, days, onOpen }: { data: ChTeamStats; days: ReadonlyArray<TeamDay & { score: number }>; onOpen: () => void }) {
  const f = scoringFigure(data);
  const par = toPar(data);
  return (
    <SummaryCard feature go="tscore" onOpen={onOpen} icon="flag" title="Scoring average" meta={windowDays(data)} ariaLabel={`Team scoring average ${f ? figureValue(f) : 'no value'}. Open details`}>
      {/* The figure and the drawing: one column on a phone; side by side once the card is wide, as Health's trend cards are on iPad. */}
      <div className="ch-shs-tscore">
        <div className="ch-shs-figs">
          <div className="ch-shs-figline">
            {/* W12: the team scoring average, a named hero figure, rolls its changed digits on a new window (ui/DigitRoll). */}
            <span className="ch-shs-fig">{f ? <DigitRoll value={figureValue(f)} countIn="stats-team" /> : <NoData />}</span>
            {par && <span className="ch-shs-fig-sub">{par}</span>}
          </div>
          <div className="ch-shs-delta">
            <Change data={data} />
          </div>
        </div>
        {days.length >= 2 ? <TeamFeatureChart days={days} /> : <p className="ch-shs-anote">The trend draws once the team has rounds on a second day.</p>}
      </div>
      <ChartValues
        title="Scoring by day"
        headings={['Day', 'Strokes per 18', 'To par per 18']}
        rows={(data.days ?? []).map((d) => [
          [d.date || d.label, d.n == null ? null : plural(d.n, '18-hole equivalent')].filter(Boolean).join(' · '),
          d.score == null ? null : formatFixed(d.score),
          d.toPar == null ? null : formatToPar(d.toPar, 1),
        ])}
      />
    </SummaryCard>
  );
}

const roundRows = (data: ChTeamStats) => data.figures.filter((f) => !f.signed && f.label !== TERMS.scoringAvg.long).slice(0, 3);

const shortLabel = (label: string) => (/green|gir/i.test(label) ? 'Greens' : /putt/i.test(label) ? 'Putts' : /scramb/i.test(label) ? 'Scrambling' : label);

function legRows(data: ChTeamStats) {
  return LEGS_LIST.map((l, i) => ({ label: l as string, value: data.legTotals[i] ?? null }));
}

/**
 * One scale for the team's strokes gained bars, the card's legs and the drill's legs and total alike (P004 DESIGN: scaled to the
 * data, the largest value shown rounded up to a whole stroke, at least 1, symmetric about zero). It was a fixed ±4, which cut a
 * −5.8 team total off at the rail's end.
 */
export function teamLegScale(data: Pick<ChTeamStats, 'legTotals' | 'team'>): number {
  return sgScale([...data.legTotals, data.team.sgMean]);
}

function TeamGameCard({ data, onOpen }: { data: ChTeamStats; onOpen: () => void }) {
  const tone = sgTone(data.team.sgMean);
  const foot = roundRows(data);
  // Where the rounds' strokes gained came from (stats-sg-mix.ts): all estimate, the figure is marked; mixed, the card says how many.
  const est = data.team.sgMean != null && sgIsEstimate(data.sgMix);
  const mix = data.team.sgMean != null ? sgMixWords(data.sgMix) : null;
  const legs = legRows(data);
  const noShots = data.team.sgMean == null && legs.every((r) => r.value == null);
  return (
    <SummaryCard go="tgame" onOpen={onOpen} title="Strokes gained by leg" meta="vs Tour" ariaLabel={`Strokes gained by leg: team ${formatSigned(data.team.sgMean)}${est ? ', an estimate,' : ''} a round against the Tour. Open details`}>
      <div className="ch-shs-sb is-one">
        <div>
          <span className={`ch-shs-bigv${tone === 'flat' ? '' : ` ch-shs-${tone}`}${data.team.sgMean == null ? ' ch-shs-none' : ''}`}>
            {formatSigned(data.team.sgMean)}
            {est && <small>est.</small>}
          </span>
          {/* The card's one caption also says why a college team's figures sit below zero (Q1, owner 12 Nov 2026). */}
          <div className="ch-shs-cap">Team strokes a round. {sgBaseline(data.tour).why}</div>
          {mix && (
            <p className="ch-shs-mini-cap" data-ch-sg-mix="">
              {mix}
            </p>
          )}
        </div>
      </div>
      {noShots ? (
        // Every round posted as a total: one line, not four rows of dashes and a foot of three more.
        <p className="ch-shs-sumfoot">Fills in from rounds posted with shots. Rounds posted as totals still count toward scoring.</p>
      ) : (
        <>
          <MiniDiverging rows={legs} fixedScale={teamLegScale(data)} />
          {foot.length > 0 && (
            <p className="ch-shs-sumfoot">
              {foot.map((f, i) => (
                <span key={f.label}>
                  {i > 0 && ' · '}
                  {shortLabel(f.label)} <b className="ch-num">{figureValue(f)}</b>
                </span>
              ))}
            </p>
          )}
        </>
      )}
    </SummaryCard>
  );
}

/**
 * A player row, the bar and figure toned by sign (08 criterion 52). `scale` is the card's own largest figure (W28: on a fixed
 * ±8, −4.2 and −4.9 drew the same length); the default keeps the old fixed ±8.
 */
function PlayerRow({ rank, name, value, scale = 8 }: { rank: string; name: string; value: number | null; scale?: number }) {
  const tone = sgTone(value);
  const bar = value == null ? null : divergeBar(value, scale);
  return (
    <div className="ch-shs-prow">
      <span className="rk">{rank}</span>
      <span className="nm">{name}</span>
      <span className="ch-shs-rail" aria-hidden="true">
        <span className="ch-shs-zero" />
        {bar && <span className={`ch-shs-bar ch-shs-fill-${tone}`} style={{ left: `${bar.left}%`, width: `${bar.width}%`, transformOrigin: `${(value ?? 0) >= 0 ? '0' : '100%'} 50%` }} />}
      </span>
      <span className={`val${tone === 'flat' ? '' : ` ch-shs-${tone}`}`}>{formatSigned(value)}</span>
    </div>
  );
}

/**
 * Who gains and loses, the summary card (W28, owner's preview, 11 Nov 2026). The rows are the top two and, when more are ranked,
 * the one who loses most at their own rank, so the sentence under them names players on the card. When everyone loses, the
 * title says so. The bars run to the card's largest figure (floor 2), and players with no strokes gained are counted, not dropped.
 */
export function playersCard<T extends { value: number | null }>(ranked: readonly T[]): { title: string; rows: Array<{ row: T; rank: number }>; scale: number } {
  const known = ranked.filter((r) => r.value != null);
  const rows = known.length <= 3 ? known.map((row, i) => ({ row, rank: i + 1 })) : [{ row: known[0]!, rank: 1 }, { row: known[1]!, rank: 2 }, { row: known[known.length - 1]!, rank: known.length }];
  const scale = Math.max(2, ...rows.map((r) => Math.abs(r.row.value!)));
  const title = known.length > 0 && known.every((r) => r.value! < 0) ? 'Who loses least and most' : 'Who gains and loses';
  return { title, rows, scale };
}

function TeamPlayersCard({ data, onOpen }: { data: ChTeamStats; onOpen: () => void }) {
  const rows = teamRankRows(data.grid, 'sg');
  const ranked = rows.filter((r) => r.value != null);
  const said = teamSentence(ranked.map((r) => ({ name: r.name, value: r.value })));
  const card = playersCard(ranked);
  const unranked = Math.max(0, data.activeCount - ranked.length);
  const meta = `${ranked.length} ranked`;
  return (
    <SummaryCard go="tplayers" onOpen={onOpen} title={card.title} meta={meta} ariaLabel={`${card.title}: ${meta}. Open details`}>
      <div className="ch-shs-flushrows">
        {card.rows.map(({ row: r, rank }) => (
          <PlayerRow key={r.id} rank={String(rank)} name={r.name} value={r.value} scale={card.scale} />
        ))}
      </div>
      {said && (
        <p className="ch-shs-sumfoot">
          {said}
          {ranked.length > 0 && unranked > 0 && ` ${unranked} more ${unranked === 1 ? 'has' : 'have'} no strokes gained in this window.`}
        </p>
      )}
      {/* No player has strokes gained to rank: the card says what fills it, rather than a title over nothing. */}
      {ranked.length === 0 && <p className="ch-shs-sumfoot">Fills in from rounds posted with shots.</p>}
    </SummaryCard>
  );
}

/**
 * The Round's note (W29, owner's preview, 11 Nov 2026: three chips with no label over four grey lines explaining grey): one
 * sentence that says what the chips are and what grey means, then coverage and the caller's context.
 */
export function roundNote(data: Pick<ChTeamStats, 'window' | 'filter' | 'last'>, chips: boolean, coverage: string | null, note?: string | null): string {
  const before = data.window === 'last10' && !isFiltered(data.filter) ? `each player’s previous ${data.last} rounds` : 'the window before';
  return [chips ? `Chips: the change vs ${before}, grey when it is inside its likely error.` : null, coverage ? `${coverage}.` : null, note].filter(Boolean).join(' ');
}

function TheRound({ data, note, feature = false }: { data: ChTeamStats; note?: string | null; feature?: boolean }) {
  const rows = roundRows(data);
  const coverage = data.holeRoundCount == null ? null : holeCoverage(data.holeRoundCount, data.roundCount);
  return (
    <ShsCard title="The round" meta={windowDays(data)} feature={feature}>
      <dl className="ch-shs-m3">
        {rows.map((f) => {
          const t = deltaTone(f.delta, f.se, f.lowerIsBetter);
          const ref = reference(f);
          return (
            <div key={f.label}>
              <dt>
                <StatTerm label={f.label}>{shortLabel(f.label)}</StatTerm>
              </dt>
              <dd className="v">{figureValue(f)}</dd>
              {ref && <dd className="m ch-num">{ref}</dd>}
              {f.delta != null && (
                <dd className="d">
                  <ShsPill tone={t === 'is-gain' ? 'gain' : t === 'is-loss' ? 'loss' : 'flat'}>{formatSigned(f.delta, f.digits)}</ShsPill>
                </dd>
              )}
            </div>
          );
        })}
      </dl>
      <p className="ch-shs-anote">{roundNote(data, rows.some((f) => f.delta != null), coverage, note)}</p>
      <HowStatsCountLink data-ctl="CTL-P004-028" />
    </ShsCard>
  );
}

function TeamScoringDetail({
  data,
  covered,
  days,
  mean,
  bests,
}: {
  data: ChTeamStats;
  covered: boolean;
  days: ReadonlyArray<TeamDay & { score: number }>;
  mean: number | null;
  /** The phone's: the desktop page draws Season bests under its cards. */
  bests: boolean;
}) {
  const f = scoringFigure(data);
  // The separators keep to the words before them, as the page head's do: a wrapped line never starts with the dot.
  // Today's trend reading, on the card that now draws the trend. One round day is a point, not a trend.
  const trend = days.length >= 2 ? teamTrendReading(data, days.length) : null;
  const vsPar = teamDaysVsPar(days);
  return (
    <>
      <DetailHero figure={f ? figureValue(f) : <NoData />} caption={['Team scoring average', toPar(data), windowDays(data)].filter(Boolean).join(' · ')} chips={<Change data={data} />} />
      {/* The round's figures are the drill's one green feature card, first under the head, as a player's drill opens on The figures (look-09). */}
      <TheRound data={data} feature />
      {days.length > 0 && (
        <ShsCard title="By round day" meta={mean == null ? undefined : 'Average dashed'}>
          {/* Against par per 18 when every day has it, par the dashed line (CH-01); strokes against the days' average otherwise. */}
          <Ribbon
            firstView="stats-team-scoring"
            points={days.map((d) => ({ label: d.label, value: vsPar ? d.toPar! : d.score, ...(d.date ? { at: d.date } : {}) }))}
            lowerIsBetter
            reference={vsPar ? { value: 0, label: 'Par' } : mean == null ? null : { value: mean, label: 'Round-day avg' }}
            format={(v) => (vsPar ? formatToPar(v, 1) : formatFixed(v, 1))}
            tone={trend?.tone === 'is-gain' ? 'gain' : trend?.tone === 'is-loss' ? 'loss' : 'flat'}
          />
          <p className="ch-shs-mini-cap">{trend ? `${vsPar ? 'Against par, per 18 holes. Under par is up.' : 'Lower is better.'} ${trend.reading}` : 'The trend draws once the team has rounds on a second day.'}</p>
        </ShsCard>
      )}
      <ShsCard anchor="round-days" title="Round days" meta={`${days.length} ${pluralWord(days.length, 'day')}`}>
        <table className="ch-shs-tbl">
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Team average</th>
              <th scope="col">Rounds</th>
            </tr>
          </thead>
          <tbody>
            {[...days].reverse().map((d) => (
              <tr key={d.label}>
                <td>{d.label}</td>
                <td>
                  <b>{formatFixed(d.score)}</b>
                </td>
                <td>{d.n ?? <NoData />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ShsCard>
      <SectionBoundary surface="stats.team.putting" label="Team putting" code="CH-4207">
        <Putting data={data} covered={covered} />
      </SectionBoundary>
      {bests && (
        <SectionBoundary surface="stats.team.bests" label="Season bests" code="CH-4208">
          <SeasonBests bests={data.bests} filter={data.filter} longestError={data.longestError} covered={covered} />
        </SectionBoundary>
      )}
      <SectionBoundary surface="stats.team.insight" label="What changed" code="CH-4204">
        <TeamInsight figures={data.figures} last={data.last} />
      </SectionBoundary>
    </>
  );
}

/** The page's words for strokes gained, less the clause on a range line, which the team's bars don't draw. */
const SG_HOW = SHS_HOW.sg.replace(/; the thin line[^.]*\./, '.');

function TeamGameDetail({ data, desk, initialPin = null, ledger = false }: { data: ChTeamStats; desk: boolean; ledger?: boolean; /** The leg a ledger pillar opened it at (OPEN-DECISIONS 6). */ initialPin?: string | null }) {
  const rows = [...legRows(data).map((r) => ({ ...r, total: false })), { label: 'Team total', value: data.team.sgMean, total: true }];
  const [pin, setPin] = useState<string | null>(initialPin);
  const known = rows.filter((r): r is { label: string; value: number; total: boolean } => !r.total && r.value != null);
  const worst = [...known].sort((a, b) => a.value - b.value)[0];
  const losing = known.filter((r) => r.value < -0.05);
  const pinned = rows.find((r) => r.label === pin);
  const scale = teamLegScale(data);
  return (
    <>
      <DetailHero
        figure={<span className={sgTone(data.team.sgMean) === 'flat' ? undefined : `ch-shs-${sgTone(data.team.sgMean)}`}>{formatSigned(data.team.sgMean)}</span>}
        unit={data.team.sgMean != null && sgIsEstimate(data.sgMix) ? 'est.' : undefined}
        caption={
          <>
            Team strokes a round against the Tour
            {data.team.sgMean != null && sgMixWords(data.sgMix) && (
              <>
                <br />
                <span data-ch-sg-mix="">{sgMixWords(data.sgMix)}</span>
              </>
            )}
          </>
        }
        chips={worst && worst.value < -0.05 ? <span>{worst.label} costs the most, {formatFixed(Math.abs(worst.value))} a round</span> : undefined} />
      <ShsCard title="Strokes gained by leg" meta="Per round">
        <p className="ch-shs-readout" aria-live="polite">
          {pinned ? `${pinned.label}: ${formatSigned(pinned.value)} a round.` : desk ? 'Select a leg to read it.' : 'Tap a leg to read it.'}
        </p>
        {rows.map((r) => {
          const tone = sgTone(r.value);
          const bar = r.value == null ? null : divergeBar(r.value, scale);
          const on = pin === r.label;
          return (
            <button data-ctl="CTL-P004-029" key={r.label} type="button" className={`ch-shs-drow${r.total ? ' is-total' : ''}${on ? ' is-pinned' : ''}`} aria-pressed={on} aria-label={`${r.label}: ${formatSigned(r.value)} a round`} onClick={() => setPin(on ? null : r.label)}>
              <span className="lab">{r.label}</span>
              <span className="ch-shs-rail">
                <span className="ch-shs-zero" />
                {bar && <span className={`ch-shs-bar ch-shs-fill-${tone}`} style={{ left: `${bar.left}%`, width: `${bar.width}%`, transformOrigin: `${(r.value ?? 0) >= 0 ? '0' : '100%'} 50%` }} />}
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
        {known.length > 0 && <p className="ch-shs-anote">{!losing.length ? 'No leg is losing strokes.' : losing.length === 1 ? `${losing[0]!.label} is the only leg losing strokes.` : `${losing.length} legs are losing strokes: ${losing.map((x) => x.label).join(', ')}.`}</p>}
      </ShsCard>
      {/* The phone goes straight on to who; a desk keeps the two half-width cards side by side, and who runs across under them. */}
      {desk && <TheRound data={data} />}
      {ledger && <LegWork data={data} leg={pin} />}
      {!desk && <TheRound data={data} />}
      <ShsCard title="How strokes gained works">
        <p className="ch-shs-how-t is-open">{SG_HOW}</p>
      </ShsCard>
    </>
  );
}

/**
 * How many players the strokes gained ranking places: those with a value in the window (P004 40101, the ranked plot of who gains
 * and loses). The overview card and the Players drill both count this, so the two never disagree.
 */
export function rankedCount(grid: ChTeamStats['grid']): number {
  return teamRankRows(grid, 'sg').filter((r) => r.value != null).length;
}

function TeamPlayersDetail({ data, desk }: { data: ChTeamStats; desk: boolean }) {
  const [sort, setSort] = useChSessionState<'avg' | 'sg'>('team-players-sort', 'avg');
  const leg: ChLegPick = 'total';
  const said = teamSentence(teamRankRows(data.grid, 'sg').map((r) => ({ name: r.name, value: r.value })));
  return (
    <>
      <DetailHero figure={String(rankedCount(data.grid))} caption="Players ranked · strokes gained a round against the Tour" chips={said ? <span>{said}</span> : undefined} />
      <SectionBoundary surface="stats.team.rank" label="Who gains and loses" code="CH-4206">
        <TeamRank data={data} phone verb={desk ? 'Select' : 'Tap'} />
      </SectionBoundary>
      <SectionBoundary surface="stats.team.players" label="Players" code="CH-4206">
        <Players key={filterKey(data.filter)} data={data} leg={leg} sort={sort} onSort={setSort} />
      </SectionBoundary>
    </>
  );
}
