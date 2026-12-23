'use client';

import { ChevronDown, ChevronRight } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Icon } from '../../../../ui/Icon';
import { Clock, StepMark } from './ActivityIsland';
import type { TurnIslandProps } from './TurnIsland';
import type { IslandStep } from './model';

/** The wait's list keeps this many rows. Older finished steps fold into its first row, so the wait stays a short list. */
export const WORK_ROWS = 4;

/** The rows a waiting coach sees: the steps the status line is not already naming, the oldest folded once there are too many. Pure. */
export function workRows(steps: readonly IslandStep[], o: { live: boolean; named: string | null; all: boolean }): { earlier: number; rows: IslandStep[] } {
  const rest = o.live ? steps.filter((s) => s.id !== o.named) : [...steps];
  if (o.all || !o.live || rest.length <= WORK_ROWS) return { earlier: 0, rows: rest };
  const finished = rest.findIndex((s) => s.state !== 'done' && s.state !== 'failed');
  const fold = Math.min(rest.length - (WORK_ROWS - 1), finished === -1 ? rest.length : finished);
  // One folded row in place of one row would say less and save nothing.
  return fold < 2 ? { earlier: 0, rows: rest } : { earlier: fold, rows: rest.slice(fold) };
}

/**
 * How a turn's work shows in option A (SPEC "Thinking"). One status, in one place: a line led by a turning ring, which says
 * what CoachHelm is doing now, in the model's own live title when there is one and in the running step's words when there is
 * not. Under it, what is finished and what each step found, never the step the line is already naming. The line keeps its
 * place and its height from the question to the settled answer, where it says what the work came to ("Read 40 rounds · 2s")
 * and opens the steps again.
 *
 * Every word comes from the engine's own events (`island/model.ts`). The rows arrive with a fade; no height is animated.
 */
export function TurnWork({ model, summary, meta, words, instead = null, open, all = false, since = null, onToggle, onShowAll, onOpenStep }: TurnIslandProps) {
  const listId = useId();
  const hasSteps = model.steps.length > 0;
  // Not being heard: the line says that, and the step it was naming goes back to its row.
  const headStep = instead ? null : model.headStep;
  const { earlier, rows } = workRows(model.steps, { live: model.live, named: headStep, all });
  const lines = rows.length > 0;
  const shown = open && lines;
  const finished = hasSteps && model.steps.every((s) => s.state === 'done' || s.state === 'failed');
  // The words are coming and the work is over: the line already says what it came to, as it will when the turn ends.
  const over = !model.live || (model.writing && finished && !instead);
  // Nothing it tried came back: the line does not take a tick.
  const missed = hasSteps && model.steps.every((s) => s.state === 'failed');
  const title = over ? (model.stopped ? 'Stopped' : summary) : (instead ?? (hasSteps || model.thinking ? model.head : (words ?? '')));

  // What a screen reader hears: a step finishing, in a few words; before the first step, the line itself. Never a restored turn's history.
  const [said, setSaid] = useState('');
  const told = useRef<Set<string> | null>(null);
  useEffect(() => {
    const first = told.current === null;
    told.current ??= new Set();
    for (const s of model.steps) {
      if ((s.state !== 'done' && s.state !== 'failed') || told.current.has(s.id)) continue;
      told.current.add(s.id);
      if (model.live && !first) setSaid(s.detail ? `${s.label}, ${s.detail}` : s.label);
    }
  }, [model]);
  useEffect(() => {
    if (model.live && (instead || !hasSteps) && title) setSaid(title);
  }, [model.live, instead, hasSteps, title]);

  const tally = !over && headStep ? (model.steps.find((s) => s.id === headStep)?.detail ?? null) : null;
  return (
    <section className={'ch-ak-isl ch-aka-work' + (shown ? ' is-open' : '') + (model.live ? ' is-live' : '')} role="group" aria-label="What CoachHelm did" data-ch-code="CH-13860">
      {/* One element for the turn's whole life, with the key laid over it: the ring never restarts when the first step makes the line a control. */}
      <div className="hd" data-working={over ? undefined : ''}>
        <StepMark state={!over ? 'active' : model.stopped ? 'stopped' : missed ? 'failed' : 'done'} />
        {/* Keyed by its words: a change of activity is a new line fading in, not letters swapping in place. */}
        {title && (
          <span key={title} className="t" aria-hidden={lines || undefined}>
            {title}
            {/* The thinking words' passing light: a second set of the same words in full ink behind a soft window that travels
                over them. It is drawn from the attribute, so nothing is read or found twice. */}
            {!over && (
              <span className="ch-aka-shim" aria-hidden="true">
                <span className="ch-aka-shim__in" data-words={title} />
              </span>
            )}
            {/* What it came to keeps to the last word: a title on two lines never leaves it alone at the far edge. */}
            {over && !model.live && meta && (
              <span className="m is-meta ch-num" aria-hidden="true">
                {`\u00a0\u00b7 ${meta}`}
              </span>
            )}
          </span>
        )}
        {tally ? (
          <span className="m ch-num" aria-hidden="true">
            {tally}
          </span>
        ) : (
          !over &&
          since !== null && (
            <span className="m ch-num" aria-hidden="true">
              <Clock since={since} after={3} />
            </span>
          )
        )}
        {lines && <Icon icon={ChevronDown} size={16} className="chev" />}
        {lines && (
          <button data-ctl="CTL-P013-340" type="button" className="tg" aria-expanded={shown} aria-controls={listId} aria-label={[title, over ? meta : tally].filter(Boolean).join(', ')} data-ch-press="" onClick={onToggle} />
        )}
      </div>
      {shown && (
        <ol id={listId} className="steps">
          {earlier > 0 && (
            <li key="earlier" className="st is-done is-earlier">
              <span className="row">
                <StepMark state="done" />
                <span className="lb">{earlier} earlier steps</span>
              </span>
              <button
                data-ctl="CTL-P013-338"
                type="button"
                className="op"
                aria-label={`Show ${earlier} earlier steps`}
                data-ch-press=""
                onClick={() => onShowAll?.()}
              />
            </li>
          )}
          {rows.map((s) => (
            <WorkRow key={s.id} step={s} onOpen={onOpenStep} />
          ))}
        </ol>
      )}
      <span className="ch-sr-only" role="status" aria-live="polite">
        {said}
      </span>
    </section>
  );
}

/** One step: its mark, its words in their own tense, what it found, and the read behind it one tap away. */
function WorkRow({ step, onOpen }: { step: IslandStep; onOpen?: (ref: string, label: string) => void }) {
  const opens = Boolean(step.ref && onOpen);
  return (
    <li className={`st is-${step.state}` + (step.child ? ' is-child' : '') + (opens ? ' can-open' : '')} aria-current={step.state === 'active' ? 'step' : undefined}>
      <span className="row">
        <StepMark state={step.state} />
        <span className="tx">
          <span className="lb">{step.label}</span>
          {step.detail && <span className="dt ch-num">{step.detail}</span>}
        </span>
        {opens && <Icon icon={ChevronRight} size={16} className="go" />}
      </span>
      {opens && <button data-ctl="CTL-P013-339" type="button" className="op" data-ch-press="" aria-label={`${step.label}${step.detail ? `, ${step.detail}` : ''}. Open what it found`} onClick={() => onOpen!(step.ref!, step.label)} />}
    </li>
  );
}
