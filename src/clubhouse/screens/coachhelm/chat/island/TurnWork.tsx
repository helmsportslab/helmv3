'use client';

import { ChevronDown, ChevronRight } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Icon } from '../../../../ui/Icon';
import { StepMark } from './ActivityIsland';
import type { TurnIslandProps } from './TurnIsland';
import type { IslandStep } from './model';

/**
 * How a turn's work shows (RD-010, "Thinking"). While it works there is one status line and nothing under it: a pinging dot
 * and what CoachHelm is doing now, in the model's own live title when there is one and in the running step's words when there
 * is not, with a highlight passing over them. Once the answer is coming the same line says what the work came to
 * ("Read 40 rounds · 2s"), closed, and a tap opens the steps and what each found.
 *
 * Every word comes from the engine's own events (`island/model.ts`). The rows arrive with a fade; no height is animated.
 */
export function TurnWork({ model, summary, meta, words, instead = null, open, onToggle, onOpenStep }: TurnIslandProps) {
  const listId = useId();
  const hasSteps = model.steps.length > 0;
  const finished = hasSteps && model.steps.every((s) => s.state === 'done' || s.state === 'failed');
  // The words are coming and the work is over: the line already says what it came to, as it will when the turn ends.
  const over = !model.live || (model.writing && finished && !instead);
  // Nothing it tried came back: the line does not take a tick.
  const missed = hasSteps && model.steps.every((s) => s.state === 'failed');
  const title = over ? (model.stopped ? 'Stopped' : summary) : (instead ?? (hasSteps || model.thinking ? model.head : (words ?? '')));
  // Only a line that says what the work came to opens: while it works there is nothing under it.
  const lines = over && hasSteps;
  const shown = open && lines;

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

  return (
    <section className={'ch-ak-isl ch-aka-work' + (shown ? ' is-open' : '') + (model.live ? ' is-live' : '')} role="group" aria-label="What CoachHelm did" data-ch-code="CH-13860">
      {/* One element for the turn's whole life, with the key laid over it once there is something to open. */}
      <div className="hd" data-working={over ? undefined : ''}>
        <StepMark state={!over ? 'active' : model.stopped ? 'stopped' : missed ? 'failed' : 'done'} />
        {/* Keyed by its words: a change of activity is a new line fading in, not letters swapping in place. */}
        {title && (
          <span key={title} className="t" aria-hidden={lines || undefined}>
            {title}
            {/* The highlight: an empty veil over the words with one gap in it that travels (coachhelm-ask-a.css). */}
            {!over && (
              <span className="hl" aria-hidden="true">
                <span className="cp" />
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
        {lines && <Icon icon={ChevronDown} size={14} className="chev" />}
        {lines && (
          <button data-ctl="CTL-P013-340" type="button" className="tg" aria-expanded={shown} aria-controls={listId} aria-label={[title, meta].filter(Boolean).join(', ')} data-ch-press="" onClick={onToggle} />
        )}
      </div>
      {shown && (
        <ol id={listId} className="steps">
          {model.steps.map((s) => (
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
