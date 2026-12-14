'use client';

import { useEffect, useRef, useState } from 'react';
import type { ChTeamStats } from '../../../data/stats-team';
import { CH_EASE_IOS, CH_STATS_LEDGER, chBezier } from '../../../lib/motion';
import { useLedgerPlaying } from './ledger-motion';
import { formatSigned } from '../../../lib/format';
import { sgIsEstimate } from '../../../data/stats-sg-mix';
import { changeChip, coverageLine, figureOf, gapCaption, gapWords, sgTone, tourChip, tourLine } from './ledger-model';
import { LedgerChip, LedgerRing } from './LedgerParts';
import { LedgerTrend } from './LedgerTrend';

/**
 * The hero (SPEC 3, Hero): where the team is against the Tour. The team's strokes gained a round (the page's own figure, as the
 * board shows it), the baseline and change chips, the coverage line, the gap ring when a gap is closing, and the weekly trend
 * with its tournaments. Every figure is `ChTeamStats`; with no strokes gained yet the card says what fills it.
 */
export function LedgerHero({ data, phone = false }: { data: ChTeamStats; phone?: boolean }) {
  const sg = figureOf(data, 'sg');
  const value = data.team.sgMean;
  const chip = changeChip(sg);
  const cover = coverageLine(data);
  const gap = data.gapClosed;
  const known = data.team.sg.filter((v): v is number => v != null);
  const est = value != null && sgIsEstimate(data.sgMix);
  const summary =
    known.length >= 2
      ? `Team strokes gained a round by week, ${tourChip(data.tour)}: from ${formatSigned(known[0])} to ${formatSigned(known[known.length - 1])}.`
      : 'Team strokes gained a round by week.';
  return (
    <section className={'ch-stl-card ch-stl-hero' + (phone ? ' is-phone' : '')} data-ch-ledger-card="" aria-labelledby="ch-stl-hero-t">
      <div className="ch-stl-hero__top">
        <div className="ch-stl-hero__fig">
          <h2 id="ch-stl-hero-t" className="ch-stl-title">
            Team strokes gained a round
          </h2>
          {value == null ? (
            <p className="ch-stl-empty">Fills in once players have three rounds with shots in this window.</p>
          ) : (
            <>
              <span className={`ch-stl-hero__v ch-num is-${sgTone(value)}`}>
                <LedgerFigure value={value} format={(v) => formatSigned(v)} />
                {est && <small> est.</small>}
              </span>
              <div className="ch-stl-chips">
                <span className="ch-stl-chip is-neutral">{tourChip(data.tour)}</span>
                {chip && <LedgerChip chip={chip} />}
              </div>
              {cover && <p className="ch-stl-sub">{cover}</p>}
            </>
          )}
        </div>
        {gap && gap.pct > 0 && (
          <div className="ch-stl-hero__ring">
            <LedgerRing pct={gap.pct} size={phone ? 56 : 64} />
            {!phone && (
              <span className="ch-stl-hero__ringt">
                <b>Gap closed</b>
                <span>{gapWords(gap)}</span>
              </span>
            )}
          </div>
        )}
      </div>
      {known.length >= 2 ? (
        <LedgerTrend
          weeks={data.team.sg}
          starts={data.weekStarts}
          labels={data.weeks}
          events={data.eventsError ? [] : (data.events ?? [])}
          tourLabel={tourLine(data.tour)}
          label={summary}
          height={phone ? 150 : 190}
          hover={!phone}
        />
      ) : (
        value != null && <p className="ch-stl-sub">The trend draws once the team has strokes gained in a second week.</p>
      )}
      {phone && gap && gap.pct > 0 && known.length >= 2 && (
        <p className="ch-stl-sub">{gapCaption(gap, (data.events?.length ?? 0) > 0 && !data.eventsError)}</p>
      )}
    </section>
  );
}

/**
 * A ledger figure: the value as formatted text, the accessible name from the first frame.
 */
/**
 * The ledger's counting figure (owner exception, CH_STATS_LEDGER; check.mjs allows the count here and in PillarWidget alone):
 * on the view that plays, 0 to the figure over 520 ms from 120 ms on the iOS curve, in the figure's own format, ending on the
 * exact figure. Otherwise, and under Reduce Motion or Animations off, the figure at once. The element's name is always the
 * final figure; the counting text is hidden from assistive tech.
 */
export function useLedgerCountUp(value: number, playing: boolean): number | null {
  const [shown, setShown] = useState<number | null>(null);
  const started = useRef(false);
  useEffect(() => {
    if (!playing || started.current) return;
    started.current = true;
    let raf = 0;
    let t0 = 0;
    const tick = (now: number) => {
      if (!t0) t0 = now + CH_STATS_LEDGER.figureStartMs;
      const p = Math.min(1, Math.max(0, (now - t0) / CH_STATS_LEDGER.figureMs));
      if (p >= 1) {
        setShown(null);
        return;
      }
      setShown(value * countEase(p));
      raf = requestAnimationFrame(tick);
    };
    setShown(0);
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      setShown(null);
    };
  }, [playing, value]);
  return shown;
}

const countEase = chBezier(CH_EASE_IOS);

export function LedgerFigure({ value, format }: { value: number; format: (v: number) => string; /** Its card's place in the cascade. */ order?: number }) {
  const shown = useLedgerCountUp(value, useLedgerPlaying());
  const final = format(value);
  if (shown == null) return <span className="ch-num">{final}</span>;
  return (
    <span className="ch-num" role="img" aria-label={final}>
      <span aria-hidden="true">{format(shown)}</span>
    </span>
  );
}
