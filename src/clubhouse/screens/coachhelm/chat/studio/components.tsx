'use client';

import { useSampleSaid } from './sample-said';
import { ChevronRight } from 'lucide-react';
import { useId, type CSSProperties, type ReactNode } from 'react';
import { changeTone, formatFixed, toParWords } from '../../../../lib/format';
import { NoData } from '../../../../ui/NoData';
import { Nine, type ChNineHole } from '../../../../ui/Nine';
import { ScrollRegion } from '../../../../ui/ScrollRegion';
import { PlanCard } from '../../plan/PlanCard';
import { CardBody, isUnclear } from '../cards';
import { BriefBody, DocBody, HandoffBody } from '../cards/drafts';
import { dayParts, dayWords, plural } from '../cards/facts';
import { DataTable } from './table';
import { Icon } from '../../../../ui/Icon';
import { HoleStrip, MissPattern, SeasonCompare } from '../visual/blocks';
import { AskKey, OpenKey, type AskTarget } from './ask';
import { askAboutWords, statInWords } from './ask-words';
import { FEW_ATTEMPTS } from '../../../../lib/few-sample';
import { FewKey, HolePlan, RuledTrend, ValueBar, barAxis, dotAxis, legQuestion, onTheHole, trendReference } from './drawings';
import type { StudioEvent, StudioHole, StudioLeg, StudioMatrix, StudioMatrixCell, StudioProps, StudioRunSheet } from './types';
import type { MissPatternBlock } from '@/lib/coachhelm/v3/chat/visuals/composition';
import { useMissCompassGate } from './compass-gate';
import { useChClockText } from '../../../../lib/use-clock';
import { MissCompass } from './MissCompass';

/**
 * The studio's components, one per kind (registry.tsx), in the chat's approved look (LOOK.md, "A. The yardage book"):
 * each is a ruled section of the answer's leaf. A head names it (and, at its right, what its figures are measured in),
 * the thing itself is drawn under it, and nothing is boxed: no card in the card, no track behind a bar, no pill. A
 * figure is type, and its tone is its colour (gain green, loss amber). Figures arrive printed and a sample arrives in
 * words; nothing here computes one.
 *
 * No component has motion of its own. The entrance is the composition's (CoachComposition, MOTION.md); a row's only
 * response to a press is its dim.
 */

const targetOf = (kind: AskTarget['kind'], p: Pick<StudioProps, 'read' | 'onAsk'>): AskTarget => ({ kind, read: p.read, onAsk: p.onAsk });

/** A section's head: its name at the left and, at the right, the quiet words that say what its figures are. */
function Head({ title, aside }: { title: ReactNode; aside?: ReactNode }) {
  if (!title) return null;
  return (
    <p className="ch-aks-title">
      <span>{title}</span>
      {aside && <small className="ch-num">{aside}</small>}
    </p>
  );
}

/* ---------------------------------------------------------------- figure */

/**
 * One figure set large with its name on the figure's own baseline and its terms on the line under it, or several as ruled
 * rows (one figure is large; every other number is a row figure). Each is a key: "Ask about Jonah's putts per round, 31.8
 * over 4 rounds".
 */
export function Figure(p: StudioProps<'figure'>) {
  const t = targetOf('figure', p);
  const one = p.data.figures.length === 1;
  // The card's own source line opens with this same sample ("105 holes · Sep 1 to Sep 29"): it is said there, once.
  const said = useSampleSaid();
  // Several figures are a sheet of tiles, read across like a scorecard's totals: two a row on a phone, up to four on a
  // desk (the stylesheet decides by the column's width), each tile's arrow at its top corner.
  return (
    <div className="ch-aks ch-aks-fig" data-size={p.size} data-one={one ? '' : undefined} data-grid={one ? undefined : ''} data-count={p.data.figures.length}>
      <Head title={p.data.title} />
      <ul className="ch-aks-fig__list">
        {p.data.figures.map((f) => (
          <li key={f.key} className="ch-aks-row">
            <AskKey target={t} id={f.key} className="ch-aks-fig__cell" words={askAboutWords(`${f.said ?? f.label}, ${f.value}${f.sub ? ` ${f.saidSub ?? f.sub}` : ''}`)}>
              <b className="ch-aks-fig__value ch-num" data-tone={f.tone === 'plain' ? undefined : f.tone}>
                {f.value}
              </b>
              <span className="ch-aks-fig__label">{f.label}</span>
              {((f.sub && f.sub !== said) || f.verdict) && (
                <span className="ch-aks-fig__sub">
                  {f.sub !== said && f.sub}
                  {/* The tone is the figure's colour; its words are kept for a reader who does not see colour. */}
                  {f.verdict && <span className="ch-sr-only"> {f.verdict}</span>}
                </span>
              )}
              {!!f.refs?.length && <span className="ch-sr-only ch-aks-fig__vs">Compared with</span>}
              {f.refs?.map((r) => (
                <span key={r} className="ch-aks-fig__ref ch-num">
                  {r}
                </span>
              ))}
            </AskKey>
            {/* The one large figure stands alone, as the sheet sets it; the answer's sources open what it was read from. */}
            {!one && <OpenKey data-ctl="CTL-P013-119" href={f.href} label={`Open ${f.label}`} />}
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------------------------------------------------------------- ranking */

const RANK_TONE = { good: 'gain', best: 'gain', loss: 'loss', plain: undefined } as const;

/** The one sample every row shares ("8 rounds"), said once in the head; null when the rows differ, and each row says its own. */
export function sharedSample(ofs: ReadonlyArray<string | null | undefined>): string | null {
  const first = ofs[0];
  return ofs.length > 1 && first && ofs.every((o) => o === first) ? first : null;
}

/**
 * Players ranked on one measure: place, name, the figure in its tone, and a bar on one fitted axis (CAPABILITIES S.1: gain
 * right of zero and loss left for strokes gained, zero at the left edge for anything else). On a phone the bar drops under
 * the name (S.3). A sample every row shares is said once in the head. A row asks about that player on that measure; its
 * arrow opens their stats.
 */
export function RankingList(p: StudioProps<'ranking'>) {
  const t = targetOf('ranking', p);
  const { rows, label, highlight, hrefs } = p.data;
  const values = rows.map((r) => r.value);
  // A rate runs on its whole scale, 0 to 100%; a tight set of large figures (scoring averages) is dots on a fitted axis.
  const rate = rows.length > 0 && p.data.rate === true;
  const axis = barAxis(values, rate ? 100 : null);
  const dot = dotAxis(values, { signed: p.data.signed, rate });
  const said = useSampleSaid();
  const shared = sharedSample(rows.map((r) => r.of));
  return (
    <div className="ch-aks ch-aks-rank" data-size={p.size} data-bars="">
      <Head title={label} aside={shared && shared !== said ? `${shared} each` : undefined} />
      <ol className="ch-aks-rows" aria-label={label}>
        {rows.map((r) => {
          const { from, to } = axis.span(r.value);
          const tone = RANK_TONE[r.tone] ?? null;
          return (
            <li key={r.id} className="ch-aks-row" data-on={highlight === r.id ? '' : undefined}>
              <AskKey target={t} id={r.id} className="ch-aks-rank__row" words={askAboutWords(`${r.label}, ${statInWords(label)} ${r.display}${r.of ? `${r.of.startsWith('of ') ? '' : ','} ${r.of}` : ''}`)}>
                <span className="ch-aks-rank__n ch-num">{r.rank}</span>
                <span className="ch-aks-rank__who">{r.label}</span>
                {r.of && !shared && <small className="ch-aks-rank__of ch-num">{r.of}</small>}
                <b className="ch-aks-rank__val ch-num" data-tone={tone ?? undefined}>
                  {r.display}
                </b>
                {dot ? <ValueBar from={0} to={dot(r.value)} tone={tone} on={highlight === r.id} hollow={!!r.few} dot /> : <ValueBar from={from} to={to} zero={axis.zero > 0 ? axis.zero : null} tone={tone} on={highlight === r.id} hollow={!!r.few} />}
              </AskKey>
              <OpenKey data-ctl="CTL-P013-120" href={hrefs?.[r.id]} label={`Open ${r.label}’s stats`} />
            </li>
          );
        })}
      </ol>
      <FewKey found={rows.map((r) => r.few)} />
    </div>
  );
}

/* ---------------------------------------------------------------- comparison */

/** Players across the same measures, the best in each marked. A player's name asks about that player; a cell is read, not pressed (a grid of forty keys is not a control). */
export function Comparison(p: StudioProps<'comparison'>) {
  const t = targetOf('comparison', p);
  const { team, label, hrefs } = p.data;
  // In the compact size the players are always the rows: a phone reads down a list of names, never across twelve columns.
  const playersAsRows = p.size === 'compact' ? true : team.playersAsRows;
  // A measure is marked only when one player leads it: a tie, a measure with no better direction, or one player alone marks nothing,
  // and the legend claims no mark the table does not carry (R8: "The best in each measure" under a table with nothing marked).
  const marked = team.best.filter((id) => id != null && team.players.some((pl) => pl.id === id)).length;
  const legend = marked === 0 ? null : marked === team.metrics.length ? 'The best in each measure.' : 'The best in each measure one player leads.';
  const strokes = team.metrics.some((m) => m.strokes);
  const cell = (pi: number, mi: number) => {
    const c = team.cells[pi]?.[mi];
    const best = team.best[mi] === team.players[pi]?.id;
    return (
      <td key={`${pi}-${mi}`} className="ch-num" data-tone={c && c.tone !== 'plain' ? (c.tone === 'good' ? 'gain' : c.tone) : undefined} data-best={best ? '' : undefined} data-few={c?.few ? '' : undefined}>
        {best && <span className="ch-aks-cmp__dot" aria-hidden="true" />}
        {c?.display ?? <NoData />}
        {c?.few && c.count && <small className="ch-aks-cmp__n">{c.count}</small>}
        {best && <span className="ch-sr-only"> (best)</span>}
      </td>
    );
  };
  const who = (pi: number) => {
    const pl = team.players[pi]!;
    return (
      <span className="ch-aks-row">
        <AskKey target={t} id={pl.id} className="ch-aks-cmp__who" words={askAboutWords(`${pl.label} against the others on ${team.metrics.map((m) => statInWords(m.label)).join(', ')}`)}>
          <b>{pl.label}</b>
          {pl.sample && <small>{pl.sample}</small>}
        </AskKey>
        {/* The phone keeps every measure on screen instead of an arrow per row: the name still asks, and the full size carries the link. */}
        {p.size === 'full' && <OpenKey data-ctl="CTL-P013-121" href={hrefs?.[pl.id]} label={`Open ${pl.label}’s stats`} />}
      </span>
    );
  };
  return (
    <div className="ch-aks ch-aks-cmp" data-size={p.size}>
      <Head title={label} />
      <ScrollRegion label={`${label}, scrolls sideways`} className="ch-aks-cmp__wrap" fade={false}>
        <table className="ch-aks-cmp__table">
          {/* The head above already names the table; the caption only says its shape (it read "…rounds.: 7 players", W49). */}
          <caption className="ch-sr-only">{`${plural(team.players.length, 'player')} across ${plural(team.metrics.length, 'measure')}${marked === 0 ? '.' : marked === team.metrics.length ? '; the best in each is marked.' : '; the best is marked where one player leads.'}`}</caption>
          <thead>
            <tr>
              <th scope="col">{playersAsRows ? 'Player' : 'Measure'}</th>
              {playersAsRows ? team.metrics.map((m) => <th key={m.id} scope="col" title={m.label}>{p.size === 'compact' ? m.short : m.label}</th>) : team.players.map((_, pi) => <th key={pi} scope="col">{who(pi)}</th>)}
            </tr>
          </thead>
          <tbody>
            {playersAsRows
              ? team.players.map((pl, pi) => (
                  <tr key={pl.id}>
                    <th scope="row">{who(pi)}</th>
                    {team.metrics.map((_, mi) => cell(pi, mi))}
                  </tr>
                ))
              : team.metrics.map((m, mi) => (
                  <tr key={m.id}>
                    <th scope="row">{m.label}</th>
                    {team.players.map((_, pi) => cell(pi, mi))}
                  </tr>
                ))}
          </tbody>
        </table>
      </ScrollRegion>
      {(legend || strokes) && (
        <p className="ch-aks-foot">
          {legend && (
            <>
              <span className="ch-aks-cmp__dot" aria-hidden="true" /> {legend}
            </>
          )}
          {strokes && `${legend ? ' ' : ''}Strokes gained is against the baseline.`}
        </p>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- trend */

/** One measure round by round, ink on ruled paper with the first and the last round named (drawings.tsx), or this season against last on one scale. The whole trend asks; a round is read from the table kept for a screen reader. */
export function TrendFigure(p: StudioProps<'trend'>) {
  const t = targetOf('trend', p);
  if (p.data.form === 'seasons') {
    return (
      <div className="ch-aks ch-aks-trend" data-size={p.size}>
        <Head title={p.data.seasons.metric} />
        <SeasonCompare block={p.data.seasons} />
      </div>
    );
  }
  const { trend } = p.data;
  return (
    <div className="ch-aks ch-aks-trend" data-size={p.size}>
      <Head title={trend.title} aside={trendReference(trend)} />
      <RuledTrend block={trend} drawIn={p.drawIn} />
      {/* The drawing says its first and last figure itself; the key says what a press does, and the question it writes says the rest.
          Where nothing can be asked (the numbers opened beside a chat) the words would be a key that does nothing, so they are not there. */}
      {t.onAsk && (
        <AskKey target={t} id="trend" className="ch-aks-line" label={`Ask about this trend. ${trend.summary}`} words={askAboutWords(trend.said ?? trend.summary)}>
          Ask about this trend
        </AskKey>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- round */

const holeDiff = (h: StudioHole): number | null => (h.score != null && h.par != null ? h.score - h.par : (h.toPar ?? null));

/**
 * A round as the scorecard shows it: the two nines in the app's own scorecard table (circles under par, squares over),
 * then the holes that decided it as keys. A coach asks about the 7th, not about a cell, so the holes that cost or
 * gained the most are named and each one asks.
 */
export function Round(p: StudioProps<'round'>) {
  const t = targetOf('round', p);
  if ('strip' in p.data) {
    return (
      <div className="ch-aks ch-aks-round" data-size={p.size}>
        <Head title={p.data.title ?? 'Hole by hole'} aside="To par" />
        <HoleStrip block={p.data.strip} />
        <OpenLine data-ctl="CTL-P013-122" href={p.data.href} label="Open the round" />
      </div>
    );
  }
  const holes = [...p.data.holes].sort((a, b) => a.n - b.n);
  const nine = (from: number, to: number): ChNineHole[] => holes.filter((h) => h.n >= from && h.n <= to).map((h) => ({ n: h.n, par: h.par, score: h.score }));
  const told = holes.map((h) => ({ h, d: holeDiff(h) })).filter((x): x is { h: StudioHole; d: number } => x.d !== null && x.d !== 0);
  const cost = told.filter((x) => x.d > 0).sort((a, b) => b.d - a.d || a.h.n - b.h.n).slice(0, p.size === 'compact' ? 3 : 4);
  const made = told.filter((x) => x.d < 0).sort((a, b) => a.d - b.d || a.h.n - b.h.n).slice(0, p.size === 'compact' ? 3 : 4);
  const group = (title: string, list: typeof told, tone: 'gain' | 'loss') =>
    list.length > 0 && (
      <div className="ch-aks-round__group" data-tone={tone}>
        <p className="ch-aks-k">{title}</p>
        <ul>
          {list.map(({ h, d }) => (
            <li key={h.n}>
              <AskKey target={t} id={`hole:${h.n}`} className="ch-aks-round__hole" words={askAboutWords(`hole ${h.n}, ${toParWords(d, { short: true })}`)}>
                <b className="ch-num">{h.n}</b>
                <span>{toParWords(d, { short: true })}</span>
              </AskKey>
            </li>
          ))}
        </ul>
      </div>
    );
  return (
    <div className="ch-aks ch-aks-round" data-size={p.size}>
      <Head title={p.data.title} />
      <div className="ch-aks-round__nines">
        <Nine label="Out" holes={nine(1, 9)} caption="Holes 1 to 9: par and score" />
        <Nine label="In" holes={nine(10, 18)} caption="Holes 10 to 18: par and score" />
      </div>
      {group('Cost the most', cost, 'loss')}
      {group('Gained the most', made, 'gain')}
      <OpenLine data-ctl="CTL-P013-123" href={p.data.href} label="Open the round" />
    </div>
  );
}

/**
 * A way into a screen of the app: a ruled row with where it goes, its one line when there is one, and a chevron, the same
 * row the leaf's sources are. `data-ch-app-link` is the thread's hook (context/find-in-app.ts); the address is an in-app
 * path from the app map, never model text.
 */
function LinkRow({ href, label, purpose }: { href: string; label: string; purpose?: string | null }) {
  return (
    <a data-ctl="CTL-P013-124" className="ch-aks-link" href={href} data-ch-press="" data-ch-app-link="">
      <span className="ch-aks-link__tx">
        <b>{label}</b>
        {purpose && <small>{purpose}</small>}
      </span>
      <Icon icon={ChevronRight} size={16} />
    </a>
  );
}

/** The part's own way into the app, when it has one: the same row, at the part's foot. */
function OpenLine({ href, label }: { href: string | null | undefined; label: string }) {
  return href ? <LinkRow data-ctl="CTL-P013-125" href={href} label={label} /> : null;
}

/* ---------------------------------------------------------------- strokes gained */

/**
 * Strokes gained by part of the game. When the legs are the parts of one game (off the tee, approach, around the green,
 * putting), they are sounded off the hole drawn tee to green: plan and figures on one axis (drawings.tsx). Any other set
 * of legs (a total among them, two players' legs) is ruled rows, the figure in its tone. A part asks about itself.
 */
export function StrokesGained(p: StudioProps<'strokes_gained'>) {
  const t = targetOf('strokes_gained', p);
  const placed = onTheHole(p.data.legs);
  const title = p.data.title ?? (placed ? 'Tee to green' : 'Strokes gained');
  return (
    <div className="ch-aks ch-aks-sg" data-size={p.size} data-form={placed ? 'hole' : 'rows'}>
      <Head title={title} aside={/strokes gained/i.test(title) ? 'A round' : 'Strokes gained a round'} />
      {placed ? (
        <>
          <HolePlan placed={placed} target={t} baseline="Baseline" highlight={p.data.highlight ?? null} />
          <FewKey found={p.data.legs.map((l) => l.few)} />
        </>
      ) : (
        <SgRows legs={p.data.legs} target={t} highlight={p.data.highlight ?? null} />
      )}
      {p.data.takeaway && <p className="ch-aks-say">{p.data.takeaway}</p>}
    </div>
  );
}

const isTotal = (l: StudioLeg) => /\btotal\b/i.test(`${l.key} ${l.label}`);

/**
 * Legs that are not the four parts of one game, as ruled rows with a bar either side of one zero: gain right, loss left,
 * all on one scale. A total among them is the sum the others make, so it stands last, under a firmer rule, never as one
 * more part. A sample every leg shares is said once, under the rows.
 */
function SgRows({ legs, target, highlight }: { legs: readonly StudioLeg[]; target: AskTarget; highlight: string | null }) {
  const parts = legs.filter((l) => !isTotal(l));
  const totals = legs.filter(isTotal);
  const ordered = [...parts, ...totals];
  const axis = barAxis(ordered.map((l) => l.value));
  const shared = sharedSample(ordered.map((l) => l.sample));
  return (
    <>
      <ul className="ch-aks-rows" aria-label="Strokes gained by part of the game" data-bars="">
        {ordered.map((l) => {
          // The tone comes from the value as it prints (one decimal): a leg shown as 0.0 is neither a gain nor a loss (A2).
          const tone = TONE_OF[changeTone(l.value, false, 1)] ?? null;
          const { from, to } = axis.span(tone ? l.value : 0);
          return (
            <li key={l.key} className="ch-aks-row" data-total={isTotal(l) && parts.length > 0 ? '' : undefined} data-on={highlight === l.key ? '' : undefined}>
              <AskKey target={target} id={l.key} className="ch-aks-sg__row" words={legQuestion(l)}>
                <span className="ch-aks-sg__label">{l.label}</span>
                {l.sample && !shared && <small className="ch-aks-rank__of ch-num">{l.sample}</small>}
                <b className="ch-aks-sg__val ch-num" data-tone={tone ?? undefined}>
                  {l.display}
                </b>
                <ValueBar from={from} to={to} zero={axis.zero} tone={tone} on={highlight === l.key} hollow={!!l.few} />
              </AskKey>
            </li>
          );
        })}
      </ul>
      <FewKey found={ordered.map((l) => l.few)} />
      {shared && <p className="ch-aks-foot ch-num">Every part {shared}.</p>}
    </>
  );
}

/* ---------------------------------------------------------------- distance profile */

const BAND_TONE = { good: 'gain', loss: 'loss', neutral: undefined } as const;
const TONE_OF = { 'is-gain': 'gain', 'is-loss': 'loss', '': undefined } as const;

/**
 * Where the misses go. The Miss Compass where Ask's page turns it on (a coach's Ask) and the read kept the shots behind each
 * direction; otherwise the plain drawing, whatever the stored block holds (Studio Phase 1, compass-gate.tsx).
 */
function Misses({ block, size }: { block: MissPatternBlock; size: StudioProps['size'] }) {
  const gate = useMissCompassGate();
  const { shots } = block;
  if (gate.on && shots)
    return (
      <div className="ch-aks ch-aks-dist" data-size={size}>
        <Head title="Where the misses go" />
        <MissCompass block={block} shots={shots} compact={size === 'compact'} />
      </div>
    );
  return (
    <div className="ch-aks ch-aks-dist" data-size={size}>
      <Head title="Where the misses go" />
      <MissPattern block={block} />
    </div>
  );
}

const LIES = ['Fairway', 'Rough', 'Sand'] as const;

/** A table cell of the matrix: the figure large, its shots under it in words. Never toned: a handful of shots is not graded. */
function MatrixCell({ cell, empty, lie, ask }: { cell: StudioMatrixCell; empty: string; lie: string; ask?: { target: AskTarget; id: string; words: string; label: string } }) {
  const inside = (
    <>
      <b className="ch-num">{cell.value ?? <NoData label={empty} />}</b>
      {cell.sample ? <small className="ch-num">{cell.sample}</small> : null}
      {cell.bar != null ? <ValueBar from={0} to={Math.max(4, Math.round(cell.bar * 100))} /> : null}
    </>
  );
  return (
    <td className="ch-aks-mx__cell" data-lie={lie} data-few={cell.few || cell.value == null ? '' : undefined} style={cell.heat != null ? ({ '--ch-mx-heat': `${formatFixed(cell.few ? 2 + cell.heat * 10 : 3 + cell.heat * 40, 1)}%` } as CSSProperties) : undefined}>
      {/* A cell with a figure asks about the shots behind it ("Which shots were they?"); a cell with none has nothing to ask. */}
      {ask && cell.value != null ? (
        <AskKey target={ask.target} id={ask.id} className="ch-aks-mx__ask" words={ask.words} label={ask.label}>
          {inside}
        </AskKey>
      ) : (
        inside
      )}
    </td>
  );
}

/**
 * The Stats page's strokes-to-hole-out table as the semantic table it is: the start distance is each row's header, the lies and
 * the finish on green hits are its column headers, and every cell carries its shots in words. Under it, what it counts.
 */
function DistanceMatrix({ matrix, size, target }: { matrix: StudioMatrix; size: StudioProps['size']; target: AskTarget }) {
  // A tapped cell asks about its own shots: the band, the lie, the figure and the window it was read over, in the coach's words, so
  // the answer starts from the same cell and rounds (PR 09: "Ask this number"). The model reads them with get_distance_report and `cell`.
  const scope = matrix.scope ? `, ${matrix.scope}` : '';
  const askOf = (id: string, band: string, where: string, c: StudioMatrixCell, around: boolean): { target: AskTarget; id: string; words: string; label: string } => ({
    target,
    id,
    label: `${band} yards ${where}: ${c.value}${c.sample ? `, ${c.sample}` : ''}. Ask which shots.`,
    words: askAboutWords(`${around ? 'the chips and pitches' : 'the approach shots'} from ${band} yards ${where}, ${c.value}${c.sample ? ` over ${c.sample}` : ''}${scope}. Which shots were they?`),
  });
  const head = (finish: boolean) => (
    <tr>
      <th scope="col">Start</th>
      {LIES.map((l) => (
        <th key={l} scope="col" data-lie={l.toLowerCase()}>{l}</th>
      ))}
      {finish ? <th scope="col" data-lie="finish">Finish on green hits</th> : null}
    </tr>
  );
  return (
    <div className="ch-aks ch-aks-dist ch-aks-mx" data-size={size}>
      <Head title={matrix.title} aside={matrix.aside} />
      <ScrollRegion label={matrix.title}>
        <table className="ch-aks-mx__table ch-num">
          <caption className="ch-sr-only">{matrix.title}. {matrix.aside}.</caption>
          <thead>{head(true)}</thead>
          <tbody>
            {matrix.rows.map((r) => (
              <tr key={r.id}>
                <th scope="row" className="ch-aks-mx__row">
                  <span>{r.label}</span>
                  <small>yards</small>
                </th>
                {r.lies.map((c, i) => (
                  <MatrixCell key={LIES[i]} cell={c} empty="No shots" lie={LIES[i]!.toLowerCase()} ask={askOf(`cell:${r.id}:${LIES[i]!.toLowerCase()}`, r.label, `in the ${LIES[i]!.toLowerCase()}`, c, false)} />
                ))}
                {r.finish ? <MatrixCell cell={r.finish} empty="No finishes" lie="finish" ask={askOf(`cell:${r.id}:finish`, r.label, 'that finished on the green', r.finish, false)} /> : <td data-lie="finish" />}
              </tr>
            ))}
          </tbody>
          {matrix.short.length > 0 && (
            <tbody>
              <tr className="ch-aks-mx__group">
                <th scope="colgroup" colSpan={5}>Around the green, from a chip or pitch</th>
              </tr>
              {matrix.short.map((r) => (
                <tr key={r.id}>
                  <th scope="row" className="ch-aks-mx__row">
                    <span>{r.label}</span>
                    <small>yards</small>
                  </th>
                  {r.lies.map((c, i) => (
                    <MatrixCell key={LIES[i]} cell={c} empty="No shots" lie={LIES[i]!.toLowerCase()} ask={askOf(`cell:${r.id}:${LIES[i]!.toLowerCase()}`, r.label, `from the ${LIES[i]!.toLowerCase()}`, c, true)} />
                  ))}
                  <td data-lie="finish" />
                </tr>
              ))}
            </tbody>
          )}
        </table>
      </ScrollRegion>
      {!!matrix.changes?.length && (
        <div className="ch-aks-mx__was">
          <p>Against last season</p>
          <ul>
            {matrix.changes.map((c) => (
              <li key={c.id}>
                <span>
                  {c.where}
                  <small className="ch-num">{c.detail}</small>
                </span>
                <b className="ch-num">{c.change}</b>
              </li>
            ))}
          </ul>
        </div>
      )}
      {matrix.notes.length > 0 && (
        <ul className="ch-aks-mx__notes">
          {matrix.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Make rate or feet left by distance band, as ruled rows: the band, its attempts, the figure in its tone, and under it what it is set against, in words. Putts and misses keep their own drawings. Each band and each direction asks. */
export function DistanceProfile(p: StudioProps<'distance_profile'>) {
  const t = targetOf('distance_profile', p);
  if (p.data.form === 'putts') {
    const { buckets } = p.data.putts;
    return (
      <div className="ch-aks ch-aks-dist" data-size={p.size} data-bars="">
        <Head title="Make rate by distance" aside="Made" />
        <ul className="ch-aks-rows" aria-label="Make rate by distance">
          {buckets.map((b) => {
            const rate = b.rate == null ? null : `${Math.round(b.rate)}%`;
            // Too few putts to read a rate from: the bar is drawn hollow and the row says so (CAPABILITIES D6).
            const few = b.rate != null && b.attempts < FEW_ATTEMPTS;
            return (
              <li key={b.id} className="ch-aks-row">
                <AskKey target={t} id={b.id} className="ch-aks-dist__row" words={askAboutWords(`putts from ${b.label}${b.rate == null ? '' : `, ${rate}`}`)}>
                  <span className="ch-aks-dist__band">{b.label}</span>
                  <b className="ch-aks-dist__val ch-num">{rate ?? <NoData label="No putts" />}</b>
                  <small className="ch-aks-rank__of ch-num"> {b.attempts === 0 ? 'No putts' : plural(b.attempts, 'putt')}{few ? ', too few to read' : ''}</small>
                  {b.rate != null && <ValueBar from={0} to={Math.max(0, Math.min(100, b.rate))} hollow={few} />}
                  {/* The season's rate in words under the figure: it was a tick on a track, which had to be decoded. */}
                  {b.season_rate != null && (
                    <small className="ch-aks-dist__refs ch-num">
                      <span data-kind="season">Season {Math.round(b.season_rate)}%</span>
                    </small>
                  )}
                </AskKey>
              </li>
            );
          })}
        </ul>
      </div>
    );
  }
  if (p.data.form === 'misses') return <Misses block={p.data.misses} size={p.size} />;
  if (p.data.form === 'matrix') return <DistanceMatrix matrix={p.data.matrix} size={p.size} target={t} />;
  const { bands } = p.data;
  // Bars only where no row carries references: a band read against the level, the team and the Tour says them in words
  // under its figure instead (no tick to decode on a track), so it stays the ruled row it was.
  const bars = bands.rows.every((r) => !r.ticks?.length);
  return (
    <div className="ch-aks ch-aks-dist" data-size={p.size} data-bars={bars ? '' : undefined}>
      <Head title={bands.title} />
      <ul className="ch-aks-rows" aria-label={bands.title}>
        {bands.rows.map((r) => (
          <li key={r.label} className="ch-aks-row" data-on={r.highlight ? '' : undefined}>
            <AskKey
              target={t}
              id={r.label}
              className="ch-aks-dist__row"
              // With references, the row is one sentence for a screen reader: the figure, then each of them by name.
              label={r.ticks?.length ? `${r.label}: ${r.display}. ${r.ticks.map((k) => k.text).join('. ')}` : undefined}
              words={askAboutWords(`${statInWords(bands.title)}, ${r.label}, ${r.display}${r.of ? ` ${r.of}` : ''}`)}
            >
              <span className="ch-aks-dist__band">{r.label}</span>
              <b className="ch-aks-dist__val ch-num" data-tone={BAND_TONE[r.tone]}>
                {r.display}
              </b>
              {r.of && <small className="ch-aks-rank__of ch-num"> {r.of}</small>}
              {bars && <ValueBar from={Math.min(r.zero ?? 0, r.pct)} to={Math.max(r.zero ?? 0, r.pct)} zero={r.zero && r.zero > 0 ? r.zero : null} tone={BAND_TONE[r.tone] ?? null} on={!!r.highlight} hollow={!!r.few} />}
              {r.ticks?.length ? (
                // What the figure is set against, in words under it: the level, the team, the Tour. No tick to decode, no track to read it off.
                <small className="ch-aks-dist__refs ch-num">
                  {r.ticks.map((k) => (
                    <span key={k.kind} data-kind={k.kind}>
                      {k.short ?? k.text}
                    </span>
                  ))}
                </small>
              ) : null}
            </AskKey>
          </li>
        ))}
      </ul>
      <FewKey found={bands.rows.map((r) => r.few)} />
    </div>
  );
}

/* ---------------------------------------------------------------- schedule */

const EVENT_WORD: Record<StudioEvent['kind'], string> = { practice: 'Practice', qualifier: 'Qualifier', tournament: 'Tournament', travel: 'Travel', class: 'Class', other: 'Event' };

function repliesWords(r: NonNullable<StudioEvent['replies']>): string {
  const parts = [`${r.going} going`, r.maybe ? `${r.maybe} maybe` : null, r.out > 0 ? `${r.out} out` : null, r.waiting > 0 ? `${r.waiting} not replied` : null].filter(Boolean);
  return parts.join(', ');
}

/** Days with their events: the day set in the margin, each event a ruled row with what it is, its time, its place, the replies in and the class conflicts. An event asks about itself; its arrow opens it on the Calendar. */
export function Schedule(p: StudioProps<'schedule'>) {
  const t = targetOf('schedule', p);
  const clockText = useChClockText();
  return (
    <div className="ch-aks ch-aks-sched" data-size={p.size}>
      <Head title={p.data.title} />
      <ol className="ch-aks-sched__days">
        {p.data.days.map((d) => {
          const parts = dayParts(d.date);
          return (
            <li key={d.date} className="ch-aks-sched__day">
              <span className="ch-aks-sched__date" aria-hidden="true">
                <small>{parts?.weekday}</small>
                <b className="ch-num">{parts?.day}</b>
                <small>{parts?.month}</small>
              </span>
              <ul aria-label={dayWords(d.date, true)}>
                {d.events.length === 0 && <li className="ch-aks-none">Nothing on the calendar.</li>}
                {d.events.map((e) => (
                  <li key={e.id} className="ch-aks-row">
                    <AskKey target={t} id={e.id} className="ch-aks-sched__event" words={askAboutWords(`${e.title}, ${dayWords(d.date)}${e.time ? `, ${clockText(e.time)}` : ''}`)}>
                      <b>{e.title}</b>
                      <small className="ch-num">{[e.kindLabel ?? EVENT_WORD[e.kind], e.time ? clockText(e.time) : 'All day', e.place].filter(Boolean).join('\u00a0· ')}</small>
                      {e.replies && <small className="ch-num">{repliesWords(e.replies)}</small>}
                      {!!e.conflicts && (
                        <small className="ch-aks-sched__clash">
                          {plural(e.conflicts, 'player has', 'players have')} a class then
                        </small>
                      )}
                    </AskKey>
                    <OpenKey data-ctl="CTL-P013-126" href={e.href} label={`Open ${e.title} on the Calendar`} />
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ol>
      <OpenLine data-ctl="CTL-P013-127" href={p.data.href} label="Open the Calendar" />
    </div>
  );
}

/* ---------------------------------------------------------------- qualifier board */

/** A qualifier's board: place, player, each round, the total against par, and the cut drawn between the last seat and the first player outside it. A row asks about that player's qualifier. */
export function QualifierBoard(p: StudioProps<'qualifier_board'>) {
  const t = targetOf('qualifier_board', p);
  const { rows, cut, roundLabels, title, status } = p.data;
  // The phone keeps the place, the name and the total: the rounds are one tap away on the board itself.
  const rounds = p.size === 'compact' ? [] : roundLabels;
  return (
    <div className="ch-aks ch-aks-board" data-size={p.size}>
      <Head title={title} aside={status} />
      <ol className="ch-aks-board__rows" data-open={rows.some((r) => r.href) ? '' : undefined} style={{ '--ch-aks-cols': ['20px', 'minmax(0, 1fr)', ...rounds.map(() => '52px'), '44px', '52px'].join(' ') } as CSSProperties} aria-label={`${title}: ${plural(rows.length, 'player')}${cut ? `, ${plural(cut, 'seat')}` : ''}`}>
        <li className="ch-aks-board__head" aria-hidden="true">
          <span />
          <span>Player</span>
          {rounds.map((r) => (
            <span key={r} className="is-num">
              {r}
            </span>
          ))}
          <span className="is-num">Total</span>
          <span className="is-num">To par</span>
        </li>
        {rows.map((r, i) => (
          <li key={r.id} className="ch-aks-row" data-in={cut != null && i < cut ? '' : undefined} data-cut={cut != null && i === cut - 1 && i < rows.length - 1 ? '' : undefined}>
            {/* Named by its face, left to right, with the words a listener needs added unseen inside the cells (SWP-02, WCAG
                2.5.3): "Place 1 Eli Brandt 69 70 139 −5 to par. Ask about it." The spaces between cells are not drawn in a grid. */}
            <AskKey target={t} id={r.id} className="ch-aks-board__row" words={askAboutWords(`${r.name} in ${title}${r.toPar == null ? '' : `, ${r.toPar === 'E' ? 'level par' : r.toPar}`}`)}>
              <span className="ch-aks-rank__n ch-num">
                <span className="ch-sr-only">Place</span> {i + 1}
              </span>{' '}
              <b className="ch-aks-board__name">{r.name}</b>{' '}
              {rounds.map((label, ri) => (
                <span key={label} className="is-num ch-num">
                  {r.rounds[ri] || <NoData label="Not played" />}{' '}
                </span>
              ))}
              <span className="is-num ch-num">{r.total ?? <NoData />}</span>{' '}
              <b className="is-num ch-num" data-tone={r.toPar == null || r.toPar === 'E' ? undefined : /^[+]/.test(r.toPar) ? 'loss' : 'gain'}>
                {r.toPar ?? <NoData />}
                {r.toPar != null && (
                  <>
                    {' '}
                    <span className="ch-sr-only">{r.toPar === 'E' ? 'level par' : 'to par'}</span>
                  </>
                )}{' '}
                <span className="ch-sr-only">. Ask about it.</span>
              </b>
            </AskKey>
            <OpenKey data-ctl="CTL-P013-128" href={r.href} label={`Open ${r.name}’s rounds`} />
            {cut != null && i === cut - 1 && i < rows.length - 1 && (
              <span className="ch-aks-board__cut" role="separator" aria-label={`The cut: ${plural(cut, 'seat')}`}>
                <span>The cut · {plural(cut, 'seat')}</span>
              </span>
            )}
          </li>
        ))}
      </ol>
      <OpenLine data-ctl="CTL-P013-129" href={p.data.href} label="Open the board" />
    </div>
  );
}

/* ---------------------------------------------------------------- the forms other files already draw */

/** A saved plan, read only: when each block starts, what it is and who has it. A block asks about itself; the whole plan opens in the builder. */
function RunSheet({ sheet, size, target }: { sheet: StudioRunSheet; size: StudioProps['size']; target: AskTarget }) {
  return (
    <div className="ch-aks" data-size={size}>
      <Head title={sheet.title} aside={sheet.status} />
      <ol className="ch-aks-rows" aria-label="Blocks">
        {sheet.blocks.map((b) => (
          <li key={b.id} className="ch-aks-row">
            <AskKey target={target} id={b.id} className="ch-aks-run__block" words={askAboutWords(`${b.title}${b.starts ? ` at ${b.starts}` : ''}, ${plural(b.minutes, 'minute')}, in ${sheet.title}`)}>
              <small className="ch-num">{b.starts ?? b.id}</small>
              <span>
                <b>{b.title}</b>
                {b.detail && <small>{b.detail}</small>}
              </span>
              <small className="ch-num">{b.minutes} min</small>
            </AskKey>
          </li>
        ))}
      </ol>
      <OpenLine data-ctl="CTL-P013-347" href={sheet.href} label="Open the plan" />
    </div>
  );
}

export function PracticePlan(p: StudioProps<'practice_plan'>) {
  if (p.data.form === 'saved') return <RunSheet sheet={p.data.sheet} size={p.size} target={targetOf('practice_plan', p)} />;
  return p.data.form === 'plan' ? <PlanCard plan={p.data.plan} onSend={(text) => p.onAsk?.({ kind: 'practice_plan', read: p.read, key: 'plan', words: text })} /> : <BriefBody brief={p.data.brief} density={p.size} />;
}

export function Document(p: StudioProps<'document'>) {
  return p.data.form === 'document' ? <DocBody doc={p.data.doc} density={p.size} /> : <HandoffBody handoff={p.data.handoff} roster={p.roster} density={p.size} />;
}

export function AppLink(p: StudioProps<'app_link'>) {
  const { link } = p.data;
  return (
    <div className="ch-aks ch-aks-applink" data-size={p.size}>
      <LinkRow data-ctl="CTL-P013-130" href={link.href} label={link.label} purpose={link.purpose} />
    </div>
  );
}

const CLAIM_WORD = { measured: 'Measured', association: 'Pattern', hypothesis: 'Hypothesis' } as const;

/** One sentence about a visual (said as what it is: measured, a pattern, or a guess), or a note the coach asked to keep: words on the paper, never a chip. */
export function Note(p: StudioProps<'note'>) {
  if (p.data.form === 'kept') {
    // A record of what was kept or taken back, as a sentence. The key that removes a note is the thread's own chip.
    const saved = p.data.note.op === 'saved';
    return (
      <p className="ch-aks ch-aks-note" data-op={p.data.note.op} data-size={p.size} role="status">
        <b>{saved ? 'Noted' : 'Removed'}</b> {p.data.note.text}
        {saved && <small>Only you. Players never see notes.</small>}
      </p>
    );
  }
  return (
    <p className="ch-aks ch-aks-note" data-claim={p.data.claim} data-size={p.size}>
      <b>{CLAIM_WORD[p.data.claim]}</b> {p.data.text}
    </p>
  );
}

/** What CoachHelm has on record, each a sentence that can be asked about: what it is about, then what is kept. Never a label and value grid. */
export function OnRecord(p: StudioProps<'on_record'>) {
  const t = targetOf('on_record', p);
  return (
    <div className="ch-aks ch-aks-record" data-size={p.size}>
      <Head title={p.data.title} />
      <ul className="ch-aks-rows">
        {p.data.rows.map((r) => (
          <li key={r.label} className="ch-aks-row">
            <AskKey target={t} id={r.label} className="ch-aks-record__row" words={askAboutWords(`${r.label}, ${r.value}`)}>
              <b>{r.label}</b>
              {r.value}
            </AskKey>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * What a task will do, and then what it did: one body, in the tense of the block's own state. With a receipt it is the preview the
 * coach confirmed in its saved (or held, partial, undone, failed) tense, not a second object; without one it is the proposal in its
 * phase. The frame, the keys and the ring are the shell's (parts/TaskCard.tsx); this is the body it mounts.
 */
export function Action(p: StudioProps<'action'>) {
  const receipt = p.data.receipt ?? null;
  const phase = !receipt
    ? (p.data.phase ?? 'proposed')
    : receipt.status === 'completed' ? 'saved' : receipt.status === 'partial' ? 'partial' : receipt.status === 'held' ? 'held' : receipt.status === 'cancelled' ? 'undone' : isUnclear(receipt) ? 'unclear' : 'failed';
  return <CardBody tool={p.data.tool} proposal={p.data.proposal} receipt={receipt} phase={phase} density={p.size} roster={p.roster} team={p.team} />;
}

/** Rows and columns with a caption that names the source: the fallback, always available. */
export function Table(p: StudioProps<'table'>) {
  const titleId = useId();
  const { table } = p.data;
  const title = p.data.title?.trim() || table.caption;
  return (
    <div className="ch-aks ch-aks-table" data-size={p.size}>
      <p className="ch-aks-title" id={titleId}>
        <span>{title}</span>
      </p>
      {/* A head that already says the caption names the table; a different one leaves the caption to a screen reader. A
          table with no rows says so in a sentence, rather than standing as a row of headings over nothing. */}
      {table.rows.length === 0 ? <p className="ch-aks-none">Nothing to list here yet.</p> : <DataTable table={table} labelledBy={title === table.caption.trim() ? titleId : undefined} />}
    </div>
  );
}
