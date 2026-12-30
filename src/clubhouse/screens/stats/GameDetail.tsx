'use client';
import { HowStatsCountLink, StatTerm } from '../../ui/StatTerm';

import { breakMake } from './break-make';
import { roundSplit } from '../../lib/shares';
import { ArrowRight, CircleDot, Crosshair, Flag, FlagTriangleRight, MoveUpRight, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { Suspense, use, useEffect, useState, type ReactNode } from 'react';
import { gameSectionFromHash, type GameSectionId } from './legs';
import { useChReducedMotion } from '../../lib/reduced-motion';
import { useChSessionState } from '../../lib/session-state';
import type { GolfStats } from '@/lib/utils/golf-stats-calculator-shots';
import { holeCoverage } from '../../data/round-scope';
import type { ChPuttBand, ChWindow } from '../../data/stats-common';
import type { ChHoles } from '../../data/stats-filter';
import type { ChReadArea } from '../../data/coachhelm-classify';
import type { ChStatsReads } from '../../data/stats-reads';
import type { ChProfileExtra } from '../../data/stats-player';
import { Icon } from '../../ui/Icon';
import { InlineNotice, FAILURE_COPY } from '../../ui/Notices';
import { useRefresh } from '../../lib/use-refresh';
import { EmptyState } from '../../ui/States';
import { haptic } from '../../lib/haptics';
import { formatFixed, formatPct, NO_DATA } from '../../lib/format';
import { NoData } from '../../ui/NoData';
import { FLOORS, floorRate, sampleState, type FloorKind } from '../../lib/stats-signal';
import { lieNote, lieRate, missAdvice } from './sample-rows';
import { Compare, CupMiss, FairwayStrip, GreenMiss, Ladder, ParTiles } from './charts';
import { PuttBands } from './PuttBands';
import { HBars, MiniRails, type MiniRailRow } from './MiniCharts';
import { PUTT_NEEDS, puttBandViews } from './putt-bands';
import type { PuttBandInput } from './putt-bands';
import { ScoreMixBar } from './ScoreMixBar';
import { Empty, More, MoreOpen, Panel, Rule, RULE_WINDOW } from './detail';
import { ShsCard } from './SummaryCard';
import { ApproachMore, PuttingMore, ScoringMore, ShortMore, TeeMore } from './GameMore';
import { readsLineParts } from './reads-line';
import { missSplit } from './miss-split';
import { plural } from '../../lib/plural';
import { sgBaseline, type ChSgTour } from '../../lib/sg';

type Tone = 'gain' | 'loss' | undefined;
const pct = formatPct;
const num = formatFixed;
/** Green when on the right side of the benchmark, amber when not, no colour without one. */
const tone = (v: number | null | undefined, ref: number | null | undefined, lowerIsBetter = false): Tone =>
  v == null || ref == null ? undefined : (lowerIsBetter ? v <= ref : v >= ref) ? 'gain' : 'loss';

/** A figure: label, value, the line under it, its tone, and what it needs when it is under its floor (said in place of the value). */
type Fig = [string, string, string | null, Tone, string?];

/**
 * A rate held to its floor (A7): under it the figure says what it needs, never "100%" from one bunker shot; between the floors
 * the value stays, untoned, with its early-read tag; from the steady floor it reads as before. `n` is in the floor's own unit. A `note` that says the
 * count passes an `earlyNote` without it, since the tag already does.
 */
function floorFig(label: string, kind: FloorKind, n: number, v: number | null | undefined, note: string | null, t: Tone, earlyNote: string | null = note): Fig {
  const f = floorRate(kind, n, v ?? null);
  // A greens rate can be unknown with plenty of approaches behind it (no fairway lie recorded): say so, not "too few".
  const why = v == null && n > 0 && kind === 'greens' ? `Rate unavailable · ${plural(n, 'approach', 'approaches')}` : f.needs;
  if (why) return [label, NO_DATA, null, undefined, why];
  if (f.early) return [label, pct(f.value), [f.early, earlyNote].filter(Boolean).join(' · '), undefined];
  return [label, pct(v), note, t];
}

/** A lie's or a distance's rate as a comparison row: its count always, no value under its floor, "early read" between the floors. */
function compareRow(label: string, kind: 'greens' | 'scramble', value: number | null, n: number, unit: 'approach' | 'attempt', tour: number | null = null) {
  const r = lieRate(kind, value, n, unit);
  return { label, value: r.value, sub: [r.needs ?? lieNote(n, unit), r.early ? 'early read' : null, tour != null ? `Tour ${tour}%` : null].filter(Boolean).join(' · ') };
}

/** The same row on a detail's bars, which draw an early read as an outline and say what an empty row needs under its label. */
function barRow(label: string, value: number | null, n: number, tour: number | null = null) {
  const r = lieRate('scramble', value, n, 'attempt');
  return { label, value: r.value, early: r.early, needs: r.needs, sub: lieNote(n, 'attempt'), tour };
}

/** The page's key under the average round's bar. */
const AVERAGE_ROUND = [
  ['eagle', 'Eagle'],
  ['birdie', 'Birdie'],
  ['par', 'Par'],
  ['bogey', 'Bogey'],
  ['double', 'Double+'],
] as const;

const SECTIONS = [
  ['scoring', 'Scoring'],
  ['tee', 'Off the tee'],
  ['approach', 'Approach'],
  ['short', 'Short game'],
  ['putting', 'Putting'],
] as const;

/**
 * "CoachHelm sees…" under a section's rule (spec D build A): how many current reads in this area are costing strokes and how many
 * are working, and the Deep dive, as one link. Nothing when the reads are off, failed (one line under the chips says so) or none.
 */
/**
 * What CoachHelm sees, as the page gets it: already read, or (a coach on a player's page, C2) a promise the server streams in
 * behind the profile, so the figures paint without waiting for the scope check and the reads. It never rejects: a failure is
 * `{ status: 'failed' }` (routes/stats.tsx).
 */
export type ChReadsSource = ChStatsReads | PromiseLike<ChStatsReads> | undefined;

const isPending = (r: ChReadsSource): r is PromiseLike<ChStatsReads> => !!r && typeof (r as PromiseLike<ChStatsReads>).then === 'function';

/** Reads the streamed reads, suspending until they land; only ever rendered inside a Suspense. */
function Streamed({ source, children }: { source: PromiseLike<ChStatsReads>; children: (r: ChStatsReads) => ReactNode }) {
  return <>{children(use(source as Promise<ChStatsReads>))}</>;
}

/** `children` with the reads: at once when they are here, behind their own Suspense (nothing drawn until they land) when streamed. */
function WithReads({ reads, children }: { reads: ChReadsSource; children: (r: ChStatsReads | undefined) => ReactNode }) {
  if (!isPending(reads)) return <>{children(reads)}</>;
  return (
    <Suspense fallback={null}>
      <Streamed source={reads}>{children}</Streamed>
    </Suspense>
  );
}

function ReadsLine({ reads, area }: { reads: ChReadsSource; area: ChReadArea }) {
  return <WithReads reads={reads}>{(r) => <ReadsLineNow reads={r} area={area} />}</WithReads>;
}

function ReadsLineNow({ reads, area }: { reads: ChStatsReads | undefined; area: ChReadArea }) {
  const r = reads?.status === 'ready' ? reads.byArea[area] : undefined;
  const parts = r ? readsLineParts(area, r) : null;
  if (!r || !parts) return null;
  return (
    <p className="ch-gm__reads">
      <Link data-ctl="CTL-P005-004" href={r.href} className="ch-gm__reads-a">
        <span>
          {parts.map((part, i) => (typeof part === 'number' ? <span key={i} className="ch-num">{part}</span> : part))}{' '}
          <span className="ch-gm__reads-go">
            Deep dive <Icon icon={ArrowRight} size={14} />
          </span>
        </span>
      </Link>
    </p>
  );
}

/** What a figure that has nothing behind it says in place of a bare dash (the phone's brief): the reason, in a few words. */
const isNone = (v: unknown) => v === NO_DATA;
/** The value, or the no-data dash. */
const dash = <T,>(v: T | null | undefined, say: (v: T) => string): string => (v == null ? NO_DATA : say(v));
const NONE_REASON: Record<string, string> = {
  'scoring:Scoring average': 'No scores yet',
  'scoring:Birdies / round': 'No holes scored',
  'scoring:Bogeys / round': 'No holes scored',
  'scoring:Doubles or worse': 'No holes scored',
  'tee:Fairways hit': 'No drives logged',
  'tee:Driver distance': 'No driver shots',
  'tee:Penalties / round': 'No rounds with shots',
  'tee:Fairways par 5': 'No par 5 drives',
  'approach:Greens in regulation': 'No approach shots',
  'approach:Proximity · all': 'No finish distances',
  'approach:Missed short': 'No missed greens',
  'approach:From the rough': 'No rough approaches',
  'short:Scrambling': 'No chances yet',
  'short:Sand saves': 'No bunker shots',
  'short:Inside 10 yds': 'No chances this close',
  'short:From the rough': 'No rough chances',
  'putting:Putts / GIR': 'No putts tracked',
  'putting:3-putts / round': 'No putts tracked',
  'putting:One-putt rate': 'No putts tracked',
  'putting:First putt': 'No putts tracked',
  'tee:All tee shots': 'No drives logged',
  'tee:Driver': 'No driver shots',
  'tee:Other tee shots': 'No other tee shots',
  'approach:From the fairway': 'No fairway approaches',
  'short:From the fringe': 'No fringe chances',
  'putting:Putts / round': 'No putts tracked',
  'putting:Three-putts / round': 'No putts tracked',
  'putting:One-putts / round': 'No putts tracked',
  'putting:Make rate 5–10 ft': 'No putts tracked',
};

function Sec({
  id,
  hide = false,
  icon,
  title,
  lead,
  sub,
  figs,
  detailFigs,
  otherFigs,
  extra,
  rule,
  how,
  reads,
  more,
  children,
  detail,
}: {
  id: string;
  /** The phone shows one section at a time (the chips switch it); desktop shows all five. */
  hide?: boolean;
  icon: LucideIcon;
  title: string;
  lead: string;
  sub: string;
  figs: Fig[];
  /** The page's four figures for a pushed detail, where they differ from today's. */
  detailFigs?: Fig[];
  /** Today's figures the page leaves out of its four: kept, in a card of their own. */
  otherFigs?: Fig[];
  /** A panel the page leaves out, kept on a pushed detail below the page's own cards. */
  extra?: ReactNode;
  /** The window and the rounds this section counts, under its figures. */
  rule: string;
  /** The phone's long account of what the rule line counts, behind "How this is measured" (the line above is then the short one). */
  how?: string;
  /** "CoachHelm sees…" for this section, under its rule. */
  reads?: ReactNode;
  /** The figures below the headline: a "More detail" disclosure. */
  more: ReactNode;
  children: ReactNode;
  /** The section as a pushed detail's body (clubhouse_stats_redesign_v1): the page's blocks around every panel of today's. */
  detail?: GameAreaDetail;
}) {
  if (hide) return null;
  if (detail) {
    const tiles = (list: Fig[]) => (
      <dl className="ch-shs-m4">
        {list.map(([l, v, n, t, needs]) => {
          const reason = needs ?? (isNone(v) ? NONE_REASON[`${id}:${l}`] : undefined);
          return (
            <div key={l}>
              <dt className="t">
                <StatTerm label={l} />
              </dt>
              <dd className={`v${t ? ` ch-shs-${t}` : ''}${reason ? ' ch-shs-none' : ''}`}>{reason ? <NoData /> : v}</dd>
              {(reason || (n && !isNone(v))) && <dd className="m">{reason ?? n}</dd>}
            </div>
          );
        })}
      </dl>
    );
    // The detail's one deep green card (look-09 option F): its headline figures, first under the hero.
    const figures = (
      <ShsCard title={detail.figuresFirst ? 'The figures' : 'Per round'} meta={detail.figuresMeta} feature>
        {tiles(detailFigs ?? figs)}
      </ShsCard>
    );
    const panels = <div className="ch-gm__body">{children}</div>;
    return (
      <section className="ch-gm is-detail" id={`gm-${id}`} aria-label={title}>
        {id === 'approach' ? (
          <div className="ch-shs-approach-lead">
            {detail.hero}
            {lead && <p className="ch-shs-plead">{lead}</p>}
            {detail.bench}
          </div>
        ) : detail.hero}
        {figures}
        {detail.figuresFirst && id !== 'approach' && (
          <ShsCard title={detail.bench ? 'You and the Tour' : 'In short'}>
            <p className="ch-shs-plead">{lead}</p>
            {detail.bench}
          </ShsCard>
        )}
        {detail.figuresFirst ? (
          <>
            {panels}
            {detail.before}
          </>
        ) : (
          <>
            {detail.before}
            {panels}
          </>
        )}
        {detail.after}
        {extra}
        {otherFigs && otherFigs.length > 0 && <ShsCard title="More figures">{tiles(otherFigs)}</ShsCard>}
        <MoreOpen.Provider value>{more}</MoreOpen.Provider>
        <ShsCard title="What this counts">
          <Rule how={how}>{rule}</Rule>
          {reads}
          <HowStatsCountLink data-ctl="CTL-P005-005" />
        </ShsCard>
      </section>
    );
  }
  return (
    <section className="ch-gm" id={`gm-${id}`} aria-labelledby={`gm-${id}-t`}>
      <div className="ch-gm__id">
        <header className="ch-gm__head">
          <span className="ch-gm__ic">
            <Icon icon={icon} size={16} />
          </span>
          <div className="ch-gm__t">
            <h2 id={`gm-${id}-t`}>{title}</h2>
            <p>{lead}</p>
          </div>
          <span className="ch-gm__sub">{sub}</span>
        </header>
        <dl className="ch-gm__figs">
          {figs.map(([l, v, n, t, needs]) => {
            const reason = needs ?? (isNone(v) ? NONE_REASON[`${id}:${l}`] : undefined);
            return (
              <div key={l}>
                <dt>
                  <StatTerm label={l} />
                </dt>
                <dd className={reason ? 'ch-gm__none' : `ch-num${t ? ` ch-${t}` : ''}`}>{reason ?? v}</dd>
                {n && v !== NO_DATA && <dd className="ch-gm__sub">{n}</dd>}
              </div>
            );
          })}
        </dl>
        <Rule how={how}>{rule}</Rule>
        {reads}
        <HowStatsCountLink data-ctl="CTL-P005-006" />
      </div>
      <div className="ch-gm__vis">
        <div className="ch-gm__body">{children}</div>
        {more}
      </div>
    </section>
  );
}

/** What a redesigned detail draws around a section's own panels. */
export interface GameAreaDetail {
  hero: ReactNode;
  bench?: ReactNode;
  before?: ReactNode;
  after?: ReactNode;
  figuresMeta?: string;
  /** Parts lead with In short and The figures; Scoring puts its chart and panels first (08 criterion 32). */
  figuresFirst: boolean;
}

/** A missing GIR rate is not a zero-length bar. Keep its distance, sample and reason available. */
export function ApproachBands({ rows }: { rows: readonly MiniRailRow[] }) {
  const measured = rows.filter((r) => r.value != null);
  const missing = rows.filter((r) => r.value == null);
  return (
    <div className="ch-shs-bands">
      {measured.length > 0 && <MiniRails rows={measured} />}
      {measured.some((r) => r.early) && <p>Outlined rates are early reads, under {FLOORS.greens.early} shots.</p>}
      {missing.length > 0 && (
        <details data-ch-no-open="">
          <summary data-ctl="CTL-P005-062">{plural(missing.length, 'distance band')} without a rate</summary>
          <dl>
            {missing.map((r) => (
              <div key={r.label}>
                <dt>{r.label} yd</dt>
                <dd>{r.needs ?? [r.sample, 'Rate unavailable'].filter(Boolean).join(' · ')}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}
    </div>
  );
}

/**
 * Game detail: every section leads with one head-pro sentence built from the
 * numbers below it, then four figures against the Tour where golf_pga_standards has
 * a Tour average, a line saying which rounds they count, the matched visuals, and a
 * "More detail" disclosure with everything else the production player stats page
 * shows for the area (PARITY.md). Missing shot data reads as a dash and a plain
 * sentence, never a zero.
 */
export function GameDetail({
  s,
  x,
  bench,
  tour = null,
  first,
  rounds,
  window: win,
  basis,
  holes = '18',
  puttBands: shotBands = null,
  reads,
  onRetry,
  phone = false,
  only,
  asDetail,
}: {
  s: GolfStats;
  /** What the profile reads beyond the shot-level figures: per-round lines, holes, approach proximity, where shots finish. */
  x: ChProfileExtra;
  /** The Tour's averages by metric id (the team's own tour). */
  bench: Record<string, number>;
  /** Whose Tour `bench` is, so its marks name it ("Women's Tour", row 110). */
  tour?: ChSgTour;
  first: string;
  rounds: number;
  window: ChWindow;
  /** Which rounds the figures count, in words, when a filter narrows the window ("Tournaments, Sep 1 to Sep 29"); the window's own label when absent. */
  basis?: string;
  /** Which round lengths the figures count: said under each section (a 9-hole round counts as half a round, per 18). */
  holes?: ChHoles;
  /** Make rate by distance from the window's putts in the six bands the Tour grades, for the lead sentence and the Tour table. */
  puttBands?: ChPuttBand[] | null;
  /** What CoachHelm sees in each section (data/stats-reads.ts), or its streamed promise; absent or off draws nothing. */
  reads?: ChReadsSource;
  onRetry?: () => void;
  phone?: boolean;
  /** One section alone, for a pushed detail page: no chips, no hash listener, and the session's choice is not read. */
  only?: GameSectionId;
  /** With `only`: draw that section as the redesign's pushed detail. */
  asDetail?: GameAreaDetail;
}) {
  // The player reading their own stats is "You": the verb agrees and mid-sentence it is lower case (F-45).
  const reduced = useChReducedMotion();
  const you = first === 'You';
  const verb = (third: string, base: string) => (you ? base : third);
  const mid = you ? 'you' : first;
  // On the phone `on` is a choice (one section at a time) and comes back when the coach returns to the page (PAGE_PERFORMANCE.md rule 1);
  // on desktop it only follows the scroll, so it is not kept.
  const [chosen, setChosen] = useChSessionState<string>('game-section', 'scoring');
  const [spied, setSpied] = useState<string>('scoring');
  const on = only ?? (phone ? chosen : spied);
  const setOn = phone ? setChosen : setSpied;
  const show = (id: string) => (only ? only === id : !phone || on === id);

  useEffect(() => {
    if (phone || only) return;
    const els = SECTIONS.map(([id]) => document.getElementById(`gm-${id}`)).filter((e): e is HTMLElement => !!e);
    const io = new IntersectionObserver(
      (entries) => {
        const top = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (top) setSpied(top.target.id.replace('gm-', ''));
      },
      { rootMargin: '-140px 0px -55% 0px' },
    );
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, [phone, only]);

  // An address that ends `#gm-<section>` (the team grid's leg figures) names the phone's section: it is chosen, then scrolled
  // to once it is in the page, since the phone draws only the chosen one. A new request each time, so the same hash twice scrolls twice.
  const [asked, setAsked] = useState<{ id: string } | null>(null);
  useEffect(() => {
    if (!phone || only) return;
    const read = () => {
      const id = gameSectionFromHash(window.location.hash);
      if (!id) return;
      setChosen(id);
      setAsked({ id });
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, [phone, only, setChosen]);
  useEffect(() => {
    if (!phone || !asked || on !== asked.id) return;
    const el = document.getElementById(`gm-${asked.id}`);
    if (!el) return;
    setAsked(null);
    el.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' });
  }, [phone, asked, on, reduced]);

  const jump = (id: string) => {
    if (phone && id === on) return;
    haptic('select');
    setOn(id);
    if (phone) return;
    document.getElementById(`gm-${id}`)?.scrollIntoView({ behavior: reduced ? 'instant' : 'smooth', block: 'start' });
  };

  const dist = {
    eagle: s.eaglesPerRound ?? 0,
    birdie: s.birdiesPerRound ?? 0,
    par: s.parsPerRound ?? 0,
    bogey: s.bogeysPerRound ?? 0,
    double: s.doublePlusPerRound ?? 0,
  };
  const totals = { eagle: s.totalEagles, birdie: s.totalBirdies, par: s.totalPars, bogey: s.totalBogeys, double: s.totalDoublePlus };
  // Doubles or worse are said as a share of the holes scored, the unit the Tour's figure is in (a per-round count set beside a share of holes is not a comparison).
  const holesScored = totals.eagle + totals.birdie + totals.par + totals.bogey + totals.double;
  const doublePct = holesScored > 0 ? (totals.double / holesScored) * 100 : null;
  const par = (p: 3 | 4 | 5) => {
    const d = s.scoringByPar[`par${p}` as const];
    return { par: p, avg: d.avgToPar == null ? null : p + d.avgToPar, bench: bench[`scoring_par_${p}`] ?? null };
  };
  const pars = [par(3), par(4), par(5)];
  const p5 = pars[2]!;

  // Off the tee
  const fw = s.fairwayPercentage;
  // The fairway and green rates' floors count rounds with a chance at them (A7): the window's rounds, once any is logged.
  const fwRounds = s.fairwayOpportunities ? rounds : 0;
  const girRounds = s.girOpportunities ? rounds : 0;
  const left = s.missLeftPct;
  const right = s.missRightPct;
  const benchPen = bench.penalty_rate_per_round ?? null;
  const yds = (v: number | null | undefined) => (v == null ? NO_DATA : `${Math.round(v)} yds`);
  const driveTotal = s.fairwayOpportunities || 1;
  // Shown together, so rounded together (with the drives that had no side logged): the three never read 99.
  const [leftP, fwP, rightP] = roundSplit([s.missLeftCount, s.fairwaysHit, s.missRightCount], driveTotal);
  const driveSplit = [
    { label: 'Left', share: (s.missLeftCount / driveTotal) * 100, p: leftP, cls: 'ch-shs-fill-flat' },
    { label: 'Fairway', share: (s.fairwaysHit / driveTotal) * 100, p: fwP, cls: 'ch-shs-fill-gain' },
    { label: 'Right', share: (s.missRightCount / driveTotal) * 100, p: rightP, cls: 'ch-shs-fill-miss' },
  ];

  // Approach
  const girBands: Array<[string, number | null]> = [
    ['50–75', s.girPct50_75],
    ['75–100', s.girPct75_100],
    ['100–125', s.girPct100_125],
    ['125–150', s.girPct125_150],
    ['150–175', s.girPct150_175],
    ['175–200', s.girPct175_200],
    ['200+', s.girPct200Plus ?? null],
  ];
  const girTried = s.girCountByDistance;
  const girRows = girBands.map(([band, value], i) => ({ band, ...lieRate('greens', value, [girTried['50_75'], girTried['75_100'], girTried['100_125'], girTried['125_150'], girTried['150_175'], girTried['175_200'], girTried['200_plus']][i]!) }));
  // Finish when the green is hit, by the calculator's bands. It counts only greens found, which is not the Tour's basis (every approach),
  // so these carry no Tour tick; the comparison is the three bands below, which count every approach as the Tour does.
  const proxBands: Array<[string, number | null]> = [
    ['50–75', s.approachProx30_75],
    ['75–100', s.approachProx75_100],
    ['100–125', s.approachProx100_125],
    ['125–150', s.approachProx125_150],
    ['150–175', s.approachProx150_175],
    ['175–200', s.approachProx175_200],
    ['200+', s.approachProx200Plus ?? null],
  ];
  const tourProx = (x.approach ?? []).map((b) => ({ band: b.label.replace('-', '–').replace(' yd', ''), value: b.value, bench: b.bench, n: b.shots, floor: b.floor }));
  const mostPlayed = tourProx.filter(b => b.n >= b.floor && b.value != null).sort((a, b) => b.n - a.n)[0];
  const hasProxStandard = tourProx.some(b => b.bench != null);
  const worstProx = tourProx.filter((b) => b.n >= b.floor && b.value != null && b.bench != null).sort((a, b) => b.value! - b.bench! - (a.value! - a.bench!))[0];
  const { short: missShort, long: missLong } = missSplit(s);
  const hasMiss = s.approachMissTotal > 0;
  const missState = sampleState('miss', s.approachMissTotal);
  const missFig = floorFig('Missed short', 'miss', s.approachMissTotal, hasMiss ? missShort : null, `Of ${plural(s.approachMissTotal, 'missed green')}`, missShort > missLong ? 'loss' : undefined, null);

  // Short game
  const benchScrFw = bench.scrambling_pct_fairway ?? null;
  const benchScrRough = bench.scrambling_pct_rough ?? null;
  const benchSand = bench.scrambling_pct_sand ?? null;

  // Putting: the make-rate chart reads the window's own putts in the six bands the Tour grades (0–3 to 25+ ft, exact made and
  // tried); without the putt read it falls back to the calculator's own rates, which stop at 20 feet.
  const cacheBands = [
    { band: '0–3', value: s.puttMakePct0_3, bench: null, n: s.puttMakeCount0_3 },
    { band: '3–5', value: s.puttMakePct3_5, bench: bench.putts_made_3_5ft_pct ?? null, n: s.puttMakeCount3_5 },
    { band: '5–10', value: s.puttMakePct5_10, bench: bench.putts_made_5_10ft_pct ?? null, n: s.puttMakeCount5_10 },
    { band: '10–15', value: s.puttMakePct10_15, bench: bench.putts_made_10_15ft_pct ?? null, n: s.puttMakeCount10_15 },
    // No Tour mark: the Tour's standard is 15-25 feet, and this band is 15-20 (graded like with like only in the six Tour bands).
    { band: '15–20', value: s.puttMakePct15_20, bench: null, n: s.puttMakeCount15_20 },
  ];
  // The calculator keeps a rate and a count, not the putts made: the band carries the rate as kept and says its count.
  const curve: PuttBandInput[] = shotBands
    ? shotBands.map((b) => ({ label: b.label, made: b.made, attempts: b.attempts, bench: b.bench }))
    : cacheBands.map((b) => ({ label: `${b.band} ft`, made: null, rate: b.value, attempts: b.n, bench: b.bench }));
  // The lead names the band that costs the most putts a round against the Tour: the gap in its make rate times how often it comes up. The widest
  // gap alone named 10 putts from one range over 60 from another. From the six bands the Tour publishes (not the nine, which reuse a standard).
  const leadBands = shotBands
    ? shotBands.map((b) => ({ band: b.label.replace(' ft', ''), value: b.attempts ? (b.made / b.attempts) * 100 : null, bench: b.bench, n: b.attempts }))
    : cacheBands;
  const puttCost = (b: (typeof leadBands)[number]) => (((b.bench! - b.value!) / 100) * b.n) / ((s.holesPlayed || rounds * 18) / 18);
  const worstPutt = leadBands
    .filter((b) => b.value != null && b.bench != null && b.n >= FLOORS.make.show)
    .map((b) => ({ ...b, cost: puttCost(b) }))
    // A cost that prints as 0.0 is not a leak.
    .filter((b) => b.cost >= 0.05)
    .sort((a, b) => b.cost - a.cost)[0];
  const putts = puttBandViews(curve);
  const fiveToTen = putts.find((b) => b.label.startsWith('5–10'));
  const onePuttRate = s.holesPlayed ? (s.onePuttsTotal / s.holesPlayed) * 100 : null;
  // Nearest band first ("0_3", "3_5", ... "35_plus"), whatever order the cache keeps them in (F-54).
  const lag = Object.entries(s.approachPuttAvgLeaveByBand ?? {})
    .filter(([, v]) => v != null)
    .sort(([a], [b]) => parseFloat(a) - parseFloat(b));
  const brk = (['straight', 'left_to_right', 'right_to_left'] as const).map((k) => {
    const m = breakMake(s.puttingByBreak[k]);
    return { label: k === 'straight' ? 'Straight' : k === 'left_to_right' ? 'Left to right' : 'Right to left', value: m.rate, sub: `${m.putts} putts, 3–10 ft` };
  });

  // Every figure below but the scoring average reads the rounds with their holes scored; a round posted as a total only is a score and nothing else (Q-123).
  const holeCount = x.holeRounds ?? rounds;
  const sample = `${plural(holeCount, 'round')} · ${s.totalPutts} putts · ${s.girOpportunities} approaches`;
  // What every section counts: the window's own rounds, of the lengths the filter chose, the same ones the Rounds table lists.
  const lengths =
    holes === '18'
      ? '18 holes only (9-hole rounds are left out)'
      : `${holes === '9' ? '9-hole rounds' : '18- and 9-hole rounds'}; per-round figures are per 18 holes (a 9-hole round counts as half a round)`;
  const coverage = holeCoverage(holeCount, rounds);
  const basisLine = `${basis ?? RULE_WINDOW[win]} · ${plural(rounds, 'round')}, ${lengths}${coverage ? `. ${coverage}, the rest posted as a total only` : ''}`;
  // The phone's one short line: the window, and how many rounds count. "Last 10 rounds" with three behind it says three qualify, not that ten were read (likewise Last 5 and Last 20).
  const lastN = Number(/^Last (\d+) rounds$/.exec(basis ?? RULE_WINDOW[win])?.[1]);
  const fewer = win === 'last10' && lastN > 0 && rounds < lastN;
  const kept = /hole/i.test(basis ?? '') ? null : holes === '18' ? '18 holes only' : holes === '9' ? '9 holes only' : '18 and 9 holes';
  const shortBasis = `${basis ?? RULE_WINDOW[win]} · ${fewer ? `${plural(rounds, 'round qualifies', 'rounds qualify')}` : `${plural(rounds, 'round')}`}${kept ? `, ${kept}` : ''}`;
  /** The rule under a section's figures: the long line on a screen; on the phone the short line, and the rest behind "How this is measured". */
  const ruleOf = (tail: string) => (phone ? { rule: shortBasis, how: `${basisLine}. ${tail}` } : { rule: `${basisLine}. ${tail}` });
  /** A panel's note: the whole paragraph on a screen; on the phone one short line, and the paragraph behind "How this is measured". */
  const noteOf = (long: string, short: string) => (phone ? { note: short, how: long } : { note: long });

  return (
    <div className={'ch-gd' + (phone ? ' is-phone' : '')}>
      {!only && (
        <nav className="ch-gd__nav" aria-label="Game sections">
          {SECTIONS.map(([id, l]) => (
            <button data-ctl="CTL-P005-007" key={id} type="button" className="ch-pill" aria-pressed={on === id} onClick={() => jump(id)}>
              {l}
            </button>
          ))}
          <span className="ch-gd__src">{sample} logged</span>
        </nav>
      )}
      <WithReads reads={reads}>
        {(r) =>
          r?.status === 'failed' && <ReadsFailedNotice />
        }
      </WithReads>
      {x.truncated && (
        <p className="ch-gx-rule" data-ch-code="CH-5319">
          This window has more rounds than the shot-level figures read, so they cover the newest 100.
        </p>
      )}

      <Sec
        id="scoring"
        detail={asDetail}
        extra={
          <Panel title="Scoring by par" wide>
            <ParTiles rows={pars} mark={sgBaseline(tour).mark} />
          </Panel>
        }
        hide={!show('scoring')}
        reads={<ReadsLine reads={reads} area="scoring" />}
        icon={Flag}
        title="Scoring"
        sub={`${s.roundsPlayed} rounds`}
        {...ruleOf('Every scored hole of those rounds.')}
        lead={
          s.roundsPlayed
            ? `${first} ${verb('makes', 'make')} ${formatFixed(dist.birdie)} birdies and ${formatFixed(dist.double)} doubles a round.${
                p5.avg != null ? ` Par 5s ${p5.avg < 5 ? 'are a scoring chance' : 'are giving shots back'}, playing ${formatFixed(p5.avg, 2)} on average.` : ''
              }`
            : `No hole-by-hole scores in this window yet.`
        }
        figs={[
          ['Scoring average', num(s.scoringAverage18 ?? s.scoringAverage), 'Per 18 holes', undefined],
          ['Birdies / round', num(s.birdiesPerRound), null, undefined],
          ['Bogeys / round', num(s.bogeysPerRound), null, undefined],
          [
            'Doubles or worse',
            num(s.doublePlusPerRound),
            doublePct == null ? null : `${formatPct(doublePct)} of holes${bench.big_number_rate != null ? ` · Tour ${bench.big_number_rate}%` : ''}`,
            doublePct != null && bench.big_number_rate != null ? (doublePct <= bench.big_number_rate ? 'gain' : 'loss') : undefined,
          ],
        ]}
        more={
          <More>
            <ScoringMore s={s} x={x} onRetry={onRetry} />
          </More>
        }
      >
        {asDetail ? (
          <ShsCard title="An average round" meta="18 holes by result">
            {holesScored === 0 ? (
              <p className="ch-sv-mix-none">No holes scored yet.</p>
            ) : (
              <div className="ch-sv-mix">
                <div className="ch-shs-stack is-detail" aria-hidden="true">
                  {AVERAGE_ROUND.map(([key]) => (dist[key] > 0 ? <span key={key} className={`is-${key}`} style={{ flexGrow: dist[key], background: 'var(--ch-sv-mix-fill)' }} /> : null))}
                </div>
                <div className="ch-shs-skey">
                  {AVERAGE_ROUND.map(([key, label]) => (
                    <div key={key} className={`is-${key}`}>
                      <i style={{ background: 'var(--ch-sv-mix-fill)' }} aria-hidden="true" />
                      {label}
                      <b className="ch-num">{formatFixed(dist[key])}</b>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </ShsCard>
        ) : (
          <Panel title="What an average round looks like" wide {...noteOf('Every scored hole by result, under par to the left and over par to the right, with each result a round. Select one for the holes behind it. Doubles or worse are the quickest place to save strokes.', 'Doubles or worse are the quickest place to save strokes.')}>
            <ScoreMixBar counts={totals} perRound={dist} triple={x.triplePlus} label="Every hole, by result" />
          </Panel>
        )}
        {!asDetail && (
          <Panel title="Scoring by par" wide>
            <ParTiles rows={pars} mark={sgBaseline(tour).mark} />
          </Panel>
        )}
      </Sec>

      <Sec
        id="tee"
        detail={asDetail}
        hide={!show('tee')}
        reads={<ReadsLine reads={reads} area="tee" />}
        icon={MoveUpRight}
        title="Off the tee"
        sub={`${s.fairwayOpportunities} drives`}
        {...ruleOf('Par 4 and par 5 tee shots; penalties are logged penalty shots.')}
        lead={
          fw == null
            ? 'No tee shots are logged in this window, so fairways and distance can’t be read yet.'
            : sampleState('fraction', fwRounds) === 'none'
              ? `${s.fairwaysHit} of ${s.fairwayOpportunities} fairways so far: too few rounds to read as a rate yet.`
              : `${first} ${verb('finds', 'find')} ${Math.round(fw)}% of fairways.${
                left != null && right != null && Math.abs(left - right) >= 1 ? ` When the drive misses it goes ${left > right ? 'left' : 'right'} more often` : ''
              }${s.teePenaltiesPerRound ? `, and ${formatFixed(s.teePenaltiesPerRound)} penalty strokes a round come off the tee on par 4s and 5s` : ''}.`
        }
        figs={[
          floorFig('Fairways hit', 'fraction', fwRounds, fw, s.fairwayOpportunities ? `${s.fairwaysHit} of ${s.fairwayOpportunities} attempts` : null, undefined),
          ['Driver distance', dash(s.drivingDistanceDriverOnly, (v) => `${Math.round(v)} yds`), 'Average drive', undefined],
          ['Penalties / round', num(s.penaltiesPerRound), benchPen != null ? `Tour ${benchPen}` : null, tone(s.penaltiesPerRound, benchPen, true)],
          ['Fairways par 5', pct(s.fairwayPctPar5), s.fairwayPctPar4 != null ? `Par 4s: ${Math.round(s.fairwayPctPar4)}%` : null, undefined],
        ]}
        detailFigs={[
          floorFig('Fairways hit', 'fraction', fwRounds, fw, 'Par 4s and 5s', undefined),
          ['All tee shots', yds(s.drivingDistanceAvg), 'First shot of each hole', undefined],
          ['Driver', yds(s.drivingDistanceDriverOnly), 'Carry and roll', undefined],
          ['Other tee shots', yds(s.drivingDistanceNonDriverOnly), 'When driver stays in the bag', undefined],
        ]}
        otherFigs={[
          ['Penalties / round', num(s.penaltiesPerRound), benchPen != null ? `Tour ${benchPen}` : null, tone(s.penaltiesPerRound, benchPen, true)],
          ['Fairways par 5', pct(s.fairwayPctPar5), s.fairwayPctPar4 != null ? `Par 4s: ${Math.round(s.fairwayPctPar4)}%` : null, undefined],
        ]}
        more={
          <More>
            <TeeMore s={s} x={x} onRetry={onRetry} />
          </More>
        }
      >
        {asDetail ? (
          <ShsCard title="Where drives finish" meta="Par 4s and 5s">
            {s.fairwayOpportunities > 0 ? (
              <>
                <div className="ch-shs-stack is-detail" aria-hidden="true">
                  {driveSplit.map((d) => (
                    <span key={d.label} className={d.cls} style={{ flexGrow: d.share }} />
                  ))}
                </div>
                <div className="ch-shs-skey">
                  {driveSplit.map((d) => (
                    <div key={d.label}>
                      <i className={d.cls} aria-hidden="true" />
                      {d.label}
                      <b className="ch-num">{d.p}%</b>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <EmptyState compact code="CH-5317" kind="first-run" title="No drive results logged." />
            )}
          </ShsCard>
        ) : (
          <>
            <Panel title="Where drives finish" note="Share of tee shots on par 4s and 5s.">
              {s.fairwayOpportunities > 0 ? (
                <FairwayStrip opportunities={s.fairwayOpportunities} hit={s.fairwaysHit} left={s.missLeftCount} right={s.missRightCount} />
              ) : (
                <EmptyState compact code="CH-5317" title="No drive results logged." />
              )}
            </Panel>
            <Panel title="Distance by club">
              <Compare
                unit=" yds"
                max={320}
                rows={[
                  { label: 'All tee shots', value: s.drivingDistanceAvg, sub: 'First shot of each hole' },
                  { label: 'Driver', value: s.drivingDistanceDriverOnly, sub: 'Carry and roll' },
                  { label: 'Other clubs', value: s.drivingDistanceNonDriverOnly, sub: 'When driver stays in the bag' },
                ]}
              />
            </Panel>
          </>
        )}
      </Sec>

      <Sec
        id="approach"
        detail={asDetail}
        hide={!show('approach')}
        reads={<ReadsLine reads={reads} area="approach" />}
        icon={Crosshair}
        title="Approach"
        sub={`${s.girOpportunities} approach shots`}
        {...ruleOf('Every approach, whether the green is hit or missed.')}
        lead={
          worstProx && worstProx.value! > worstProx.bench!
            ? `From ${worstProx.band} yards, ${worstProx.n} approaches finished an average of ${formatFixed(worstProx.value!)} ft away versus ${formatFixed(worstProx.bench!)} ft on Tour.`
            : mostPlayed
              ? `From ${mostPlayed.band} yards, ${mostPlayed.n} approaches finished an average of ${formatFixed(mostPlayed.value!)} ft from the hole, including misses.`
              : asDetail
                ? ''
                : s.girPercentage == null
                  ? 'No greens in regulation data in this window.'
                  : sampleState('fraction', girRounds) === 'none'
                    ? 'Greens in regulation needs two rounds before it reads as a rate.'
                    : `${first} ${verb('hits', 'hit')} ${Math.round(s.girPercentage)}% of greens in regulation.`
        }
        figs={[
          floorFig('Greens in regulation', 'fraction', girRounds, s.girPercentage, bench.gir_pct != null ? `Tour ${bench.gir_pct}%` : null, tone(s.girPercentage, bench.gir_pct)),
          ['Proximity · all', dash(s.approachProximityAvg, (v) => `${Math.round(v)} ft`), 'Every approach', undefined],
          missFig,
          floorFig('From the rough', 'greens', s.girCountFromRough, s.girPctFromRough, sampleState('greens', s.girCountFromFairway) !== 'none' && s.girPctFromFairway != null ? `Greens hit · fairway ${Math.round(s.girPctFromFairway)}%` : `Greens hit · ${plural(s.girCountFromRough, 'approach', 'approaches')}`, undefined, 'Greens hit'),
        ]}
        detailFigs={[
          floorFig('Greens in regulation', 'fraction', girRounds, s.girPercentage, bench.gir_pct != null ? `Tour ${bench.gir_pct}%` : null, tone(s.girPercentage, bench.gir_pct)),
          floorFig('From the fairway', 'greens', s.girCountFromFairway, s.girPctFromFairway, `Greens hit · ${plural(s.girCountFromFairway, 'approach', 'approaches')}`, undefined, 'Greens hit'),
          floorFig('From the rough', 'greens', s.girCountFromRough, s.girPctFromRough, `Greens hit · ${plural(s.girCountFromRough, 'approach', 'approaches')}`, undefined, 'Greens hit'),
          missFig,
        ]}
        otherFigs={[['Proximity · all', dash(s.approachProximityAvg, (v) => `${Math.round(v)} ft`), 'Every approach', undefined]]}
        more={
          <More>
            <ApproachMore s={s} x={x} onRetry={onRetry} />
          </More>
        }
      >
        {asDetail && (
          <ShsCard title="Greens hit by distance" meta="Yards">
            <ApproachBands rows={girRows.map((r) => ({ label: r.band, value: r.value, early: r.early, needs: r.needs, sample: lieNote(r.n, 'shot') }))} />
          </ShsCard>
        )}
        {!asDetail && <Panel title="Greens hit by distance" wide note={`How often the approach finished on the green, from each distance.${girRows.some((r) => r.needs) ? ` A distance shows from ${FLOORS.greens.show} shots.` : ''}`}>
          <Ladder rows={girRows.map((r) => ({ band: r.band, value: r.value, bench: null, n: r.n, floor: FLOORS.greens.show }))} unit="%" label="Yards to the pin" phone={phone} />
        </Panel>}
        <Panel
          title={hasProxStandard ? 'Proximity against the Tour' : 'Approach proximity'}
          wide={!asDetail}
          {...noteOf(
            `Average finish in feet from approaches with recorded distances, hit or missed. Lay-ups are excluded. A range needs 10 shots. Shorter is better.${hasProxStandard ? ' The dashed tick is the Tour average for that range.' : ''}`,
            hasProxStandard ? 'Shorter is better. Ticks show available Tour averages.' : 'Average feet remaining on hits and misses. Lay-ups excluded. At least 10 shots per band.',
          )}
        >
          {x.approachError ? (
            <InlineNotice code="CH-5210" title="Approach proximity didn’t load." body="The rest of Game detail is correct. Try again." onRetry={onRetry} />
          ) : tourProx.length ? (
            <>
              <Ladder rows={tourProx.map((b) => ({ band: b.band, value: b.value, bench: b.bench, n: b.n, floor: b.floor }))} unit=" ft" label="Yards to the pin" invert phone={phone} code="CH-5316" />
              {/* On a phone each band's own row says it ("Needs 10", with its shots); a screen says it in a line under the chart. */}
              {!phone && tourProx.some((b) => b.value == null) && (
                <EmptyState
                  compact
                  code="CH-5316"
                  title="Some distances need more shots."
                  body={tourProx
                    .filter((b) => b.value == null)
                    .map((b) => `${b.band} yards: ${b.n ? `${plural(b.n, 'shot')}, under ${b.floor}` : 'no shots'}`)
                    .join(' · ')}
                />
              )}
            </>
          ) : (
            <Empty code="CH-5316">No approach shots with a finish distance are logged in this window.</Empty>
          )}
        </Panel>
        <Panel
          title="Finish when the green is hit"
          wide
          {...noteOf('Average finish in feet by the distance hit from; shorter is better. Counts greens found only, so it has no Tour tick.', 'Shorter is better. Greens found only.')}
        >
          <Ladder rows={proxBands.map(([band, value]) => ({ band, value, bench: null }))} unit=" ft" label="Yards to the pin" invert phone={phone} none="No greens hit" />
        </Panel>
        <Panel title="Where missed greens finish" note={missAdvice(s.approachMissTotal, missShort, missLong)}>
          {hasMiss && missState === 'none' ? (
            <EmptyState compact code="CH-5317" kind="first-run" title="Too few missed greens to read yet." body={`A pattern shows from ${FLOORS.miss.show}. ${s.approachMissTotal} so far.`} />
          ) : hasMiss ? (
            <GreenMiss
              m={{
                ll: s.approachMissLongLeftPct,
                lg: s.approachMissLongPct,
                lr: s.approachMissLongRightPct,
                l: s.approachMissLeftPct,
                r: s.approachMissRightPct,
                sl: s.approachMissShortLeftPct,
                s: s.approachMissShortPct,
                sr: s.approachMissShortRightPct,
              }}
            />
          ) : (
            <EmptyState compact code="CH-5317" title="No missed-green directions logged." />
          )}
        </Panel>
        <Panel title="Greens hit by lie" note="How often the approach finished on the green, from 50 yards or more.">
          <Compare
            unit="%"
            max={100}
            rows={[
              compareRow('Fairway', 'greens', s.girPctFromFairway, s.girCountFromFairway, 'approach'),
              compareRow('Rough', 'greens', s.girPctFromRough, s.girCountFromRough, 'approach'),
              compareRow('Sand', 'greens', s.girPctFromSand, s.girCountFromSand, 'approach'),
            ]}
          />
        </Panel>
      </Sec>

      <Sec
        id="short"
        detail={asDetail}
        hide={!show('short')}
        reads={<ReadsLine reads={reads} area="short" />}
        icon={FlagTriangleRight}
        title="Short game"
        sub={`${s.scrambleAttempts} chances`}
        {...ruleOf('Chances are greens missed; chips and pitches are counted by the lie they were played from.')}
        lead={
          s.scramblingPercentage == null
            ? 'No up-and-down chances are logged in this window.'
            : sampleState('scramble', s.scrambleAttempts) === 'none'
              ? `Up and down ${s.scramblesMade} of ${plural(s.scrambleAttempts, 'time')} so far: too few chances to read as a rate yet.`
              : `${first} ${verb('gets', 'get')} up and down ${Math.round(s.scramblingPercentage)}% of the time.${
                  s.scramblingPctRough != null && sampleState('scramble', s.scrambleRoughAttempts) !== 'none' ? ` From the rough it’s ${Math.round(s.scramblingPctRough)}%` : ''
                }${s.sandSavePercentage != null && sampleState('scramble', s.sandSaveAttempts) !== 'none' ? `, and sand saves are ${Math.round(s.sandSavePercentage)}%` : ''}.`
        }
        figs={[
          floorFig('Scrambling', 'scramble', s.scrambleAttempts, s.scramblingPercentage, s.scrambleAttempts ? `${s.scramblesMade} of ${s.scrambleAttempts} chances` : null, undefined),
          floorFig('Sand saves', 'scramble', s.sandSaveAttempts, s.sandSavePercentage, benchSand != null ? `Tour ${benchSand}%` : s.sandSaveAttempts ? `${s.sandSavesMade} of ${s.sandSaveAttempts}` : null, tone(s.sandSavePercentage, benchSand)),
          floorFig('Inside 10 yds', 'scramble', s.scrambleCountByDistance['0_10'], s.scramblingPct0_10, `Up and down · ${plural(s.scrambleCountByDistance['0_10'], 'chance')}`, undefined, 'Up and down'),
          floorFig('From the rough', 'scramble', s.scrambleRoughAttempts, s.scramblingPctRough, benchScrRough != null ? `Tour ${benchScrRough}%` : plural(s.scrambleRoughAttempts, 'attempt'), tone(s.scramblingPctRough, benchScrRough), benchScrRough != null ? `Tour ${benchScrRough}%` : null),
        ]}
        detailFigs={[
          floorFig('Scrambling', 'scramble', s.scrambleAttempts, s.scramblingPercentage, 'Up and down', undefined),
          floorFig('Sand saves', 'scramble', s.sandSaveAttempts, s.sandSavePercentage, benchSand != null ? `Tour ${benchSand}%` : null, tone(s.sandSavePercentage, benchSand)),
          floorFig('Inside 10 yds', 'scramble', s.scrambleCountByDistance['0_10'], s.scramblingPct0_10, `Saved · ${plural(s.scrambleCountByDistance['0_10'], 'chance')}`, undefined, 'Saved'),
          floorFig('From the fringe', 'scramble', s.scrambleFringeAttempts, s.scramblingPctFringe, null, undefined),
        ]}
        more={
          <More>
            <ShortMore s={s} />
          </More>
        }
      >
        {asDetail && (
          <ShsCard title="Up and down by lie">
            <HBars
              tourKey
              rows={[
                barRow('All chances', s.scramblingPercentage, s.scrambleAttempts),
                barRow('Fairway', s.scramblingPctFairway, s.scrambleFairwayAttempts, benchScrFw),
                barRow('Rough', s.scramblingPctRough, s.scrambleRoughAttempts, benchScrRough),
                // The sand rate is the saves over the bunker chances, so its count is theirs too (never the lie's).
                barRow('Sand', s.scramblingPctSand, s.sandSaveAttempts, benchSand),
              ]}
            />
          </ShsCard>
        )}
        {!asDetail && <Panel title="Up and down by lie" note="Counts are attempts in the window.">
          <Compare
            unit="%"
            max={100}
            rows={[
              compareRow('Fringe', 'scramble', s.scramblingPctFringe, s.scrambleFringeAttempts, 'attempt'),
              compareRow('Fairway', 'scramble', s.scramblingPctFairway, s.scrambleFairwayAttempts, 'attempt', benchScrFw),
              compareRow('Rough', 'scramble', s.scramblingPctRough, s.scrambleRoughAttempts, 'attempt', benchScrRough),
              compareRow('Sand', 'scramble', s.scramblingPctSand, s.sandSaveAttempts, 'attempt', benchSand),
            ]}
          />
        </Panel>}
        <Panel title="Up and down by distance" note="The last band is everything over 20 yards.">
          <Compare
            unit="%"
            max={100}
            rows={[
              compareRow('0–10 yds', 'scramble', s.scramblingPct0_10, s.scrambleCountByDistance['0_10'], 'attempt'),
              compareRow('10–20 yds', 'scramble', s.scramblingPct10_20, s.scrambleCountByDistance['10_20'], 'attempt'),
              compareRow('20+ yds', 'scramble', s.scramblingPct20_30, s.scrambleCountByDistance['20_30'], 'attempt'),
            ]}
          />
        </Panel>
      </Sec>

      <Sec
        id="putting"
        detail={asDetail}
        hide={!show('putting')}
        reads={<ReadsLine reads={reads} area="putting" />}
        icon={CircleDot}
        title="Putting"
        sub={`${s.totalPutts} putts`}
        {...ruleOf('Putts per round are per 18 holes; make rates count the putts logged with a distance.')}
        lead={
          s.totalPutts === 0
            ? 'No putts are logged in this window.'
            : worstPutt
              ? `From ${worstPutt.band} feet ${mid} ${verb('makes', 'make')} ${Math.round(worstPutt.value!)}%. The Tour rate is ${Math.round(worstPutt.bench!)}%, so that range costs the most, about ${formatFixed(worstPutt.cost)} ${formatFixed(worstPutt.cost) === '1.0' ? 'putt' : 'putts'} a round.${worstPutt.n < FLOORS.make.early ? ` An early read from ${plural(worstPutt.n, 'putt')}.` : ''}`
              : `${first} ${verb('averages', 'average')} ${num(s.puttsPerGir, 2)} putts per green hit and ${num(s.threePuttsPerRound)} three-putts a round.`
        }
        figs={[
          ['Putts / GIR', num(s.puttsPerGir, 2), null, undefined],
          ['3-putts / round', num(s.threePuttsPerRound), null, undefined],
          ['One-putt rate', pct(onePuttRate), 'Of holes', undefined],
          ['First putt', dash(s.firstPuttDistanceAvg, (v) => `${formatFixed(v)} ft`), 'Average start', undefined],
        ]}
        detailFigs={[
          ['Putts / round', num(s.puttsPerRound), 'Two a green is 36', undefined],
          ['Three-putts / round', num(s.threePuttsPerRound), null, undefined],
          ['One-putts / round', dash(s.holesPlayed || null, (h) => num((s.onePuttsTotal * 18) / h)), null, undefined],
          ['Make rate 5–10 ft', dash(fiveToTen?.state === 'none' ? null : fiveToTen?.rate, pct), fiveToTen?.state === 'early' ? 'Early read' : fiveToTen?.bench != null ? `Tour ${Math.round(fiveToTen.bench)}%` : null, fiveToTen?.grade === 'is-loss' ? 'loss' : fiveToTen?.grade === 'is-gain' ? 'gain' : undefined],
        ]}
        otherFigs={[
          ['Putts / GIR', num(s.puttsPerGir, 2), null, undefined],
          ['One-putt rate', pct(onePuttRate), 'Of holes', undefined],
          ['First putt', dash(s.firstPuttDistanceAvg, (v) => `${formatFixed(v)} ft`), 'Average start', undefined],
        ]}
        more={
          <More>
            <PuttingMore s={s} x={x} sixBands={shotBands} />
          </More>
        }
      >
        {asDetail && (
          <ShsCard title="Make rate by distance" meta={putts.some(b => b.bench != null) ? 'Line marks the Tour' : undefined}>
            {x.puttsError && <InlineNotice code="CH-5211" title="Putts past 20 feet didn’t load." body="The curve stops at 20 feet. Try again." onRetry={onRetry} />}
            <HBars tourKey={putts.some(b => b.bench != null)} rows={putts.map((b) => ({ label: b.label, value: b.rate, tour: b.bench, early: b.state === 'early', needs: b.state === 'none' ? PUTT_NEEDS : null }))} />
          </ShsCard>
        )}
        {!asDetail && <Panel
          title="Make rate by distance"
          wide
          {...noteOf(
            `Green dots are at or above the Tour, amber below it. A band shows from 10 putts and is graded against the Tour from 30.${shotBands ? ' Counts are putts logged with a distance. The Tour publishes five averages, one for each band past 3 feet.' : ''}`,
            'Amber dots are below the Tour. A band grades from 30 putts.',
          )}
        >
          {x.puttsError && <InlineNotice code="CH-5211" title="Putts past 20 feet didn’t load." body="The curve stops at 20 feet. Try again." onRetry={onRetry} />}
          <PuttBands bands={curve} compact={phone} />
        </Panel>}
        <Panel title="How putts miss" wide>
          {/* Four zeros and "100% low side" claimed a pattern that was never logged (F-54). */}
          {[s.puttMissLeftPct, s.puttMissRightPct, s.puttMissShortPct, s.puttMissLongPct].some((v) => v != null && v > 0) ? (
            <CupMiss
              m={{ left: s.puttMissLeftPct, right: s.puttMissRightPct, short: s.puttMissShortPct, long: s.puttMissLongPct, low: s.puttMissLowPct, high: s.puttMissHighPct }}
            />
          ) : (
            <EmptyState compact code="CH-5317" title="No missed-putt directions logged." />
          )}
        </Panel>
        <Panel title="Lag leave">
          {lag.length ? (
            <Compare unit=" ft" max={8} rows={lag.map(([b, v]) => ({ label: `From ${b.replace('_plus', '+').replace('_', '–')} ft`, value: v, sub: 'Left for the next putt' }))} />
          ) : (
            <EmptyState compact code="CH-5317" title="No long first putts logged." />
          )}
        </Panel>
        <Panel title="Make rate by break" note={brk.some((r) => r.value != null) ? 'Putts from 3 to 10 feet.' : undefined}>
          {brk.some((r) => r.value != null) ? (
            <Compare unit="%" max={100} rows={brk} />
          ) : (
            <EmptyState compact code="CH-5317" title="No putts from 3 to 10 feet have a break logged yet." />
          )}
        </Panel>
      </Sec>
    </div>
  );
}

/** CoachHelm's reads didn't load (CH-5215): said in place with Try again, which re-runs the page's read (F-0061). */
function ReadsFailedNotice() {
  const { refresh, refreshing } = useRefresh();
  return (
    <InlineNotice
      code="CH-5215"
      title="CoachHelm’s reads didn’t load"
      body={FAILURE_COPY.shown}
      onRetry={refresh}
      retrying={refreshing}
    />
  );
}
