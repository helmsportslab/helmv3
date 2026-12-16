'use client';

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { hapticScrub } from '../../lib/haptics';
import { EmptyState } from '../../ui/States';
import { changeTone, formatAvg, formatSigned, formatToPar } from '../../lib/format';
import { nearestIndex, readRound, stepIndex } from './scrub';
import { NoData } from '../../ui/NoData';

export type StageRound = { label: string; course?: string; score: number; toPar: number | null; holes: number };

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/**
 * P005: the player's scoring form as a ribbon, flush on the page (no panel, no headline figure; the page head already
 * has the figures). Each recent round is one column: a bar from the player's own average, rising when the round beat it
 * and hanging when it did not (lower scores read higher, P005-D1), all on one scale, with the score at its tip and the
 * date and to-par under it. Everything is worked out from the rounds handed in: the average, the bars, the newer half
 * against the older. A finger or pointer dragged across the columns, or the arrow keys, reads one round in the header's
 * line (its date, course and score) and an aria-live region says the same; nothing animates.
 */
export function PlayerStage({ rounds, first, coach, teamAvg, teamError = false, meta, note }: { rounds: StageRound[]; first: string; coach: boolean; teamAvg: number | null; /** The team's list didn't load: the rest of the team is unknown, not empty (CH-5216). */ teamError?: boolean; meta: string; note?: string }) {
  const n = rounds.length;
  const [at, setAt] = useState<number | null>(null);
  // A finger held on the bars scrubs them: each round it crosses is a detent (lib/haptics hapticScrub, at most 12 a second, as
  // lib/use-chart-pin.ts plays a chart's), the engine warmed as it lands and let go as it lifts. The last round read, so a
  // move inside one bar ticks nothing.
  const held = useRef<number | null>(null);
  // Gone mid-scrub (a window change remounts the bars): the scrub ends, so a later one-shot selection tick is not held silent.
  useEffect(
    () => () => {
      if (held.current != null) hapticScrub('end');
    },
    [],
  );
  if (n === 0) {
    return (
      <section className="ch-fm" aria-label="Scoring form">
        {/* The same filtered empty as the rounds table (CH-5302): a window with no rounds says so and points at This season. */}
        <EmptyState compact code="CH-5302" kind="filtered" title="No rounds in this window." body="Try This season to see every round posted since August." />
      </section>
    );
  }
  const scores = rounds.map((r) => r.score);
  const avg = mean(scores);
  const best = rounds.reduce((a, b) => (b.score < a.score ? b : a));
  const widest = Math.max(...scores.map((s) => Math.abs(s - avg)), 0.5);
  const active = at != null && at < n ? rounds[at]! : null;
  const scrub = (e: PointerEvent<HTMLOListElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const i = nearestIndex(e.clientX, box.left, box.width, n);
    if (e.type === 'pointerdown' && e.button === 0 && e.pointerType !== 'mouse') {
      if (held.current == null) hapticScrub('start');
      held.current = i;
    } else if (held.current != null && i !== held.current) {
      hapticScrub('step');
      held.current = i;
    }
    setAt(i);
  };
  const letGo = () => {
    if (held.current == null) return;
    held.current = null;
    hapticScrub('end');
  };
  const keys = (e: KeyboardEvent<HTMLOListElement>) => {
    if (e.key === 'Escape') {
      if (at != null) {
        e.preventDefault();
        setAt(null);
      }
      return;
    }
    const next = stepIndex(at, e.key, n);
    if (next == null) return;
    e.preventDefault();
    setAt(next);
  };
  return (
    <section className="ch-fm" aria-label="Scoring form">
      <header className="ch-fm__head">
        <div>
          <h2>Scoring form</h2>
          {active ? <p className="ch-fm__read ch-num">{readRound(active)}</p> : <p>{note ?? `${first}’s rounds against their own average.`}</p>}
          <span className="ch-sr-only" role="status" aria-live="polite" aria-atomic="true">
            {active ? readRound(active) : ''}
          </span>
        </div>
        <dl className="ch-fm__facts">
          <div>
            <dt>Average</dt>
            <dd className="ch-num">{formatAvg(avg)}</dd>
          </div>
          {coach && teamError ? (
            // CH-5216: a team list that didn't load says so in its place; leaving the line out would read as a team with no rounds.
            <div data-ch-code="CH-5216">
              <dt>Rest of team</dt>
              <dd>
                <NoData label="Didn’t load" />
                <em aria-hidden="true">Didn’t load</em>
              </dd>
            </div>
          ) : (
            coach &&
            teamAvg != null && (
              <div>
                <dt>Rest of team</dt>
                <dd className="ch-num">{formatAvg(teamAvg)}</dd>
              </div>
            )
          )}
          <div>
            <dt>Best</dt>
            <dd className="ch-num">
              {best.score}
              <em>{best.label}</em>
            </dd>
          </div>
        </dl>
      </header>
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- a drag across the rounds and the arrow keys read one; every round stays a list item with its own label */}
      <ol data-ctl="CTL-P005-020"
        className="ch-fm__bars"
        style={{ ['--ch-n' as string]: n }}
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- focusable so the arrow keys can read a round, as a scroll region is focusable to scroll
        tabIndex={0}
        aria-label="Rounds, newest last. Use the arrow keys to read one."
        onPointerMove={scrub}
        onPointerDown={scrub}
        onPointerUp={letGo}
        onPointerLeave={() => (letGo(), setAt(null))}
        onPointerCancel={() => (letGo(), setAt(null))}
        onBlur={() => (letGo(), setAt(null))}
        onKeyDown={keys}
      >
        {rounds.map((r, i) => {
          const dev = r.score - avg;
          // Better or worse than the average as the readout prints it (one decimal): 0.0 against it is neither (A2).
          const tone = changeTone(dev, true, 1);
          return (
            <li
              key={i}
              className={'ch-fm__c' + (tone ? ' ' + tone : '') + (i === n - 1 ? ' is-last' : '') + (i === at ? ' is-read' : '')}
              style={{ ['--ch-bar' as string]: `${(Math.abs(dev) / widest) * 100}%` }}
              aria-label={`${r.label}: ${r.score}, ${formatToPar(r.toPar)}, ${tone === '' ? 'at' : `${formatSigned(dev, 1)} against`} the average`}
            >
              <span className="ch-fm__plot" aria-hidden="true">
                <i className="ch-fm__bar" />
                <b className="ch-fm__score ch-num">{r.score}</b>
              </span>
              <span className="ch-fm__d" aria-hidden="true">
                {r.label}
              </span>
              <span className={'ch-fm__tp ch-num' + (r.toPar != null && r.toPar < 0 ? ' is-under' : '')} aria-hidden="true">
                {r.toPar == null ? <NoData /> : formatToPar(r.toPar)}
              </span>
            </li>
          );
        })}
      </ol>
      <p className="ch-fm__key" aria-hidden="true">
        <span className="is-gain">Better than average</span>
        <span className="is-loss">Worse</span>
        <span>{meta} · lower is better</span>
      </p>
    </section>
  );
}
