'use client';

import { useSampleSaid } from './sample-said';
import type { ReactNode } from 'react';
import { formatValue } from '../../../../data/coachhelm-chat-thread';
import { ChartTable } from '../../../../ui/charts/ChartTable';
import { linePath, lineY } from '../../../../ui/charts/Line';
import { useChartWidth } from '../../../../ui/charts/use-chart-width';
import { AskKey, OpenKey, type AskTarget } from './ask';
import { askAboutWords } from './ask-words';
import type { ChartLayout, ChartLine, ChartPanel, ChartRow } from './chart-layout';
import { FewKey, ruledSpan } from './drawings';
import type { StudioProps } from './types';

/**
 * A chart the model designed for this question (chart-layout.ts): small panels, rows of bars or dots, or lines over rounds
 * and bands, in the yardage book's look (LOOK.md, direction A). Ink on paper: what the answer is about is set in the primary
 * ink and everything else is quiet; gain and loss are the only colours. A reference the reads carried is one dashed rule,
 * named where it is drawn. A note the model pinned to a row is printed under that row; on a line it is a numbered mark at
 * its round, read in the list under the plot. Every value is printed beside its mark, and every row is a key that asks
 * about it. Nothing here computes a figure.
 */

const SHAPES = ['dot', 'ring', 'square', 'diamond'] as const;

/** One value's place on its panel's scale, as a percent of the lane. */
const at = (domain: [number, number], v: number) => Math.max(0, Math.min(100, ((v - domain[0]) / (domain[1] - domain[0] || 1)) * 100));
const pct = (n: number) => `${Math.round(n * 10) / 10}%`;

type ShapeName = (typeof SHAPES)[number];

/** A shape's outline, centred on 0,0, `r` from its centre to its edge. */
function outline(shape: ShapeName, r: number, className: string) {
  if (shape === 'dot' || shape === 'ring') return <circle className={className} r={r} />;
  return <rect className={className} x={-r} y={-r} width={2 * r} height={2 * r} rx={2} transform={shape === 'diamond' ? 'rotate(45) scale(0.85)' : undefined} />;
}

/**
 * A series' mark in SVG, so its colour is the mark's own fill and stroke and never a filled or ringed box: the shape, on a
 * ring of paper where it sits over a rule or another mark (`halo`), and ringed in ink `gap` past its edge when it is the
 * one the answer is about.
 */
function Glyph({ shape, r, halo, lit, gap = 2 }: { shape: ShapeName; r: number; halo: boolean; lit: boolean; gap?: number }) {
  const hollow = shape === 'ring' || shape === 'diamond';
  return (
    <>
      {lit ? outline(shape, r + gap + 0.75, 'ch-aks-gc__ring') : halo && outline(shape, r + 2, 'ch-aks-gc__halo')}
      {outline(shape, hollow ? r - 1 : r, hollow ? 'ch-aks-gc__glyph is-hollow' : 'ch-aks-gc__glyph')}
    </>
  );
}

function Shape({ i, on }: { i: number; on: boolean }) {
  const box = on ? 18 : 12;
  return (
    <svg className="ch-aks-gc__shape" width={box} height={box} viewBox={`${-box / 2} ${-box / 2} ${box} ${box}`} data-s={i % 4} aria-hidden="true" focusable="false">
      <Glyph shape={SHAPES[i % SHAPES.length]!} r={6} halo={false} lit={on} gap={1.5} />
    </svg>
  );
}

/** A rule or a span across the lane, as paint: WebKit renders a thin dashed border as a single speck. */
const Rule = ({ className, left }: { className: string; left: number }) => (
  <svg className={className} width="2" height="24" style={{ left: pct(left) }}>
    <line x1="1" x2="1" y1="0" y2="24" />
  </svg>
);

/** One row: its name and value(s) on a line, the lane under it, then the note pinned to it. */
function Row({ row, panel, mark, groups, quiet, lit, shared, target, askUnit }: { row: ChartRow; panel: ChartPanel; mark: ChartLayout['mark']; groups: ChartLayout['groups']; quiet: boolean; lit: readonly string[]; /** The sample every row shares, said once in the head. */ shared: string | null; target: AskTarget; askUnit: string }) {
  const dim = (key: string) => (lit.length > 0 && !lit.includes(key) ? '' : undefined);
  const zero = panel.zero === null ? null : at(panel.domain, panel.zero);
  const ref = panel.reference ? at(panel.domain, panel.reference.value) : null;
  const gi = (key: string) => Math.max(0, groups.findIndex((g) => g.key === key));
  // The question names stats as a coach says them; what the row shows and reads out is unchanged (RD-007 fix 2).
  const asked = row.values.map((v) => `${v.key === row.key ? '' : `${v.said ?? v.label} `}${v.display}${v.sample ? ` from ${v.sample}` : ''}`).join(', ');
  const dots = mark === 'dot' || mark === 'line';
  const spread = dots && row.values.length > 1 ? [Math.min(...row.values.map((v) => at(panel.domain, v.value))), Math.max(...row.values.map((v) => at(panel.domain, v.value)))] : null;
  return (
    <li className="ch-aks-gc__row" data-open={row.href ? '' : undefined} data-on={row.on ? '' : undefined} data-quiet={quiet && !row.on ? '' : undefined}>
      <AskKey target={target} id={row.key} className="ch-aks-gc__key" words={askAboutWords(`${row.said ?? row.label}, ${[askUnit, asked].filter(Boolean).join(' ')}`)}>
        <span className="ch-aks-gc__label">
          <span>{row.label}</span>
          {(!shared || row.values[0]!.few) && row.values.length === 1 && row.values[0]!.sample && <small className="ch-num">{row.values[0]!.sample}</small>}
        </span>
        <span className="ch-aks-gc__vals ch-num">
          {row.values.map((v) => (
            <b key={v.key} data-tone={v.tone === 'plain' ? undefined : v.tone} data-dim={dim(v.key)}>
              {groups.length > 1 && <Shape i={gi(v.key)} on={lit.includes(v.key)} />}
              {v.display}
              {v.few && row.values.length > 1 && v.sample && <small> {v.sample}</small>}
            </b>
          ))}
        </span>
        <span className="ch-aks-gc__lane" aria-hidden="true">
          {zero !== null && zero > 0 && zero < 100 && <Rule className="ch-aks-gc__zero" left={zero} />}
          {ref !== null && <Rule className="ch-aks-gc__ref" left={ref} />}
          {spread && (
            <svg className="ch-aks-gc__span" height="2" preserveAspectRatio="none" style={{ left: pct(spread[0]!), width: pct(spread[1]! - spread[0]!) }}>
              <rect width="100%" height="100%" />
            </svg>
          )}
          {row.values.map((v) => {
            const p = at(panel.domain, v.value);
            // Several series a row: the shape says whose it is, so it is drawn in ink, never in gain or loss.
            if (dots) {
              const isLit = lit.includes(v.key);
              return (
                <svg key={v.key} className="ch-aks-gc__dot" data-few={v.few ? '' : undefined} width="24" height="24" viewBox="-12 -12 24 24" data-dim={dim(v.key)} data-lit={isLit ? '' : undefined} data-s={groups.length > 1 ? gi(v.key) % 4 : undefined} data-tone={v.tone === 'plain' || groups.length > 1 ? undefined : v.tone} style={{ left: pct(p) }}>
                  <Glyph shape={SHAPES[gi(v.key) % SHAPES.length]!} r={isLit ? 8 : 6} halo lit={isLit} />
                </svg>
              );
            }
            const z = zero ?? 0;
            return (
              <svg key={v.key} className="ch-aks-gc__bar" data-few={v.few ? '' : undefined} preserveAspectRatio="none" data-dim={dim(v.key)} data-tone={v.tone === 'plain' ? undefined : v.tone} data-grow={p >= z ? 'left' : 'right'} data-g={row.values.length > 1 ? Math.min(1, gi(v.key)) : undefined} data-s={row.values.length > 1 ? gi(v.key) % 4 : undefined} style={{ left: pct(Math.min(z, p)), width: pct(Math.max(0.6, Math.abs(p - z))) }}>
                <rect width="100%" height="100%" />
              </svg>
            );
          })}
        </span>
      </AskKey>
      {row.href && <OpenKey data-ctl="CTL-P013-309" href={row.href} label={`Open ${row.label}’s stats`} />}
      {row.note && <p className="ch-aks-gc__note">{row.note}</p>}
    </li>
  );
}

/* ---------------------------------------------------------------- lines */

const PLOT_H = 112;
const TOP = 14;
const LEFT = 38;

/** Lines over rounds or bands on ruled paper: one ink line set strong per highlight, the rest quiet, each named at its end. */
function Lines({ panel, quiet, drawIn }: { panel: ChartPanel; quiet: boolean; drawIn: boolean }) {
  const [box, W] = useChartWidth(318, { min: 240, max: 720 });
  const lines = panel.lines!;
  const named = lines.length > 1;
  // Room at the right for each line's name and last figure, at about the caption's width a character.
  const endChars = Math.max(...lines.map((l) => `${l.label} ${l.points[l.points.length - 1]!.display}`.length));
  const right = W - (named ? Math.min(150, Math.round(endChars * 6.6) + 12) : 16);
  const fmt = (v: number) => formatValue(v, panel.unit, panel.toPar ? { metric_id: 'to_par', metric_label: 'to par' } : null);
  const { step, from, to } = ruledSpan(panel.domain[0], panel.domain[1]);
  const rules: number[] = [];
  for (let v = from; v <= to + 1e-9; v += step) rules.push(Math.round(v * 100) / 100);
  const y = lineY([from, to], TOP, PLOT_H, panel.lowerBetter);
  // Over dates when there is more than one line (two players' rounds fall on different days); one line's rounds sit evenly.
  const timed = named && lines.every((l) => l.points.every((p) => p.t !== null));
  const keys: string[] = [];
  for (const l of lines) for (const p of l.points) if (!keys.includes(p.key)) keys.push(p.key);
  const tOf = new Map(lines.flatMap((l) => l.points.map((p) => [p.key, p.t ?? 0] as const)));
  if (timed) keys.sort((a, b) => tOf.get(a)! - tOf.get(b)!);
  else keys.sort((a, b) => (lines[0]!.points.findIndex((p) => p.key === a) + 1 || 1e6) - (lines[0]!.points.findIndex((p) => p.key === b) + 1 || 1e6));
  const ts = lines.flatMap((l) => l.points.map((p) => p.t ?? 0));
  const t0 = Math.min(...ts);
  const t1 = Math.max(...ts);
  const xOf = (l: ChartLine, i: number) => {
    const p = l.points[i]!;
    if (timed) return LEFT + ((p.t! - t0) / (t1 - t0 || 1)) * (right - LEFT);
    return LEFT + (keys.indexOf(p.key) / Math.max(1, keys.length - 1)) * (right - LEFT);
  };
  // End names, pushed apart so two lines that finish close are both read.
  const ends = lines.map((l, li) => ({ li, y: y(l.points[l.points.length - 1]!.value) })).sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i += 1) if (ends[i]!.y - ends[i - 1]!.y < 13) ends[i]!.y = ends[i - 1]!.y + 13;
  const endY = new Map(ends.map((e) => [e.li, e.y]));
  // The plot holds every name it prints: a pushed-down end name deepens the paper rather than spilling past it.
  const H = Math.max(TOP + PLOT_H + 22, Math.ceil(Math.max(...ends.map((e) => e.y)) + 10));
  // Notes: a numbered mark at its round, said in the list under the plot.
  const marks: Array<{ n: number; x: number; y: number; text: string }> = [];
  // A mark sits over its round, or under it when the round is at the top of the paper, so it stays on the paper.
  const markY = (py: number) => (py - 22 < 0 ? py + 15 : py - 15);
  // One line's last figure is printed over its point, or under it when the point is at the top of the paper.
  const soloEndY = (py: number) => (py - 8 < 12 ? py + 18 : py - 8);
  lines.forEach((l) => {
    l.points.forEach((p, i) => {
      if (p.note) marks.push({ n: marks.length + 1, x: xOf(l, i), y: y(p.value), text: `${p.label}: ${p.note}` });
    });
    if (l.note) {
      const i = l.points.length - 1;
      marks.push({ n: marks.length + 1, x: xOf(l, i), y: y(l.points[i]!.value), text: named ? `${l.label}: ${l.note}` : l.note });
    }
  });
  const firstKey = keys[0];
  const lastKey = keys[keys.length - 1];
  const labelOf = (key: string | undefined) => lines.flatMap((l) => l.points).find((p) => p.key === key)?.label ?? '';
  return (
    <div className="ch-aks-gc__plot" ref={box} data-draw={drawIn ? '' : undefined}>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={`${lines.map((l) => `${l.label}, ${l.points.length} points, from ${l.points[0]!.display} to ${l.points[l.points.length - 1]!.display}`).join('; ')}${panel.lowerBetter ? '. Lower is better.' : ''}`} focusable="false">
        {rules.map((v, i) => (
          <g key={v}>
            <path className={'ch-aks-gc__rule' + (rules.length > 3 && i % 2 === 1 ? ' is-minor' : '')} d={`M${LEFT - 14} ${Math.round(y(v) * 10) / 10}H${right + 6}`} />
            {(rules.length <= 3 || i % 2 === 0) && (
              <text className="ch-num ch-aks-gc__axis" x="0" y={y(v) + 4}>
                {fmt(v)}
              </text>
            )}
          </g>
        ))}
        {panel.reference && (
          <>
            <path className="ch-aks-gc__mean" d={`M${LEFT - 6} ${y(panel.reference.value)}H${right + 6}`} />
            <text className="ch-aks-gc__refname" x={right + 4} y={y(panel.reference.value) - 4} textAnchor="end">
              {`${panel.reference.label} ${panel.reference.display}`}
            </text>
          </>
        )}
        {lines.map((l, li) => {
          const strong = !quiet || l.on;
          const values = l.points.map((p) => p.value);
          return (
            <g key={l.key} className="ch-aks-gc__line" data-s={li % 4} data-on={l.on ? '' : undefined} data-quiet={strong ? undefined : ''}>
              <path className="ch-aks-gc__path" d={linePath(values, (i) => xOf(l, i), y)} {...(drawIn ? { pathLength: 1 } : {})} />
              {l.points.length <= 24 &&
                l.points.map((p, i) => (
                  <circle key={`${p.key}-${i}`} className={'ch-aks-gc__pt' + (i === l.points.length - 1 ? ' is-last' : '') + (p.few ? ' is-few' : '')} cx={xOf(l, i)} cy={y(p.value)} r={i === l.points.length - 1 ? 4 : p.few ? 3.5 : 2.75}>
                    <title>{`${l.label}, ${p.label}: ${p.display}${p.few ? `, ${p.few}` : ''}`}</title>
                  </circle>
                ))}
              {/* A point that rests on too few to read prints its count, where the rounds are far enough apart to hold it. */}
              {!named &&
                (right - LEFT) / Math.max(1, l.points.length - 1) >= 34 &&
                l.points.map((p, i) => {
                  const next = l.points[i + 1] ?? l.points[i - 1];
                  const prev = l.points[i - 1] ?? next;
                  return p.few && i < l.points.length - 1 && next && prev ? (
                    <text key={`n-${p.key}-${i}`} className="ch-num ch-aks-ruled__n" x={xOf(l, i)} y={y(p.value) >= (y(prev.value) + y(next.value)) / 2 ? y(p.value) + 16 : y(p.value) - 8} textAnchor={i === 0 ? 'start' : 'middle'}>
                      {p.few}
                    </text>
                  ) : null;
                })}
              <text className="ch-num ch-aks-gc__end" x={named ? right + 8 : xOf(l, l.points.length - 1) - 8} y={named ? endY.get(li)! + 4 : soloEndY(y(l.points[l.points.length - 1]!.value))} textAnchor={named ? 'start' : 'end'}>
                {named ? `${l.label} ${l.points[l.points.length - 1]!.display}` : l.points[l.points.length - 1]!.display}
              </text>
            </g>
          );
        })}
        {marks.map((m) => (
          <g key={m.n} className="ch-aks-gc__mark">
            <circle cx={m.x} cy={markY(m.y)} r={7} />
            <text className="ch-num" x={m.x} y={markY(m.y) + 4} textAnchor="middle">
              {m.n}
            </text>
          </g>
        ))}
        <text className="ch-num ch-aks-gc__axis" x={LEFT} y={H - 4} textAnchor="start">
          {labelOf(firstKey)}
        </text>
        <text className="ch-num ch-aks-gc__axis" x={right} y={H - 4} textAnchor="end">
          {labelOf(lastKey)}
        </text>
      </svg>
      {marks.length > 0 && (
        <ol className="ch-aks-gc__marks">
          {marks.map((m) => (
            <li key={m.n}>
              <svg className="ch-aks-gc__num" width="16" height="16" viewBox="-8 -8 16 16" aria-hidden="true" focusable="false">
                <g className="ch-aks-gc__mark">
                  <circle r={7.25} />
                  <text className="ch-num" y={4} textAnchor="middle">
                    {m.n}
                  </text>
                </g>
              </svg>
              {m.text}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- the chart */

export function Chart(p: StudioProps<'chart'>) {
  const t: AskTarget = { kind: 'chart', read: p.read, onAsk: p.onAsk };
  const c = p.data.chart;
  const many = c.panels.length > 1;
  const refs = [...new Set(c.panels.flatMap((pl) => (pl.reference && pl.rows ? [`${pl.reference.label} ${pl.reference.display}`] : [])))];
  // Two panels a row on a phone have no room for each line's own words, so its name is said once above them. A coach who sees a dashed
  // line is always told what it is; panels measured against different things each keep their own words, on a line of their own.
  const names = [...new Set(c.panels.flatMap((pl) => (pl.reference && pl.rows ? [pl.reference.label] : [])))];
  const dashed = !many ? refs[0] : p.size === 'compact' && names.length === 1 ? names[0] : null;
  // The sample every row shares ("9 rounds"), said once; when the rows differ each says its own (a player on fewer rounds is read loosely).
  const samples = c.panels.flatMap((pl) => (pl.rows ?? []).flatMap((r) => r.values.map((v) => v.sample)));
  // Said once, by the card's own provenance line when that line names this same sample; otherwise the head keeps it.
  const said = useSampleSaid();
  const shared = samples.length > 1 && samples[0] && samples.every((x) => x === samples[0]) ? samples[0] : null;
  const aside: ReactNode = [shared && shared !== said ? `${shared} each` : null, dashed ? `Dashed: ${dashed}` : null, c.lowerBetter ? 'Lower is better' : null].filter(Boolean).join(' · ') || undefined;
  return (
    <div className="ch-aks ch-aks-gc" data-size={p.size} data-mark={c.mark} data-panels={many ? c.panels.length : undefined} data-refs={many && names.length > 1 ? names.length : undefined}>
      {c.title ? (
        <p className="ch-aks-title">
          <span>{c.title}</span>
          {aside && <small className="ch-num">{aside}</small>}
        </p>
      ) : (
        aside && <p className="ch-aks-gc__aside ch-num">{aside}</p>
      )}
      {c.groups.length > 1 && (
        <ul className="ch-aks-gc__legend" aria-label="Key">
          {c.groups.map((g, i) => (
            <li key={g.key}>
              <Shape i={i} on={false} />
              {g.label}
            </li>
          ))}
        </ul>
      )}
      <div className="ch-aks-gc__panels">
        {c.panels.map((panel) => {
          const askUnit = panel.said ?? panel.title ?? c.title ?? '';
          return (
            <section key={panel.key} className="ch-aks-gc__panel" aria-label={panel.title ?? c.title ?? 'Chart'}>
              {(many || panel.note) && (
                <div className="ch-aks-gc__phead">
                  {many && (
                    <p className="ch-aks-gc__ptitle">
                      <span>{panel.title}</span>
                      {panel.reference && panel.rows && <small className="ch-num">{`Dashed: ${panel.reference.label} ${panel.reference.display}`}</small>}
                      {panel.href && <OpenKey data-ctl="CTL-P013-310" href={panel.href} label={`Open ${panel.title}’s stats`} />}
                    </p>
                  )}
                  {panel.note && <p className="ch-aks-gc__note is-panel">{panel.note}</p>}
                </div>
              )}
              {panel.rows ? (
                <ol className="ch-aks-gc__rows">
                  {panel.rows.map((row) => (
                    <Row key={row.key} row={row} panel={panel} mark={c.mark} groups={c.groups} quiet={c.quiet} lit={c.lit} shared={shared} target={t} askUnit={askUnit} />
                  ))}
                </ol>
              ) : (
                <Lines panel={panel} quiet={c.quiet} drawIn={p.drawIn === true} />
              )}
            </section>
          );
        })}
      </div>
      <FewKey found={c.panels.flatMap((pl) => [...(pl.rows ?? []).flatMap((r) => r.values.map((v) => v.few)), ...(pl.lines ?? []).flatMap((l) => l.points.map((pt) => (pt.few ? ('attempts' as const) : null)))])} />
      {c.notes.length > 0 && (
        <ul className="ch-aks-gc__foot">
          {c.notes.map((n) => (
            <li key={n} className="ch-aks-gc__note">
              {n}
            </li>
          ))}
        </ul>
      )}
      <ChartTable caption={c.table.caption} columns={c.table.columns} rows={c.table.rows} />
    </div>
  );
}
