'use client';

import { BadgeCheck } from 'lucide-react';
import Link from 'next/link';
import type { Measurement, MeasurementSeries, ToolEnvelope } from '@/lib/coachhelm/v3/chat/provenance';
import { evidenceBlocks } from '../../../../data/coachhelm-chat-thread';
import { rebuiltHref } from '../../../../shell/nav';
import { useLightPlace } from '../../../../shell/light';
import { Icon } from '../../../../ui/Icon';
import { fewCount, fewOf } from '../../../../lib/few-sample';
import { formatFixed } from '../../../../lib/format';
import { FewKey } from '../studio/drawings';

/**
 * Option A's answer block (design: "Stat answer"): one white card holding the headline figure, the bands it is made of
 * and where they stand against the reference, with the Verified mark and the one band that moved most as tags. A read is
 * drawn this way when it is one measurement plus one bucketed series on the same scale: the figure and its parts.
 * Green is for good news only, by the metric's own direction and never by a word list (coordinator, 2026-12-17).
 */
export interface StatShape {
  head: Measurement;
  rows: ReadonlyArray<{ label: string; value: number; reference: number | null; /** How many chances the band held; its bar is hollow when they are too few to read. */ n: number }>;
  series: MeasurementSeries;
}

/** The read's shape when it is the figure and its bands, else null (the studio draws it as it always did). */
export function statShapeOf(envelope: ToolEnvelope): StatShape | null {
  if (envelope.measurements.length !== 1 || envelope.series.length !== 1) return null;
  const series = envelope.series[0]!;
  const head = envelope.measurements[0]!;
  const rows = series.points.flatMap((p) => (p.bucket ? [{ label: p.bucket, value: p.value, reference: p.reference ?? null, n: p.sample_size }] : []));
  if (rows.length < 2 || rows.length !== series.points.length || series.unit !== 'percent') return null;
  return { head, rows, series };
}

const good = (value: number, direction: Measurement['direction']) => (direction === 'lower_better' ? value < 0 : value > 0);
const minus = (n: number) => (n < 0 ? '\u2212' : '');

/** "+0.31": a sign, then the figure to the decimals its unit carries. */
function figureOf(m: Measurement): string {
  const v = m.value ?? 0;
  const text = formatFixed(Math.abs(v), m.unit === 'strokes' ? 2 : 1);
  return `${v > 0 ? '+' : minus(v)}${text}`;
}

/** The band that sits furthest under its reference, as a tag: "3\u20136 ft \u22129%". Null when none is under. */
function movedTag(rows: StatShape['rows']): string | null {
  let worst: { label: string; delta: number } | null = null;
  for (const r of rows) {
    if (r.reference == null || r.reference <= 0 || fewOf(r.n, 'attempts')) continue;
    const delta = Math.round(((r.value - r.reference) / r.reference) * 100);
    if (delta < 0 && (!worst || delta < worst.delta)) worst = { label: r.label, delta };
  }
  return worst ? `${worst.label.replace('-', '\u2013')} ${minus(worst.delta)}${Math.abs(worst.delta)}%` : null;
}

export function StatBlock({ shape, envelope, verified, grow = false }: { shape: StatShape; envelope: ToolEnvelope; /** The verified answer: the mark is drawn inside the card, once, and names its page to a screen reader. */ verified: { id: string; basis: string } | null; /** A live answer: its bars grow in once. Never for a thread restored from history, and the figure never counts (DESIGN_RULES, chat visuals). */ grow?: boolean }) {
  const zone = useLightPlace().timeZone;
  const { head, rows, series } = shape;
  const tag = movedTag(rows);
  const source =
    evidenceBlocks(envelope, zone).flatMap((b) => ('source' in b && typeof b.source === 'string' && b.source ? [b.source] : []))[0] ?? null;
  // A verified answer is the Team Stats page's own figure: the page opens from the card (null where Stats isn't rebuilt).
  const openHref = verified ? rebuiltHref('/golf/dashboard/stats') : null;
  const tone = good(head.value ?? 0, head.direction) ? 'gain' : 'loss';
  const unit = head.unit === 'strokes' ? ['strokes', 'a round'] : [head.metric_label.toLowerCase()];
  const figure = figureOf(head);
  const reference = series.reference_label ?? 'Team average before this window';
  return (
    <section className={'ch-aka-stat' + (grow ? ' is-grow' : '')} aria-label={head.metric_label}>
      <header className="ch-aka-stat__top">
        <span className="ch-aka-stat__title">
          {head.metric_label} · {head.entity.kind === 'team' ? 'team' : head.entity.label}
        </span>
        {verified && (
          <span className="ch-aka-verified ch-aka-stat__tag is-verified" data-ch-verified={verified.id}>
            <Icon icon={BadgeCheck} size={13} />
            Verified
            <span className="ch-sr-only">: the same figures as the {verified.basis}</span>
          </span>
        )}
      </header>
      <p className="ch-aka-stat__fig">
        <b data-tone={tone} className="ch-aka-stat__num ch-num">
          {figure}
        </b>
        <span className="ch-aka-stat__unit">
          {unit.map((w) => (
            <span key={w}>{w}</span>
          ))}
        </span>
        {tag && <span className="ch-aka-stat__tag is-loss">{tag}</span>}
      </p>
      <ul className="ch-aka-stat__bars" aria-label={series.metric_label}>
        {rows.map((r) => {
          const under = r.reference != null && r.value < r.reference;
          const few = fewOf(r.n, 'attempts');
          return (
            <li key={r.label} data-tone={under ? 'loss' : 'gain'} data-few={few ? '' : undefined}>
              <span className="ch-aka-stat__band">{r.label.replace('-', '\u2013').replace(/ ?ft$/, ' ft')}{few && <small className="ch-num">{fewCount(r.value, r.n, true)}</small>}</span>
              <span className="ch-aka-stat__track" role="img" aria-label={`${r.label}: ${Math.round(r.value)}%${few ? `, ${fewCount(r.value, r.n, true)}` : ''}${r.reference != null ? `, reference ${Math.round(r.reference)}%` : ''}`}>
                <i className="ch-aka-stat__fill" style={{ ['--ch-stat-w' as string]: `${Math.max(0, Math.min(100, r.value))}%` }} />
                {r.reference != null && <i className="ch-aka-stat__ref" style={{ ['--ch-stat-at' as string]: `${Math.max(0, Math.min(100, r.reference))}%` }} />}
              </span>
              <b className="ch-aka-stat__val ch-num">{Math.round(r.value)}%</b>
            </li>
          );
        })}
      </ul>
      <FewKey found={rows.map((r) => fewOf(r.n, 'attempts'))} />
      {rows.some((r) => r.reference != null) && (
        <p className="ch-aka-stat__key">
          <i aria-hidden="true" />
          {reference}
        </p>
      )}
      {source && <p className="ch-aka-stat__src ch-num">{source}</p>}
      {openHref && (
        <Link data-ctl="CTL-P013-332" className="ch-aka-stat__open" prefetch={false} href={openHref}>
          Open
        </Link>
      )}
    </section>
  );
}
