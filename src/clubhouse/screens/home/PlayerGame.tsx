'use client';

import { Pencil } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import type { ChPlayerHome, ChPlayerLeg, ChScoringPoint } from '../../data/player-home';
import { Badge } from '../../ui/Badge';
import { HeroCount } from '../../ui/HeroCount';
import { EmptyState } from '../../ui/States';
import { Icon } from '../../ui/Icon';
import { RefreshNotice } from '../../ui/RefreshNotice';
import { Segmented } from '../../ui/Segmented';
import { changeTone, formatFixed, formatHcp, formatSigned, NO_DATA } from '../../lib/format';
import { NoData } from '../../ui/NoData';
import { changeSe, deltaTone, deltaWords, halvesChange, type DeltaTone } from '../../lib/stats-signal';
import { sgBaseline, type ChSgTour } from '../../lib/sg';
import { useChSessionState } from '../../lib/session-state';

type Span = 5 | 10 | 20;
const SPANS: Span[] = [5, 10, 20];


/**
 * The player's game on Home (Player - Home.html `DetailedStats`, and the phone's
 * Scoring and "Your game"): the scoring line for the last 5, 10 or 20
 * rounds against par and the player's own mean, four figures, one sentence,
 * then the four parts of the game against the Tour where a benchmark exists.
 */
export function PlayerGame({ data, phone = false, part, covered = false }: { data: ChPlayerHome; phone?: boolean; part?: 'scoring' | 'legs'; covered?: boolean }) {
  // `part`: desktop Home draws Scoring inside its one continuous surface and the parts of the game below it.
  // `covered`: the page's notice (CH-1209) carries the one Try again, so a failed read keeps only its notice's title.
  return (
    <>
      {part !== 'legs' && <Scoring data={data} phone={phone} covered={covered} />}
      {part !== 'scoring' && <Legs legs={data.legs} tour={data.tour} phone={phone} covered={covered} />}
    </>
  );
}

/** The par every round in the window was played to, or null when they differ (a par line would be wrong for some). */
/**
 * The average's change against the rounds before, after its window: a clear change is signed with its words ("−0.8 · Better than previous
 * 5"), one inside its standard error says only that (a signed figure beside "No clear change" read as a result; PL-HOME-02, CONS-20).
 */
export function averageChange(delta: number, tone: DeltaTone, previous: number): string {
  const words = deltaWords(delta, tone, `vs previous ${previous}`);
  return tone === '' ? words : `${formatSigned(delta)} · ${words}`;
}

function commonPar(points: ChScoringPoint[]): number | null {
  const pars = points.map((p) => p.par).filter((v): v is number => v != null);
  return pars.length > 0 && pars.length === points.length && pars.every((v) => v === pars[0]) ? pars[0]! : null;
}

function Scoring({ data, phone, covered }: { data: ChPlayerHome; phone: boolean; covered: boolean }) {
  // The span of rounds (Last 5, 10, 20) comes back when the player returns to Home (PAGE_PERFORMANCE.md rule 1).
  const [n, setN] = useChSessionState<Span>('home-span', 10);
  const all = data.scoring.points;
  const shown = all.slice(-n);
  const before = all.slice(-2 * n, -n);
  const mean = shown.length ? shown.reduce((a, p) => a + p.score, 0) / shown.length : null;
  const prevMean = before.length >= Math.min(n, 3) && before.length ? before.reduce((a, p) => a + p.score, 0) / before.length : null;
  const delta = mean != null && prevMean != null ? mean - prevMean : null;
  // Green or amber only when the change clears its standard error (stats visuals Q4): the two windows' scores, pooled spread under five.
  const deltaSignal = deltaTone(delta, delta == null ? null : changeSe(shown.map((p) => p.score), before.map((p) => p.score), 'score'), true);
  const withPar = shown.filter((p): p is ChScoringPoint & { par: number } => p.par != null);
  const under = withPar.filter((p) => p.score < p.par).length;
  // Each figure drawn against a real reference (owner, 2026-10-06: no bare numbers): the average against the previous
  // window's, strokes gained from zero, and one mark per round for under par. Decorative: the words carry it.
  const lo = Math.min(mean ?? 0, prevMean ?? mean ?? 0) - 1.5;
  const hi = Math.max(mean ?? 0, prevMean ?? mean ?? 0) + 1.5;
  const at = (v: number) => ((v - lo) / (hi - lo)) * 100;
  const sg = data.sgPerRound;
  const viz: Record<string, ReactNode> = {
    'Scoring avg':
      mean != null && prevMean != null ? (
        <span className="ch-ph-viz ch-ph-viz--avg" aria-hidden="true">
          <i className="is-was" style={{ left: `${at(prevMean)}%` }} />
          {/* The mark takes the row's own verdict (deltaSignal): toned only when the change clears its standard error, so
              equal or noisy averages draw a neutral mark beside "No clear change" (CONS-20). */}
          <i className={('is-now ' + deltaSignal).trim()} style={{ left: `${at(mean)}%` }} />
          <b style={{ left: `${Math.min(at(mean), at(prevMean))}%`, width: `${Math.abs(at(mean) - at(prevMean))}%` }} />
        </span>
      ) : null,
    'Strokes gained':
      sg != null ? (
        <span className="ch-ph-viz ch-ph-viz--sg" aria-hidden="true">
          <i className={changeTone(sg, false, 1)} style={sg >= 0 ? { left: '50%', width: `${Math.min(50, (sg / 3) * 50)}%` } : { right: '50%', width: `${Math.min(50, (-sg / 3) * 50)}%` }} />
        </span>
      ) : null,
    'Under par': withPar.length ? (
      <span className="ch-ph-viz ch-ph-viz--rounds" aria-hidden="true">
        {withPar.map((p, i) => (
          <i key={i} className={p.score < p.par ? 'is-under' : p.score === p.par ? 'is-even' : undefined} />
        ))}
      </span>
    ) : null,
  };
  const figs: Array<[string, string, string, string]> = [
    // Every figure names its window (prod audit 2026-11-15, PL-HOME-02): the average and under par are the rounds picked below, strokes gained
    // is always the last ten (figure-window.ts, QA-1; PL-HOME-01) and the handicap is the index. On the phone the picker in the card already
    // says "Last 10", so the average's change says only what differs from it, as coach Home's does (HOME-P-11): "Last 10 · −0.9 · Better than
    // previous 10" ran to three lines in the card's half-width cell (the presentation gate's cramped-text).
    ['Scoring avg', formatFixed(mean), delta == null ? `Last ${shown.length}` : phone ? averageChange(delta, deltaSignal, before.length) : `Last ${shown.length} · ${averageChange(delta, deltaSignal, before.length)}`, deltaSignal],
    ['Strokes gained', data.sgPerRound == null ? NO_DATA : formatSigned(data.sgPerRound), data.sgPerRound == null ? 'After three rounds' : `Last 10, per round ${sgBaseline(data.tour).vs}`, changeTone(data.sgPerRound, false)],
    ['Handicap', formatHcp(data.handicap), 'Index', ''],
    ['Under par', withPar.length ? `${under} of ${withPar.length}` : NO_DATA, withPar.length < shown.length ? `In last ${shown.length} with par recorded` : `In last ${shown.length}`, ''],
  ];
  const par = commonPar(shown);
  // The phone's card always offers all three windows, as the board's does; the desktop's only the ones with rounds to fill them.
  const options = (phone ? SPANS : SPANS.filter((k) => k === 5 || all.length > k / 2)).map((k) => ({ value: `${k}` as `${Span}`, label: `Last ${k}` }));
  const picker = (
    <Segmented<`${Span}`> redraws size={phone ? 'md' : 'sm'} label="Rounds shown" value={`${n}`} onChange={(v) => setN(Number(v) as Span)} options={options} />
  );
  const body = data.scoring.error ? (
    <RefreshNotice code="CH-2215" title="Your rounds didn’t load" body="Posted rounds are safe. Try again." covered={covered} />
  ) : shown.length < 2 ? (
    // A player whose rounds are all nines has posted (`hasRounds`): the line says what is missing, never "no rounds" (CH-2317).
    <EmptyState
      compact
      code={!shown.length && data.hasRounds ? 'CH-2317' : 'CH-2310'}
      title={shown.length ? 'One round so far.' : data.hasRounds ? 'No 18-hole rounds posted yet this season.' : 'No rounds posted yet this season.'}
      body="Your scoring line starts with your second 18-hole round."
    />
  ) : (
    <div className="ch-ph-game__top">
      <ScoreChart points={shown} phone={phone} />
      <dl className="ch-ph-figs">
        {figs.map(([k, v, m, t]) => (
          <div key={k}>
            <dt>{k}</dt>
            {/* The hero figures count to their value on Home's first view in a session (owner 2026-12-16, ui/HeroCount). */}
            <dd className={'ch-num ' + t}>
              <HeroCount value={v} screen="home" />
            </dd>
            {/* The drawing sits in the caption's dd (no text of its own), so each figure stays one dt and its value, caption dd pair. */}
            <dd className="ch-ph-figs__m ch-num">
              {viz[k]}
              {/* S10/S3 (owner decision 2 Dec): the measured-rounds read failed, so the figure's basis is unknown. */}
              {k === 'Strokes gained' && data.sgBasisUnknown && <Badge>SG basis unknown</Badge>}
              {m}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
  const note = !data.scoring.error && shown.length >= 5 && (
    <p className="ch-ph-note">
      <Icon icon={Pencil} size={14} />
      {scoringNote(shown)}
    </p>
  );

  // The phone (m-player-home.jsx `Scoring`): the title and its one-line meta sit above the card, which opens on the full-width window picker.
  if (phone) {
    return (
      <section className="ch-hm-sec ch-hm-sec--stat" aria-labelledby="ch-ph-scoring">
        <div className="ch-hm-sec__h">
          <h2 id="ch-ph-scoring">Scoring</h2>
          <span className="ch-hm-meta">{par != null ? `Gross · par ${par} · countable rounds` : 'Gross · countable rounds'}</span>
        </div>
        <div className="ch-ph-game is-phone">
          {!data.scoring.error && all.length >= 2 && picker}
          {body}
          {note}
        </div>
      </section>
    );
  }
  return (
    <section className="ch-ph-game" aria-labelledby="ch-ph-scoring">
      <div className="ch-ph-game__h">
        <div>
          <h2 id="ch-ph-scoring">Scoring</h2>
          <span>
            Gross · countable 18-hole rounds
            {shown.length >= 2 && !data.scoring.error ? ` · dashed line, your mean ${formatFixed(shown.reduce((a, p) => a + p.score, 0) / shown.length)}` : ''}
          </span>
        </div>
        {all.length > 5 && picker}
      </div>
      {body}
      {note}
    </section>
  );
}

/** "Eight of your last ten are 72 or better." The score four in five rounds meet, from the rounds shown. */
export function scoringNote(points: ChScoringPoint[]): string {
  const sorted = points.map((p) => p.score).sort((a, b) => a - b);
  const k = Math.ceil(sorted.length * 0.8);
  const bar = sorted[k - 1]!;
  const met = sorted.filter((s) => s <= bar).length;
  const words = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
  const say = (x: number) => words[x] ?? String(x);
  const first = say(met);
  // Every round shown meets it: "Ten of your last ten" reads as a count where it is a clean sweep.
  if (met === points.length) return `Your last ${say(met)} rounds were all ${bar} or better.`;
  return `${first[0]!.toUpperCase()}${first.slice(1)} of your last ${say(points.length)} are ${bar} or better.`;
}

/**
 * Which points carry a date under the chart: every `step`th, counted back from the newest, and never the same date
 * twice in a row (several rounds can share a day, and "Aug 2 Aug 2 Aug 2" says nothing). A run of one date is
 * labelled where it starts.
 */
export function axisLabelIndexes(labels: readonly string[], step: number): number[] {
  const every = Math.max(1, step);
  const out: number[] = [];
  if (!labels.length) return out;
  for (let i = (labels.length - 1) % every; i < labels.length; i += every) {
    const prev = out[out.length - 1];
    if (prev != null && labels[prev] === labels[i]) continue;
    out.push(i);
  }
  return out;
}

/** Whole-stroke ticks for the score axis, no more than `max` of them: every 1, 2, 5 or 10 strokes. */
export function scoreTicks(lo: number, hi: number, max: number): number[] {
  const from = Math.ceil(lo);
  const to = Math.floor(hi);
  const step = [1, 2, 5, 10].find((s) => Math.floor(to / s) - Math.ceil(from / s) + 1 <= max) ?? 10;
  const out: number[] = [];
  for (let v = Math.ceil(from / step) * step; v <= to; v += step) out.push(v);
  return out;
}

/**
 * Scores against par (hatched below it) and the player's own mean, the best round pinned. Lower scores sit higher. The one
 * scoring line on Home (SYS-04): coach Home draws the team's average on each round day with it, so `format` prints a value
 * (the team's are tenths), `pin` names the best point and `label` reads the whole chart; left out, the player's.
 */
export function ScoreChart({
  points,
  phone,
  format = String,
  pin = 'low',
  label,
  mean: meanAt,
  best: bestAt,
  dodge = false,
}: {
  points: ChScoringPoint[];
  phone: boolean;
  format?: (v: number) => string;
  pin?: string;
  label?: string;
  /** The dashed line's value when it is not the plotted points' own mean (the team's average rests on rounds, not days). */
  mean?: number;
  /** The pinned point's index when the best one is chosen by the caller (the team's best day skips one-round days); null pins none. */
  best?: number | null;
  /** Moves a value under its dot where the line runs down into that dot from both sides (the team's tenths are wide enough to sit on the line). */
  dodge?: boolean;
}) {
  const uid = useId().replace(/:/g, '');
  const W = phone ? 340 : 760;
  // Desktop draws taller so the line fills the space beside the four figures.
  const H = phone ? 196 : 340;
  const L = phone ? 24 : 34;
  const R = phone ? 34 : 20;
  const T = phone ? 24 : 44;
  const B = phone ? 26 : 30;
  const scores = points.map((p) => p.score);
  // The par line requires a known, identical par for every round; each known round is still marked against its own par.
  const par = commonPar(points);
  const lo = Math.min(...scores, par ?? Infinity, meanAt ?? Infinity) - 1;
  const hi = Math.max(...scores, par ?? -Infinity, meanAt ?? -Infinity) + 1;
  const x = (i: number) => L + (i * (W - L - R)) / Math.max(1, points.length - 1);
  const y = (v: number) => T + ((v - lo) / (hi - lo)) * (H - T - B);
  const mean = meanAt ?? scores.reduce((a, b) => a + b, 0) / scores.length;
  const pts = scores.map((v, i) => [x(i), y(v)] as const);
  let d = `M${pts[0]![0].toFixed(1)},${pts[0]![1].toFixed(1)}`;
  // Straight segments between rounds (one chart line, S2.4): a curve invents scores between the dots.
  for (let i = 1; i < pts.length; i++) {
    const [x1, y1] = pts[i]!;
    d += ` L${x1.toFixed(1)},${y1.toFixed(1)}`;
  }
  const bi = bestAt === undefined ? scores.lastIndexOf(Math.min(...scores)) : bestAt;
  const best = bi == null ? Math.min(...scores) : scores[bi]!;
  const last = points.length - 1;
  const labelled = points.length <= 10;
  const step = points.length <= 5 ? 1 : points.length <= 10 ? (phone ? 3 : 1) : phone ? 5 : 2;
  const ticks = scoreTicks(lo, hi, phone ? 6 : 8);
  // Under par against that round's own par, so a dot is green and a label red even where the par line is not drawn.
  const under = (i: number) => points[i]!.par != null && scores[i]! < points[i]!.par!;
  // Where the line comes down into a dot (no neighbour sits lower on screen and at least one sits higher), the value
  // above would sit on that line, so it goes below the dot.
  const below = (i: number) => {
    if (!dodge) return false;
    const n = [scores[i - 1], scores[i + 1]].filter((v): v is number => v != null);
    return n.some((v) => v < scores[i]!) && n.every((v) => v <= scores[i]!);
  };
  // Value labels (L-009): a label that would sit on the mean line, the par line or the plot's floor goes to the dot's other side;
  // one that still strikes a line, or lands on the label before it, is dropped (its dot and the line still say the number).
  const lines = [y(mean), ...(par != null ? [y(par)] : [])];
  const strikes = (ly: number) => lines.some((ly0) => Math.abs(ly - 4 - ly0) < 7);
  const placed: { x: number; y: number }[] = [];
  const valueAt = pts.map(([px, py], i) => {
    if (!labelled) return null;
    let ly = below(i) ? py + 18 : py - 10;
    if (strikes(ly)) ly = ly === py - 10 ? py + 18 : py - 10;
    if (strikes(ly) || ly > H - B - 2 || ly < T - 2) return null;
    const w = String(format(scores[i]!)).length * 6.6 + 4;
    if (placed.some((q) => Math.abs(q.x - px) < w && Math.abs(q.y - ly) < 12)) return null;
    placed.push({ x: px, y: ly });
    return ly;
  });
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="ch-ph-chart"
      role="img"
      aria-label={label ?? `Your scores over the last ${points.length} rounds, from ${scores[0]} to ${scores[last]}; your mean is ${formatFixed(mean)} and your best is ${best}.`}
    >
      <defs>
        <linearGradient id={`${uid}f`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" className="ch-ph-chart__fill0" />
          <stop offset="1" className="ch-ph-chart__fill1" />
        </linearGradient>
        <pattern id={`${uid}g`} width="6" height="6" patternUnits="userSpaceOnUse">
          <path d="M0,6 L6,0" className="ch-ph-chart__hatch" />
        </pattern>
      </defs>
      {par != null && <rect x={L} y={y(par)} width={W - L - R} height={Math.max(0, H - B - y(par))} fill={`url(#${uid}g)`} />}
      {ticks.map((v) => (
        <text key={v} x={L - 8} y={y(v) + 4} textAnchor="end" className="ch-ph-chart__ax">
          {v}
        </text>
      ))}
      {par != null && (
        <>
          <line x1={L} x2={W - R} y1={y(par)} y2={y(par)} className="ch-ph-chart__par" />
          <text x={phone ? W - R + 6 : W - R} y={phone ? y(par) + 4 : y(par) + 14} textAnchor={phone ? 'start' : 'end'} className="ch-ph-chart__ax">
            {phone ? 'Par' : `Par ${par}`}
          </text>
        </>
      )}
      <line x1={L} x2={W - R} y1={y(mean)} y2={y(mean)} className="ch-ph-chart__mean" />
      {/* Desktop names the mean in the caption, where it can't sit on a point's label. */}
      {phone && (
        <text x={W - R + 6} y={y(mean) + 4} className="ch-ph-chart__ann">
          Avg
        </text>
      )}
      <path d={`${d} L${x(last).toFixed(1)},${H - B} L${x(0).toFixed(1)},${H - B} Z`} fill={`url(#${uid}f)`} />
      <path d={d} className="ch-ph-chart__halo" />
      <path d={d} className="ch-ph-chart__line" />
      {pts.map(([px, py], i) => (
        <g key={points[i]!.id}>
          <circle cx={px} cy={py} r={i === last ? 5 : points.length > 10 ? 2.6 : 3.4} className={'ch-ph-chart__dot' + (under(i) ? ' is-under' : '')} />
          {labelled && valueAt[i] != null && (
            <text x={px} y={valueAt[i]!} textAnchor="middle" className={'ch-ph-chart__val' + (under(i) ? ' is-under' : '')}>
              {format(scores[i]!)}
            </text>
          )}
        </g>
      ))}
      {!phone && bi != null && (
        <g transform={`translate(${x(bi).toFixed(1)},${(y(best) - (labelled ? 14 : 4)).toFixed(1)})`} className="ch-ph-pinflag">
          <line y1="-6" y2="-34" />
          <path d="M0,-34 L16,-29 L0,-24 Z" />
          {/* Near the right edge the label reads to the left of the pole, inside the chart. */}
          <text x={x(bi) > W - 160 ? -6 : 20} y="-26" textAnchor={x(bi) > W - 160 ? 'end' : 'start'} className="ch-ph-chart__ann">
            {pin} · {format(best)}
          </text>
        </g>
      )}
      {axisLabelIndexes(
        points.map((p) => p.label),
        step,
      ).map((i) => (
        <text key={points[i]!.id} x={x(i)} y={H - 6} textAnchor={phone ? (i === 0 ? 'start' : i === last ? 'end' : 'middle') : 'middle'} className="ch-ph-chart__ax">
          {points[i]!.label}
        </text>
      ))}
    </svg>
  );
}

function Legs({ legs, tour, phone, covered }: { legs: ChPlayerHome['legs']; tour: ChSgTour; phone: boolean; covered: boolean }) {
  if (!legs) return null;
  const any = legs.rows.some((l) => l.value != null || l.needs);
  return (
    <section className={phone ? 'ch-hm-sec ch-hm-sec--stat ch-ph-legs-sec is-phone' : 'ch-ph-legs-sec'} aria-labelledby="ch-ph-legs">
      {phone ? (
        // The board's one-line meta beside the title. The stats and each part's strokes gained are the last 10 rounds (figure-window.ts, QA-1): the meta names the window (PL-HOME-03), each pill says so to a screen reader.
        <div className="ch-hm-sec__h">
          <h2 id="ch-ph-legs">Your game</h2>
          <span className="ch-hm-meta">Last 10 rounds · strokes gained {sgBaseline(tour).vs}</span>
        </div>
      ) : (
        <div className="ch-ph-game__h">
          <div>
            <h2 id="ch-ph-legs">Your game</h2>
            {/* The stats and each part's strokes gained are the last 10 rounds, against the Tour (PL-HOME-01); a stat with a Tour average draws it as a mark. */}
            <span>Last 10 rounds · strokes gained {sgBaseline(tour).vs}</span>
          </div>
        </div>
      )}
      {legs.cacheError && (
        <RefreshNotice code="CH-2216" title="Some of your figures didn’t load" body="Scores, greens and putts are right; scrambling is missing." covered={covered} />
      )}
      {/* Figures that did not load are not "nothing to break down": the notice above is the whole answer then (CH-2216). */}
      {!any ? (
        legs.cacheError ? null : (
          <EmptyState compact code="CH-2311" title="Nothing to break down yet." body="Fairways, greens, scrambling and putts fill in from rounds posted with those stats." />
        )
      ) : (
        <div className="ch-ph-legs">
          {legs.rows.map((g) => (
            <Leg key={g.key} g={g} tour={tour} />
          ))}
        </div>
      )}
    </section>
  );
}

function Leg({ g, tour }: { g: ChPlayerLeg; tour: ChSgTour }) {
  const fmt = (v: number) => (g.unit === '%' ? `${Math.round(v)}%` : v.toFixed(g.digits));
  return (
    <article className="ch-ph-leg" aria-labelledby={`ch-ph-leg-${g.key}`}>
      <div className="ch-ph-leg__h">
        <b id={`ch-ph-leg-${g.key}`}>{g.label}</b>
        {g.sg != null && (
          <span className={'ch-ph-leg__sg ch-num ' + (changeTone(g.sg, false) || 'is-flat')}>
            {formatSigned(g.sg)}
            <span className="ch-sr-only"> strokes gained a round, last 10 rounds</span>
          </span>
        )}
      </div>
      <div className="ch-ph-leg__v">
        <span className="ch-num">{g.value == null ? <NoData /> : fmt(g.value)}</span>
        <em>{g.needs ? `${g.stat} · ${g.needs}` : g.early ? `${g.stat} · ${g.early}` : g.stat}</em>
      </div>
      {/* The Tour's figure is the trend's reference line (one picture per column, the same in all four), so no second bar. */}
      <Spark data={g.trend} leg={g} benchMark={sgBaseline(tour).mark} format={fmt} />
      {g.note && <p className="ch-ph-leg__n ch-num">{g.note}</p>}
    </article>
  );
}

/**
 * How far one round can sit from the reference before its bar reaches the edge of the plot: the same for every player and every
 * card, so a bar's height means the same on all four columns and a putt or a fairway either way stays a short bar (the old spark
 * scaled to its own rounds, so noise read as drama). A round further out is drawn to the edge.
 */
export const LEG_REACH: Record<ChPlayerLeg['key'], number> = { tee: 10, approach: 10, short: 12, putting: 2.5 };

/**
 * A leg's last rounds as one bar each, oldest on the left, standing above the reference line when the round beat it and hanging
 * below when it didn't: the reference is the Tour's figure where the app has one, else the player's own average, and it is named
 * at the line's end. A round that beat it is solid green and one that missed is amber tint with a fine amber ring, so the gains and
 * the misses read at a glance and still read in grey (solid against hollow). Better is always up: fewer putts stand above the
 * line. The caption leads with the trend's verdict (green or amber only when the newer rounds clear the older ones' spread).
 */
function Spark({ data, leg, benchMark, format }: { data: number[]; leg: ChPlayerLeg; benchMark: string; format: (v: number) => string }) {
  if (data.length < 2) return null;
  const { lowerIsBetter, bench } = leg;
  const mean = data.reduce((a, b) => a + b, 0) / data.length;
  const ref = bench ?? mean;
  const reach = LEG_REACH[leg.key];
  // The newer half of the rounds against the older half, past its standard error (A1): never the first round against the last.
  const ch = halvesChange(data, null);
  const tone = ch ? deltaTone(ch.delta, ch.se, lowerIsBetter) : '';
  const word = tone === 'is-gain' ? 'Improving' : tone === 'is-loss' ? 'Slipping' : 'No clear change';
  const refName = bench != null ? benchMark : 'Your average';
  const refWords = bench != null ? `${benchMark} ${format(bench)}` : `your average ${format(mean)}`;
  const beat = data.filter((v) => (lowerIsBetter ? v < ref : v > ref)).length;
  const n = data.length;
  return (
    <figure className={'ch-ph-spark ' + tone}>
      <span className="ch-ph-spark__plot" aria-hidden="true">
        <span className={'ch-ph-spark__ref' + (bench != null ? ' is-bench' : '')} />
        {data.map((v, i) => {
          // Signed so that up is always better: a round fewer putts than the reference stands above the line.
          const lead = (lowerIsBetter ? ref - v : v - ref) / reach;
          const size = Math.max(0.14, Math.min(1, Math.abs(lead)));
          const up = lead > 0;
          return (
            <i
              key={i}
              className={'ch-ph-spark__bar' + (up ? ' is-beat' : ' is-miss')}
              style={{ left: `${((i + 0.5) / n) * 100}%`, height: `${size * 50}%`, [up ? 'bottom' : 'top']: '50%' }}
            />
          );
        })}
        <span className={'ch-ph-spark__refk' + (bench != null ? ' is-bench' : '')}>
          <span>{refName === 'Your average' ? 'Average' : refName}</span>
          <b className="ch-num">{format(ref)}</b>
        </span>
      </span>
      <figcaption>
        <span className="ch-sr-only">
          {leg.stat}, your last {n} rounds: {beat} of {n} better than {refWords}; latest {format(data[n - 1]!)}; {word.toLowerCase()}.
        </span>
        <span className="ch-ph-spark__word" aria-hidden="true">
          {word}
        </span>
        <span aria-hidden="true">
          {' · '}
          <b className="ch-ph-spark__count ch-num">
            {beat} of {n}
          </b>{' '}
          rounds beat {refWords}
        </span>
      </figcaption>
    </figure>
  );
}
