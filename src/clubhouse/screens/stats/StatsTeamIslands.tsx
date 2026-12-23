'use client';

import { useHeroTone } from '../../ui/PageHero';
import { withPointSpan } from '../../ui/point-span';
import { ArrowDownRight, ArrowUpRight, CalendarRange, TrendingDown, TrendingUp } from 'lucide-react';
import Link from 'next/link';
import { createContext, useContext, useEffect, useId, useMemo, useState, useTransition, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import type { ChHalves, ChLeg, ChTeamStats } from '../../data/stats-team';
import { LEGS_LIST } from './legs';
import { basisWords, clearFilters, filterFor, isWindowChange, hasRange, statsHref, rangeOf, type ChFilter, type ChRange } from '../../data/stats-filter';
import type { ChSpan } from '../../data/span';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/States';
import { RefreshNotice } from '../../ui/RefreshNotice';
import { Icon } from '../../ui/Icon';
import { Segmented } from '../../ui/Segmented';
import { Swap } from '../../ui/Swap';
import { SectionBoundary } from '../../ui/SectionBoundary';
import { RovingRows } from '../../ui/RovingRows';
import { usePageKeys, type ChPageKey } from '../../shell/command/page-keys';
import { useDelayedToast, useToast } from '../../ui/Toast';
import { ExportButton } from '../../ui/ExportButton';
import { teamStatsCsv, type TeamCsvRow } from './team-export';
import { useChPhone } from '../../lib/use-phone';
import { usePrinting } from './PrintHead';
import { useChSessionState } from '../../lib/session-state';
import { haptic } from '../../lib/haptics';
import { chTrail } from '../../lib/track';
import { CH_SLOW_SAVE_AFTER, isOffline } from '../../lib/use-action';
import { useBusy } from '../../lib/use-busy';
import { firstValue, gappedArea, gappedPath, lastValue, lonePoints, weekShares } from '../../lib/chart';
import { changeInk, changeTone, formatFixed, formatSigned, formatToPar, NO_DATA } from '../../lib/format';
import { deltaTone, deltaWords, halvesTone, MIN_TREND_POINTS } from '../../lib/stats-signal';
import { sgBaseline, sgScale } from '../../lib/sg';
import { changeWords, UpdatingNote, WindowSwitch, withPick, type ChScope } from './WindowSwitch';
import { FilterEmpty, StatsFilter } from './StatsFilter';
import { gridPeek, legDetailHref, teamPlayerHref } from './links';
import { PlayerPeek } from '../../ui/PlayerPeek';
import { LinkPending } from '../../shell/LinkPending';
import { TeamRank } from './TeamRank';
import { Line, lineTicks } from '../../ui/charts/Line';
import { useIdleFetchAhead, usePressPrefetch } from '../../shell/use-prefetch-tabs';
import { windowsAhead } from './window-ahead';
import { plural, pluralWord } from '../../lib/plural';
import { NoData } from '../../ui/NoData';
import { usePushOnce } from '../../lib/nav-once';

/*
 * Team stats' client islands. The page itself (StatsTeam) renders on the
 * server; only what the coach interacts with ships as client code: the
 * window switch and its busy state, Export, Try again, and the trend, leg
 * cards and grid, which share the focused player and the chosen leg.
 */

type Lens = 'sg' | 'score';

/** What the trend, the leg cards and the grid read; the rest of the page stays on the server. */
export type ChTeamCharts = Pick<ChTeamStats, 'window' | 'filter' | 'weeks' | 'weekStarts' | 'team' | 'players' | 'legWeeks' | 'legHalves' | 'legTotals' | 'grid' | 'tour' | 'roundCount' | 'figures'>;

/** The filter in force and the one way to change it: the frame's offline refusal and slow notice, then the new address. */
const GoFilter = createContext<{ filter: ChFilter; go: (next: ChFilter) => void; shown: ChRange; span: ChSpan }>({ filter: filterFor(), go: () => {}, shown: 'last10', span: 'season' });

/** The span the figures are on (This season, All time): the one being loaded, from the tap, as the window is, and the one way to choose a window or All time. */
export function useScope(): [ChSpan, (v: ChScope) => void] {
  const { filter, go, span } = useContext(GoFilter);
  return [span, (v) => go(withPick(filter, v))];
}

/** The window the switch shows: the one being loaded, from the tap, not from when its figures land (F-55). */
export function useShownWindow(): ChRange {
  return useContext(GoFilter).shown;
}

/**
 * The phone's window switch, reading the frame itself: a tap moves the pill at once and re-renders only this, not the
 * whole page (the page re-rendered every chart in the click, 40ms in the Simulator audit, 2026-10-14).
 */
export function PhoneWindowSwitch({ custom, hook, rows, beside }: { custom: boolean; hook?: string; rows?: boolean; beside?: ReactNode }) {
  const [span, pick] = useScope();
  const shown = useShownWindow();
  // One row for "which rounds", as My stats has: the windows of the season, then All time, then the filter.
  const one = <WindowSwitch value={shown} span={span} onScope={pick} custom={custom} hook={hook} />;
  if (rows)
    return (
      <div className="ch-shs-ctl__row">
        {one}
        {beside}
      </div>
    );
  return (
    <>
      {one}
      {beside}
    </>
  );
}

/** The page frame: changing the window or the filter dims the page and marks it busy until the new rounds land. */
export function StatsTeamFrame({
  filter: current,
  phone,
  desk,
  children,
}: {
  filter: ChFilter;
  phone?: ReactNode;
  /** The desktop page a browser shows (the bento and its drill); absent, or on paper, the board in `children` is drawn. */
  desk?: ReactNode;
  children: ReactNode;
}) {
  const printing = usePrinting();
  const isPhone = useChPhone() && phone != null && !printing;
  const isBento = !isPhone && desk != null && !printing;
  const tone = useHeroTone();
  const router = useRouter();
  const pushOnce = usePushOnce(router);
  const toast = useToast();
  const delayedToast = useDelayedToast();
  const [pending, start] = useTransition();
  // A window or filter change dims the figures only once it has taken the busy delay, and keeps them dimmed at least the busy
  // hold, so a change that lands at once never flickers (MOTION-AND-VISUAL 3.9, A11; lib/use-busy.ts).
  const busy = useBusy(pending) === 'skeleton' ? 'skeleton' : undefined;
  const here = statsHref('/golf/dashboard/stats', current);
  // The filter being loaded; cleared when the server answers with a new address.
  const [loading, setLoading] = useState<ChFilter | null>(null);
  useEffect(() => setLoading(null), [here]);
  // A choice back to what is already on screen (a quick Season, Qualifiers, Season) has nothing left to wait for: its slow notice ends with the tap.
  useEffect(() => {
    if (loading && statsHref('/golf/dashboard/stats', loading) === here) setLoading(null);
  }, [loading, here]);
  useEffect(() => {
    if (!loading) return;
    // CH-4902: a slow window or filter change says so once instead of dimming forever.
    const words = changeWords(current, loading);
    return delayedToast({ title: words.slow, body: `This is taking longer than usual. ${words.still}`, code: 'CH-4902' }, CH_SLOW_SAVE_AFTER);
  }, [loading, current, delayedToast]);
  // Row 15: once the window has settled, the windows either side are fetched whole when idle, so a switch to one is instant.
  useIdleFetchAhead(loading || pending ? [] : windowsAhead(current).map((f) => statsHref('/golf/dashboard/stats', f)));
  const go = (next: ChFilter) => {
    if (isOffline()) {
      // CH-4901: nothing is requested while offline, and the control stays where it is.
      const words = changeWords(current, next);
      haptic('warning');
      toast({ tone: 'error', title: words.offline, body: `Reconnect, then try again. ${words.still}`, code: 'CH-4901' });
      return;
    }
    chTrail(isWindowChange(current, next) ? `stats window ${next.window}` : 'stats filter');
    setLoading(next);
    // A quick double tap on a segment pushes once (F-0026).
    start(() => pushOnce(statsHref('/golf/dashboard/stats', next), { scroll: false }));
  };
  return (
    <GoFilter.Provider value={{ filter: current, go, shown: rangeOf(loading ?? current), span: (loading ?? current).span ?? 'season' }}>
      <main className={'ch-st' + (isPhone ? ' is-phone' : isBento ? ' ch-st--shs' : '')} aria-busy={pending} data-ch-busy={busy} data-ch-code={pending ? 'CH-4402' : undefined} data-canopy={isPhone || tone !== 'canopy' ? undefined : ''} data-hero-tone={tone}>
        {/* The server renders desktop; at phone width it stays hidden until the phone view takes over at hydration. */}
        {isPhone ? phone : <div className="ch-st-desk">{isBento ? desk : children}</div>}
      </main>
      {/* CH-4903: the figures on screen are dimmed until the new ones land; this says which ones they are. */}
      <UpdatingNote from={current} to={loading} code="CH-4903" />
    </GoFilter.Provider>
  );
}

/** The header's window switch and Export. */
export function TeamHeadActions({ filter, teamName, grid, meta, team, exportOnly = false }: { /** The file's team row. */ team?: TeamCsvRow; filter: ChFilter; teamName: string; grid: ChTeamStats['grid'] | null; /** What the file says about its figures (window dates, baseline, estimate rule). */ meta?: ChTeamStats['exportMeta']; /** The bento's head: the window switch sits with the filter, so only Export is drawn here. */ exportOnly?: boolean }) {
  const [span, pick] = useScope();
  const shown = useShownWindow();
  return (
    <div className="ch-st-head__act">
      {!exportOnly && <WindowSwitch value={shown} span={span} onScope={pick} custom={hasRange(filter)} />}
      {/* Never export a half-loaded window: the page passes no grid then. */}
      {grid && grid.length > 0 && (
        // S9 (stats audit 2026-12-02): the shared Export key (lib/csv.ts): the share sheet on a phone and in the iOS app, a download
        // elsewhere, and its toast only once the file is out (a closed share sheet says nothing).
        <ExportButton
          data-ctl="CTL-P004-019"
          // Says what comes out: the file is the team's figures as a spreadsheet, not a picture of the page.
          label="Export stats (CSV)"
          variant="ghost"
          className="ch-btn--flush-end"
          surface="stats.team.export"
          code="CH-4001"
          failed="Couldn’t export team stats"
          file={() => teamStatsCsv(grid, { teamName, filter, meta, team })}
          done={() => `Team stats exported · ${plural(grid.length, 'player')}`}
        />
      )}
    </div>
  );
}

/** The empty window's way out. */
export function ShowSeason() {
  const [, go] = useScope();
  // The page empty's one primary action (CH-4301, CH-4302).
  return (
    <Button data-ctl="CTL-P004-020" variant="primary" leftIcon={CalendarRange} onClick={() => go('season')}>
      Show the season
    </Button>
  );
}

/** The round filter (Filter button, chips, count line and sheet), changing the team page's address through the frame. */
export function TeamFilter({ filter, options, count, phone = false, hook }: { hook?: string; filter: ChFilter; options: ChTeamStats['filterOptions']; count: number; phone?: boolean }) {
  const { go } = useContext(GoFilter);
  return <StatsFilter filter={filter} options={options} count={count} onChange={go} phone={phone} team hook={hook} codes={{ empty: 'CH-4313', pickEmpty: 'CH-4315', pickCap: 'CH-4316', range: 'CH-4101', holes: 'CH-4318' }} />;
}

/** The filter leaves no round: CH-4313, the whole page body, so the page's empty state; Clear filters is the way back. */
export function TeamFilterEmpty() {
  const { filter, go } = useContext(GoFilter);
  return <FilterEmpty page code="CH-4313" onClear={() => go(clearFilters(filter))} />;
}

/**
 * A failed read's notice; Try again re-runs the server render and says so while it runs. `covered`: the page's notice
 * (CH-1209) carries the one Try again, so this keeps only its title.
 */
export function RetryNotice({ code, title, body, covered = false }: { code: string; title: string; body: string; covered?: boolean }) {
  return <RefreshNotice code={code} title={title} body={body} covered={covered} />;
}

/** The trend, the leg cards and the grid: one island, because they share the focused player and the chosen leg. */
export function TeamCharts({ data, tape }: { data: ChTeamCharts; tape?: ReactNode }) {
  const [focus, setFocus] = useState<string | null>(null);
  // The chosen leg and lens come back when the coach returns to the page (PAGE_PERFORMANCE.md rule 1).
  const [leg, setLeg] = useChSessionState<ChLeg>('team-leg', 'Approach');
  return (
    <>
      <SectionBoundary surface="stats.team.trend" label="The trend chart" code="CH-4205">
        <TeamTrend data={data} focus={focus} setFocus={setFocus} />
      </SectionBoundary>

      {/* The other figures sit under the trend as one open tape (server-rendered, passed in so the island keeps its focus state). */}
      {tape}

      {/* Who gains and who loses (spec 4.5): after the figures and the trend, before the legs and the grid, its table view. */}
      <SectionBoundary surface="stats.team.rank" label="Who gains and loses" code="CH-4206">
        <TeamRank data={data} />
      </SectionBoundary>

      <SectionBoundary surface="stats.team.legs" label="Strokes gained by leg" code="CH-4206">
        <LegTrends legWeeks={data.legWeeks} legHalves={data.legHalves} legTotals={data.legTotals} leg={leg} setLeg={setLeg} why={sgBaseline(data.tour).why} />
        <LegGrid data={data} leg={leg} focus={focus} setFocus={setFocus} />
      </SectionBoundary>
    </>
  );
}

function LegTrends({
  legWeeks,
  legHalves,
  legTotals,
  leg,
  setLeg,
  why,
}: {
  legWeeks: ChTeamStats['legWeeks'];
  legHalves: ChTeamStats['legHalves'];
  legTotals: ChTeamStats['legTotals'];
  leg: ChLeg;
  setLeg: (l: ChLeg) => void;
  /** Why a college team's figures sit below zero (lib/sg.ts), said in the cards' one note. */
  why: string;
}) {
  const scale = legScale(legWeeks);
  // One span for the four cards, so a week sits at the same place on each.
  const span = trendSpan(LEGS_LIST.map((l) => legWeeks[l]));
  return (
    <>
      <section className="ch-sgm-row" aria-label={`Strokes gained by leg, team. ${legScaleWords(scale)}.`}>
        {LEGS_LIST.map((l, i) => (
          <LegTrend
            key={l}
            leg={l}
            data={legWeeks[l].slice(span.from, span.to)}
            change={legHalves?.[l]}
            mean={legTotals[i] ?? null}
            scale={scale}
            selected={leg === l}
            onSelect={() => {
              haptic('select');
              setLeg(l);
            }}
          />
        ))}
      </section>
      {/* The four cards share one scale (B5); its ends are said once, under them (row 102), and the section's label says them too.
          The same note says why a college team's legs sit below zero (Q1, owner 12 Nov 2026). */}
      <p className="ch-sv-note">
        <span aria-hidden="true">{legScaleWords(scale)}. </span>
        {why}
      </p>
    </>
  );
}

/** The leg cards' shared scale in words: "One scale for the four legs, −1.5 to +1.0 strokes gained a round". */
export function legScaleWords(scale: { lo: number; hi: number }): string {
  return `One scale for the four legs, ${formatSigned(scale.lo)} to ${formatSigned(scale.hi)} strokes gained a round`;
}

function TeamTrend({ data, focus, setFocus }: { data: ChTeamCharts; focus: string | null; setFocus: (id: string | null) => void }) {
  const [lens, setLens] = useChSessionState<Lens>('team-lens', 'sg');
  const isSg = lens === 'sg';
  // The scoring lens plots each week against par, per 18 holes (stats and charts audit 2026-11-15, CH-01): a week at a par-72 course
  // drew two strokes worse than the same golf at a par-70, under a caption that said "Against par". Raw strokes stay in the readout.
  // Data from before the loader carried `toPar` draws raw strokes, says so, and has no reference to be ahead of or behind.
  const toParLens = !isSg && data.team.toPar != null;
  const lensTeam = isSg ? data.team.sg : toParLens ? data.team.toPar! : data.team.score;
  const lineOf = (p: ChTeamCharts['players'][number]) => (isSg ? p.sg : toParLens ? (p.toPar ?? p.score.map(() => null)) : p.score);
  const meanOf = (p: ChTeamCharts['players'][number]) => (isSg ? p.sgMean : toParLens ? (p.toParMean ?? null) : p.scoreMean);
  // `m` is the window's own mean: what the list beside the chart shows and is sorted by (never the last week's value).
  const lensLines = data.players.map((p) => ({ p, v: lineOf(p), m: meanOf(p) })).filter((l) => l.v.some((x) => x != null));
  // The weeks come from every round in the window, the strokes gained only from rounds with shots: a week nobody has a value
  // in on this lens is not drawn, so the plot uses its width instead of ending in a cliff. Interior gaps stay, as gaps.
  const span = trendSpan([lensTeam, ...lensLines.map((l) => l.v)]);
  const weeks = data.weeks.slice(span.from, span.to);
  const team = lensTeam.slice(span.from, span.to);
  // The team's raw strokes each week, for the readout under a pointer on the to-par line.
  const strokes = data.team.score.slice(span.from, span.to);
  const lines = lensLines.map((l) => ({ ...l, v: l.v.slice(span.from, span.to) }));
  const n = weeks.length;
  // Only strokes gained can stop for this reason; a week is listed because a round was played in it.
  const noShots = isSg && span.to < data.weeks.length && n > 0 ? `Newer rounds have no shot data, so the line stops at ${weeks[n - 1]}.` : null;
  const all = [...team, ...lines.flatMap((l) => l.v)].filter((v): v is number => v != null);
  const w = 900;
  const h = 300;
  // Room for a tick such as −1.5, and for half the last week's date, at the chart's tick size (stats.css `.ch-sgt__svg .ch-tick`).
  const padL = 46;
  const padR = 28;
  const padT = 16;
  const padB = 28;
  // The reference: the Tour baseline (0) for strokes gained, par (0) for the to-par line. Raw strokes have none: an average par
  // drawn under raw strokes was the CH-01 fault itself, so the raw fallback draws no par line and no bars measured from one (CH-20).
  const ref: number | null = isSg || toParLens ? 0 : null;
  const [lo, hi] = useMemo(() => {
    if (!all.length) return isSg ? [-2, 2] : toParLens ? [6, -2] : [8, 0];
    const mn = Math.min(...all, ...(ref != null ? [ref] : []));
    const mx = Math.max(...all, ...(ref != null ? [ref] : []));
    const pad = isSg ? 0.4 : 0.8;
    return isSg ? [mn - pad, mx + pad] : [mx + pad, mn - pad];
  }, [all, isSg, toParLens, ref]);
  // Weeks are spaced by their dates when the data has them (row 119): only weeks with rounds are listed, so a quiet week
  // between two shows as a wider step, not as the next week.
  const share = weekShares(n, data.weekStarts?.slice(span.from, span.to));
  const x = (i: number) => (n <= 1 ? (padL + w - padR) / 2 : padL + share[i]! * (w - padL - padR));
  const y = (v: number) => padT + ((hi - v) / (hi - lo)) * (h - padT - padB);
  // About five round ticks on a step of 0.5, 1, 2, 5 or 10 (CH-21: a step capped at 2 drew a tick every two strokes of a wide range).
  const ticks = lineTicks(Math.min(lo, hi), Math.max(lo, hi), 6);
  const tickText = (t: number) => (isSg ? formatSigned(t, Number.isInteger(t) ? 0 : 1) : toParLens ? formatToPar(t, Number.isInteger(t) ? 0 : 1) : String(t));
  // Week names thinned so no two touch (CH-21): weeks spaced by date can sit closer than a label is wide. The newest always prints.
  const shownWeeks = new Set(thinLabels(weeks.map((_, i) => x(i)), weeks));
  // A player's end figure is toned on its gap to the reference at the precision it prints (strokes gained at one decimal, a
  // player's score in whole strokes), so a gap that prints as none is neither a gain nor a loss (A2).
  const endTone = (v: number) => (ref == null ? '' : changeTone(v - ref, !isSg, isSg ? 1 : 0));
  const fmt = (v: number) => (isSg ? formatSigned(v) : toParLens ? formatToPar(v, 1) : formatFixed(v));
  // Players' raw scores read in whole strokes, as in the handoff; against par they keep a decimal, as the team's does.
  const fmtEnd = (v: number) => (isSg ? formatSigned(v) : toParLens ? formatToPar(v, 1) : formatFixed(v, 0));
  const sel = lines.find((l) => l.p.id === focus);
  // CH-4601: the player the pointer or the keyboard rests on comes forward without being chosen; a press chooses them
  // (focus, which the note, the legend and the grid follow). Their line turns green and is drawn again over the others,
  // which fade back, all over quick.
  const [peek, setPeek] = useState<string | null>(null);
  const litId = peek ?? focus;
  const lit = lines.find((l) => l.p.id === litId);
  const litPath = lit ? gappedPath(lit.v, x, y) : null;
  const litEnd = lit ? lastValue(lit.v) : null;
  const litLone = lit ? lonePoints(lit.v).filter((i) => i !== litEnd?.i) : [];
  const point = (id: string) => (e: ReactPointerEvent) => {
    if (e.pointerType !== 'touch') setPeek(id);
  };
  const tFirst = firstValue(team);
  const tLast = lastValue(team);
  const tMean = isSg ? data.team.sgMean : data.team.scoreMean;
  // What the weeks say, from the weekly line itself: the best week, the latest, and how many of them beat the reference.
  const known = team.flatMap((v, i) => (v == null ? [] : [{ v, i }]));
  const best = known.length ? known.reduce((a, b) => ((isSg ? b.v > a.v : b.v < a.v) ? b : a)) : null;
  const beats = (v: number) => ref != null && (isSg ? v >= ref : v <= ref);
  const ahead = ref != null ? known.filter((t) => beats(t.v)).length : null;
  // One change rule (A1): the newer half of the weeks against the older half, said as a change only past `SIGNAL_Z` standard errors,
  // which the loader takes from the rounds behind each half (`roundHalves`: a week's mean of eight rounds is not one round). A change is
  // worded as one ("up 1.0 a round"), never as a level the team has "gained", and the first and last week are never compared. It needs
  // two weeks a half (MIN_TREND_POINTS, CH-10: with three, the middle week sat in neither half). The team's halves compare each player
  // with themselves (the loader pairs them), so the words say "same players", and a window with too few of them on both sides says so.
  const halvesNote = (subject: string, verb: 'is' | 'are', weeks: Array<number | null>, h: ChHalves | null | undefined, team = false) => {
    if (weeks.filter((v) => v != null).length < MIN_TREND_POINTS) return null;
    if (!h && team) return `Not enough of the same players on both halves to read a change in ${subject}.`;
    if (!h || halvesTone(h, !isSg) === '') return `No clear change in ${subject} across this window.`;
    const by = `${formatFixed(Math.abs(h.delta))} ${isSg ? 'a round' : 'strokes a round'}`;
    return `${subject.charAt(0).toUpperCase() + subject.slice(1)} ${verb} ${h.delta > 0 ? 'up' : 'down'} ${by}, ${team ? 'same players, ' : ''}newer half vs older half.`;
  };
  const weeksSoFar = (who: string, v: Array<number | null>) => `${who} ${plural(v.filter((x) => x != null).length, 'week')} in this window so far; a change needs ${TREND_POINTS_WORD}.`;
  const trendNote = (() => {
    if (sel) {
      const a = firstValue(sel.v);
      const b = lastValue(sel.v);
      if (!a || !b || a.i === b.i) return `${sel.p.first} has one week in this window so far.`;
      return (
        halvesNote(isSg ? `${sel.p.first}’s strokes gained` : `${sel.p.first}’s scoring`, isSg ? 'are' : 'is', sel.v, isSg ? sel.p.sgHalves : sel.p.scoreHalves) ??
        weeksSoFar(`${sel.p.first} has`, sel.v)
      );
    }
    if (!tFirst || !tLast || tFirst.i === tLast.i) return 'The trend needs rounds in at least two weeks.';
    return (
      halvesNote(isSg ? 'the team’s strokes gained' : 'team scoring', isSg ? 'are' : 'is', team, isSg ? data.team.sgHalves : data.team.scoreHalves, true) ??
      weeksSoFar('The team has', team)
    );
  })();
  const note = noShots ? `${trendNote} ${noShots}` : trendNote;
  const sorted = [...lines].sort((a, b) => {
    const av = a.m ?? (isSg ? -99 : 999);
    const bv = b.m ?? (isSg ? -99 : 999);
    return isSg ? bv - av : av - bv;
  });
  const teamPath = gappedPath(team, x, y);
  // A week with no neighbour either side is a dot, since a broken line draws nothing for it (CH-15). The newest has its own.
  const teamLone = lonePoints(team).filter((i) => i !== tLast?.i);
  const baseline = sgBaseline(data.tour);
  // Each player's window average as a bar from the reference, all on one scale (the widest gap), gold or mint by which side it is on,
  // its signed figure beside it (CH-20: the side was told by colour alone). With no reference there is nothing to measure from, so
  // there are no bars (CH-20: a score lens with no par measured every player from 0, every bar full length).
  const gapOf = (m: number | null) => (m == null || ref == null ? null : m - ref);
  const widest = Math.max(0, ...sorted.map((r) => Math.abs(gapOf(r.m) ?? 0)));
  // The headline: the window's own figure (strokes gained or scoring average) and how it moved against the previous window.
  const lead = data.figures.find((x) => x.key === (isSg ? 'sg' : 'score'));
  const leadValue = lead?.value ?? null;
  const leadText = leadValue == null ? NO_DATA : isSg ? formatSigned(leadValue, lead!.digits) : formatFixed(leadValue, lead!.digits);
  // Coloured only when the change clears its standard error (Q4); otherwise neutral ink and "No clear change", the number kept.
  const leadTone = lead ? deltaTone(lead.delta, lead.se, lead.lowerIsBetter) : '';
  const uid = useId().replace(/:/g, '');
  // The scrubber: a pointer on the plot reads the week under it (mouse and pen; a finger scrolls the page).
  const [scrub, setScrub] = useState<number | null>(null);
  const onScrub = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.pointerType === 'touch') return;
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * w;
    // The nearest week that has a team value, by where it is drawn (a week with no rounds is skipped, so the newest week always reads once it has one).
    let best: number | null = null;
    team.forEach((v, i) => {
      if (v != null && (best == null || Math.abs(x(i) - px) < Math.abs(x(best) - px))) best = i;
    });
    setScrub(best);
  };
  // The readout: the week, its figure, and against par the raw strokes behind it ("Oct 6 · +2.1 · 74.3 strokes", CH-01).
  const scrubText = (i: number) => [weeks[i], fmt(team[i]!), toParLens && strokes[i] != null ? `${formatFixed(strokes[i])} strokes` : null].filter(Boolean).join(' · ');
  const yRef = ref != null ? y(ref) : null;
  // A team ending on the reference puts its end figure where the reference's label sits: the label moves to the left end.
  const refLabelLeft = yRef != null && tLast != null && Math.abs(y(tLast.v) - yRef) < 16;
  // The wash reaches full strength at the team's furthest week from the reference, so it reads at any scale.
  const reach = (side: 'up' | 'down') => {
    const ys = team.flatMap((v) => (v == null ? [] : [y(v)]));
    if (yRef == null || !ys.length) return yRef ?? 0;
    return side === 'up' ? Math.min(yRef - 1, ...ys) : Math.max(yRef + 1, ...ys);
  };

  return (
    <section className="ch-sgt">
      <div className="ch-sgt__hero" data-ch-code={lead?.state === 'empty' ? 'CH-4311' : lead?.state === 'no-comparison' ? 'CH-4312' : undefined}>
        <div className="ch-sgt__big">
          <h2 className="ch-sgt__k">{isSg ? 'Team strokes gained per round' : 'Team scoring average'}</h2>
          <span className="ch-sgt__row">
            {/* The headline changes at once on a window or lens change, as Stocks' price does: no fade-and-rise under the reader. */}
            <b className={'ch-sgt__n ch-num ' + (isSg ? changeInk(leadValue) : '')}>{withPointSpan(leadText)}</b>
            {lead?.delta == null && lead?.context && (
              <span className="ch-sgt__chg is-flat">
                <em>{lead.context}</em>
              </span>
            )}
            {lead?.delta != null && (
              <span className={`ch-sgt__chg ch-num ${leadTone === 'is-gain' || leadTone === 'is-loss' ? leadTone : 'is-flat'}`}>
                {/* No glyph for no clear change: a dash beside a signed number read as "— −0.4". */}
                {leadTone !== '' && <Icon icon={lead.delta > 0 ? ArrowUpRight : ArrowDownRight} size={16} />}
                {formatSigned(lead.delta, lead.digits)}
                <em>{deltaWords(lead.delta, leadTone, lead.context || 'vs previous 10')}</em>
              </span>
            )}
          </span>
          <span className="ch-sgt__vs">
            {isSg
              ? `Per round, weekly average · dashed line is ${baseline.noun} · names show the window average`
              : toParLens
                ? `Against par, per 18 holes · ${plural(data.roundCount, 'round')} · better is up · names show the window average`
                : `Strokes per round · ${plural(data.roundCount, 'round')} · lower scores sit higher · names show the window average`}
          </span>
          {best && (
            <dl className="ch-sgt__facts">
              <div>
                <dt>Best week</dt>
                <dd className="ch-num">
                  {fmt(best.v)}
                  <em>{weeks[best.i]}</em>
                </dd>
              </div>
              {tLast && (
                <div>
                  <dt>Latest week</dt>
                  <dd className="ch-num">
                    {fmt(tLast.v)}
                    <em>{weeks[tLast.i]}</em>
                  </dd>
                </div>
              )}
              {ahead != null && (
                <div>
                  <dt>{isSg ? 'Weeks ahead of the baseline' : 'Weeks at or under par'}</dt>
                  <dd className="ch-num">
                    {ahead}
                    <em>of {known.length}</em>
                    <span className="ch-sgt__pips" aria-hidden="true">
                      {known.map((t) => (
                        <i key={t.i} className={beats(t.v) ? 'is-gain' : undefined} />
                      ))}
                    </span>
                  </dd>
                </div>
              )}
            </dl>
          )}
        </div>
        <div className="ch-sgt__tools">
          <div className="ch-sgt__legend" aria-hidden="true">
            <span>
              <i />
              Team
            </span>
            {sel && (
              <span>
                <i className="is-sel" />
                {sel.p.first}
              </span>
            )}
            <span>
              <i className="is-other" />
              Players
            </span>
          </div>
          <Segmented<Lens>
            size="sm"
            label="Measure"
            value={lens}
            onChange={setLens}
            options={[
              { value: 'sg', label: 'Strokes gained' },
              { value: 'score', label: 'Scoring' },
            ]}
          />
        </div>
      </div>
      {/* Strokes gained and Scoring crossfade (CH-4603). */}
      <Swap swapKey={lens}>
        {n === 0 || !all.length ? (
          // The empty window keeps the plot's height (the team's players set it), so the page below stays where it was.
          <div className="ch-sgt__hold" style={{ ['--ch-ends' as string]: data.players.length }}>
            <EmptyState code={isSg ? 'CH-4303' : 'CH-4304'} compact title={isSg ? 'No strokes gained in this window.' : 'No scores in this window.'} body={isSg ? 'Strokes gained appears for rounds posted with shots.' : undefined} />
          </div>
        ) : (
          <div className="ch-sgt__plot" style={{ ['--ch-ends' as string]: data.players.length }}>
            <svg
              viewBox={`0 0 ${w} ${h}`}
              className="ch-sgt__svg"
              role="img"
              aria-label={`${isSg ? 'Strokes gained' : 'Scoring average'} by week. ${note}`}
              onPointerMove={onScrub}
              onPointerLeave={() => setScrub(null)}
            >
              <defs>
                {yRef != null && (
                  <>
                    {/* The wash is strongest at the line and fades into the baseline: mint where the team is ahead of it, gold where behind. */}
                    <linearGradient id={`${uid}-gu`} gradientUnits="userSpaceOnUse" x1={0} x2={0} y1={yRef} y2={reach('up')}>
                      <stop offset="0" stopColor="var(--ch-stage-up)" stopOpacity={0.04} />
                      <stop offset="1" stopColor="var(--ch-stage-up)" stopOpacity={0.62} />
                    </linearGradient>
                    <linearGradient id={`${uid}-gd`} gradientUnits="userSpaceOnUse" x1={0} x2={0} y1={yRef} y2={reach('down')}>
                      <stop offset="0" stopColor="var(--ch-stage-down)" stopOpacity={0.04} />
                      <stop offset="1" stopColor="var(--ch-stage-down)" stopOpacity={0.58} />
                    </linearGradient>
                  </>
                )}
                <clipPath id={`${uid}-up`}>
                  <rect x={0} y={0} width={w} height={yRef ?? 0} />
                </clipPath>
                <clipPath id={`${uid}-down`}>
                  <rect x={0} y={yRef ?? 0} width={w} height={h - (yRef ?? 0)} />
                </clipPath>
              </defs>
              {ticks.map((t) => (
                <g key={t}>
                  <line x1={padL} x2={w - padR} y1={y(t)} y2={y(t)} stroke="var(--ch-ivory-200)" strokeOpacity={0.7} />
                  <text x={padL - 8} y={y(t) + 4} textAnchor="end" className="ch-tick ch-num">
                    {tickText(t)}
                  </text>
                </g>
              ))}
              {weeks.map((wk, i) =>
                shownWeeks.has(i) ? (
                  <text key={wk + i} x={x(i)} y={h - 8} textAnchor="middle" className="ch-tick ch-num">
                    {wk}
                  </text>
                ) : null,
              )}
              {/* The team's line holds a wash to the reference: green where it sits above it (better), amber below. */}
              {teamPath && yRef != null && (
                <g aria-hidden="true">
                  {/* One wash a run of weeks: an empty week is a gap in the fill as in the line (CH-15). */}
                  <path d={gappedArea(team, x, y, yRef)} className="ch-sgt__wash is-above" fill={`url(#${uid}-gu)`} clipPath={`url(#${uid}-up)`} />
                  <path d={gappedArea(team, x, y, yRef)} className="ch-sgt__wash is-below" fill={`url(#${uid}-gd)`} clipPath={`url(#${uid}-down)`} />
                </g>
              )}
              {yRef != null && (
                <g aria-hidden="true">
                  <line x1={padL} x2={w - padR} y1={yRef} y2={yRef} stroke="var(--ch-champagne-500)" strokeDasharray="4 4" />
                  <text x={refLabelLeft ? padL : w - padR} y={yRef - 7} textAnchor={refLabelLeft ? 'start' : 'end'} className="ch-tick ch-num ch-sgt__reflab">
                    {isSg ? baseline.noun.charAt(0).toUpperCase() + baseline.noun.slice(1) : 'Par'}
                  </text>
                </g>
              )}
              {lines.map(({ p, v }) => {
                const d = gappedPath(v, x, y);
                const on = p.id === litId;
                const fade = on ? 1 : litId ? 0.12 : 0.28;
                // A week between two empty weeks is a dot in the line's ink, or the player would vanish from it (CH-15). The player in
                // front has theirs drawn over everything below.
                const lone = on ? [] : lonePoints(v);
                return (
                  <g key={p.id}>
                    {d && (
                      <path
                        d={d}
                        className={'ch-sgt__line' + (on ? ' is-on' : '')}
                        stroke={on ? 'var(--ch-green-600)' : 'var(--ch-st-other-line)'}
                        strokeOpacity={fade}
                        strokeWidth={on ? 2.25 : 1.25}
                      />
                    )}
                    {lone.map((i) => (
                      <circle key={i} className="ch-sgt__pt" cx={x(i)} cy={y(v[i]!)} r={2} fill="var(--ch-st-other-line)" fillOpacity={fade} />
                    ))}
                  </g>
                );
              })}
              {/* The player in front, drawn again over the other lines; the team's line stays on top. */}
              {litPath && (
                <path key={`front-${litId}`} d={litPath} className="ch-sgt__front" fill="none" stroke="var(--ch-green-600)" strokeWidth={2.25} strokeLinecap="round" strokeLinejoin="round" />
              )}
              {teamPath && <path d={teamPath} className="ch-sgt__team" fill="none" stroke="var(--ch-st-team-line)" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />}
              {teamLone.map((i) => (
                <circle key={`lone-${i}`} className="ch-sgt__lone" cx={x(i)} cy={y(team[i]!)} r={3.5} fill="var(--ch-st-team-line)" aria-hidden="true" />
              ))}
              {tLast && <circle className="ch-sgt__tdot" cx={x(tLast.i)} cy={y(tLast.v)} r={4.5} fill="var(--ch-ivory-25)" stroke="var(--ch-st-team-line)" strokeWidth={2.5} />}
              {scrub == null && tLast && (
                <text x={x(tLast.i) - 12} y={y(tLast.v) - 13} textAnchor="end" className="ch-sgt__callout ch-num">
                  {fmt(tLast.v)}
                </text>
              )}
              {best && tLast && best.i !== tLast.i && known.length > 2 && (
                <g aria-hidden="true" className="ch-sgt__best">
                  <circle cx={x(best.i)} cy={y(best.v)} r={4} />
                  <text x={x(best.i)} y={y(best.v) - 11} textAnchor="middle">
                    Best
                  </text>
                </g>
              )}
              {litLone.map((i) => (
                <circle key={`lone-${litId}-${i}`} className="ch-sgt__front" cx={x(i)} cy={y(lit!.v[i]!)} r={3} fill="var(--ch-green-600)" />
              ))}
              {litEnd && <circle key={`end-${litId}`} className="ch-sgt__front" cx={x(litEnd.i)} cy={y(litEnd.v)} r={4} fill="var(--ch-ivory-25)" stroke="var(--ch-green-600)" strokeWidth={2} />}
              {scrub != null && team[scrub] != null && (
                <g aria-hidden="true" className="ch-sgt__scrub">
                  <line x1={x(scrub)} x2={x(scrub)} y1={padT} y2={h - padB} />
                  <circle cx={x(scrub)} cy={y(team[scrub]!)} r={5} />
                  <text x={Math.min(Math.max(x(scrub), padL + (toParLens ? 90 : 54)), w - padR - (toParLens ? 90 : 54))} y={padT - 3} textAnchor="middle">
                    {scrubText(scrub)}
                  </text>
                </g>
              )}
              {/* A line is 1.25px: each takes the pointer along a wider invisible band, over everything drawn. */}
              {lines.map(({ p, v }) => {
                const d = gappedPath(v, x, y);
                const hit = {
                  onPointerEnter: point(p.id),
                  onPointerLeave: () => setPeek(null),
                  onClick: () => setFocus(p.id === focus ? null : p.id),
                };
                // A lone week has no stroke to catch the pointer, so its dot takes it (CH-15).
                return (
                  <g key={`hit-${p.id}`}>
                    {d && <path d={d} className="ch-sgt__hit" {...hit} />}
                    {lonePoints(v).map((i) => (
                      <circle key={i} className="ch-sgt__hit is-pt" cx={x(i)} cy={y(v[i]!)} r={6} {...hit} />
                    ))}
                  </g>
                );
              })}
            </svg>
            <div className="ch-sgt__ends">
              <div className="ch-sgt__team">
                <span>Team</span>
                <b className="ch-num">{tMean != null ? fmt(tMean) : <NoData />}</b>
              </div>
              {sorted.map(({ p, m }) => {
                return (
                  <button data-ctl="CTL-P004-021"
                    key={p.id}
                    type="button"
                    className={'ch-sgt__end' + (p.id === focus ? ' is-sel' : '')}
                    aria-pressed={p.id === focus}
                    onPointerEnter={point(p.id)}
                    onPointerLeave={() => setPeek(null)}
                    onFocus={(e) => {
                      if (focusVisible(e.currentTarget)) setPeek(p.id);
                    }}
                    onBlur={() => setPeek(null)}
                    onClick={() => {
                      haptic('select');
                      chTrail('stats focus player');
                      setFocus(p.id === focus ? null : p.id);
                    }}
                  >
                    <Avatar name={p.name} id={p.id} size={22} />
                    <span>{p.first}</span>
                    {ref != null && (
                      <i
                        className={'ch-sgt__bar' + (m != null && endTone(m) === 'is-gain' ? ' is-gain' : '')}
                        style={{ ['--ch-bar' as string]: `${widest > 0 ? (Math.abs(gapOf(m) ?? 0) / widest) * 100 : 0}%` }}
                        aria-hidden="true"
                      />
                    )}
                    <b className={`ch-num ${m == null ? '' : endTone(m) === 'is-gain' ? 'ch-gain' : endTone(m) === 'is-loss' ? 'ch-loss' : ''}`}>{m != null ? fmtEnd(m) : <NoData />}</b>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </Swap>
      <p className="ch-note">{note}</p>
    </section>
  );
}

/** Focus from the keyboard (a Tab), not the focus a click leaves behind. */
function focusVisible(el: Element): boolean {
  try {
    return el.matches(':focus-visible');
  } catch {
    // An engine without :focus-visible: treated as a click.
    return false;
  }
}

/** The weeks a change needs, in words, for the trend's note ("a change needs four"). */
const TREND_POINTS_WORD = ['zero', 'one', 'two', 'three', 'four', 'five', 'six'][MIN_TREND_POINTS] ?? String(MIN_TREND_POINTS);

/** The least room between two week names, and a name's width per character, in the drawing's units: the shared line chart's (`ui/charts/Line` `spreadLabels`). */
const WEEK_LABEL_GAP = 8;
const WEEK_LABEL_CHAR = 6.6;

/**
 * Which of a row of axis names to print so no two come within `WEEK_LABEL_GAP` of each other (CH-21): walking back from the
 * newest, which always prints, a name prints when it clears the last one printed. `xs` are their centres in the drawing's units.
 */
export function thinLabels(xs: readonly number[], labels: readonly string[]): number[] {
  const shown: number[] = [];
  let left = Infinity;
  for (let i = xs.length - 1; i >= 0; i--) {
    const half = (labels[i]!.length * WEEK_LABEL_CHAR) / 2;
    if (xs[i]! + half + WEEK_LABEL_GAP <= left) {
      shown.unshift(i);
      left = xs[i]! - half;
    }
  }
  return shown;
}

/** The four leg charts' one scale: the handoff's range (−1.5 to +1), widened only when a week of any leg falls outside it. */
/**
 * The weeks a chart draws: from the first week any series has a value to the last, `to` exclusive. A gap between them stays
 * (a line bridges it). With no value anywhere the whole range comes back, so the chart still has its axis and its empty word.
 */
export function trendSpan(series: ReadonlyArray<ReadonlyArray<number | null>>): { from: number; to: number } {
  const n = series[0]?.length ?? 0;
  const has = (i: number) => series.some((s) => s[i] != null);
  let from = 0;
  while (from < n && !has(from)) from++;
  if (from === n) return { from: 0, to: n };
  let to = n;
  while (to > from && !has(to - 1)) to--;
  return { from, to };
}

/** Each week's share of the plot's width (moved to `lib/chart.ts`, where the tape under the trend reads it too: CH-11). */
export { weekShares };

export function legScale(legWeeks: ChTeamStats['legWeeks']): { lo: number; hi: number } {
  const vals = LEGS_LIST.flatMap((l) => legWeeks[l]).filter((v): v is number => v != null);
  return { lo: Math.min(-1.5, Math.min(...vals) - 0.2), hi: Math.max(1, Math.max(...vals) + 0.2) };
}

function LegTrend({
  leg,
  data,
  change,
  mean,
  scale,
  selected,
  onSelect,
}: {
  leg: ChLeg;
  data: Array<number | null>;
  /** The weeks' newer half against their older half, from the rounds behind each half (A1); absent, unmeasured. */
  change: ChHalves | null | undefined;
  mean: number | null;
  /** Shared by the four legs, so the same height means the same strokes on every card (A1). */
  scale: { lo: number; hi: number };
  selected: boolean;
  onSelect: () => void;
}) {
  const vals = data.filter((v): v is number => v != null);
  const a = firstValue(data);
  const b = lastValue(data);
  // The headline is the window's mean per round, not the latest week's value; the line and its dot still end on the latest week.
  const meanTone = changeTone(mean, false, 1);
  // The newer half of the weeks against the older half, worded only past its standard error (A1), never first against last.
  const chWords = vals.length < 3 ? null : halvesTone(change, false) === '' ? 'No clear change' : `${change!.delta > 0 ? 'Up' : 'Down'} ${formatFixed(Math.abs(change!.delta))} a round, newer half vs older half`;
  return (
    <button data-ctl="CTL-P004-022" type="button" className="ch-sgm" aria-pressed={selected} onClick={onSelect}>
      <span className="ch-sgm__top">
        <span className="ch-sgm__l">{leg}</span>
        <span className={`ch-sgm__v ch-num ${changeInk(mean)}`}>{mean != null ? formatSigned(mean) : <NoData />}</span>
      </span>
      {/* The one line chart (B5), inside the card's button: the four legs share `scale`, the wash runs to zero. */}
      <Line
        firstView="stats-team"
        className={'ch-sgm__line' + (meanTone ? ` ${meanTone}` : '')}
        interactive={false}
        label={`${leg} strokes gained by week.`}
        points={data.map((v, i) => ({ x: String(i + 1), y: v }))}
        domain={[scale.lo, scale.hi]}
        baseline={{ value: 0, dashed: true }}
        axis={false}
        ends={false}
        marks="last"
        wash="baseline"
        width={206}
        height={72}
      />
      <span className="ch-sgm__n">{chWords ?? (!b ? 'No strokes gained yet' : a && a.i !== b.i ? 'Two weeks so far' : 'One week so far')}</span>
    </button>
  );
}

/** The middle of a leg's known values (the team's benchmark tick on the grid), or null with none. */
function median(xs: Array<number | null>): number | null {
  const v = xs.filter((x): x is number => x != null).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m]! : (v[m - 1]! + v[m]!) / 2;
}

/** The leg a player loses most in, when they lose strokes in any; null otherwise. */
export function worstLeg(legs: Array<number | null>): number | null {
  let worst: number | null = null;
  legs.forEach((v, i) => {
    if (v != null && v < 0 && (worst == null || v < legs[worst]!)) worst = i;
  });
  return worst;
}

/** Which rounds the grid reads, in a clause: the window's own words, or what the filter selects. */
function gridBasis(filter: ChFilter): string {
  const b = basisWords(filter);
  return b.charAt(0).toLowerCase() + b.slice(1);
}

const ROW_KEYS: readonly ChPageKey[] = [{ label: 'Move between players', keys: ['Up', 'Down'] }];

function LegGrid({
  data,
  leg,
  focus,
  setFocus,
}: {
  data: ChTeamCharts;
  leg: ChLeg;
  focus: string | null;
  setFocus: (id: string | null) => void;
}) {
  // A player's stats are fetched whole as a finger lands on the row (A13).
  const press = usePressPrefetch();
  usePageKeys('Stats', useChPhone() ? null : ROW_KEYS);
  const playerHref = (id: string) => teamPlayerHref(id, data.filter);
  const li = LEGS_LIST.indexOf(leg);
  const rows = [...data.grid].sort((a, b) => (b.legs[li] ?? -99) - (a.legs[li] ?? -99));
  // P004-A1: a ruled ledger, not 28 tinted boxes. Each cell is its signed number over a hairline track scaled to the
  // grid's largest cell (rounded up, at least 1), with one short tick at the team's median for that leg and a dot at
  // the player's value. Only the worst losing leg in a row keeps a wash, so "who loses most" still shows.
  const scale = sgScale(data.grid.flatMap((g) => g.legs));
  const medians = LEGS_LIST.map((_, i) => median(data.grid.map((g) => g.legs[i] ?? null)));
  const at = (v: number) => `${Math.max(0, Math.min(100, 50 + (v / scale) * 50)).toFixed(1)}%`;
  // The bar runs from the zero line to the value: right of it for a gain, left for a loss, one scale for every cell.
  const bar = (v: number): { left: string; width: string } => {
    const w = Math.min(50, (Math.abs(v) / scale) * 50);
    return { left: v >= 0 ? '50%' : `${(50 - w).toFixed(1)}%`, width: `${w.toFixed(1)}%` };
  };
  return (
    <section className="ch-lg">
      {/* B11 (row 63): Up and Down walk the players (their name links), Home and End go to the ends, and the list is one
          Tab stop. Inside the stats.team.legs boundary, so it runs once that has hydrated; walked within the section, which
          stays put when a leg change swaps the table. */}
      <RovingRows selector=".ch-lg__tbl .ch-lg__a" within=".ch-lg" />
      <div className="ch-sgt__head">
        <div>
          <h2>Where each player gains and loses</h2>
          <span>
            Strokes gained per round by leg &middot; {gridBasis(data.filter)} &middot; needs three rounds &middot; sorted by {leg.toLowerCase()}
          </span>
        </div>
        {/* The key for the bars: which way is which, what the tick is, and what a full bar is. */}
        <p className="ch-lg__key">
          <span><i className="ch-lg__k ch-lg__k--loss" aria-hidden="true" />Loses strokes</span>
          <span><i className="ch-lg__k ch-lg__k--gain" aria-hidden="true" />Gains strokes</span>
          <span><i className="ch-lg__k ch-lg__k--med" aria-hidden="true" />Team median</span>
          <span className="ch-num">Full bar is &plusmn;{scale} strokes</span>
        </p>
      </div>
      {rows.length === 0 ? (
        <EmptyState code="CH-4305" compact title="No player rounds in this window." />
      ) : (
        // CH-4602: choosing a leg re-sorts the grid, so the table settles in with the leg's column ringed (base in,
        // quick out) instead of its rows jumping; the whole table swaps, so its rows stay inside role=table.
        <Swap swapKey={leg}>
          <div className="ch-lg__tbl" role="table" aria-label="Strokes gained by leg per player">
            <div className="ch-lg__r ch-lg__r--h" role="row">
              <span role="columnheader">Player</span>
              {LEGS_LIST.map((l) => (
                <span key={l} role="columnheader" className={'c' + (l === leg ? ' is-col' : '')}>
                  {l}
                </span>
              ))}
              <span role="columnheader" className="r">Total</span>
              <span role="columnheader" className="r">Trend</span>
            </div>
            {rows.map((g) => {
              const worst = worstLeg(g.legs);
              return (
              // P004-D4: the row is a div (role=row is not allowed on a link); the name is the link, and its hit area
              // covers the row, so the whole row still opens the player.
              <div
                key={g.id}
                role="row"
                className={'ch-lg__r' + (g.id === focus ? ' is-sel' : '')}
              >
                <span role="cell" className="ch-who">
                  <Avatar name={g.name} id={g.id} size={30} />
                  <span>
                    {/* P003-C1: resting on the name shows the player's card; the row still opens their stats. */}
                    <PlayerPeek player={gridPeek(g)} within="[role=cell]">
                      <Link data-ctl="CTL-P004-023" href={playerHref(g.id)} className="ch-lg__a" onFocus={() => setFocus(g.id)} onMouseEnter={() => setFocus(g.id)} {...press(playerHref(g.id))}>
                        <b>{g.name}</b>
                        <LinkPending />
                      </Link>
                    </PlayerPeek>
                    <span className="ch-who__m ch-num">
                      {g.rounds} {pluralWord(g.rounds, 'round')}
                    </span>
                  </span>
                </span>
                {g.legs.map((v, i) => {
                  const med = medians[i];
                  return (
                    <span key={i} role="cell" className={'ch-lg__cell' + (i === li ? ' is-col' : '') + (i === worst ? ' is-worst' : '')}>
                      {/* Q12: the figure opens that player's Game detail for this leg; the row's name link still opens the profile. */}
                      {v != null && <Link data-ctl="CTL-P004-024" className="ch-lg__cl" href={legDetailHref(g.id, data.filter, LEGS_LIST[i]!)} aria-label={`${g.name}, ${LEGS_LIST[i]!.toLowerCase()} ${formatSigned(v)}: open game detail`} />}
                      <span className={'ch-num ' + changeInk(v)}>{v == null ? <NoData /> : formatSigned(v)}</span>
                      <span className="ch-lg__track" aria-hidden="true">
                        {v != null && <i className={'ch-lg__bar ' + changeTone(v, false, 1)} style={bar(v)} />}
                        {med != null && <i className="ch-lg__med" style={{ left: at(med) }} />}
                      </span>
                    </span>
                  );
                })}
                <span
                  role="cell"
                  data-ch-code={g.total == null ? 'CH-4308' : undefined}
                  className={'r ch-num ch-lg__tot ' + changeInk(g.total)}
                >
                  {g.total == null ? 'Early read' : formatSigned(g.total)}
                </span>
                {/* Toned, with an arrow, only when the change clears its standard error (A1); otherwise neutral, with the reason on hover. */}
                <span
                  role="cell"
                  className={'r ch-num ch-lg__ch ' + changeInk(deltaTone(g.change, g.changeSe, false) === '' ? null : g.change)}
                  title={g.change != null && deltaTone(g.change, g.changeSe, false) === '' ? 'No clear change' : undefined}
                >
                  {g.change == null ? (
                    <NoData />
                  ) : (
                    <>
                      {deltaTone(g.change, g.changeSe, false) === '' ? '\u2002' : <Icon icon={g.change >= 0 ? TrendingUp : TrendingDown} size={14} />}
                      {formatSigned(g.change)}
                    </>
                  )}
                </span>
              </div>
              );
            })}
          </div>
        </Swap>
      )}
    </section>
  );
}
