'use client';

import { ChartValues } from '../../../ui/charts/ChartValues';
import { FinalFigures } from '../../../lib/hero-count';
import { useContext, useEffect, useRef, useState } from 'react';
import type { ChTeamStats } from '../../../data/stats-team';
import { CH_EASE_IOS, CH_STATS_LEDGER, chBezier } from '../../../lib/motion';
import { useLedgerPlaying } from './ledger-motion';
import { formatFixed, formatSigned, formatToPar } from '../../../lib/format';
import { sgIsEstimate } from '../../../data/stats-sg-mix';
import { bestWeek, noParts, trendFacts, changeChip, changeSentence, coverageLine, figureOf, sgTone, tourChip, tourLine, trendKey } from './ledger-model';
import { LedgerChip } from './LedgerParts';
import { LedgerTrend } from './LedgerTrend';
import { WEEK_MIN_ROUNDS } from '../../../lib/stats-signal';

/**
 * The hero (SPEC 3, Hero): where the team is against the Tour. The team's strokes gained a round (the page's own figure, as the
 * board shows it), the baseline and change chips, the coverage line, one sentence on whether the change is past a normal
 * swing, and the weekly trend with the team's usual week and its tournaments. Every figure is `ChTeamStats`; with no strokes gained yet the card says what fills it.
 */
export function LedgerHero({ data, phone = false }: { data: ChTeamStats; phone?: boolean }) {
  return noParts(data) && data.team.scoreMean != null ? <ScoringHero data={data} phone={phone} /> : <GainedHero data={data} phone={phone} />;
}

function GainedHero({ data, phone }: { data: ChTeamStats; phone: boolean }) {
  const sg = figureOf(data, 'sg');
  const value = data.team.sgMean;
  const chip = changeChip(sg);
  const cover = coverageLine(data);
  const said = changeSentence(data);
  const rounds = data.sgWeekRounds;
  const thin = data.team.sg.map((v, i) => v != null && rounds != null && (rounds[i] ?? 0) < WEEK_MIN_ROUNDS);
  const known = data.team.sg.filter((v): v is number => v != null);
  const est = value != null && sgIsEstimate(data.sgMix);
  const key = trendKey({ usual: !!data.sgUsual, thin: thin.some(Boolean), pins: (data.events?.length ?? 0) > 0 && !data.eventsError });
  const facts = trendFacts(data);
  const summary =
    known.length >= 2
      ? `Team strokes gained a round by week, ${tourChip(data.tour)}: between ${formatSigned(Math.min(...known))} and ${formatSigned(Math.max(...known))}, ${formatSigned(known[known.length - 1])} in the latest.`
      : 'Team strokes gained a round by week.';
  return (
    <section className={'ch-stl-card ch-stl-hero ch-br-frame' + (phone ? ' is-phone' : '')} data-ch-ledger-card="" aria-labelledby="ch-stl-hero-t">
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
              {said && <p className="ch-stl-hero__said">{said}</p>}
              {cover && <p className="ch-stl-sub">{cover}</p>}
            </>
          )}
        </div>
      </div>
      {known.length >= 2 ? (
        <LedgerTrend
          weeks={data.team.sg}
          starts={data.weekStarts}
          labels={data.weeks}
          events={data.eventsError ? [] : (data.events ?? [])}
          tourLabel={tourLine(data.tour)}
          label={summary}
          height={phone ? 150 : 240}
          hover={!phone}
          usual={data.sgUsual}
          thin={thin}
          best={bestWeek(data.team.sg, data.sgWeekRounds)}
        />
      ) : (
        value != null && <p className="ch-stl-sub">The trend draws once the team has strokes gained in a second week.</p>
      )}
      {facts.length > 0 && <TrendFacts facts={facts} />}
      {known.length >= 2 && (
        <ChartValues
          title="Strokes gained by week"
          headings={['Week', tourChip(data.tour)]}
          rows={data.team.sg.map((v, i) => [data.weekStarts?.[i] || data.weeks[i] || `Week ${i + 1}`, v == null ? null : formatSigned(v) + (thin?.[i] ? ' · few rounds' : '')])}
        />
      )}
      {known.length >= 2 && key && <p className="ch-stl-sub">{key}</p>}
    </section>
  );
}

/** The trend read out under it: one line of figures, each with the week it is from. */
function TrendFacts({ facts }: { facts: ReturnType<typeof trendFacts> }) {
  return (
    <dl className="ch-stl-facts">
      {facts.map((f) => (
        <div key={f.label}>
          <dt>
            {f.mark && <i className="ch-stl-facts__best" aria-hidden="true" />}
            {f.label}
          </dt>
          <dd>
            <b className="ch-num">{f.value}</b>
            {f.when && <span>{f.when}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * The hero of a team whose rounds were posted without shots: its scoring average, against par, and its weeks to par with par as the
 * line. Lower scores sit higher, as every trend here climbs for the better.
 */
function ScoringHero({ data, phone }: { data: ChTeamStats; phone: boolean }) {
  const score = data.team.scoreMean!;
  const toPar = data.team.toParMean;
  const chip = changeChip(figureOf(data, 'score'));
  const weeks = (data.team.toPar ?? []).map((v) => (v == null ? null : -v));
  const known = weeks.filter((v): v is number => v != null);
  const show = (v: number, digits = 1) => formatToPar(-v, digits);
  const low = Math.max(...known);
  return (
    <section className={'ch-stl-card ch-stl-hero ch-br-frame' + (phone ? ' is-phone' : '')} data-ch-ledger-card="" aria-labelledby="ch-stl-hero-t">
      <div className="ch-stl-hero__fig">
        <h2 id="ch-stl-hero-t" className="ch-stl-title">
          Team scoring average
        </h2>
        <span className="ch-stl-hero__v ch-num">
          <LedgerFigure value={score} format={(v) => formatFixed(v)} />
        </span>
        <div className="ch-stl-chips">
          {toPar != null && <span className="ch-stl-chip is-neutral">{formatToPar(toPar, 1)} a round against par</span>}
          {chip && <LedgerChip chip={chip} />}
        </div>
        <p className="ch-stl-hero__said">Strokes gained joins this page once players have three rounds with shots.</p>
      </div>
      {known.length >= 2 ? (
        <>
          <LedgerTrend
            weeks={weeks}
            starts={data.weekStarts}
            labels={data.weeks}
            events={data.eventsError ? [] : (data.events ?? [])}
            tourLabel="Par"
            label={`Team score to par a round by week: between ${show(low)} and ${show(Math.min(...known))}, ${show(known[known.length - 1]!)} in the latest.`}
            height={phone ? 150 : 240}
            hover={!phone}
            format={show}
          />
          <ChartValues title="Score to par by week" headings={['Week', 'To par a round']} rows={weeks.map((v, i) => [data.weekStarts?.[i] || data.weeks[i] || `Week ${i + 1}`, v == null ? null : show(v)])} />
        </>
      ) : (
        <p className="ch-stl-sub">The trend draws once the team has scores in a second week.</p>
      )}
    </section>
  );
}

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
  const playing = useLedgerPlaying();
  const finalOnly = useContext(FinalFigures);
  const shown = useLedgerCountUp(value, playing && !finalOnly);
  const final = format(value);
  if (shown == null) return <span className="ch-num">{final}</span>;
  return (
    <span className="ch-num" role="img" aria-label={final}>
      <span aria-hidden="true">{format(shown)}</span>
    </span>
  );
}
