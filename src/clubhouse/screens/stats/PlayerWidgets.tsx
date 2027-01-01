'use client';

import type { CSSProperties } from 'react';
import Link from 'next/link';
import { BookOpen, ChartColumn } from 'lucide-react';
import type { ChPlayerProfile } from '../../data/stats-player';
import { formatFixed, formatSigned, formatToPar } from '../../lib/format';
import { TERMS } from '../../lib/glossary';
import { plural } from '../../lib/plural';
import { rebuiltHref } from '../../shell/nav';
import { BrassSeat, Meter, StatFigure } from '../../ui/Brass';
import { NoData } from '../../ui/NoData';
import { ROUND_TYPE } from './detail';
import { beforeWords, byKind, byPar, chances, parScale, parSentence, partHistory, sgRoundFacts, startHere, teamWords, weakestSpot, type PartId, type RoundColumn } from './player-widgets';
import { sgLegRows } from './leg-rows';
import { sgReady, sgWait, strongestAndLeak, windowLabel } from './shs-figures';
import { ShsCard, ShsChevron, SummaryCard, type ShsIconName } from './SummaryCard';
import '../../styles/stats-player.css';

/*
 * The player overview's widgets (player-widgets.ts holds their figures). Each is a SummaryCard: one press opens the page that
 * carries the rest of it. Marks are drawing only; the same values are in the words beside them.
 */

const PART_NAME: Readonly<Record<PartId, { name: string; icon: ShsIconName }>> = {
  tee: { name: 'Off the tee', icon: 'tee' },
  approach: { name: 'Approach', icon: 'target' },
  short: { name: TERMS.shortGame.long, icon: 'chip' },
  putting: { name: 'Putting', icon: 'putt' },
};

/** One column a round, oldest first, from a shared zero; `mean` draws the window's own line across them. */
export function RoundColumns({ bars, max, mean }: { bars: readonly RoundColumn[]; max: number; mean: number | null }) {
  return (
    <span className="ch-shp-cols" aria-hidden="true">
      {bars.map((b) => (
        <i key={b.id} className={b.value == null ? 'is-none' : undefined} style={b.value == null ? undefined : { height: `${Math.max(4, Math.min(100, (b.value / max) * 100))}%` }} />
      ))}
      {mean != null && <em style={{ bottom: `${Math.min(100, (mean / max) * 100)}%` }} />}
    </span>
  );
}

const signedTop = (bars: readonly RoundColumn[]) => Math.max(0.5, ...bars.map((b) => Math.abs(b.value ?? 0)));

/** Columns either side of zero: strokes gained above the line, strokes lost below it. */
function SignedColumns({ bars, scale }: { bars: readonly RoundColumn[]; /** Shared by charts read against each other. */ scale?: number }) {
  const top = scale ?? signedTop(bars);
  return (
    <span className="ch-shp-signed" aria-hidden="true">
      {bars.map((b) => (
        <span key={b.id} className={b.value == null ? 'is-none' : undefined}>{b.value != null && <i className={b.value < 0 ? 'is-lost' : 'is-won'} style={{ height: `${Math.max(3, (Math.abs(b.value) / top) * 50)}%` }} />}</span>
      ))}
    </span>
  );
}

/** What the page leads with after the score: the one part of the game to work on first, and why. */
export function StartHereCard({ data, onOpen }: { data: ChPlayerProfile; onOpen: (id: PartId | 'sg') => void }) {
  const s = startHere(data);
  const coach = data.viewer === 'coach';
  if (!s) {
    const have = data.win.effSgRounds;
    return (
      <SummaryCard go="start" rank="lead" onOpen={() => onOpen('sg')} title="Start here" ariaLabel="Start here: not enough rounds with shots yet. Open strokes gained">
        <p className="ch-shp-start__part">Three rounds with shots</p>
        <p className="ch-shp-start__say">{sgReady(data) ? 'Strokes gained has no part to rank yet.' : sgWait(data)} Then this card names the part of {coach ? `${data.firstName}’s` : 'your'} game that costs the most strokes.</p>
        <span className="ch-shp-pips" aria-hidden="true">
          {[1, 2, 3].map((n) => (
            <i key={n} className={have >= n ? 'is-have' : undefined} />
          ))}
        </span>
      </SummaryCard>
    );
  }
  const { name, icon } = PART_NAME[s.part];
  const spot = weakestSpot(data, s.part);
  const leak = s.state === 'leak';
  const fig = formatFixed(Math.abs(s.value));
  const unit = s.value < 0 ? 'strokes lost a round' : 'strokes gained a round';
  const total = Math.round(Math.abs(s.total));
  return (
    <SummaryCard go="start" onOpen={() => onOpen(s.part)} rank="lead" icon={icon} seat="foil" title="Start here" meta={windowLabel(data.filter)} ariaLabel={`Start here: ${name}, ${fig} ${unit}. Open ${name}`}>
      <p className="ch-shp-start__part">{leak ? name : `Nothing is costing ${coach ? data.firstName : 'you'} strokes`}</p>
      <div className="ch-shp-start__fig">
        <b>{fig}</b>
        <span>
          {leak ? unit : `${unit}, ${name.toLowerCase()} the strongest`}
          {total >= 1 && <small>About {plural(total, 'stroke')} over {plural(s.rounds, 'round')}</small>}
        </span>
      </div>
      {s.lost.of >= 3 && (
        <>
          <SignedColumns bars={s.columns} />
          <p className="ch-shp-start__say">
            {name}{s.columns.length < data.rounds.length ? `, newest ${s.columns.length} rounds` : ', round by round'}. Lost strokes in {s.lost.n} of {s.lost.of}.{blankNote(s.columns)}
          </p>
        </>
      )}
      {spot && (
        <dl className="ch-shp-spot">
          <dt>{spot.where}</dt>
          <dd>
            <b>{spot.you}</b>
            {spot.tour && <span>Tour {spot.tour}</span>}
            <span>{spot.sample}</span>
          </dd>
        </dl>
      )}
      {(s.before || s.team != null || s.early) && (
        <p className="ch-shp-start__foot">
          {s.early && <span>An early read: some parts have few rounds.</span>}
          {s.before && <span>{beforeWords(s.before)}</span>}
          {s.team != null && <span>{teamWords(s.team)}</span>}
        </p>
      )}
    </SummaryCard>
  );
}

/** Says what a dot on the zero line is, when the chart draws one. */
const blankNote = (bars: readonly RoundColumn[]): string => (bars.some((b) => b.value == null) ? ' A dot is a round without shots.' : '');

/** Hole conversions, each with the holes behind it. */
export function ChancesCard({ data, onOpen }: { data: ChPlayerProfile; onOpen: () => void }) {
  const rows = chances(data);
  if (!rows) return null;
  return (
    <SummaryCard go="chances" onOpen={onOpen} title="Taking the chances" meta={plural(rows[1]!.of, 'hole')} ariaLabel={`Taking the chances: ${rows.map((r) => `${r.label} ${r.pct == null ? r.needs : `${r.pct}%`}`).join(', ')}. Open scoring`}>
      <ul className="ch-shp-chances">
        {rows.map((r) => (
          <li key={r.key}>
            <span className="l">{r.label}</span>
            <span className="v">{r.pct == null ? <NoData /> : <>{r.pct}<small>%</small></>}</span>
            <span className="ch-shp-meter" aria-hidden="true">
              <Meter value={r.pct} label={r.label} />
            </span>
            <span className="n">{r.needs ?? `${r.made} of ${r.of}`}</span>
          </li>
        ))}
      </ul>
    </SummaryCard>
  );
}

/** Par 3s, 4s and 5s on one axis: the dot is the player, the brass tick the Tour. */
export function ByParCard({ data, onOpen }: { data: ChPlayerProfile; onOpen: () => void }) {
  const rows = byPar(data);
  if (!rows) return null;
  const scale = parScale(rows);
  const tour = rows.some((r) => r.tour != null);
  const said = parSentence(rows);
  return (
    <SummaryCard go="bypar" onOpen={onOpen} title="By par" meta="Average to par a hole" ariaLabel={`By par: ${rows.map((r) => `par ${r.par}s ${formatSigned(r.toPar, 2)}${r.tour == null ? '' : `, Tour ${formatSigned(r.tour, 2)}`}`).join('; ')}. Open scoring`}>
      <ul className="ch-shp-par" style={{ '--ch-shp-zero': `${scale.at(0)}%` } as CSSProperties}>
        {rows.map((r) => (
          <li key={r.par}>
            <span className="l">
              Par {r.par}s<small>{plural(r.holes, 'hole')}</small>
            </span>
            <span className="ch-shp-axis" aria-hidden="true">
              {r.tour != null && <em style={{ left: `${scale.at(r.tour)}%` }} />}
              <i className={r.early ? 'is-early' : undefined} style={{ left: `${scale.at(r.toPar)}%` }} />
            </span>
            <span className="v">
              {formatSigned(r.toPar, 2)}
              {r.tour != null && <small>Tour {formatSigned(r.tour, 2)}</small>}
            </span>
          </li>
        ))}
        <li className="is-key" aria-hidden="true">
          <span className="l" />
          <span className="ch-shp-axis">
            <span>Par</span>
          </span>
          <span className="v" />
        </li>
      </ul>
      <p className="ch-shp-say">
        {said ?? 'Further left is better.'}
        {tour && <span className="ch-shp-key"> The brass line is the Tour.</span>}
      </p>
    </SummaryCard>
  );
}

/** The three holes that cost most, each on its own course. */
export function ToughestCard({ data, onOpen }: { data: ChPlayerProfile; onOpen: () => void }) {
  const t = data.extra.toughest;
  if (!t || !data.stats || data.statsError || data.extra.holesError || (t.holes.length === 0 && !t.belowFloor)) return null;
  const top = t.holes.slice(0, 3);
  const most = Math.max(0.1, ...top.map((h) => h.avgToPar));
  return (
    <SummaryCard go="toughest" onOpen={onOpen} title="Toughest holes" meta={top.length ? 'Average to par' : undefined} ariaLabel={`Toughest holes: ${top.length ? top.map((h) => `hole ${h.hole} at ${h.course} ${formatSigned(h.avgToPar)}`).join(', ') : 'none ranked yet'}. Open scoring`}>
      {top.length === 0 ? (
        <p className="ch-shp-say">A hole is ranked after {t.minPlays} plays on the same course. None has been played that often in this window.</p>
      ) : (
        <ol className="ch-shp-holes">
          {top.map((h) => (
            <li key={`${h.course}#${h.hole}`}>
              <b className="ch-shp-seat">{h.hole}</b>
              <span className="c">
                <span>{h.course}</span>
                <small>
                  Par {h.par}, {plural(h.plays, 'play')}
                  {h.doublePlus > 0 && `, ${h.doublePlus} double or worse`}
                </small>
              </span>
              <span className="ch-shp-meter" aria-hidden="true">
                <Meter value={h.avgToPar} max={most} label="To par" />
              </span>
              <span className="v">{formatSigned(h.avgToPar)}</span>
            </li>
          ))}
        </ol>
      )}
    </SummaryCard>
  );
}

/** Tournaments, qualifiers and practice against the window's own average. */
export function KindsCard({ data, onOpen }: { data: ChPlayerProfile; onOpen: () => void }) {
  const rows = byKind(data);
  if (!rows) return null;
  const scale = parScale(rows.map((r) => ({ toPar: r.off, tour: null })));
  return (
    <SummaryCard go="kinds" onOpen={onOpen} title="By kind of round" meta="Strokes per 18" ariaLabel={`By kind of round: ${rows.map((r) => `${ROUND_TYPE[r.type]} ${formatFixed(r.avg)}`).join(', ')}. Open scoring`}>
      <ul className="ch-shp-par ch-shp-kinds" style={{ '--ch-shp-zero': `${scale.at(0)}%` } as CSSProperties}>
        {rows.map((r) => (
          <li key={r.type}>
            <span className="l">
              {ROUND_TYPE[r.type]}
              <small>{plural(r.rounds, 'round')}</small>
            </span>
            <span className="ch-shp-axis" aria-hidden="true">
              <i style={{ left: `${scale.at(r.off)}%` }} />
            </span>
            <span className="v">
              {formatFixed(r.avg)}
              <small>{formatSigned(r.off)}</small>
            </span>
          </li>
        ))}
      </ul>
      <p className="ch-shp-say">The line is the {formatFixed(data.win.avg)} average. Further left is better.{data.practiceExcluded && rows.some((r) => r.type === 'practice') && ' Practice is not part of it.'}</p>
    </SummaryCard>
  );
}

/** The newest three rounds, each opening the round itself. The best score in the window wears the brass rim. */
export function NewestRounds({ data }: { data: ChPlayerProfile }) {
  const role = data.viewer === 'coach' ? 'coach' : 'player';
  const best = data.rounds.length > 1 ? Math.min(...data.rounds.filter((r) => r.holes === 18).map((r) => r.score)) : null;
  return (
    <ul className="ch-shp-rounds" data-ch-no-open="">
      {data.rounds.slice(0, 3).map((r) => {
        const href = rebuiltHref(`/golf/dashboard/rounds/${r.id}`, role);
        const top = r.holes === 18 && r.score === best;
        const row = (
          <>
            <b className={'ch-shp-seat' + (top ? ' is-best' : '')}>{r.score}</b>
            <span className="c">
              <span>{r.course}</span>
              <small>{[r.date, r.holes === 18 ? null : `${r.holes} holes`, r.type ? ROUND_TYPE[r.type] : null, top ? 'best score' : null].filter(Boolean).join(', ')}</small>
            </span>
            <span className="v">
              {formatToPar(r.toPar)}
              {r.sg != null && <small>{formatSigned(r.sg)} SG</small>}
            </span>
            {href ? <ShsChevron /> : <span />}
          </>
        );
        return <li key={r.id}>{href ? <Link data-ctl="CTL-P005-063" href={href} data-ch-press="">{row}</Link> : <div>{row}</div>}</li>;
      })}
    </ul>
  );
}

/** The strokes gained page: whether a part costs strokes every time out or only on a bad day. */
export function PartsByRound({ data }: { data: ChPlayerProfile }) {
  const parts = partHistory(data);
  if (!parts.length) return null;
  const scale = signedTop(parts.flatMap((p) => p.columns));
  const shown = parts[0]!.columns.length;
  const drawn = data.rounds.slice(0, shown).reverse();
  return (
    <ShsCard seat={ChartColumn} title="Each part, round by round" meta={shown < data.rounds.length ? `Newest ${shown}` : 'Oldest first'}>
      <ul className="ch-shp-parts">
        {parts.map((p) => (
          <li key={p.part}>
            <BrassSeat icon={PART_NAME[p.part].icon} size="28" />
            <span>
              <b>{PART_NAME[p.part].name}</b>
              <small className="ch-num">{p.lost.of ? `Lost strokes in ${p.lost.n} of ${p.lost.of}` : 'No rounds with shots'}</small>
            </span>
            <SignedColumns bars={p.columns} scale={scale} />
          </li>
        ))}
        <li className="is-key" aria-hidden="true">
          <span>{drawn[0]!.date}</span>
          <span>{drawn[drawn.length - 1]!.date}</span>
        </li>
      </ul>
      <p className="ch-shs-mini-cap">Above the line gains strokes on the Tour, below it loses them. All four share one scale, per 18 holes.{blankNote(parts.flatMap((p) => p.columns))}</p>
    </ShsCard>
  );
}

/** Beside the strokes gained figure: the two parts that make it, and where it stood before. */
export function SgFacts({ data }: { data: ChPlayerProfile }) {
  const rows = sgLegRows(data, false).filter((r) => !r.total);
  const said = strongestAndLeak(rows);
  const before = data.extra.sgCompare?.previous;
  const named = (label: string) => {
    const key = rows.find((r) => r.label === label)?.key;
    // A part still under its floor has no figure in the rows below, so its name carries the caveat the overview's card does.
    return (key === 'around' ? PART_NAME.short.name : label) + (said?.early ? ', early read' : '');
  };
  const top = rows.find((r) => r.label === said?.strongest);
  return (
    <>
      {top && <StatFigure label="Strongest" value={formatSigned(top.value ?? top.raw ?? null)} context={named(top.label)} />}
      {said?.leak && said.leak.label !== top?.label && <StatFigure label="Biggest leak" value={formatSigned(said.leak.value)} context={named(said.leak.label)} />}
      {before?.total != null ? (
        <StatFigure label="Window before" value={formatSigned(before.total)} context={`${plural(before.rounds, 'round')} with shots`} />
      ) : (
        <StatFigure label="Rounds with shots" value={data.win.sgRounds} context={`Of ${data.win.rounds} in this window`} />
      )}
    </>
  );
}

/** Under the strokes gained trend: its two ends, and how often a round beat the Tour line. */
export function SgRoundFacts({ data }: { data: ChPlayerProfile }) {
  const f = sgRoundFacts(data.rounds);
  if (!f) return null;
  const end = (r: typeof f.best) => `${r.label}${r.course ? `, ${r.course}` : ''}`;
  return (
    <div className="ch-shp-rfacts">
      <StatFigure label={<><i className="ch-br-pt ch-br-pt--key" aria-hidden="true" />Best round</>} value={formatSigned(f.best.value)} context={end(f.best)} />
      <StatFigure label="Toughest round" value={formatSigned(f.worst.value)} context={end(f.worst)} />
      <StatFigure label="Above zero" value={f.above} unit={`of ${f.of}`} context="Rounds that gained strokes" />
    </div>
  );
}

/** What the figures mean, in three parts. */
export function HowSgWorks() {
  return (
    <ShsCard seat={BookOpen} title="How strokes gained works">
      <dl className="ch-shp-how">
        <div>
          <dt>Zero is the baseline</dt>
          <dd>Zero is the expected score for the reference model.</dd>
        </div>
        <div>
          <dt>Above zero is better</dt>
          <dd>Positive values mean fewer strokes than expected.</dd>
        </div>
        <div>
          <dt>Measured from shots</dt>
          <dd>Shot-tracked rounds use the starting and finishing positions. Scorecard estimates have less detail.</dd>
        </div>
      </dl>
    </ShsCard>
  );
}
