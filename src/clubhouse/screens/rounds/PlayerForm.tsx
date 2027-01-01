'use client';

import { useLayoutEffect, useRef, useSyncExternalStore, type CSSProperties } from 'react';
import type { ChPlayerForm } from '../../data/team-events';
import { formatFixed, toParWords } from '../../lib/format';
import { firstName } from '../../lib/names';
import { plural, pluralWord } from '../../lib/plural';
import { chReturning } from '../../lib/pop-mark';
import { chMotionModeNow } from '../../lib/reduced-motion';
import { Tile } from '../../ui/Tile';
import { CardSub } from './EventBoard';
import { shortDay } from './parts';

/**
 * The picked player's form (approved design A, 31 Dec 2026): their last counted rounds as bars from one par line, oldest on the
 * left, under par standing up and over par hanging down, each with its score at its open end. On desktop the bars are the
 * masthead's chart (12 rounds) with where the player's scoring is heading beside its name; on the phone they are a card (6).
 */

/** The trend line's words and tone; `counted` is how many counted rounds the player has this season. */
export function formTrend(form: Pick<ChPlayerForm, 'counted' | 'trend'>): { text: string; tone: 'better' | 'worse' | 'same' | 'quiet' } {
  if (form.counted === 0) return { text: 'No counted rounds yet', tone: 'quiet' };
  const t = form.trend;
  if (!t) return { text: `${form.counted} counted ${pluralWord(form.counted, 'round')} so far`, tone: 'quiet' };
  // The design's form grid reads the change "since August" (its Since Aug column: the last five counted rounds against the first five).
  if (t.direction === 'same') return { text: 'About the same since August', tone: 'same' };
  const by = formatFixed(Math.abs(t.change), 1);
  return { text: `${by} a round ${t.direction === 'better' ? 'better' : 'worse'} since August`, tone: t.direction };
}

/** The bars grow 96 after the page arrives, 280 each, at most 22 apart and all in place by 450: the same as every chart of rounds (Rounds plan, section 7). */
export const ARRIVE = { ms: 280, last: 450, step: 22, wait: 96 } as const;
export const GROW = { '--ch-trl-wait': `${ARRIVE.wait}ms`, '--ch-trl-grow': `${ARRIVE.ms}ms` };
const noSubscribe = () => () => {};

/** The bars grow from the par line once, as the chart arrives: never over a page the server drew, on Back, or with motion reduced. */
export function useBarsGrow() {
  const hydrating = useSyncExternalStore(noSubscribe, () => false, () => true);
  const box = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  useLayoutEffect(() => {
    if (!first.current) return;
    first.current = false;
    if (!hydrating && !chReturning() && chMotionModeNow() === 'full') box.current?.setAttribute('data-grow', '');
  }, [hydrating]);
  return box;
}

/** `green`: on the masthead, the newest round in brass. */
export function FormBars({ form, label, dates = false, green = false }: { form: Pick<ChPlayerForm, 'plates'>; label: string; dates?: boolean; green?: boolean }) {
  const rounds = [...form.plates].reverse();
  const box = useBarsGrow();
  const pars = rounds.map((r) => r.toPar ?? 0);
  // One scale for every bar, never tighter than 1 under and 3 over, so a level season doesn't look like a wild one.
  const over = Math.max(3, ...pars);
  const under = Math.max(1, ...pars.map((v) => -v));
  const step = rounds.length > 1 ? Math.min(ARRIVE.step, (ARRIVE.last - ARRIVE.wait - ARRIVE.ms) / (rounds.length - 1)) : 0;
  return (
    <div ref={box} className={'ch-trl-bars' + (green ? ' is-green' : '')} style={{ ...GROW, '--ch-trl-zero': under / (over + under), '--ch-trl-of': over + under, '--ch-trl-step': `${step}ms` } as CSSProperties} role="img" aria-label={`${label}: ${rounds.map((r) => `${shortDay(r.date)}, ${r.score}${r.toPar == null ? '' : `, ${toParWords(r.toPar)}`}`).join('. ')}`}>
      {green && <span className="ch-trl-bars__par">Par</span>}
      <div className="ch-trl-bars__plot">
        {rounds.map((r, i) => (
          <span key={r.id} className={'ch-trl-bar' + (r.toPar == null || r.toPar === 0 ? ' is-even' : r.toPar < 0 ? ' is-under' : ' is-over')} style={{ '--ch-trl-v': Math.abs(r.toPar ?? 0), '--ch-trl-i': i } as CSSProperties}>
            <i />
            <b className="ch-num">{r.score}</b>
          </span>
        ))}
      </div>
      {dates && (
        <div className="ch-trl-bars__days ch-num">
          {rounds.map((r) => (
            <span key={r.id}>{shortDay(r.date)}</span>
          ))}
        </div>
      )}
    </div>
  );
}

/** "Last 12 counted rounds, oldest first"; one round is just "Last counted round". */
const lastRounds = (n: number) => (n === 1 ? 'last counted round' : `last ${n} counted rounds, oldest first`);

/** Desktop: the masthead's chart, named, with the trend at its end. */
export function FormChart({ form }: { form: ChPlayerForm }) {
  const n = form.plates.length;
  const name = `L${lastRounds(n).slice(1)}`;
  return (
    <div className="ch-trl-formchart" data-ch-code="CH-11930">
      <p className="ch-trl-formchart__h">
        <span className="ch-num">{name}</span>
        <span className="ch-num">{formTrend(form).text}</span>
      </p>
      <FormBars form={form} label={name} green />
    </div>
  );
}

/** Phone: the card under the masthead. Its number is over the rounds it draws, and says so. */
export function PlayerForm({ name, form }: { name: string; form: ChPlayerForm }) {
  const n = form.plates.length;
  if (!n) return null;
  const avg = form.plates.reduce((a, r) => a + r.score, 0) / n;
  return (
    <Tile
      flush
      list
      code="CH-11930"
      className="ch-trl-card ch-trl-form"
      title={`${firstName(name)}, recent form`}
      action={
        <b className="ch-trl-form__n ch-num">
          <span className="ch-sr-only">Average </span>
          {formatFixed(avg, 1)}
        </b>
      }
    >
      <CardSub>Average of the {lastRounds(n)}</CardSub>
      <div className="ch-trl-form__in">
        <FormBars form={form} label={plural(n, 'counted round')} dates />
        <p className="ch-trl-form__trend ch-num">{formTrend(form).text}</p>
      </div>
    </Tile>
  );
}
