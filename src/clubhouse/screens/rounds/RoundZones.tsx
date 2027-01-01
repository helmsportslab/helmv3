'use client';

import type { CSSProperties } from 'react';
import { holeLabel } from '../../data/hole-label';
import type { ChReviewHole } from '../../data/round-review-shape';
import { NoData } from '../../ui/NoData';
import { plural, pluralWord } from '../../lib/plural';
import { HoleDrawing } from './HoleDrawing';
import { FeetLane, GreenMissMap } from './RoundMarks';
import { firstPutts, greenMisses, puttBands, puttSplit, teeMisses, trail } from './round-insights';

export { flowGeometry, flowKeyStep, flowValueText } from './flow-math';
export { ScoreFlow, type FlowTurning } from './RoundLine';

/**
 * P011: the pictures inside a round's cards (design A, 31 Dec 2026). Every picture is drawn from the review's own holes and
 * shots (round-insights.ts); a round without the data says so in a line rather than drawing zeros. The card around each one,
 * its title and its other rows are RoundReview's.
 */

/** A row of one mark per hole: hit, missed or not applicable, the hole's number under it. */
function HitRow({ label, holes, pick, hitWord }: { label: string; holes: ChReviewHole[]; pick: (h: ChReviewHole) => boolean | null; hitWord: string }) {
  return (
    <div className="ch-rzhit" role="img" aria-label={`${label} by hole: ${holes.map((h) => `${holeLabel(h.n)} ${pick(h) == null ? 'not applicable' : pick(h) ? hitWord : 'missed'}`).join(', ')}`}>
      <b>{label}</b>
      <div>
        {holes.map((h) => {
          const v = pick(h);
          return (
            <span key={h.n} className={'ch-rzhit__c ' + (v == null ? 'is-na' : v ? 'is-hit' : 'is-miss')}>
              <i />
              <em>{holeLabel(h.n)}</em>
            </span>
          );
        })}
      </div>
    </div>
  );
}

export function TeeToGreen({ holes }: { holes: ChReviewHole[] }) {
  return (
    <div className="ch-rzth">
      <HitRow label="Fairway" holes={holes} pick={(h) => h.fairway} hitWord="hit" />
      <HitRow label="Green in regulation" holes={holes} pick={(h) => h.gir} hitWord="hit" />
      {/* The key, as a legend row rather than a sentence (#2930). Each mark already names itself to a screen reader. */}
      <p className="ch-rzlegend" aria-hidden="true">
        <span>
          <i className="ch-rzkey is-hit" />
          Hit
        </span>
        <span>
          <i className="ch-rzkey is-miss" />
          Missed
        </span>
        <span>
          <i className="ch-rzkey is-na" />
          Doesn’t apply
        </span>
      </p>
      <GreenMissMap tee={teeMisses(holes)} green={greenMisses(holes)} />
    </div>
  );
}

/** Putts a hole as columns (one putt the gain fill, two the par fill, three or more the amber loss fill), with the split, which is
 *  also the columns' key, and the first putts by length. */
export function PuttingViz({ holes }: { holes: ChReviewHole[] }) {
  const split = puttSplit(holes);
  if (!split) return <p className="ch-znmiss">No putts were recorded for this round.</p>;
  const max = Math.max(3, ...holes.map((h) => h.putts ?? 0));
  const bands = puttBands(holes);
  const withData = bands.filter((b) => b.attempts > 0);
  return (
    <>
      <section className="ch-rzb">
        <h3>Putts on each hole</h3>
        <div className="ch-rzpt" role="img" aria-label={`Putts by hole: ${holes.map((h) => `${holeLabel(h.n)} ${h.putts ?? 'none'}`).join(', ')}`}>
          {holes.map((h) => (
            <span key={h.n} className="ch-rzpt__c">
              <b className="ch-num">{h.putts ?? <NoData />}</b>
              <i className={h.putts == null ? '' : h.putts <= 1 ? 'is-one' : h.putts === 2 ? 'is-two' : 'is-three'} style={{ '--ch-rz-p': h.putts == null ? 0 : h.putts / max } as CSSProperties} />
              <em>{holeLabel(h.n)}</em>
            </span>
          ))}
        </div>
        <div className="ch-rzsplit">
          <span>
            <i className="ch-rzkey is-one" aria-hidden="true" />
            <b className="ch-num">{split.one}</b>one-putt {pluralWord(split.one, 'hole')}
          </span>
          <span>
            <i className="ch-rzkey is-two" aria-hidden="true" />
            <b className="ch-num">{split.two}</b>two-putt {pluralWord(split.two, 'hole')}
          </span>
          <span className={split.three ? 'is-warn' : undefined}>
            <i className="ch-rzkey is-three" aria-hidden="true" />
            <b className="ch-num">{split.three}</b>three-putt {pluralWord(split.three, 'hole')}
          </span>
        </div>
      </section>
      {withData.length > 0 && (
        <section className="ch-rzb">
          <h3>First putts by length</h3>
          <p>Putts holed out of the putts hit first on each green.</p>
          <FeetLane
            marks={firstPutts(holes).map((p) => {
              const three = (holes.find((h) => h.n === p.hole)?.putts ?? 0) >= 3;
              return { hole: p.hole, feet: p.feet, kind: p.made ? ('made' as const) : three ? ('three' as const) : ('missed' as const), words: `${p.feet} ft, ${p.made ? 'holed' : three ? 'three putts' : 'missed'}` };
            })}
          />
          <div className="ch-rzrows">
            {bands.map((b) => (
              <div key={b.label} className="ch-rzrow">
                <span>{b.label}</span>
                <div className="ch-rzrow__t" aria-hidden="true">
                  {b.attempts > 0 && <i style={{ '--ch-rz-p': b.made / b.attempts } as CSSProperties} />}
                </div>
                <b className="ch-num">{b.attempts > 0 ? `${b.made} of ${b.attempts}` : <NoData />}</b>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

/**
 * The chosen hole's full shots along its length, tee to flag. The putts are at the flag, so they are counted in the spoken
 * label and the list under the drawing, not drawn over one another.
 */
export function ShotTrail({ hole }: { hole: ChReviewHole }) {
  const t = trail(hole);
  if (!t) return null;
  const label = `Hole ${holeLabel(hole.n)} shots along the hole: ${t.steps.map((s) => `${s.kind}${s.penalty ? ' penalty' : ''}${s.left ? ` to ${s.left}` : ''}`).join(', ')}${t.putts ? `, then ${plural(t.putts, 'putt')}` : ''}`;
  return <HoleDrawing look="card" fairway={hole.par !== 3} label={label} shots={t.steps.map((s) => ({ key: s.n, from: s.from, to: s.to, penalty: s.penalty }))} />;
}
