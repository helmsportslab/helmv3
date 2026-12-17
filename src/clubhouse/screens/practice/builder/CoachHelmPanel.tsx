'use client';

import { useEffect, useRef, useState } from 'react';
import type { ChBuilderData } from '../../../data/practice-home-shape';
import { Button } from '../../../ui/Button';
import { Input } from '../../../ui/Input';
import type { HelperState } from './usePlanHelper';

/**
 * The desk inspector's CoachHelm panel (D-9): what it reads, Fill this plan, and the quiet "Or tell it what you want". It takes the
 * inspector's place from "Ask CoachHelm to change it" under the plan, which puts focus in the ask field (`focusAsk` counts up each time),
 * or from an empty plan's "Or let CoachHelm draft it."; Back returns to the inspector.
 */
export function CoachHelmPanel({ data, helper, onFill, focusAsk }: { data: ChBuilderData; helper: HelperState; onFill: (words?: string) => void; focusAsk: number }) {
  const [asking, setAsking] = useState(false);
  const [ask, setAsk] = useState('');
  const field = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (focusAsk > 0) setAsking(true);
  }, [focusAsk]);
  useEffect(() => {
    // No scroll: the desk's panel is sticky, and scrolling the canvas to the field would put the panel's Back under the top bar.
    if (asking) field.current?.focus({ preventScroll: true });
  }, [asking, focusAsk]);
  if (helper.k === 'running') return <p className="ch-prc-note">CoachHelm is building suggestions in the plan.</p>;
  if (helper.k === 'kept') return <p className="ch-prc-note">Kept. Check the groups next: split the players or use your own.</p>;
  return (
    <div className="ch-prc-feat" data-ch="builder-helper">
      <h2>For {data.dayWord}</h2>
      <p>CoachHelm reads your calendar and the team’s last 10 rounds.</p>
      {data.facts.length > 0 && (
        <ul className="ch-prc-feat__facts">
          {data.facts.map((f) => (
            <li key={f.lead}>
              <b>{f.lead}</b> {f.text}
            </li>
          ))}
        </ul>
      )}
      {helper.k === 'failed' && (
        <p className="ch-prc-feat__fail" role="alert">
          {helper.line}
        </p>
      )}
      <Button data-ctl="CTL-P017-068" className="ch-prc-feat__go" onClick={() => onFill()}>
        Fill this plan
      </Button>
      {asking ? (
        <form
          className="ch-prc-feat__ask"
          onSubmit={(e) => {
            e.preventDefault();
            if (ask.trim()) onFill(ask);
          }}
        >
          <Input kind="text" ref={field} enterKeyHint="send" className="ch-input" aria-label="What you want" value={ask} maxLength={280} placeholder="More pressure, finish on the course…" onChange={(e) => setAsk(e.target.value)} />
          <Button data-ctl="CTL-P017-066" type="submit" size="sm" disabled={!ask.trim()}>
            Send
          </Button>
        </form>
      ) : (
        <button data-ctl="CTL-P017-067" type="button" className="ch-prc-feat__more" onClick={() => setAsking(true)}>
          Or tell it what you want
        </button>
      )}
    </div>
  );
}
